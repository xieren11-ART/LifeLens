import json
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest
from fastapi.testclient import TestClient

import propertyguru as pg
from main import app
from rental_index import listing_items, result_rows

QUERY = "帮我找 NTU 附近、月租不超过 1,200 新币的单间"
BASE = "https://www.propertyguru.com.sg/listing/hdb-for-rent-example-"
PREFS = pg.Preferences.read(QUERY)


def item(n, excerpt, suffix=""):
    return {"title": f"Rental {n}", "url": BASE + str(n) + suffix, "excerpt": excerpt}


def test_filters_links_and_ranks_using_ad_evidence():
    rows = [item(1, "Common room for students at NTU"),
            item(2, "Near Nanyang Technological University. Common room, S$ 1,200 /mo", "?ref=a"),
            item(2, "Near NTU. Single room, S$ 1,200 /mo", "?ref=b"),
            item(3, "Common room near NTU, S$ 1,201 /mo"),
            item(4, "Near NTU. Entire apartment, S$ 1,000 /mo"),
            item(5, "Near NTU. Single room. Listing is no longer available"),
            item(6, "Near NTU. Common room. Deposit S$ 300. S$ 12 psf.")]
    result = pg.listing_candidates(rows, PREFS, QUERY)
    assert [a["sources"][0]["url"] for a in result] == [BASE+"2"]
    assert "S$1,200/月" in result[0]["message"]
    no_cap = pg.Preferences.read("在 NTU 附近找单间")
    assert BASE+"1" not in [a["sources"][0]["url"] for a in pg.listing_candidates(rows, no_cap, QUERY)]
    assert parse_qs(urlsplit(PREFS.native_link()).query) == {"maxPrice": ["1200"], "freetext": ["NTU"]}


def test_returns_every_filtered_listing_and_reports_both_counts(monkeypatch):
    query = "找一下新加坡国立大学附近房源"
    rows = [item(n, "Common room near NUS") for n in range(23)]
    rows.extend([item(3, "Common room near NUS", "?ref=duplicate"),
                 item(24, "Listing is no longer available")])
    monkeypatch.setattr(pg, "search_index", lambda _: {"status": "ok", "items": rows})
    header, *listings = pg.search_alerts(query, pg.Preferences.read(query))
    assert len(listings) == 23
    assert "返回 25 条结果" in header["message"]
    assert "23 条候选挂牌" in header["message"]


@pytest.mark.parametrize("url", [
    "https://www.propertyguru.com.sg/property-for-rent/room-rental",
    BASE.replace("for-rent", "for-sale") + "1", BASE.replace(".sg", ".sg.example.org") + "1",
    BASE.replace("//www.", "//user@www.") + "1", BASE.replace("https:", "http:") + "1",
])
def test_only_singapore_rental_detail_links(url):
    assert pg.detail_url(url) is None


def test_cross_platform_results_and_independent_source_selection(monkeypatch):
    calls = []
    def index(query):
        calls.append(query)
        return {"status": "ok", "items": [item(2, "Common room near NTU. S$ 990 /mo")]}
    monkeypatch.setattr(pg, "search_index", index)
    monkeypatch.setattr("analyze.answer_gap", lambda *args: {"status": "empty"})
    monkeypatch.setattr("analyze.search_zhihu", lambda query: {"status": "ok", "items": [
        {"title": "NTU 租房经验", "url": "https://www.zhihu.com/question/123", "excerpt": "NTU 单间月租和费用"},
        {"title": "留学学费大全", "url": "https://www.zhihu.com/question/999", "excerpt": "NTU"}]})
    client = TestClient(app)
    for sources, expected in [(["propertyguru", "experience"], {"listing_search", "listing", "experience"}),
                              (["experience"], {"experience"}), (["propertyguru"], {"listing_search", "listing"})]:
        reply = client.post("/api/chat", json={"messages": [{"role":"user","content":QUERY}], "sources":sources})
        assert reply.status_code == 200
        if "propertyguru" in sources:
            assert "学费大全" not in reply.text
        assert {s["type"] for a in reply.json()["alerts"] for s in a["sources"]} == expected
    assert len(calls) == 2


def test_index_protocol():
    data = {"results": [{"title":"Room","url":BASE+"2","highlights":["Near NTU", "S$ 990 /mo"]}]}
    rpc = {"id":1,"result":{"content":[{"type":"text","text":json.dumps(data)}]}}
    req = httpx.Request("POST", "https://example.org")
    stream = httpx.Response(200, request=req, text="event: message\ndata: "+json.dumps(rpc)+"\n\n",
                            headers={"content-type":"text/event-stream"})
    assert listing_items(result_rows(stream))[0]["excerpt"] == "Near NTU S$ 990 /mo"
    with pytest.raises(ValueError):
        result_rows(httpx.Response(200, request=req, json={"id":1,"result":{"isError":True}}))


