from fastapi.testclient import TestClient

import contract_experience as experience
import contract_pdf
from main import app

client = TestClient(app)


def test_pdf_page_numbers_keep_empty_scan_and_original_order():
    result = {"pages": [{"page": 1, "blocks": [{"type": "figure", "content": ""}]},
                        {"page": 0, "blocks": [{"type": "text", "content": "Security deposit."}]}]}
    assert contract_pdf.page_texts(result) == [{"number": 1, "text": "Security deposit."}, {"number": 2, "text": ""}]


def test_missing_pdf_secret_and_invalid_upload(monkeypatch):
    monkeypatch.delenv("ZHIHU_ACCESS_SECRET", raising=False)
    assert client.post("/api/contract/pdf", content=b"%PDF", headers={"content-type": "application/pdf"}).status_code == 503
    monkeypatch.setenv("ZHIHU_ACCESS_SECRET", "test-only")
    assert client.post("/api/contract/pdf", content=b"not PDF", headers={"content-type": "application/pdf"}).status_code == 422


def test_contract_cites_the_retrieved_passage_not_another_clause(monkeypatch):
    snippet = "租客交接时保留押金扣款收据。"
    quote = "My deposit is refundable upon handover."
    def retrieve(query):
        assert "押金" in query and quote not in query
        return "ok", [{"id": 1, "kind": "知乎知识库", "passage": snippet, "title": "交接记录", "url": "https://www.zhihu.com/"}]
    monkeypatch.setattr(experience.zhihu_knowledge, "search", retrieve)
    def model(instructions, question, docs):
        assert quote in question and docs[0]["passage"] == snippet
        return {"points": [{"clause": "deposit", "text": "交接时可以要求留存扣款收据。",
                            "references": [{"id": 1, "quote": "押金扣款收据"}]},
                           {"clause": "deposit", "text": "错误来源", "references": [{"id": 1, "quote": "虚构原文"}]}]}
    monkeypatch.setattr(experience, "evidence_json", model)
    result = client.post("/api/contract/experience", json={"clauses": [{"id": "deposit", "quote": quote}]}).json()
    item = result["suggestions"]["deposit"]
    assert item["kind"] == "知乎知识库" and item["passage"] == "押金扣款收据" and item["answer"] == "交接时可以要求留存扣款收据。"


def test_without_knowledge_only_relevant_curated_readings_are_attached(monkeypatch):
    monkeypatch.setattr(experience.zhihu_knowledge, "search", lambda _: ("limited", []))
    monkeypatch.setattr(experience, "evidence_json", lambda *_: {"points": []})
    result = client.post("/api/contract/experience", json={"clauses": [
        {"id": "early-termination", "quote": "Tenant shall pay for minor repairs."},
        {"id": "occupants-and-house-rules", "quote": "Overnight visitors require prior notice."}]}).json()
    assert set(result["suggestions"]) == {"early-termination"}
    item = result["suggestions"]["early-termination"]
    assert result["notice"] == "" and item["kind"] == "已收录知乎经验" and "answer" not in item


def test_short_contract_summary_without_experience_uses_only_its_own_quote(monkeypatch):
    quote = "Overnight guests need prior written consent."
    monkeypatch.setattr(experience.zhihu_knowledge, "search", lambda _: ("empty", []))
    def model(_, question, docs):
        source = next(d for d in docs if d["kind"] == "合同原文")
        ref = [{"id": source["id"], "quote": quote}]
        return {"points": [
            {"clause": source["clause"], "text": "必须提前 30 天通知。", "references": ref},
            {"clause": source["clause"], "text": "留宿前先取得书面同意。" * 8, "references": ref},
            {"clause": source["clause"], "text": "访客留宿前要取得书面同意。", "references": ref},
        ]}
    monkeypatch.setattr(experience, "evidence_json", model)
    result = client.post("/api/contract/experience", json={"clauses": [
        {"id": "occupants-and-house-rules", "quote": quote}]}).json()
    assert result["summaries"] == {"occupants-and-house-rules": "访客留宿前要取得书面同意。"}
    assert not result["suggestions"]
