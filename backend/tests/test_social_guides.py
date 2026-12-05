from urllib.parse import parse_qs, urlsplit

import pytest

import analyze
import xiaohongshu as xhs
import xhs_note_links
import zhihu_search
from guide_topic import discovery_query
from propertyguru import Preferences


@pytest.mark.parametrize(("question", "wanted", "distractor"), [
    ("NTU附近怎么租房", "新加坡NTU租房攻略", "新加坡NUS租房攻略"),
    ("NUS附近怎么租房", "新加坡NUS租房攻略", "新加坡NTU租房攻略"),
    ("金文泰租房通勤怎么样", "金文泰地铁通勤租房攻略", "淡滨尼地铁通勤租房攻略"),
    ("新加坡怎么退租拿回押金", "新加坡租房退押金攻略", "新加坡租房地铁通勤攻略"),
    ("租房可以在家做饭吗", "新加坡租房开火做饭指南", "新加坡租房签约攻略"),
    ("合租怎么和室友相处", "新加坡租房室友相处经验", "新加坡租房地铁通勤攻略"),
    ("住房水电费怎么算", "新加坡租房水电费攻略", "新加坡租房怎么选地铁站"),
    ("租组屋还是学生公寓", "新加坡组屋租房攻略", "新加坡租房退押金经验"),
    ("租房有哪些省钱的办法", "新加坡租房预算指南", "新加坡租房做饭攻略"),
])
def test_sources_retry_independent_index_after_wrong_platform_hit(monkeypatch, question, wanted, distractor):
    calls = []
    def zh_row(title, n):
        return {"title": title, "url": f"https://www.zhihu.com/question/7/answer/{n}",
                "excerpt": title + "，作者分享在新加坡看房的经历。"}
    def xhs_row(title, n):
        return {"title": title, "url": f"https://www.xiaohongshu.com/explore/{n:024x}",
                "excerpt": title + "，作者分享第一次在新加坡看房的经历。"}
    def public_zh(query, domains):
        calls.append((query, domains))
        return {"status": "ok", "items": [zh_row(distractor, 1), zh_row(wanted, 2), zh_row(wanted, 2)]}
    def public_xhs(query, domains):
        calls.append((query, domains))
        return {"status": "ok", "items": [xhs_row(distractor, 1), xhs_row(wanted, 2)]}
    wrong = {"status": "ok", "items": [zh_row(distractor, 1)]}
    monkeypatch.setattr(analyze, "search_zhihu", lambda _: wrong)
    monkeypatch.setattr(zhihu_search, "search_global", lambda *_: wrong)
    monkeypatch.setattr(zhihu_search, "search_sites", public_zh)
    monkeypatch.setattr(xhs, "search_global", lambda *_: {"status": "failed", "items": []})
    monkeypatch.setattr(xhs, "search_sites", public_xhs)
    monkeypatch.setattr(xhs_note_links, "_public_title", lambda link, _: wanted if int(link[0], 16) == 2 else distractor)
    prefs = Preferences.read(question)
    zh = analyze.rental_experience(question, prefs, research=True)
    notes = xhs.note_alerts(question, prefs, kind="guide")
    assert [a["sources"][0]["title"] for a in zh] == [wanted]
    assert [a["sources"][0]["title"] for a in notes[1:]] == [wanted]
    assert {domains for _, domains in calls} == {("zhihu.com",), ("xiaohongshu.com", "rednote.com")}


def test_unreadable_original_becomes_a_title_search_only(monkeypatch):
    title = "新加坡租房退押金攻略"
    row = {"title": title, "url": "https://www.xiaohongshu.com/explore/" + "1"*24,
           "excerpt": "新加坡租房经验"}
    monkeypatch.setattr(xhs, "search_global", lambda *_: {"status": "empty", "items": []})
    monkeypatch.setattr(xhs, "search_sites", lambda *_: {"status": "ok", "items": [row]})
    monkeypatch.setattr(xhs_note_links, "_public_title", lambda *_: "不相关的笔记")
    cards = xhs.note_alerts("租房押金怎么退", kind="guide")
    source = next(a["sources"][0] for a in cards if a["sources"][0]["title"] == title)
    assert parse_qs(urlsplit(source["url"]).query)["keyword"] == [title]
    assert all(a["sources"][0]["url"] != row["url"] for a in cards)


def test_generic_and_unfamiliar_subject_when_both_indices_are_empty(monkeypatch):
    monkeypatch.setattr(analyze, "search_zhihu", lambda _: {"status": "failed", "items": []})
    monkeypatch.setattr(zhihu_search, "search_global", lambda *_: {"status": "failed", "items": []})
    general = "第一次去新加坡，怎么租房"
    cards = analyze.rental_experience(general, Preferences.read(general), research=True)
    assert len(cards) >= 2 and all(a["sources"][0]["type"] == "experience_reading" for a in cards)
    question = "NUS附近租房，雨季怎么晾晒"
    cards = analyze.rental_experience(question, Preferences.read(question), research=True)
    assert cards and all(a["message"] == "新加坡通用租房参考" for a in cards)
    assert all(a["sources"][0]["type"] == "experience_reading" for a in cards)
    query = discovery_query(question, ("NUS",))
    assert "雨季" in query and "晾晒" in query and "NUS" in query

