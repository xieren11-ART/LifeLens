from fastapi.testclient import TestClient

import listing_followup
import main
import rental_advice
import zhihu_search


def article(n, title, passage):
    return {"title": title, "passage": passage, "url": f"https://zhuanlan.zhihu.com/p/{n}"}


def test_public_guides_and_consecutive_questions_through_chat(monkeypatch):
    room = article(1, "新加坡留学租房：房型怎么选", "学生公寓有公共自习室。")
    transit = article(2, "NUS 校外租房通勤经验", "从住处到校区需要转校车。")
    cost = article(3, "新加坡租房预算攻略", "比较房租时还要核对杂费。")
    queries = []
    def search(query):
        queries.append(query)
        return {"items": [room, transit, cost]}
    monkeypatch.setattr(zhihu_search, "search_zhihu", search)
    monkeypatch.setattr(zhihu_search, "public_rental_answers", lambda _: [])
    monkeypatch.setattr(main, "answer_turn", lambda *args, **kw: {"alerts": [], "reply": ""})
    prompts = []
    def summarize(prompt, docs):
        prompts.append(prompt)
        return {"points": [{"text": docs[0]["passage"], "references": [
            {"id": docs[0]["id"], "quote": docs[0]["passage"]}]}]}
    monkeypatch.setattr(rental_advice, "summarize_evidence", summarize)
    client = TestClient(main.app)
    original = "我准备去 NUS 留学"
    batch = client.post("/api/chat", json={"messages": [{"role": "user", "content": original}],
                        "sources": ["experience"], "summarize": True}).json()["batch_id"]
    def ask(q, history):
        response = client.post("/api/chat/follow-up", json={"batch_id": batch, "question": q, "history": history})
        assert response.status_code == 200
        return response.json()
    answer = ask("租房攻略", [])
    assert len(queries) == 1 and all(term in queries[0] for term in ("新加坡留学租房", "NUS", "新加坡国立大学"))
    assert {s["url"] for p in answer["points"] for s in p["sources"]} == {d["url"] for d in (room, transit, cost)}
    history = [{"role": "user", "content": "租房攻略"}, {"role": "assistant", "content": transit["title"]}]
    second = ask("租房攻略", history)
    assert queries[-1] != queries[0] and original in prompts[-1] and transit["title"] in prompts[-1]
    assert all(s["url"] != transit["url"] for p in second["points"] for s in p["sources"])
    focused = ask("那预算呢？", history)
    assert "预算" in queries[-1] and "NUS" in queries[-1]
    assert focused["points"][0]["sources"][0]["url"] == cost["url"]
    history[1]["content"] = "、".join(d["title"] for d in (room, transit, cost))
    empty = ask("还有别的吗？", history)
    assert empty["status"] == "insufficient" and "更多" in empty["notice"]


def test_site_index_uses_current_topic_and_respects_selected_sources(monkeypatch):
    questions = []
    monkeypatch.setattr(zhihu_search, "search_zhihu", lambda _: {"items": []})
    item = article(4, "新加坡留学生租房通勤", "选房时先核对公交。")
    def index(query):
        questions.append(query)
        return [item]
    monkeypatch.setattr(zhihu_search, "public_rental_answers", index)
    monkeypatch.setattr(rental_advice, "summarize_evidence", lambda *_: {"points": []})
    batch = listing_followup.Batch("NUS 单间", [], 0, experience_enabled=True)
    answer = listing_followup.follow_up(batch, "租房通勤怎么选", [], ())
    assert len(questions) == 1 and "通勤" in questions[0]
    assert answer["points"][0]["sources"][0]["url"] == item["url"]
    batch = listing_followup.Batch("NUS 单间", [], 0)
    assert listing_followup.follow_up(batch, "租房攻略", [], ())["status"] == "insufficient"
    assert len(questions) == 1


