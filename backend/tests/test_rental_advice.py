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


@pytest.mark.parametrize("sources", [["propertyguru"], ["experience"], ["xiaohongshu"],
                                     ["propertyguru", "experience", "xiaohongshu"]])
def test_rental_search_without_results_returns_official_steps(monkeypatch, sources):
    monkeypatch.setenv("ANALYZE_MODE", "rules")
    monkeypatch.delenv("ZHIHU_ACCESS_SECRET", raising=False)
    monkeypatch.setattr("propertyguru.search_index", lambda q: {"status": "empty", "items": []})
    monkeypatch.setattr("xiaohongshu.search_index", lambda q, w: [])
    monkeypatch.setattr("analyze.public_rental_answers", lambda _: [])
    result = TestClient(app).post("/api/chat", json={
        "messages": [{"role": "user", "content": "找ntu附近房源"}], "summarize": True, "sources": sources}).json()
    assert result["summary"]["status"] == "guide" and result["batch_id"]
    points = result["summary"]["points"]
    assert len(points) == 4 and "裕廊西" in points[0]["text"] and "手机号" in result["reply"]
    assert all(p["sources"][0]["kind"] == "官方指南" for p in points)
    kinds = {s["type"] for a in result["alerts"] for s in a["sources"]}
    assert ("experience_reading" in kinds) == ("experience" in sources)
    assert all("NTU" in s["title"] or a["message"] == "新加坡通用租房参考" for a in result["alerts"]
               for s in a["sources"] if s["type"] == "experience_reading")
    assert ("xiaohongshu_search" in kinds) == ("xiaohongshu" in sources)
    assert "xiaohongshu_reading" not in kinds  # The saved Keppel Bay ad has no NTU evidence.


def test_campus_search_distinguishes_general_guides(monkeypatch):
    monkeypatch.setenv("ANALYZE_MODE", "rules")
    monkeypatch.setattr("analyze.search_zhihu", lambda _: {"status": "ok", "items": [{
        "title": "新加坡租房签约指南", "url": POST["url"], "excerpt": "签约前核对租期。"}]})
    monkeypatch.setattr("xiaohongshu.search_index", lambda *_: [{
        "title": "新加坡租房看房经验", "url": "https://www.xiaohongshu.com/explore/" + "a"*24,
        "highlights": ["先看房再决定。"]}])
    result = TestClient(app).post("/api/chat", json={
        "messages": [{"role": "user", "content": "找ntu附近房源"}],
        "sources": ["experience", "xiaohongshu"], "summarize": True}).json()
    sources = [s for a in result["alerts"] for s in a["sources"]]
    assert any(s["type"] == "experience_reading" and "NTU" in s["title"] for s in sources)
    assert any(a["message"] == "新加坡通用租房参考" and a["sources"][0]["url"] == POST["url"] for a in result["alerts"])
    assert not any(s["type"] == "xiaohongshu_guide" for s in sources)


def test_zhihu_web_fallback_uses_verified_answer_urls(monkeypatch):
    monkeypatch.delenv("ZHIHU_ACCESS_SECRET", raising=False)
    monkeypatch.setenv("ANALYZE_MODE", "rules")
    title = "Experiences renting in Singapore"
    passage = "Check which kitchen appliances and utilities are included in the tenancy agreement."
    rows = [{"title": title, "excerpt": passage, "url": url} for url in [
        "https://example.org/en/answer/1", "https://www.zhihu.com/en/answer/123"]]
    monkeypatch.setattr("zhihu_search.search_global", lambda *args: {"status": "ok", "items": rows})
    result = TestClient(app).post("/api/chat", json={"messages": [{"role": "user", "content": "新加坡租房"}],
        "sources": ["experience"], "summarize": True}).json()
    articles = [s for a in result["alerts"] for s in a["sources"] if s["type"] == "experience"]
    assert [article["url"] for article in articles] == ["https://www.zhihu.com/en/answer/123"]
    assert all(s["type"] != "experience_reading" for a in result["alerts"] for s in a["sources"])