@pytest.mark.parametrize(("question", "school", "name"), [
    ("新加坡的单间", "", ""),
    ("新加坡nus附近的单间", "NUS", "新加坡国立大学"),
    ("新加坡ntu附近的单间", "NTU", "南洋理工大学"),
])
def test_real_search_phrases_get_correct_guides_and_rotating_life_posts(monkeypatch, question, school, name):
    queries = []
    def empty(q):
        queries.append(q)
        return {"status": "empty", "items": []}
    monkeypatch.setattr(analyze, "search_zhihu", empty)
    monkeypatch.setattr(analyze, "public_rental_answers", lambda _: [])
    monkeypatch.setattr(xhs, "search_index", lambda q, _: empty(q)["items"])
    prefs = Preferences.read(question)
    guides = analyze.rental_experience(question, prefs, research=True)
    first = xhs.life_alerts(question, prefs.places)
    previous = [a["sources"][0]["title"] for a in first]
    second = xhs.life_alerts(question, prefs.places, previous)
    if school:
        assert name in queries[0] and any(name in q and "本地生活" in q for q in queries)
        assert school in guides[0]["sources"][0]["title"]
        assert any(a["message"] == "新加坡通用租房参考" for a in guides[1:])
        assert all(a["message"] == "新加坡通用租房参考" or school in a["sources"][0]["title"]
                   or school == "NUS" and "金文泰" in a["message"] for a in guides)
        assert school in second[0]["sources"][0]["title"]
    assert len(guides) >= 2 and all(a["sources"][0]["type"] == "experience_reading" for a in guides)
    assert len(first) == len(second) == 3
    assert set(previous).intersection(a["sources"][0]["title"] for a in second) == (
        {previous[0]} if school else set())


def test_reading_scope_handles_neighbourhoods_and_other_universities():
    from guide_topic import reading_area, is_rental_reading
    from propertyguru import CampusMatch
    assert reading_area(["NUS"], "金文泰租房通勤攻略") == CampusMatch.REQUESTED
    assert reading_area(["NTU"], "金文泰租房通勤攻略") == CampusMatch.OTHER
    assert reading_area(["NTU"], "Singapore Management University SMU Renting Experience?") == CampusMatch.OTHER
    assert not is_rental_reading("Living expenses in Singapore excluding rent?", "新加坡生活开销")

def test_explicit_campus_survives_a_misread_by_intent_model():
    from deepseek_intent import SearchIntent
    from main import search_preferences
    intent = SearchIntent(kind="listings", places=["NTU"], room="单间", minimum=None,
                          maximum=None, target=None, rent_quote="")
    prefs, corrected = search_preferences("新加坡nus附近的单间", intent, None, None)
    assert prefs.places == ("NUS",) and corrected.places == ["NUS"]


def test_consecutive_searches_rotate_only_this_browsers_readings(monkeypatch):
    from fastapi.testclient import TestClient
    from main import app
    monkeypatch.setenv("ANALYZE_MODE", "rules")
    monkeypatch.setattr(xhs, "search_index", lambda *_: [])
    monkeypatch.setattr(xhs, "note_alerts", lambda *args, **kwargs: [])
    client = TestClient(app)
    payload = {"messages": [{"role": "user", "content": "新加坡ntu附近的单间"}],
               "summarize": True, "sources": ["xiaohongshu"]}
    first = client.post("/api/chat", json=payload).json()
    second = client.post("/api/chat", json={**payload, "previous_batch_id": first["batch_id"]}).json()
    def titles(batch):
        return {a["sources"][0]["title"] for a in batch["alerts"] if a["sources"]
                and a["sources"][0]["type"].startswith(("xiaohongshu_life", "xiaohongshu_profile_life"))}
    assert first["batch_id"] and second["batch_id"] != first["batch_id"]
    assert len(titles(first)) == len(titles(second)) == 3
    assert len(titles(first) - titles(second)) == 2

def test_new_student_daily_question_has_supplementary_zhihu_guides_when_index_empty(monkeypatch):
    monkeypatch.setattr(analyze, "search_zhihu", lambda _: {"status": "empty", "items": []})
    monkeypatch.setattr(analyze, "public_rental_answers", lambda _: [])
    question = "留学生刚到新加坡，平时去哪里买菜省钱？"
    guides = analyze.rental_experience(question, Preferences.read(question), research=True)
    assert guides and all(a["message"] == "新加坡通用租房参考" for a in guides)
    assert all(a["sources"][0]["type"] == "experience_reading" for a in guides)
