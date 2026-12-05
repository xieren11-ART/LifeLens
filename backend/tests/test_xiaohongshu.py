from urllib.parse import parse_qs, urlsplit

import httpx
import pytest
from fastapi.testclient import TestClient

import xiaohongshu as xhs
import xhs_note_links as links
from main import app


def row(n, title, text="", path="explore", query=""):
    return {"title": title, "url": f"https://www.xiaohongshu.com/{path}/{n:024x}{query}",
            "highlights": [text]}


Q = "新加坡国立大学附近房源"
ROWS = [
    row(1, "新加坡租房避坑 - 小红书"),
    row(2, "NUS 附近普通房出租", query="?xsec_token=public-example&utm_source=example"),
    row(2, "NUS 附近普通房出租", path="discovery/item"),
    row(3, "新加坡美食"),
    row(4, "香港租房"),
    row(5, "NTU 租房攻略"),
    row(6, "新加坡 NUS 租房", path="user/profile"),
    row(7, "美国大学租房生活"),
]


def test_rank_and_deduplicate_relevant_note_pages(monkeypatch):
    queries = []
    def search(query, _window):
        queries.append(query)
        return ROWS
    monkeypatch.setattr(xhs, "search_index", search)
    header, campus = xhs.note_alerts(Q)
    assert len(queries) == 1 and "NUS" in queries[0]
    assert "1 篇" in header["message"]
    assert parse_qs(urlsplit(header["sources"][0]["url"]).query)["keyword"] == queries
    assert campus["sources"][0]["type"] == "xiaohongshu_listing"
    assert "靠近 NUS" in campus["message"]
    assert campus["sources"][0]["url"].endswith("?xsec_token=public-example")


@pytest.mark.parametrize("url", [
    "https://www.xiaohongshu.com/search_result?keyword=NUS",
    "https://www.xiaohongshu.com/user/profile/" + "a"*24,
    "https://www.xiaohongshu.com.example.org/explore/" + "a"*24,
    "https://xhslink.com/example", "http://www.xiaohongshu.com/explore/" + "a"*24,
])
def test_rejects_other_links(url):
    assert xhs.note_link(url) is None


def test_official_rednote_article_is_kept_and_unrelated_hosts_excluded():
    note = "https://www.rednote.com/en/discovery/item/" + "a" * 24
    rows = [{"title": "Apartment for rent in Singapore - rednote", "url": note,
             "text": "A room near the MRT in Singapore."}]
    assert xhs.select_notes(rows, ["NTU"], ["租房"]) == []
    assert xhs.select_notes(rows, [], ["租房"])[0][:3] == (
        "Apartment for rent in Singapore", note, "新加坡生活参考")
    assert xhs.note_link(note.replace(".com/", ".com.example.org/")) is None


def test_only_selected_sources_make_requests(monkeypatch):
    monkeypatch.setenv("ANALYZE_MODE", "rules")
    monkeypatch.delenv("ZHIHU_ACCESS_SECRET", raising=False)
    def forbidden(*args, **kwargs):
        pytest.fail("Unexpected call to a disabled source")
    monkeypatch.setattr("analyze.answer_gap", forbidden)
    monkeypatch.setattr("analyze.search_zhihu", forbidden)
    monkeypatch.setattr("analyze.search_sites", forbidden)
    monkeypatch.setattr(xhs, "search_index", lambda q, w: ROWS)
    client = TestClient(app)
    reply = client.post("/api/chat", json={"messages": [{"role":"user","content":Q}], "sources":["xiaohongshu"]})
    assert reply.status_code == 200
    assert {s["type"] for a in reply.json()["alerts"] for s in a["sources"]} == {"xiaohongshu_listing", "xiaohongshu_search"}
    monkeypatch.setattr(xhs, "search_index", forbidden)
    reply = client.post("/api/analyze", json={"text":"先交 300 新币订金可以保留房源", "sources":[]})
    assert reply.status_code == 200 and "xiaohongshu" not in reply.text