def test_listing_evidence_survives_long_ad_and_excludes_other_listings():
    text = "S$ 990 /mo. " + "Near NTU. " * 150 + "Only light cooking.\n## Similar properties\nAll cooking allowed."
    rows = listing_items([{"url": BASE + "88", "title": "Room", "text": text}])
    listing, = pg.listing_candidates(rows, PREFS, QUERY)
    assert "Only light cooking." in listing["_passage"]
    assert "All cooking" not in listing["_passage"]


def test_natural_language_search_reaches_both_selected_sources(monkeypatch):
    from xiaohongshu import TOPICS, matches

    question = "帮我找ntu附近的房子，适合长时间居住"
    note_queries = []

    def search_notes(query, window):
        note_queries.append(query)
        return []

    monkeypatch.setenv("ANALYZE_MODE", "rules")
    monkeypatch.delenv("ZHIHU_ACCESS_SECRET", raising=False)
    monkeypatch.setattr("xiaohongshu.search_index", search_notes)
    monkeypatch.setattr(pg, "search_index", lambda _: {
        "status": "ok", "items": [item(1, "Common room near NTU, S$ 990 /mo")]})
    response = TestClient(app).post("/api/chat", json={
        "messages": [{"role": "user", "content": question}],
        "sources": ["xiaohongshu", "propertyguru"], "summarize": True})
    assert response.status_code == 200
    result = response.json()
    assert "NTU" in note_queries[0] and all("避坑" in q for q in note_queries[1:3])
    assert len(note_queries) == 4 and "ntu" in note_queries[-1].lower() and "本地生活" in note_queries[-1]
    kinds = {s["type"] for a in result["alerts"] for s in a["sources"]}
    assert kinds - {"xiaohongshu_life", "xiaohongshu_life_search"} == {
        "listing", "listing_search", "xiaohongshu_search", "rental_guide", "xiaohongshu_profile_life"}
    assert result["summary"]["points"] and result["batch_id"]
    unrelated = "帮我找 NTU 附近的公交站"
    assert not pg.listing_intent(unrelated, pg.Preferences.read(unrelated))
    assert "租房" not in matches(unrelated, TOPICS)


def test_rental_range_and_negated_room_preference():
    prefs = pg.Preferences.read("金文泰，月租 800 至 1,200 新币，不要合租")
    assert (prefs.minimum, prefs.budget, prefs.room) == (800, 1200, "整套")
    assert parse_qs(urlsplit(prefs.native_link()).query)["minPrice"] == ["800"]
    rows = [item(1, "Clementi whole unit, S$ 700 /mo"), item(2, "Clementi entire flat, S$ 1,150 /mo")]
    alerts = pg.listing_candidates(rows, prefs, "金文泰")
    assert [a["sources"][0]["url"] for a in alerts] == [BASE + "2"]


@pytest.mark.parametrize("text", [
    "新加坡租房，1000新币左右", "找房，S$1,000 左右", "租房大约１０００新元", "新加坡租房，1000 SGD以内",
    "在新加坡找房，1000新币/月", "新加坡租房，1000左右的单间",
    "帮我找个1000新币左右的房子", "想租1000新币左右一个月的单间",
])
def test_conversational_rent_amount(text):
    assert pg.Preferences.read(text).budget == 1000
    assert pg.Preferences.read(text, budget=850).budget == 850


def test_deposit_is_not_monthly_budget():
    assert pg.Preferences.read("找NTU附近的房子，押金1000新币左右").budget is None
    assert pg.Preferences.read("预算1000新币，订金300新币左右").budget == 1000


