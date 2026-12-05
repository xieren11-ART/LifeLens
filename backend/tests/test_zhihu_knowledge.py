import httpx
import pytest
from fastapi.testclient import TestClient

import listing_followup
from main import app
import rental_advice
import zhihu_knowledge as kb


def document(title="新加坡租房看房指南", text="看房时核对租约中押金的退还条件。", url=None):
    return {"DocName": title, "Content": [text], "OriginUrl": url, "RecallContentID": "1"}


def configured(monkeypatch, body, http=200):
    calls = []
    monkeypatch.setenv("ZHIHU_ACCESS_SECRET", "test-token")
    monkeypatch.delenv("ZHIHU_KNOWLEDGE_BASE_IDS", raising=False)
    def post(url, *, json, headers, timeout):
        assert url == kb.URL and headers["Authorization"] == "Bearer test-token"
        assert headers["X-Request-Timestamp"].isdigit()
        calls.append(json)
        return httpx.Response(http, json=body)
    monkeypatch.setattr(kb.httpx, "post", post)
    return calls


def test_scopes_citations_and_deduplication(monkeypatch):
    doc = document(url="https://example.org/guide")
    unrelated = document("国内房价分析", "房贷利率变化。")
    calls = configured(monkeypatch, {"Code": 0, "Data": {"Items": [unrelated, doc, doc]}})
    status, docs = kb.search("看房时要核对押金吗？")
    assert status == "ok" and len(docs) == 1 and docs[0]["url"] == doc["OriginUrl"]
    assert calls[0]["RecallScopes"] == ["public"] and "KnowledgeBaseIDs" not in calls[0]
    monkeypatch.setenv("ZHIHU_KNOWLEDGE_BASE_IDS", " team-a, team-b ")
    kb.search("租约怎么签")
    assert calls[1]["KnowledgeBaseIDs"] == ["team-a", "team-b"] and "RecallScopes" not in calls[1]


@pytest.mark.parametrize(("body", "http", "status"), [
    ({"Code": 20001}, 200, "denied"), ({"Code": 30001}, 200, "limited"), ({}, 429, "limited"),
    ({"Code": 0, "Data": {"Items": []}}, 200, "empty"), ({}, 503, "failed"),
    ({"Code": 0, "Data": {"Items": [document("买房与房价", "如何选择住房贷款？")]}}, 200, "unrelated"),
])
def test_upstream_states(monkeypatch, body, http, status):
    configured(monkeypatch, body, http)
    assert kb.search("新加坡租房") == (status, [])


def test_missing_secret_and_transient_failure(monkeypatch):
    monkeypatch.delenv("ZHIHU_ACCESS_SECRET", raising=False)
    def timeout(*args, **kwargs):
        raise httpx.ReadTimeout("timeout")
    monkeypatch.setattr(kb.httpx, "post", timeout)
    assert kb.search("租房") == ("unconfigured", [])
    monkeypatch.setenv("ZHIHU_ACCESS_SECRET", "test-token")
    assert kb.search("租房") == ("failed", [])


def test_search_and_guide_followup_through_app(monkeypatch):
    calls = configured(monkeypatch, {"Code": 0, "Data": {"Items": [document(url="javascript:alert(1)")]}})
    monkeypatch.setattr("zhihu_search.search_zhihu", lambda _: {"items": []})
    monkeypatch.setattr("zhihu_search.public_rental_answers", lambda _: [])
    monkeypatch.setattr("main.answer_turn", lambda *a, **kw: {"alerts": [], "reply": ""})
    monkeypatch.setattr(rental_advice, "summarize_evidence", lambda *args: {"points": []})
    client = TestClient(app)
    payload = {"messages": [{"role": "user", "content": "新加坡租房押金要注意什么？"}], "summarize": True}
    assert client.post("/api/chat", json={**payload, "sources": ["propertyguru"]}).status_code == 200
    assert not calls
    result = client.post("/api/chat", json={**payload, "sources": ["experience", kb.SOURCE]}).json()
    token = result["batch_id"]
    assert len(calls) == 1 and not listing_followup.recall(token).documents
    assert result["alerts"][-1]["sources"][0] == {"type": kb.SOURCE, "title": "新加坡租房看房指南", "url": ""}
    assert result["alerts"][-1]["highlights"] == [{"text": result["alerts"][-1]["message"], "focus": "押金"}]
    assert result["summary"]["points"][0]["sources"][0]["kind"] == "知乎知识库"
    reply = client.post("/api/chat/follow-up", json={"batch_id": token, "question": "签租约前要注意什么？"}).json()
    assert len(calls) == 2 and "签租约" in calls[-1]["Query"]
    assert "押金" in reply["points"][0]["text"]
    for question in ("这套房的押金多少？", "有空调吗？"):
        compare = client.post("/api/chat/follow-up", json={"batch_id": token, "question": question}).json()
        assert len(calls) == 2 and compare["status"] == "insufficient"


def test_campus_in_knowledge_title_cannot_be_overridden_by_snippet(monkeypatch):
    configured(monkeypatch, {"Code": 0, "Data": {"Items": [
        document("NUS 租房通勤", "新加坡租房通勤，文末也提到 NTU。"),
        document("NTU 租房通勤", "新加坡租房通勤可以先查公交。")]}})
    status, docs = kb.search("去南洋理工大学租房，通勤怎么选")
    assert status == "ok" and [d["title"] for d in docs] == ["NTU 租房通勤"]


def test_highlights_follow_question_and_keep_context():
    commute = "从宿舍坐校车到教室约二十分钟。"
    deposit = "押金可以退还。 但须先结清水电费。"
    passage = "读博时我常去游泳。" + commute + deposit
    assert kb.key_sentences(passage, kb.GuideTopic("NUS 租房通勤")) == [{"text": commute, "focus": "校车"}]
    assert kb.key_sentences(passage, kb.GuideTopic("退还押金")) == [{"text": deposit, "focus": "押金"}]
    assert kb.key_sentences("多年后我又想起当时的校园。", kb.GuideTopic("NUS 租房")) == []


def test_highlights_limit_long_articles_and_preserve_source_order():
    passage = "从宿舍到教室可以步行。周末通勤需要换公交。我的宿舍就在地铁站旁。"
    points = kb.key_sentences(passage, kb.GuideTopic("宿舍通勤"))
    assert len(points) == 2
    assert [p["text"] for p in points] == ["从宿舍到教室可以步行。", "我的宿舍就在地铁站旁。"]
    assert kb.key_sentences("宿舍" * 100, kb.GuideTopic("宿舍")) == []
