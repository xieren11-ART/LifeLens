from concurrent.futures import ThreadPoolExecutor
from threading import Event

import httpx
import pytest

import listing_cache
import propertyguru as pg
import rental_index as index
from rental_advice import screening_result

QUESTION = "NUS 附近的单间"
PREFS = pg.Preferences.read(QUESTION)
ORIGIN = "https://www.propertyguru.com.sg/listing/for-rent-test-17"
ROW = {"url": ORIGIN, "title": "Test", "text": "Common room near NUS. S$ 1200 /mo."}


@pytest.fixture(autouse=True)
def isolated(monkeypatch, tmp_path):
    monkeypatch.setattr(listing_cache, "DATABASE", tmp_path / "listings.sqlite3")
    monkeypatch.setattr(index, "_retry_after", {})
    clear = index.public_rows.cache_clear
    clear()
    yield
    clear()


def limited(*args):
    raise index.IndexRateLimited()


def test_reads_authenticated_key_only_on_server_and_honours_retry_after(monkeypatch):
    requests = []
    def post(url, headers, **kwargs):
        requests.append((url, headers))
        return httpx.Response(429, headers={"Retry-After": "120"}, request=httpx.Request("POST", url))
    monkeypatch.setattr(httpx, "post", post)
    monkeypatch.setenv("EXA_API_KEY", "test-only")
    assert index.search_index(PREFS.keywords)["status"] == "rate_limited"
    assert index.search_index("another location")["status"] == "rate_limited"
    assert len(requests) == 1 and requests[0][1]["x-api-key"] == "test-only" and "test-only" not in requests[0][0]


def test_live_cache_outage_and_budget_refilter(monkeypatch):
    monkeypatch.setattr(index, "public_rows", lambda *_: [ROW])
    assert index.search_index(PREFS.keywords)["status"] == "ok"
    monkeypatch.setattr(index, "public_rows", limited)
    header, room = pg.search_alerts(QUESTION, PREFS)
    assert room["sources"][0]["url"] == ORIGIN
    assert room["sources"][0]["snapshot_at"] in header["message"] and "限流" in header["message"]
    assert "收录" in screening_result([header, room], [])["notice"]
    assert len(pg.search_alerts("NUS 附近单间 1000新币以内", pg.Preferences.read("NUS 附近单间", 1000))) == 1
    header, = pg.search_alerts("NTU 附近单间", pg.Preferences.read("NTU 附近单间"))
    assert "限流" in header["message"] and header["_index_status"] == "rate_limited"


def test_deepseek_search_keeps_listing_evidence_and_site_scope(monkeypatch):
    monkeypatch.setenv("DEEPSEEK_API_KEY", "test-key")
    calls = []

    def post(url, *, headers, json, timeout):
        calls.append(url)
        assert url == index.DEEPSEEK_SEARCH
        assert headers["Authorization"] == "Bearer test-key"
        assert len(json["query"]) <= 128 and json["query"].endswith("site:propertyguru.com.sg")
        assert json["need_content"]
        return httpx.Response(200, request=httpx.Request("POST", url), json={"results": [
            {"title": "Room", "url": ORIGIN, "snippet": ROW["text"]},
            {"title": "Guide", "url": "https://www.propertyguru.com.sg/guide", "content": "Guide"},
            {"title": "Wrong host", "url": "https://propertyguru.com.sg.invalid/listing/a"},
        ]})

    monkeypatch.setattr(httpx, "post", post)
    query = PREFS.keywords * 4
    result = index.search_index(query)
    assert result == {"status": "ok", "items": [{"title": "Room", "url": ORIGIN, "excerpt": ROW["text"]}]}
    assert pg.listing_candidates(result["items"], PREFS, QUESTION)
    assert index.search_index(query) == result
    assert len(calls) == 1


def test_deepseek_limit_does_not_fall_back_or_throttle_exa(monkeypatch):
    calls = []

    def post(url, **kwargs):
        calls.append(url)
        return httpx.Response(429, request=httpx.Request("POST", url), headers={"Retry-After": "60"})

    monkeypatch.setattr(httpx, "post", post)
    monkeypatch.setenv("DEEPSEEK_API_KEY", "test-key")
    assert index.search_index("NUS")["status"] == "rate_limited"
    assert index.search_index("NTU")["status"] == "rate_limited"
    assert calls == [index.DEEPSEEK_SEARCH]
    monkeypatch.delenv("DEEPSEEK_API_KEY")
    assert index.search_index("NUS")["status"] == "rate_limited"
    assert calls == [index.DEEPSEEK_SEARCH, index.ENDPOINT]


