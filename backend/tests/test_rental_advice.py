import pytest
from fastapi.testclient import TestClient

import model_client
import propertyguru
import rental_advice as advice
from main import app

QUESTION = "我在 NUS，预算 1500 新币，有哪些房源值得看，有什么租房经验？"
AD = {"type": "listing", "url": "https://www.propertyguru.com.sg/listing/for-rent-room-1", "title": "校园附近单间"}
POST = {"type": "experience", "url": "https://www.zhihu.com/question/1/answer/2", "title": "看房经验"}
ALERTS = [
    {"quote": QUESTION, "message": "摘要符合已识别条件 · S$1,300/月 · 单间 · NUS", "sources": [AD]},
    {"quote": QUESTION, "message": "", "_passage": "签约前先确认水电是否包含在租金里。", "sources": [POST]},
]


def test_search_home_receives_citations_tied_to_current_search(monkeypatch):
    monkeypatch.setenv("ANALYZE_MODE", "rules")
    monkeypatch.setattr("main.answer_turn", lambda *args, **kwargs: {"alerts": ALERTS, "reply": "原有结果"})
    def summarize(question, documents):
        assert question == QUESTION
        assert [d["id"] for d in documents] == [1, 2]
        assert all("url" not in d for d in documents)
        return {"points": [{"text": "可以先看挂牌 S$1,300 的单间，再问水电是否包含。",
                            "references": [{"id": 1, "quote": "S$1,300/月"}, {"id": 2, "quote": "水电是否包含"}]}]}
    monkeypatch.setattr(advice, "summarize_evidence", summarize)
    client = TestClient(app)
    body = {"messages": [{"role": "user", "content": QUESTION}], "sources": ["experience", "propertyguru"]}
    original = client.post("/api/chat", json=body).json()
    assert original["reply"] == "原有结果" and "summary" not in original
    result = client.post("/api/chat", json={**body, "summarize": True}).json()
    assert result["summary"]["status"] == "generated" and "1,300" in result["reply"]
    assert [s["url"] for s in result["summary"]["points"][0]["sources"]] == [AD["url"], POST["url"]]
    assert result["alerts"] == original["alerts"] and "_passage" not in original["alerts"][1]


@pytest.mark.parametrize("number,quote,text", [
    (25, "单间", "可以先看这个单间。"), (1, "包水电", "这套包水电。"),
    (1, "单间", "月租 900 新币。"), (True, "单间", "可以看单间。"),
])
def test_rejects_unsupported_claim_and_keeps_source_cards(monkeypatch, number, quote, text):
    monkeypatch.setattr(advice, "summarize_evidence", lambda *_: {
        "points": [{"text": text, "references": [{"id": number, "quote": quote}]}]})
    result = advice.answer(QUESTION, ALERTS, ())
    assert result["status"] == "extracts"
    assert all(p["text"] != text for p in result["points"])


def test_title_only_and_native_search_links_are_not_evidence(monkeypatch):
    def unexpected(*_):
        pytest.fail("No model call without source content")
    monkeypatch.setattr(advice, "summarize_evidence", unexpected)
    result = advice.answer(QUESTION, [
        {"message": "提及 NUS", "sources": [{**POST, "type": "xiaohongshu_note"}]},
        {"message": "去原站", "sources": [{**AD, "type": "listing_search"}]},
    ], ())
    assert result["status"] == "insufficient" and not result["points"]


def test_model_timeout_preserves_retrieved_material(monkeypatch):
    def timeout(*_):
        raise model_client.ModelError()
    monkeypatch.setattr(advice, "summarize_evidence", timeout)
    result = advice.answer(QUESTION, ALERTS, ())
    assert result["status"] == "extracts" and len(result["points"]) == 2


def test_mixed_intent_keeps_housing_and_experience():
    assert propertyguru.listing_intent(QUESTION, propertyguru.Preferences.read(QUESTION))
    guide = "NUS 租房有哪些经验？"
    assert not propertyguru.listing_intent(guide, propertyguru.Preferences.read(guide))