def test_error_differs_from_empty_and_both_keep_native_search(monkeypatch):
    monkeypatch.setattr(xhs, "search_index", lambda q, w: [])
    empty, *empty_cards = xhs.note_alerts(Q)
    def fail(q, w):
        raise httpx.ReadTimeout("timeout")
    monkeypatch.setattr(xhs, "search_index", fail)
    failed, *failed_cards = xhs.note_alerts(Q)
    assert "未找到" in empty["message"]
    assert "小红书" in failed["message"] and "暂不可用" not in failed["message"]
    assert empty["sources"] == failed["sources"]
    assert not empty_cards and not failed_cards
    # The archived viewing case belongs only under broad rental advice.
    _, *cards = xhs.note_alerts("新加坡租房")
    case = next(a for a in cards if a["sources"][0]["type"] == "xiaohongshu_case")
    search, report = case["sources"]
    assert parse_qs(urlsplit(search["url"]).query)["keyword"] == ["🇸🇬现在的屋主怎么了？"]
    assert urlsplit(report["url"]).hostname == "www.asiaone.com"


def test_wrong_campus_post_cannot_return_as_live_or_saved_reading():
    from rental_guide import reference_readings
    rows = [row(1, "Apartment for rent in Singapore, super close to INSEAD", "Caribbean at Keppel Bay."),
            row(2, "新加坡租房经验", "签约前确认押金条款。"), row(3, "NTU 附近租房", "新加坡看房记录。")]
    notes = xhs.select_notes(rows, ["NTU"], ["租房"])
    assert [n[0] for n in notes] == ["NTU 附近租房", "新加坡租房经验"]
    assert not reference_readings("NTU 附近房源", "xiaohongshu", ("NTU",))
    assert reference_readings("吉宝湾房源", "xiaohongshu", ("Keppel Bay",))


def test_budget_and_campus_trigger_notes_without_explicit_rental_word(monkeypatch):
    queries = []
    def index(query, _):
        queries.append(query)
        return []
    monkeypatch.setattr(xhs, "search_index", index)
    header, *cards = xhs.note_alerts("NUS 附近，预算1500")
    assert "NUS" in queries[0] and "1500" in queries[0] and "可以输入" not in header["message"]
    assert "NUS" in queries[-1] and not cards
    _, *cards = xhs.note_alerts("新加坡租房攻略")
    titles = [a for a in cards if a["sources"][0]["type"] == "xiaohongshu_title"]
    assert any(a["message"] == "CMLinkSG" for a in titles)
    assert all("/user/profile/" in a["sources"][0]["url"] and "_passage" not in a for a in titles)


def test_tenant_reading_list_excludes_hotel_and_concert_guides():
    row = {"url": "https://www.xiaohongshu.com/user/profile/" + "a"*24, "title": "作者 - 小红书",
           "text": "新加坡演唱会住宿+交通全攻略来啦！\n新加坡校外住宿看房清单"}
    titles = [a["sources"][0]["title"] for a in xhs.guide_titles([row], "新加坡租房")]
    assert "新加坡校外住宿看房清单" in titles
    assert not any("演唱会" in t for t in titles)

def test_budgeted_rentals_filter_offers_before_selecting_guides(monkeypatch):
    question = "找ntu附近，2000新币以下房源"
    sunset = row(10, "Thinking of renting a sea-view apartment in Singapore for the sunset?",
                 "A relative had a sea-view apartment up for rent on the East Coast.")
    wrong = [
        sunset, row(11, "NTU 附近普通房出租", "月租 2100 新币"),
        row(12, "NUS 附近普通房出租", "月租 1000 新币"),
        row(13, "新加坡普通房出租", "押金 S$1000. Not near NTU."),
        row(14, "NTU 附近普通房出租", "押金 1000 新币，租金面议。"),
        row(15, "NTU 附近普通房出租", "月租 1000 美元。"),
        row(16, "NTU 附近普通房出租", "月租 1700 新币，已租出。"),
        row(19, "NTU 附近普通房出租", "不同房间月租 1800–3000 新币"),
    ]
    guide = row(17, "新加坡NTU租房避坑清单", "签约前核对交还钥匙和退押金的条件。")
    offers = wrong.copy()
    queries = []
    def search(query, window):
        queries.append(query)
        return [sunset, guide] if "指南" in query else offers
    monkeypatch.setattr(xhs, "search_index", search)
    header, recommendation = xhs.note_alerts(question)
    assert len(queries) == 2 and "S$2,000" in header["message"]
    assert recommendation["sources"][0]["type"] == "xiaohongshu_guide"
    assert recommendation["sources"][0]["url"] == guide["url"] and "押金" in recommendation["message"]
    offers.append({**row(18, "NTU 附近普通房出租"), "text": "月租2000新币"})
    queries.clear()
    header, recommendation = xhs.note_alerts(question)
    assert len(queries) == 1
    assert recommendation["sources"][0]["type"] == "xiaohongshu_listing"
    assert recommendation["sources"][0]["url"] == offers[-1]["url"] and "S$2,000/月" in recommendation["message"]