def test_expiry_and_successful_empty_response_do_not_resurrect_old_listings(monkeypatch):
    clock = 100000
    monkeypatch.setattr(listing_cache, "time", lambda: clock)
    listing_cache.save(PREFS.keywords, index.listing_items([ROW]))
    clock += listing_cache.MAX_AGE
    assert listing_cache.recent(PREFS.keywords) is None
    listing_cache.save(PREFS.keywords, index.listing_items([ROW]))
    monkeypatch.setattr(index, "public_rows", lambda *_: [])
    assert index.search_index(PREFS.keywords) == {"status": "empty", "items": []}
    assert listing_cache.recent(PREFS.keywords) is None


@pytest.mark.parametrize("school_first", [True, False])
def test_island_search_includes_matching_campus_listings_in_either_order(monkeypatch, school_first):
    monkeypatch.setenv("DEEPSEEK_API_KEY", "test-key")
    def listing(number, school="", price=1200):
        return {"title": "Common room", "text": f"Room near {school}. S$ {price} /mo.",
                "url": f"https://www.propertyguru.com.sg/listing/for-rent-room-{number}"}
    def raw(query, *args):
        if query.startswith("NUS"):
            return [listing(1, "NUS"), listing(2, "NUS", 3200)]
        if query.startswith("NTU"):
            return [listing(3, "NTU")]
        return [] if query.startswith("INSEAD") else [listing(1, "NUS"), listing(4)]
    monkeypatch.setattr(index, "public_rows", raw)
    def results(place):
        question = f"{place} 单间，月租不超过2500新币"
        _, *alerts = pg.search_alerts(question, pg.Preferences.read(question))
        return [a["sources"][0]["url"].split("-")[-1] for a in alerts]
    places = ["NUS", "新加坡"] if school_first else ["新加坡", "NUS"]
    found = {place: results(place) for place in places}
    assert found["NUS"] == ["1"]
    assert sorted(found["新加坡"]) == ["1", "3", "4"]


def test_partial_area_failure_preserves_live_results_and_complete_snapshot(monkeypatch):
    old = [{"title": "Previous room", "url": ORIGIN, "excerpt": "Room near NUS"}]
    listing_cache.save("island", old)
    def raw(query, *args):
        if query == "NUS":
            return [ROW]
        raise index.IndexRateLimited()
    monkeypatch.setattr(index, "public_rows", raw)
    result = index.search_index("island", "NUS", "NTU")
    assert result == {"status": "ok", "items": index.listing_items([ROW]), "partial": True}
    assert listing_cache.recent("island")["items"] == old


def test_simultaneous_island_and_campus_search_share_one_campus_response(monkeypatch):
    monkeypatch.setenv("DEEPSEEK_API_KEY", "test-key")
    campus_started, island_started, release = Event(), Event(), Event()
    campus_calls = []

    def post(url, *, json, **kwargs):
        if json["query"].startswith("NUS"):
            campus_calls.append(json["query"])
            campus_started.set()
            assert release.wait(5)
        data = {"results": [{"url": ORIGIN, "title": "Test", "snippet": ROW["text"]}]}
        return httpx.Response(200, request=httpx.Request("POST", url), json=data)

    monkeypatch.setattr(httpx, "post", post)
    lookup = index._live_listings
    def observe(query):
        if query == "NUS" and campus_started.is_set():
            island_started.set()
        return lookup(query)
    monkeypatch.setattr(index, "_live_listings", observe)
    with ThreadPoolExecutor(2) as pool:
        campus = pool.submit(index.search_index, "NUS")
        assert campus_started.wait(5)
        island = pool.submit(index.search_index, "Singapore", "NUS")
        try:
            assert island_started.wait(5)
        finally:
            release.set()
        assert campus.result()["items"][0] in island.result()["items"]
    assert len(campus_calls) == 1
