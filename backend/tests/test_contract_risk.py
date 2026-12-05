import json
import pytest
from fastapi.testclient import TestClient

import contract_risk as audit
from main import app
from model_client import ModelError

client = TestClient(app)

@pytest.fixture(autouse=True)
def offline(monkeypatch):
    monkeypatch.setattr(audit, "readings", lambda: [])
    def fail(*args):
        raise ModelError()
    monkeypatch.setattr(audit, "evidence_json", fail)


def entry(refs, **changes):
    return {"kind": "risk", "title": "房东可停门禁", "impact": "你仍在付租也可能进不了房间。",
            "ask": "能否删去房东随时停卡的权利？", "refs": refs, **changes}


def test_reviews_text_outside_old_topics_and_resolves_pages(monkeypatch):
    text = "【PDF 第 1 页】\n房东可以随时禁用门禁卡。\n【PDF 第 2 页】\n\n【PDF 第 3 页】\n停卡期间仍按全额计费。\n【PDF 结束】"
    def answer(_, payload):
        segments = json.loads(payload)["contract"]
        assert [s["text"] for s in segments] == ["房东可以随时禁用门禁卡。", "停卡期间仍按全额计费。"]
        return {"lease": True, "template": False, "items": [entry([1, 2])]}
    monkeypatch.setattr(audit, "from_deepseek", answer)
    result = client.post("/api/contract/review", json={"text": text}).json()
    assert result["unread"] == [2] and result["pages"] == 3
    assert [e["page"] for e in result["findings"][0]["evidence"]] == [1, 3]


@pytest.mark.parametrize("item", [entry([55]), entry([1], impact="付租期间还可能损失3000元。")])
def test_invalid_citation_or_invented_amount_cannot_make_a_report(monkeypatch, item):
    monkeypatch.setattr(audit, "from_deepseek", lambda *_: {"lease": True, "template": False, "items": [item]})
    assert client.post("/api/contract/review", json={"text": "房东可以随时禁用门禁卡。"}).status_code == 503


def test_ordinary_terms_and_non_contract_do_not_become_risks(monkeypatch):
    monkeypatch.setattr(audit, "from_deepseek", lambda *_: {"lease": True, "template": False, "items": [
        entry([1], kind="protection", title="进屋须先取得同意", impact="房东进屋须先取得你的同意。", ask="")]})
    assert client.post("/api/contract/review", json={"text": "房东须经租客同意才可入内。"}).json()["findings"][0]["kind"] == "protection"
    monkeypatch.setattr(audit, "from_deepseek", lambda *_: {"lease": False, "template": False, "items": []})
    assert client.post("/api/contract/review", json={"text": "今天一起吃饭吗？"}).status_code == 422


def test_long_lease_reconciles_late_rider(monkeypatch):
    original = "The landlord may enter without notice."
    rider = "This signed rider replaces clause 1: entry requires the tenant's prior written consent."
    def answer(_, payload):
        data = json.loads(payload)
        assert data["contract"][-1]["text"] == rider
        if "draft" in data:
            return {"lease": True, "template": False, "items": [entry([1, len(data["contract"])], kind="protection",
                    title="入内须事先书面同意", impact="签署的补充协议已限制房东进入房间。", ask="")]}
        return {"lease": True, "template": False, "items": [entry([1])]}
    monkeypatch.setattr(audit, "from_deepseek", answer)
    result = client.post("/api/contract/review", json={"text": original + "\n" + "Inventory list. " * 800 + "\n" + rider}).json()
    assert result["findings"][0]["status"] == "已有保障"


def test_an_unrelated_deposit_forfeiture_cannot_be_added_to_late_interest(monkeypatch):
    monkeypatch.setattr(audit, "from_deepseek", lambda *_: {"lease": True, "template": False, "items": [
        entry([1], title="欠租利息", impact="欠租将计息，还会没收押金。")]})
    assert client.post("/api/contract/review", json={"text": "Late rent accrues interest."}).status_code == 503


def test_clause_numbers_are_distinct_from_amounts_and_periods():
    cited = "08   Replacement of clause 4\nEntry requires consent."
    assert audit.supported_numbers("第8条取代第4条。", cited)
    assert not audit.supported_numbers("每次收费 S$8。", cited)
    assert not audit.supported_numbers("须提前4天。", cited)
    assert not audit.supported_numbers("第15条允许入内。", "15 December 2026")


def test_a_failed_finding_does_not_hide_a_verified_risk(monkeypatch):
    monkeypatch.setattr(audit, "from_deepseek", lambda *_: {"lease": True, "template": False, "items": [
        entry([1]), entry([1], impact="停用期间每天另收 S$80。"), entry([37])]})
    report = client.post("/api/contract/review", json={"text": "租金付清后门禁卡仍可能被停用。"}).json()
    assert report["partial"] is True
    assert [f["title"] for f in report["findings"]] == ["房东可停门禁"]