def test_ask_for_tenant_guidance_despite_available_offers(monkeypatch):
    guide = row(1, "新加坡租房看房清单", "看卧室是否有窗。")
    offer = row(2, "新加坡房东直租", "月租1500新币")
    monkeypatch.setattr(xhs, "search_index", lambda *_: [offer, guide])
    header, result = xhs.note_alerts("新加坡租房有什么需要避坑的？")
    assert "推荐" in header["message"] and "未找到" not in header["message"]
    assert result["sources"][0]["url"] == guide["url"]


def test_non_housing_question_keeps_lifestyle_notes(monkeypatch):
    metro = row(31, "新加坡公交怎么坐", "新加坡公共交通")
    monkeypatch.setattr(xhs, "search_index", lambda *_: [metro])
    header, result = xhs.note_alerts("新加坡公交怎么坐，交通预算30新币")
    assert result["sources"][0]["type"] == "xiaohongshu_note"


def test_rent_must_meet_the_floor_even_when_only_the_body_announces_offer(monkeypatch):
    query = "NTU附近，2500新币以上房源"
    rows = [row(i, "新加坡 NTU 附近新房间", f"本人出租普通房，租金{rent}新币/月")
            for i, rent in enumerate((1400, 2500), 1)]
    monkeypatch.setattr(xhs, "search_index", lambda *_: rows)
    header, offer = xhs.note_alerts(query)
    assert offer["sources"][0]["type"] == "xiaohongshu_listing"
    assert offer["sources"][0]["url"] == rows[1]["url"] and "S$2,500/月" in offer["message"]


def test_guide_fallback_is_separate_from_notes_and_listings(monkeypatch):
    calls = []
    title = "新加坡租房付款前要核对哪些事？"
    url = "https://www.shicheng.news/v/abc"
    def search(query, hosts):
        calls.append(hosts)
        if hosts:
            return {"items": [], "status": "empty"}
        items = [{"title": title, "url": u, "passage": "在新加坡租房，看房前先核对中介身份。"}
                 for u in (url, url, "https://www.xiaohongshu.com/user/profile/" + "a"*24)]
        items.append({"title": "新加坡普通房出租", "url": "https://example.com/rent", "passage": "月租一千"})
        return {"items": items, "status": "ok"}
    monkeypatch.setattr(xhs, "search_global", search)
    c = TestClient(app)
    data = c.post("/api/chat", json={"messages": [{"role": "user", "content": Q}],
                                    "sources": ["xiaohongshu"], "summarize": True}).json()
    assert calls == [xhs.NOTE_HOSTS, xhs.NOTE_HOSTS, None, xhs.NOTE_HOSTS]
    guides = [s for a in data["alerts"] for s in a["sources"] if s["type"] == "web_rental_guide"]
    assert guides == [{"type": "web_rental_guide", "title": "狮城新闻 · " + title, "url": url}]
    assert not any(s["type"] == "xiaohongshu_listing" for a in data["alerts"] for s in a["sources"])
    result = c.post("/api/chat/follow-up", json={"batch_id": data["batch_id"], "question": "去哪查中介身份？"}).json()
    assert result["points"][0]["sources"][0]["url"] == "https://eservices.cea.gov.sg/aceas/public-register/"


