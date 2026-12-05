import pytest
from fastapi.testclient import TestClient

import candidate_review as review
import listing_followup
import main
import model_client
import rental_advice
from model_client import ModelError
from propertyguru import Preferences


@pytest.fixture(autouse=True)
def isolate_cached_sources(monkeypatch):
    monkeypatch.setattr(review, "_rows", review.OrderedDict())


def alert(number, kind="listing"):
    return {"quote": "NUS", "message": "索引候选", "_passage": "NUS单间出租。月租1400新币。",
            "sources": [{"type": kind, "title": f"资料 {number}", "url": f"https://example.org/{number}"}]}


def test_all_45_sources_go_through_search_summary_and_followup(monkeypatch):
    alerts = [alert(i) for i in range(1, 46)]
    alerts[0]["_passage"] = "NUS单间出租。月租1450新币。每月另收管理费80新币。"
    alerts[43] = alert(44, "experience")
    alerts[43]["_passage"] = "租房攻略。看房时问清水电。"
    alerts[44] = alert(45, "xiaohongshu_note")
    alerts[44]["_passage"] = "NUS单间出租兼看房经验。月租1250新币。签约前确认水电。"
    groups = []

    def extract(_, task, docs):
        groups.append([d["id"] for d in docs])
        assert all(set(d) == {"id", "kind", "title", "passage"} for d in docs)
        rows = []
        for doc in reversed(docs):
            terms = doc["passage"].split("。")
            row = {"id": doc["id"], "category_quote": terms[0], "category": "listing", "rent": terms[1]}
            if doc["id"] == 1:
                row["fees"] = terms[2]
            elif doc["id"] == 44:
                row.update(category="guide", rent="", tip=terms[1])
            elif doc["id"] == 45:
                row.update(category="mixed", tip=terms[2])
            rows.append(row)
        return {"rows": rows}

    def summarize(_, docs):
        assert len(docs) == 44
        assert "资料 1" not in [d["title"] for d in docs]
        last = next(d for d in docs if d["title"] == "资料 45")
        assert "招租兼攻略" in last["kind"]
        return {"points": [{"text": "这间月租1250新币。", "references": [
            {"id": last["id"], "quote": "月租1250新币"}]}]}

    monkeypatch.setenv("ANALYZE_MODE", "rules")
    monkeypatch.setattr(main, "answer_turn", lambda *args, **kw: {"alerts": alerts, "reply": ""})
    monkeypatch.setattr(review, "evidence_json", extract)
    monkeypatch.setattr(rental_advice, "summarize_evidence", summarize)
    client = TestClient(main.app)
    response = client.post("/api/chat", json={"messages": [{"role": "user", "content": "找NUS附近的房源"}],
                                               "summarize": True, "budget_sgd": 1500})
    assert response.status_code == 200
    result = response.json()
    assert result["review_counts"] == {"total": 45, "reviewed": 45}
    assert sorted(n for group in groups for n in group) == list(range(1, 46))
    assert sorted(map(len, groups)) == [3] + [6] * 7
    assert [a["sources"][0]["title"] for a in result["alerts"]] == [f"资料 {i}" for i in range(1, 46)]
    assert result["alerts"][0]["reading"]["known_monthly_sgd"] == 1530
    assert result["alerts"][0]["reading"]["monthly_rent_sgd"] == 1450
    assert result["alerts"][0]["reading"]["over_budget"]
    assert result["summary"]["points"][0]["sources"][0]["url"].endswith("/45")
    assert result["summary"]["status"] == "generated"
    assert all("_passage" not in a for a in result["alerts"])
    batch = listing_followup.recall(result["batch_id"])
    assert [d["title"] for d in batch.documents] == [f"资料 {i}" for i in [*range(2, 44), 45]]
    followup = client.post("/api/chat/follow-up", json={"batch_id": result["batch_id"], "question": "哪些包水电？"})
    assert followup.status_code == 200
    assert followup.json()["points"][-1]["sources"][-1]["url"].endswith("/45")


