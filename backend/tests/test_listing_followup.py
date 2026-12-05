from fastapi.testclient import TestClient

import listing_followup as follow
import propertyguru as pg
import rental_advice
from main import app
from model_client import ModelError

ROOT = "https://www.propertyguru.com.sg/listing/hdb-for-rent-example-"
SEARCH = "帮我找 NUS 附近预算 1500 新币的单间"
COOK = "刚才那几间，哪些允许做饭？"
client = TestClient(app)


def start_batch(monkeypatch):
    passages = ["Cooking allowed.", "Only light cooking.", "Air conditioning.", "Utilities included.",
                "Utilities excluded.", "No cooking.", "Kitchenette and desk."]
    rows = [{"url": ROOT + str(i), "title": f"Rental {i}", "excerpt": "Common room near NUS. S$1,300 /mo. " + p}
            for i, p in enumerate(passages, 1)]
    monkeypatch.setattr(pg, "search_index", lambda _: {"status": "ok", "items": rows})
    monkeypatch.setattr(rental_advice, "summarize_evidence", lambda *_: {"points": []})
    initial = client.post("/api/chat", json={"summarize": True, "sources": ["propertyguru"],
                                             "messages": [{"role": "user", "content": SEARCH}]}).json()
    assert len([a for a in initial["alerts"] if a["sources"][0]["type"] == "listing"]) == 7
    def unexpected_lookup(*_):
        raise AssertionError("A follow-up must not run a fresh search")
    monkeypatch.setattr(pg, "search_index", unexpected_lookup)
    return initial["batch_id"]


def ask(batch_id, question, history=None):
    return client.post("/api/chat/follow-up", json={"batch_id": batch_id, "question": question, "history": history or []})


def test_rental_basics_shortcut_returns_actionable_questions(monkeypatch):
    response = ask(start_batch(monkeypatch), "租房需要了解哪些信息？")
    assert response.status_code == 200
    guide = response.json()
    assert guide["status"] == "guide"
    text = "".join(point["text"] for point in guide["points"])
    assert all(topic in text for topic in ("水电", "谁会同住", "维修", "多久", "押金"))


def test_same_batch_comparison_exhaustive_and_cites_original_material(monkeypatch):
    token = start_batch(monkeypatch)
    def classify(_, topic, docs):
        assert topic == "做饭" and [d["id"] for d in docs] == [7]
        return {"rows": [{"id": 7, "state": "yes", "quote": "Permission to cook"}]}
    monkeypatch.setattr(follow, "evidence_json", classify)
    cooking = ask(token, COOK).json()
    assert [p["text"].split("（")[0] for p in cooking["points"]] == [
        "明确允许做饭", "做饭有限制", "明确不能做饭", "能否做饭待确认"]
    assert [len(p["sources"]) for p in cooking["points"]] == [1, 1, 1, 4]
    assert cooking["points"][2]["sources"][0]["excerpt"] == "No cooking"
    bills = ask(token, "那哪些包水电？").json()
    assert [len(p["sources"]) for p in bills["points"]] == [1, 1, 5]
    all_urls = lambda answer: {s["url"] for p in answer["points"] for s in p["sources"]}
    assert all_urls(cooking) == all_urls(bills) == {ROOT + str(i) for i in range(1, 8)}


def test_freeform_keeps_original_budget_history_and_all_seven_listings(monkeypatch):
    token = start_batch(monkeypatch)
    def synthesize(prompt, docs):
        assert SEARCH in prompt and COOK in prompt and "第六间的租金" in prompt
        assert len(docs) == 7 and "No cooking." in docs[5]["passage"]
        return {"points": [{"text": "第六间的挂牌价是 1,300 新币。",
                            "references": [{"id": 6, "quote": "S$1,300/月"}]}]}
    monkeypatch.setattr(rental_advice, "summarize_evidence", synthesize)
    answer = ask(token, "第六间的租金呢？", [{"role": "user", "content": COOK}]).json()
    assert answer["status"] == "generated" and answer["points"][0]["sources"][0]["url"] == ROOT + "6"


def test_model_failure_keeps_explicit_terms_and_ambiguous_amenities_unknown(monkeypatch):
    token = start_batch(monkeypatch)
    def fail(*_):
        raise ModelError()
    monkeypatch.setattr(follow, "evidence_json", fail)
    response = ask(token, COOK).json()
    assert [len(p["sources"]) for p in response["points"]] == [1, 1, 1, 4]
    assert any(s["title"] == "Rental 7" for s in response["points"][-1]["sources"])


def test_explicit_terms_preserve_conditions_and_reject_contradictions():
    assert follow.explicit_term("做饭", "Only light cooking allowed!") == ("limited", "Only light cooking allowed")
    assert follow.explicit_term("做饭", "No cooking restrictions.") is None
    assert follow.explicit_term("做饭", "No cooking | Cooking allowed") == ("unknown", "")
    assert follow.explicit_term("做饭", "Shared kitchen. Is cooking allowed?") is None
    assert follow.explicit_term("水电", "Utilities included | Utilities included (capped at $180)") == (
        "limited", "Utilities included (capped at $180)")


def test_batch_expiry_and_empty_question(monkeypatch):
    token = start_batch(monkeypatch)
    assert ask(token, " ").status_code == 422
    monkeypatch.setattr(follow, "monotonic", lambda: follow._batches[token].created + follow.TTL)
    assert ask(token, COOK).status_code == 410
    assert ask("not-a-batch", COOK).status_code == 410


def test_amenity_and_truncated_negation_do_not_claim_permission():
    assert not follow.supported_classification("做饭", "yes", "Shared kitchen", "Shared kitchen and desk.")
    assert not follow.supported_classification("做饭", "yes", "cooking allowed", "No cooking allowed.")
    assert not follow.supported_classification("水电", "yes", "Utilities included", "Utilities included up to S$60.")
    assert follow.supported_classification("做饭", "limited", "Only light cooking.", "Only light cooking.")


def test_air_conditioning_and_cooking_answer_the_actual_question(monkeypatch):
    token = start_batch(monkeypatch)
    reply = ask(token, "有空调吗").json()
    assert reply["status"] == "comparison" and "1 条注明有空调" in reply["notice"]
    assert reply["points"][0]["sources"][0]["url"] == ROOT + "3"
    assert "Air conditioning" in reply["points"][0]["sources"][0]["excerpt"]
    named = ask(token, "Rental 3 有空调吗？").json()
    assert len(named["points"]) == 1 and "这 1 条" in named["notice"]
    cooking = ask(token, "哪些能做饭？").json()
    assert "1 条只允许简单烹饪（如 Rental 2）" in cooking["notice"]
    other = ask(token, "房东允许养鹦鹉吗？").json()
    assert other["status"] == "insufficient" and "养鹦鹉" in other["notice"]
    assert not other["points"]


def test_air_conditioning_evidence_is_specific_to_the_room():
    check = follow.air_conditioning
    for passage, state in [("Air conditioner", "yes"), ("Room is air-conditioned.", "yes"),
                           ("No aircon.", "no"), ("Aircon available only at night.", "limited"),
                           ("有空调，另收费", "limited"), ("空调损坏", "no"),
                           ("Air conditioner\nNo aircon", "unknown")]:
        assert check(passage)[0] == state, passage
    for passage in ("Aircon maintenance fee", "No aircon fee", "Air-conditioned gym",
                    "Is there aircon?", "Ceiling fan", "Aircon on request"):
        assert check(passage) is None, passage