def test_mainland_note_search_uses_zhihu_and_preserves_post(monkeypatch):
    raw = row(9, "新加坡租房避坑指南", "先核对出租人资料。")
    def fetch(query, hosts):
        assert hosts == xhs.NOTE_HOSTS
        return {"items": [{"title":raw["title"], "url":raw["url"], "passage":raw["highlights"][0]}], "status":"ok"}
    monkeypatch.setattr(xhs, "search_global", fetch)
    monkeypatch.setattr(links, "_public_title", lambda *_: raw["title"] + " - 小红书")
    _, guide = xhs.note_alerts("新加坡租房避坑指南")
    assert guide["sources"][0]["type"] == "xiaohongshu_guide"

def test_city_life_prefers_live_originals_and_only_fills_missing_slots(monkeypatch):
    _, saved_url, _ = xhs.LIFE_READINGS[0]
    saved_id, _ = xhs.note_link(saved_url)
    rows = [
        row(1, "新加坡超市买菜心得"),
        row(2, "新加坡单间出租，地铁旁"),
        row(3, "日本超市买菜心得"),
        row(4, "新加坡买菜", path="user/profile"),
        row(int(saved_id, 16), "新加坡坐地铁的体验"),
        row(1, "新加坡超市买菜心得", path="discovery/item"),
    ]
    monkeypatch.setattr(xhs, "search_index", lambda *_: rows)
    notes = xhs.life_alerts("新加坡怎么买菜")
    assert len(notes) == 3
    assert notes[1]["sources"][0]["type"] == "xiaohongshu_profile_life"
    assert "FairPrice" in notes[1]["sources"][0]["title"]
    assert notes[0]["sources"][0]["title"] == "新加坡超市买菜心得"
    assert "本次检索" in notes[0]["message"]
    urls = [a["sources"][0]["url"] for a in notes]
    assert len({(xhs.note_link(url) or (url,))[0] for url in urls}) == 3


def test_city_life_survives_rate_limit_and_respects_source_switch(monkeypatch):
    def limited(*args):
        raise httpx.ReadTimeout("limited")
    monkeypatch.setattr(xhs, "search_index", limited)
    client = TestClient(app)
    payload = {"messages": [{"role": "user", "content": "新加坡租房"}], "summarize": True}
    response = client.post("/api/chat", json={**payload, "sources": ["xiaohongshu"]})
    notes = [a for a in response.json()["alerts"] if a["sources"][0]["type"].startswith("xiaohongshu_life") or a["sources"][0]["type"] == "xiaohongshu_profile_life"]
    assert len(notes) == 3 and all("已收录" in a["message"] for a in notes)
    for alert in notes:
        source = alert["sources"][0]
        if source["type"] == "xiaohongshu_life_search":
            assert parse_qs(urlsplit(source["url"]).query)["keyword"] == [source["title"]]
        elif source["type"] == "xiaohongshu_profile_life":
            assert "/user/profile/" in source["url"]
        else:
            assert xhs.note_link(source["url"])
    monkeypatch.setattr(xhs, "search_index", lambda *args: pytest.fail("disabled source queried"))
    response = client.post("/api/chat", json={**payload, "sources": []})
    assert response.status_code == 200 and "xiaohongshu_life" not in response.text


def test_tighter_cap_refilters_saved_xhs_offers(monkeypatch):
    from dataclasses import replace
    from propertyguru import Preferences, SearchRows
    calls = []
    def search(query, _hosts):
        calls.append(query)
        return [row(1, "NUS 附近普通房出租", "月租1000新币"),
                row(2, "NUS 附近单间出租", "月租1200新币")]
    monkeypatch.setattr(xhs, "search_index", search)
    prefs = replace(Preferences.read("NUS 附近单间，预算1200新币"), rows=SearchRows())
    first = xhs.rental_alerts("NUS 附近单间，预算1200新币", prefs, ["NUS"], looking=True)
    second = xhs.rental_alerts("NUS 附近单间，预算1000新币", replace(prefs, budget=1000), ["NUS"], looking=True)
    assert len(calls) == 1
    assert len(first) == 3 and len(second) == 2 and second[1]["sources"] == first[1]["sources"]


