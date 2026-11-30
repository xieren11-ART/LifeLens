import json
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest
from fastapi.testclient import TestClient

import propertyguru as pg
from main import app
from rental_index import read_items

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
    assert [a["sources"][0]["url"] for a in result] == [BASE+"2", BASE+"6", BASE+"1"]
    assert "S$1,200/月" in result[0]["message"]
    assert "待核实：月租" in result[1]["message"]
    assert "与学校的距离" in result[2]["message"]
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
        {"title": "NTU 租房经验", "url": "https://www.zhihu.com/question/123", "excerpt": "NTU"},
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
    assert read_items(stream)[0]["excerpt"] == "Near NTU S$ 990 /mo"
    with pytest.raises(ValueError):
        read_items(httpx.Response(200, request=req, json={"id":1,"result":{"isError":True}}))


def test_rental_range_and_negated_room_preference():
    prefs = pg.Preferences.read("金文泰，月租 800 至 1,200 新币，不要合租")
    assert (prefs.minimum, prefs.budget, prefs.room) == (800, 1200, "整套")
    assert parse_qs(urlsplit(prefs.native_link()).query)["minPrice"] == ["800"]
    rows = [item(1, "Clementi whole unit, S$ 700 /mo"), item(2, "Clementi entire flat, S$ 1,150 /mo")]
    alerts = pg.listing_candidates(rows, prefs, "金文泰")
    assert [a["sources"][0]["url"] for a in alerts] == [BASE + "2"]