def test_failed_batch_missing_duplicate_foreign_ids_and_quotes(monkeypatch):
    alerts = [alert(i, "xiaohongshu_note") for i in range(1, 14)]
    alerts[7]["_passage"] = "另一条的专属原句。"
    def extract(_, task, docs):
        if docs[0]["id"] == 1:
            raise ModelError()
        rows = [{"id": d["id"], "category": "listing", "category_quote": "NUS单间出租"} for d in docs]
        if docs[0]["id"] == 7:
            return {"rows": [rows[0], rows[0], {**rows[1], "rent": "月租1400新币"},
                             {**rows[2], "location": "另一条的专属原句"}, {**rows[3], "id": 13}]}
        return {"rows": rows}

    monkeypatch.setattr(review, "evidence_json", extract)
    reviewed, counts = review.review_candidates(alerts, "", None)
    assert counts == {"total": 13, "reviewed": 2}
    assert [i for i, a in enumerate(reviewed, 1) if a.get("reading")] == [9, 13]
    assert "location" not in reviewed[8]["reading"]["facts"]
    assert len(reviewed) == 13


@pytest.mark.parametrize("fee, expected", [
    ("每月另收管理费80新币", 1530.50),
    ("每月另收水电最多80新币", 1450.50),
    ("每月管理费80新币已包含", 1450.50),
    ("每月另收清洁费80新币或120新币", 1450.50),
    ("一次性管理费80新币", 1450.50),
])
def test_monthly_cost_uses_verbatim_terms_and_decimal_currency(fee, expected):
    doc = {"kind": "listing", "title": "房源", "passage": f"Rent SGD 1,450.50/month. {fee}。不可以炒菜。私信约看房。"}
    row = {"rent": "1,450.50/month", "fees": fee, "cooking": "可以炒菜", "author": "私信约看房"}
    reading = review.read_row(row, doc, Preferences.read("", 1500), "我需要炒菜")
    assert reading["facts"]["rent"] == "Rent SGD 1,450.50/month"
    assert reading["monthly_rent_sgd"] == 1450.50
    assert reading["known_monthly_sgd"] == expected
    assert reading.get("over_budget", False) == (expected > 1500)
    assert reading["facts"]["cooking"] == "不可以炒菜"
    assert "原文明确限制炒菜" in reading["assessment"]
    assert "author" not in reading["facts"]


def test_listing_card_details_require_original_evidence():
    doc = {"kind": "listing", "title": "示例房源", "passage": "普通房。仅限一人入住。十二月可入住。步行到地铁约十分钟。"}
    fields = {"room_type": "普通房", "tenant_terms": "仅限一人入住", "availability": "十二月可入住",
              "commute": "步行到地铁约十分钟", "location": "未经证实的门牌"}
    reading = review.read_row(fields, doc, Preferences.read("", None), "")
    assert reading["facts"] == {k: v for k, v in fields.items() if k != "location"}


def test_missing_classification_evidence_cannot_promote_note_to_listing():
    doc = {"kind": "xiaohongshu_note", "title": "租房分享", "passage": "我是中介。仅可小煮。"}
    row = {"category": "listing", "category_quote": "单间出租", "author": "我是中介", "cooking": "小煮"}
    reading = review.read_row(row, doc, Preferences.read("", 1500), "能炒菜吗")
    assert reading["category"] == "unknown"
    assert reading["facts"] == {"cooking": "仅可小煮", "author": "我是中介"}
    assert "known_monthly_sgd" not in reading


@pytest.mark.parametrize("passage, expected", [
    ("## S$ 1,300 /mo Common Room 6 tenants max 90 sqft", 1300),
    ("## S$ 1,300 /mo Common Room 6 tenants max 90 sqft 720 m (9 mins) from the station Available from December", 1300),
    ("## From S$ 1,300 /mo Common Room 6 tenants max 90 sqft 720 m (9 mins) from the station Available from December", None),
])
def test_flattened_listing_keeps_rent_separate_from_amenities(passage, expected):
    doc = {"kind": "listing", "title": "Campus room", "passage": passage}
    reading = review.read_row({"rent": "S$ 1,300 /mo"}, doc, Preferences.read("", 1500), "")
    assert reading["facts"]["rent"] in passage
    assert reading.get("known_monthly_sgd") == expected
    assert reading.get("monthly_rent_sgd") == expected


def test_rate_limit_then_resume_with_new_budget(monkeypatch):
    calls = []
    def extract(_, task, docs):
        calls.append([d["id"] for d in docs])
        if len(calls) == 2:
            raise model_client.ModelRateLimited("60")
        return {"rows": [{"id": d["id"], "category": "listing", "rent": "月租1400新币"} for d in docs]}

    monkeypatch.setattr(review, "evidence_json", extract)
    alerts = [alert(i) for i in range(1, 15)]
    reviewed, counts = review.review_candidates(alerts, "", 1500)
    assert counts == {"total": 14, "reviewed": 6, "rate_limited": 8}
    assert all(not r["reading"].get("over_budget") for r in reviewed[:6])
    assert rental_advice.answer("", reviewed, (), rate_limited=True)["status"] == "extracts"
    reviewed, counts = review.review_candidates(alerts, "", 1300)
    assert counts == {"total": 14, "reviewed": 14}
    assert calls[2:] == [list(range(7, 13)), [13, 14]]
    assert all(a["reading"]["over_budget"] for a in reviewed)