@pytest.mark.parametrize("redirect,canonical,title,accepted", [
    ("", "1", "新加坡通勤心得 - 小红书", True),
    ("/discovery/item/" + "0"*23 + "1", "1", "新加坡通勤心得 - 小红书", True),
    ("", "2", "新加坡通勤心得", False),
    ("", "1", "周末逛商场", False),
    ("/explore", "1", "新加坡通勤心得", False),
    ("/login", "1", "新加坡通勤心得", False),
    ("/explore/" + "0"*23 + "2", "1", "新加坡通勤心得", False),
])
def test_verify_live_note_before_showing_original(monkeypatch, redirect, canonical, title, accepted):
    item = row(1, "新加坡通勤心得")
    dest = row(int(canonical), "")["url"]
    requested = []
    def serve(request):
        requested.append(request.url.path)
        if len(requested) == 1 and redirect:
            return httpx.Response(302, headers={"Location": redirect})
        html = f'<meta content="{title}" property="og:title"><meta property="og:url" content="{dest}">'
        return httpx.Response(200, headers={"Content-Type": "text/html"}, text=html)
    with httpx.Client(transport=httpx.MockTransport(serve)) as client:
        monkeypatch.setattr(links, "_public_title", lambda link, window: links.page_title(link, client))
        assert links.checked_rows([item]) == ([item] if accepted else [])
    if redirect and not accepted:
        assert len(requested) == 1


def test_signed_rednote_url_survives_duplicate_without_token():
    bare = "https://www.rednote.com/zh/discovery/item/" + "a" * 24
    signed = bare + "?xsec_token=demo-token&xsec_source=pc_search"
    rows = [{"title": "新加坡通勤心得", "url": url} for url in (bare, signed + "&utm_source=tracking")]
    assert xhs.select_notes(rows, [], [])[0][1] == signed


@pytest.mark.parametrize(("school", "other", "foreign_title"), [
    ("NTU", "NUS", "🇸🇬国大学姐的校园生活"),
    ("NUS", "NTU", "南洋理工大学校园生活"),
])
def test_life_notes_and_rental_guides_respect_requested_campus(monkeypatch, school, other, foreign_title):
    generic = row(91, "新加坡地铁生活经验")
    correct = row(92, school + " 校园生活与新加坡通勤")
    wrong = row(93, foreign_title, f"新加坡留学生活，附 {school} 校历对照。")
    monkeypatch.setattr(xhs, "search_index", lambda *_: [generic, wrong, correct])
    results = xhs.life_alerts("帮我找" + school.lower() + "附近，5000人民币一个月的房")
    titles = [a["sources"][0]["title"] for a in results]
    assert titles[0] == correct["title"] and foreign_title not in titles
    assert all(other not in title for title in titles)
    assert generic["title"] in titles and "新加坡生活" in results[titles.index(generic["title"])]["message"]
    profile = {"url": "https://www.xiaohongshu.com/user/profile/" + "a"*24, "title": "作者",
               "text": f"新加坡{other}租房攻略\n新加坡{school}租房攻略"}
    guide_titles = [a["sources"][0]["title"] for a in xhs.guide_titles([profile], school)]
    assert f"新加坡{school}租房攻略" in guide_titles and f"新加坡{other}租房攻略" not in guide_titles
    monkeypatch.setattr(xhs, "search_index", lambda *_: [])
    saved = xhs.life_alerts(school + "附近")
    assert not any(other in a["sources"][0]["title"] for a in saved)
    assert len(saved) == 3 and "学校或周边" in saved[0]["message"]


def test_comparing_both_campuses_keeps_a_comparative_guide(monkeypatch):
    guide = row(94, "新加坡 NTU 与 NUS 校园生活对比")
    monkeypatch.setattr(xhs, "search_index", lambda *_: [guide])
    assert xhs.life_alerts("比较NTU和NUS的校园生活")[0]["sources"][0]["title"] == guide["title"]