def test_budget_applies_to_results_summary_and_follow_up(monkeypatch):
    from listing_followup import recall
    query = "新加坡租房，1000新币左右"
    rows = [item(1, "S$ 3,800 /mo"), item(2, "Deposit S$ 300"),
            item(3, "S$ 650 /mo"), item(4, "S$ 1,000 /mo"),
            item(5, "S$ 900 /mo and S$ 3,000 /mo"), item(6, "S$ 1,001 /mo")]
    def index(keywords):
        assert "1000 per month" in keywords
        return {"status": "ok", "items": rows}
    monkeypatch.setattr(pg, "search_index", index)
    monkeypatch.setenv("ANALYZE_MODE", "rules")
    monkeypatch.setattr("rental_advice.summarize_evidence", lambda *_: {"points": []})
    def search():
        res = TestClient(app).post("/api/chat", json={"messages": [{"role": "user", "content": query}],
                                                        "sources": ["propertyguru"], "summarize": True})
        assert res.status_code == 200
        return res.json()
    result = search()
    listings = [a for a in result["alerts"] if a["sources"][0]["type"] == "listing"]
    assert [a["sources"][0]["url"] for a in listings] == [BASE+"4", BASE+"3"]
    header = next(a for a in result["alerts"] if a["sources"][0]["type"] == "listing_search")
    assert parse_qs(urlsplit(header["sources"][0]["url"]).query)["maxPrice"] == ["1000"]
    assert result["summary"]["points"][0]["sources"][0]["url"] == BASE+"4"
    assert {d["url"] for d in recall(result["batch_id"]).documents} == {BASE+"3", BASE+"4"}
    rows[:] = [item(1, "S$ 3,800 /mo")]
    result = search()
    assert not recall(result["batch_id"]).documents
    assert all(s["type"] != "listing" for a in result["alerts"] for s in a["sources"])

@pytest.mark.parametrize(("text", "low", "high"), [
    ("ntu附近房源，2500新币以上", 2500, None), ("月租 S$2,500 及以上", 2500, None),
    ("预算不低于2500新元", 2500, None), ("月租至少2500，最多3200", 2500, 3200),
    ("月租2500新币以下", None, 2500), ("月租超过2500", 2500.01, None),
    ("SGD 2,500–3,000 per month", 2500, 3000), ("房租低于1000", None, 999.99),
    ("押金至少2500新币", None, None), ("通勤最多30分钟", None, None),
])
def test_rent_comparisons(text, low, high):
    prefs = pg.Preferences.read(text)
    assert (prefs.minimum, prefs.budget) == (low, high)


def test_floor_and_location_apply_to_summary_links_and_followup(monkeypatch):
    from listing_followup import recall
    query = "ntu附近房源，2500新币以上"
    rows = [item(1, "Near NTU. S$ 900 /mo"), item(2, "Near NTU. S$ 2,500 /mo"),
            item(3, "Near NTU. S$ 2,950 /mo"), item(4, "Near NTU. Deposit S$ 3000"),
            item(5, "Near INSEAD. S$ 3,000 /mo"), item(6, "Not near NTU. S$ 4,000 /mo")]
    def index(keywords):
        assert "at least SGD 2500 per month" in keywords
        return {"status": "ok", "items": rows}
    monkeypatch.setattr(pg, "search_index", index)
    monkeypatch.setattr("analyze.rental_experience", lambda *a, **kw: [{
        "quote": query, "message": "新加坡通用租房参考", "_passage": "新加坡看房经验",
        "sources": [{"type": "experience", "title": "通用租房攻略", "url": "https://www.zhihu.com/question/1"}]}])
    monkeypatch.setattr("xiaohongshu.search_index", lambda *a: [])
    monkeypatch.setenv("ANALYZE_MODE", "rules")
    client = TestClient(app)
    def search():
        result = client.post("/api/chat", json={"messages": [{"role": "user", "content": query}],
            "summarize": True, "sources": ["propertyguru", "experience", "xiaohongshu"]})
        assert result.status_code == 200
        return result.json()
    result = search()
    valid = [BASE+"2", BASE+"3"]
    assert [a["sources"][0]["url"] for a in result["alerts"] if a["sources"][0]["type"] == "listing"] == valid
    assert [p["sources"][0]["url"] for p in result["summary"]["points"]] == valid
    assert [d["url"] for d in recall(result["batch_id"]).documents] == valid
    assert "2 条" in result["summary"]["notice"] and "2,500" in result["reply"]
    assert any(a["sources"][0]["type"] == "experience" for a in result["alerts"] if a["sources"])
    link = next(a["sources"][0]["url"] for a in result["alerts"] if a["sources"] and a["sources"][0]["type"] == "listing_search")
    assert parse_qs(urlsplit(link).query) == {"freetext": ["NTU"], "minPrice": ["2500"]}
    rows[:] = [item(1, "Near NTU. S$ 900 /mo")]
    empty = search()
    assert not recall(empty["batch_id"]).documents
    assert "未找到" in empty["summary"]["notice"] and "月租下限 S$2,500" in empty["reply"]
    assert empty["summary"]["status"] == "guide"


def test_single_room_search_without_model():
    query = "找新加坡最便宜的单人间"
    prefs = pg.Preferences.read(query)
    assert prefs.room == "单间" and pg.listing_intent(query, prefs)
    assert pg.Preferences.read("不要单人间，想要整套").room == "整套"