@pytest.mark.parametrize("delay, expected_calls", [("1", 2), ("60", 1)])
def test_evidence_retry_respects_provider_cooldown(monkeypatch, delay, expected_calls):
    calls, waits = [], []
    def chat(*args, **kwargs):
        calls.append(True)
        if len(calls) == 1:
            raise model_client.ModelRateLimited(delay)
        return '{"rows":[]}'
    monkeypatch.setenv("ZHIHU_ACCESS_SECRET", "example")
    monkeypatch.setattr(model_client, "_chat", chat)
    monkeypatch.setattr(model_client.time, "sleep", waits.append)
    if expected_calls == 1:
        with pytest.raises(model_client.ModelRateLimited):
            model_client.evidence_json("", "", [])
        assert waits == []
    else:
        assert model_client.evidence_json("", "", []) == {"rows": []}
        assert waits == [1]
    assert len(calls) == expected_calls


def test_propertyguru_budget_and_xiaohongshu_review_share_one_batch(monkeypatch):
    search = {**alert(1, "listing_search"), "_criteria": "NUS · S$1500以内", "_index_status": "ok"}
    pg = {**alert(2), "_passage": "NUS单间出租。月租1450新币。每月另收管理费80新币。"}
    xhs = alert(3, "xiaohongshu_listing")
    guide = {**alert(4, "xiaohongshu_guide"), "_passage": "看房攻略。签约前确认水电。"}
    xhs["sources"].append(guide["sources"][0])
    alerts = [search, pg, xhs, guide]

    def extract(_, task, docs):
        assert [d["id"] for d in docs] == [2, 3, 4]
        return {"rows": [
            {"id": 2, "category": "listing", "rent": "月租1450新币", "fees": "每月另收管理费80新币"},
            {"id": 3, "category": "mixed", "category_quote": "无依据", "rent": "月租1400新币"},
            {"id": 4, "category": "guide", "category_quote": "看房攻略", "tip": "签约前确认水电"},
        ]}

    def summarize(_, docs):
        assert [d["title"] for d in docs] == ["资料 3", "资料 4"]
        return {"points": [{"text": "月租1400新币", "references": [{"id": 1, "quote": "月租1400新币"}]}]}

    monkeypatch.setattr(review, "evidence_json", extract)
    monkeypatch.setattr(rental_advice, "summarize_evidence", summarize)
    reviewed, counts = review.review_candidates(alerts, "找NUS房源", 1500)
    assert counts == {"total": 3, "reviewed": 3}
    assert reviewed[1]["reading"]["over_budget"]
    assert reviewed[2]["reading"]["category"] == "listing"
    advice = rental_advice.answer("找NUS房源", reviewed, ())
    assert advice["status"] == "generated"
    assert "PropertyGuru" in advice["notice"]
    assert advice["points"][0]["sources"][0]["url"] == xhs["sources"][0]["url"]
    batch = listing_followup.recall(listing_followup.remember("找NUS房源", [*reviewed, reviewed[2]]))
    assert [doc["url"] for doc in batch.documents] == [xhs["sources"][0]["url"]]


def test_translations_keep_original_and_cannot_overwrite_source_facts():
    doc = {"kind": "listing", "title": "Studio for Rent",
           "passage": "Studio, 300 sqft. No cooking. Wifi & Utilities. Available immediately."}
    row = {"category": "listing", "room_type": "Studio, 300 sqft", "utilities": "Wifi & Utilities",
           "cooking": "No cooking", "availability": "Available immediately",
           "translations": {"title": "开间出租", "room_type": "开间，500 平方英尺",
                            "cooking": "可以做饭", "utilities": "包含水电和无线网络", "availability": "可立即入住"}}
    result = review.read_row(row, doc, Preferences.read("单间"), "单间")
    assert result["facts"]["room_type"] == "Studio, 300 sqft"
    assert result["translations"] == {"title": "开间出租", "availability": "可立即入住"}