def test_current_question_selects_readings_on_search_and_followup(monkeypatch):
    import analyze
    from propertyguru import Preferences

    cooking = article(11, "新加坡租房能做饭吗？", "入住前先看房。厨房只允许轻煮。")
    duplicate = article(12, "新加坡租房能做饭吗? - 知乎", "厨房有使用时间限制。")
    deposit = article(13, "新加坡租房如何拿回押金", "租客在退租交接时核对押金。")
    laundry = article(14, "新加坡租房生活记录", "我在雨季把洗好的衣服放在室内晾晒。")
    general_city_post = article(15, "新加坡的生活怎么样", "朋友租房做饭。")
    pile = [deposit, cooking, general_city_post, duplicate, laundry]
    queries, fallback = [], []
    def search(q):
        queries.append(q)
        return {"status": "ok", "items": pile}
    def index(q):
        fallback.append(q)
        return []
    for module in (analyze, zhihu_search):
        monkeypatch.setattr(module, "search_zhihu", search)
        monkeypatch.setattr(module, "public_rental_answers", index)
    monkeypatch.setattr(rental_advice, "summarize_evidence", lambda *_: {"points": []})
    batch = listing_followup.Batch("NUS 附近", [], 0, experience_enabled=True)
    for question, hit in (("新加坡租房可以炒菜吗", cooking), ("租房退租怎么拿回押金", deposit),
                          ("新加坡租房，雨季怎么晾晒", laundry)):
        home = analyze.rental_experience(question, Preferences.read(question), research=True)
        assert [a["sources"][0]["url"] for a in home] == [hit["url"]]
        follow = listing_followup.follow_up(batch, question, [], ())
        assert [s["url"] for p in follow["points"] for s in p["sources"]] == [hit["url"]]
        assert all(question in query for query in queries[-2:])
        if hit is cooking:
            assert follow["points"][0]["text"].startswith("厨房")
    question = "新加坡租房，隔音如何？"
    home = analyze.rental_experience(question, Preferences.read(question), research=True)
    source = home[0]["sources"][0]
    assert source["type"] in {"experience", "experience_reading"}
    assert all(a["message"] == "新加坡通用租房参考" for a in home)
    assert any(question in q for q in queries)
    empty = listing_followup.follow_up(batch, question, [], ())
    assert empty["status"] == "guide" and question in fallback[-1]
    assert "通用" in empty["points"][0]["text"] and "暂未找到" in empty["notice"]
    history = [{"role": "user", "content": "新加坡租房，雨季怎么晾晒"},
               {"role": "assistant", "content": laundry["title"]}]
    more = listing_followup.follow_up(batch, "还有别的吗？", history, ())
    assert more["status"] == "insufficient" and "雨季" in queries[-1]


def test_campus_in_title_takes_priority_on_search_and_followup(monkeypatch):
    import analyze
    from guide_topic import GuideTopic
    from propertyguru import Preferences

    question = "NTU附近租房，通勤要多久"
    local = article(21, "新加坡南洋理工租房", "坐校车通勤到教学楼。")
    wrong = article(22, "新加坡国立大学租房通勤攻略", "另附 NTU 房源和通勤作对照。")
    generic = article(23, "新加坡租房通勤指南", "通勤要考虑候车时间。")
    rows = [wrong, generic, local]
    ranked = analyze.ranked_experiences(question, Preferences.read(question), rows, GuideTopic(question))
    assert [a["sources"][0]["url"] for a in ranked] == [local["url"], generic["url"]]
    assert ranked[1]["message"] == "新加坡通用租房参考"
    monkeypatch.setattr(zhihu_search, "search_zhihu", lambda _: {"items": rows})
    monkeypatch.setattr(rental_advice, "summarize_evidence", lambda *_: {"points": []})
    batch = listing_followup.Batch("NUS 附近租房", [], 0, experience_enabled=True)
    answer = listing_followup.follow_up(batch, "通勤怎么选", [{"role": "user", "content": "改看NTU附近租房"}], ())
    urls = [s["url"] for p in answer["points"] for s in p["sources"]]
    assert local["url"] in urls and wrong["url"] not in urls