def test_review_keeps_long_pdf_citations_and_valid_protections(monkeypatch):
    text = "\n".join(f"押金扣款条件见附件段落 {n}。" for n in range(1, 17))
    item = entry(list(range(1, 17)), kind="protection", title="押金扣款条件", impact="押金扣款以附件为依据。", ask=None)
    monkeypatch.setattr(audit, "from_deepseek", lambda *_: {"lease": True, "template": True, "items": [item, {"kind": "bad"}]})
    report = client.post("/api/contract/review", json={"text":text}).json()
    assert report["template"] and report["partial"]
    assert report["findings"][0]["status"] == "已有保障"
    assert len(report["findings"][0]["evidence"]) == 16


def test_ordinary_rent_has_grounded_evidence_without_inventing_a_fee(monkeypatch):
    text = "Rent is SGD 1480 payable on the first day of each month."
    ordinary = entry([1], kind="ordinary", title="付款时间", impact="每月1号支付 SGD 1480。", ask="")
    replies = iter([[], [ordinary]])
    monkeypatch.setattr(audit, "from_deepseek", lambda *_: {"lease":True, "template":False, "items":next(replies)})
    assert client.post("/api/contract/review", json={"text":text}).json()["findings"][0]["status"] == "条款已说明"
    assert not audit.supported_numbers("每月1号另收 S$1。", text)
    assert not audit.supported_numbers("每月15日付款。", text)


def test_blank_fields_span_pdf_lines_and_do_not_match_completed_terms():
    text = "【PDF 第 2 页】\nThe security deposit amount of\n__________\ncommencing on ______ and expiring on ______\n⃝ Applicable ⃝ Not Applicable"
    segments, _, _ = audit.document(text)
    form = audit.template_fields(segments)
    assert form.refs == [1, 2, 3, 4]
    assert all(label in form.impact for label in ("押金金额", "租期日期", "适用选项"))
    separate, _, _ = audit.document("【PDF 第 1 页】\nThe security deposit amount of\n【PDF 第 2 页】\n__________")
    assert audit.template_fields(separate) is None
    signed, _, _ = audit.document("The rent amount is S$1300 per month.")
    assert audit.template_fields(signed) is None


def test_intervening_receipt_is_visible_without_justifying_an_uncited_fee():
    text = "Reimburse actual commission. The landlord must provide a receipt within 8 days. Do not collect twice."
    segments, _, _ = audit.document(text)
    row = entry([1, 3], title="佣金返还", impact="退还实际佣金，不能重复收取。", ask="能否提供计算明细？")
    proposal = audit.Proposal(lease=True, template=False, items=[row])
    findings, _ = audit.ground(proposal, segments, [])
    assert [e["id"] for e in findings[0]["evidence"]] == [1, 2, 3]
    proposal.items[0].impact = "另收8元佣金。"
    with pytest.raises(ModelError):
        audit.ground(proposal, segments, [])


def test_refund_protection_keeps_an_adjacent_deposit_definition():
    text = "押金为 S$1,800。交还钥匙后 10 天内返还余额。仅可扣除有发票证明的损坏。正常磨损不得扣款。"
    item = entry([2, 3, 4], kind="protection", title="押金扣款与退还",
                 impact="有发票的损坏可扣款，正常磨损除外，余额在交还钥匙后10天内退回。", ask="")
    findings, partial = audit.ground(audit.Proposal(lease=True, template=False, items=[item]), audit.document(text)[0], [])
    assert not partial and [e["id"] for e in findings[0]["evidence"]] == [1, 2, 3, 4]
    item.update(refs=[3, 4], impact="押金只能扣除有发票证明的损坏，正常磨损除外。")
    protected, incomplete = audit.ground(audit.Proposal(lease=True, template=False, items=[item]), audit.document(text)[0], [])
    assert not incomplete and [e["id"] for e in protected[0]["evidence"]] == [1, 2, 3, 4]


def test_partial_short_review_retries_without_losing_verified_terms(monkeypatch):
    text = "押金为 S$1,800。10天内返还余额。"
    amount = entry([1], kind="ordinary", title="押金金额", impact="押金为S$1,800。", ask="")
    refund = entry([1, 2], kind="protection", title="返还期限", impact="10天内返还押金余额。", ask="")
    replies = iter([[amount, dict(refund, refs=[99])], [refund]])
    monkeypatch.setattr(audit, "from_deepseek", lambda *_: {"lease":True, "template":False, "items":next(replies)})
    result = client.post("/api/contract/review", json={"text":text}).json()
    assert not result["partial"] and result["findings"][0]["title"] == "返还期限"


def test_short_excerpt_keeps_an_uninterpreted_restriction_verbatim():
    segments, _, _ = audit.document("余额在10天内返还。仅可扣除有发票证明的损坏。正常磨损不得扣款。")
    rows = [{"evidence": [segments[0]]}]
    assert audit.include_uncited_limits(rows, segments)
    assert rows[1]["evidence"] == segments[1:] and "正常磨损不得扣款。" in rows[1]["tip"]
    assert not audit.include_uncited_limits(rows, segments)


def test_replaced_clause_keeps_its_new_conditions_visible_and_excludes_signatures():
    text = "Clause 4 is replaced in full. Entry requires written consent.\nAgreed for the Landlord: Test\n【PDF 第 3 页】\nNext page"
    segments, _, _ = audit.document(text)
    rows = []
    audit.include_replacements(rows, segments)
    assert [e["id"] for e in rows[0]["evidence"]] == [1, 2]
    audit.include_replacements(rows, segments)
    assert len(rows) == 1
