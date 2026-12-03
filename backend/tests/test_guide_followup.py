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
    assert queries == ["新加坡留学租房"]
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
