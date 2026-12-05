import json

import pytest
from fastapi.testclient import TestClient

import deepseek_intent
import main
import propertyguru
from model_client import ModelError


QUESTION = "秋天去国大读书，想自己睡一个房间，月租顶多一千五，押金两千可以。"
FIELDS = {"kind": "listings", "places": ["NUS"], "room": "单间", "minimum": None,
          "maximum": 1500, "target": None, "rent_quote": "月租顶多一千五"}


def test_home_search_uses_interpreted_filters(monkeypatch):
    monkeypatch.setenv("DEEPSEEK_API_KEY", "test")
    monkeypatch.setenv("ANALYZE_MODE", "rules")
    requests = []
    def reply(url, key, payload):
        assert url == "https://api.deepseek.com/chat/completions"
        assert payload["messages"][-1]["content"] == QUESTION
        requests.append(payload)
        return json.dumps(FIELDS)
    monkeypatch.setattr(deepseek_intent, "_chat", reply)
    searches = []
    def index(query):
        searches.append(query)
        return {"status": "ok", "items": []}
    monkeypatch.setattr(propertyguru, "search_index", index)
    monkeypatch.setattr("analyze.guide_alerts", lambda *args: [])
    response = TestClient(main.app).post("/api/chat", json={
        "messages": [{"role": "user", "content": QUESTION}], "budget_sgd": 1400,
        "summarize": True, "sources": ["propertyguru"],
    })
    assert response.status_code == 200
    assert response.headers["X-Intent-Provider"] == "deepseek"
    assert len(requests) == len(searches) == 1
    assert all(term in searches[0] for term in ("NUS", "room", "up to SGD 1400"))
    header = next(a for a in response.json()["alerts"] if a["sources"] and a["sources"][0]["type"] == "listing_search")
    assert "maxPrice=1400" in header["sources"][0]["url"] and header["quote"] == QUESTION


def test_soft_budget_is_only_a_ranking_target(monkeypatch):
    monkeypatch.setenv("DEEPSEEK_API_KEY", "test")
    question = "预算一千五左右，超过一点也行"
    monkeypatch.setattr(deepseek_intent, "_chat", lambda *a: json.dumps(
        {**FIELDS, "maximum": None, "target": 1500, "rent_quote": "预算一千五左右"}))
    intent, provider = deepseek_intent.understand(question)
    assert provider == "deepseek"
    assert intent.preferences(None).budget is None
    assert intent.preferences(None).target == 1500


@pytest.mark.parametrize("result", ["{}", "{", json.dumps({**FIELDS, "rent_quote": "月租800"}),
                                    json.dumps({**FIELDS, "places": ["invalid"]}), None])
def test_failed_interpretation_uses_local_rules(monkeypatch, result):
    monkeypatch.setenv("DEEPSEEK_API_KEY", "test")
    def reply(*args):
        if result is None:
            raise ModelError()
        return result
    monkeypatch.setattr(deepseek_intent, "_chat", reply)
    assert deepseek_intent.understand(QUESTION)[0] is None


def test_no_key_skips_network(monkeypatch):
    monkeypatch.delenv("DEEPSEEK_API_KEY", raising=False)
    monkeypatch.setattr(deepseek_intent, "_chat", lambda *args: pytest.fail("unexpected request"))
    assert deepseek_intent.understand(QUESTION) == (None, "rules-no-key")


@pytest.mark.parametrize("question", [
    "新加坡租房", "我想在新加坡租房。", "新加坡全岛 找房", "租屋", "Singapore rentals", "Rentals in SG",
])
def test_unfiltered_rental_keywords_request_island_listings(monkeypatch, question):
    monkeypatch.setenv("DEEPSEEK_API_KEY", "test")
    monkeypatch.setattr(deepseek_intent, "_chat", lambda *args: pytest.fail("unfiltered search was reclassified"))
    intent, _ = deepseek_intent.understand(question)
    assert intent.kind == "listings"
    assert intent.preferences(None) == propertyguru.Preferences((), None, "")
    assert intent.preferences(1200).budget == 1200


def test_island_search_after_campus_search_returns_both_rooms_and_whole_units(monkeypatch):
    monkeypatch.setenv("ANALYZE_MODE", "rules")
    monkeypatch.setenv("DEEPSEEK_API_KEY", "test")
    def interpret(url, key, payload):
        question = payload["messages"][-1]["content"]
        kind = "guide" if "攻略" in question else "other"
        fields = FIELDS if question == QUESTION else {**FIELDS, "kind": kind, "places": [], "room": "",
                                                     "maximum": None, "rent_quote": ""}
        return json.dumps(fields)
    monkeypatch.setattr(deepseek_intent, "_chat", interpret)
    calls = []
    def index(query, *areas):
        calls.append(query)
        return {"status": "ok", "items": [
            {"title": "Room", "url": "https://www.propertyguru.com.sg/listing/for-rent-room-1",
             "excerpt": "Common room near NUS. S$1,200 /mo."},
            {"title": "Flat", "url": "https://www.propertyguru.com.sg/listing/for-rent-flat-2",
             "excerpt": "Whole unit in Bedok. S$2,800 /mo."},
        ]}
    monkeypatch.setattr(propertyguru, "search_index", index)
    monkeypatch.setattr("analyze.guide_alerts", lambda *args: [])
    monkeypatch.setattr("analyze.rental_experience", lambda *args, **kwargs: [])
    monkeypatch.setattr("candidate_review.extract_chunk", lambda *args: {})
    client = TestClient(main.app)
    def search(question, sources, previous=None):
        response = client.post("/api/chat", json={"messages": [{"role": "user", "content": question}],
                               "sources": sources, "summarize": True, "previous_batch_id": previous})
        assert response.status_code == 200
        data = response.json()
        return data.get("batch_id"), [s["title"] for a in data["alerts"] for s in a["sources"] if s["type"] == "listing"]
    batch, rooms = search(QUESTION, ["propertyguru"])
    assert batch and rooms == ["Room"]
    _, island = search("新加坡租房", ["propertyguru"], batch)
    assert sorted(island) == ["Flat", "Room"]
    assert calls[-1] == propertyguru.Preferences((), None, "").keywords
    assert search("新加坡租房攻略", ["propertyguru"])[1] == []
    assert search("新加坡租房", ["experience"])[1] == []
    assert len(calls) == 2


def test_first_saved_local_key_is_used_by_next_home_search(monkeypatch, tmp_path):
    monkeypatch.delenv("DEEPSEEK_API_KEY", raising=False)
    monkeypatch.setattr(main, "__file__", str(tmp_path / "main.py"))
    monkeypatch.setenv("ANALYZE_MODE", "rules")
    monkeypatch.setattr(deepseek_intent, "_chat", lambda *args: json.dumps(FIELDS))
    env_file = tmp_path / ".env"
    env_file.write_text("DEEPSEEK_API_KEY=\n")
    request = {"messages": [{"role": "user", "content": QUESTION}], "sources": [], "summarize": True}
    client = TestClient(main.app)
    assert client.post("/api/chat", json=request).headers["X-Intent-Provider"] == "rules-no-key"
    env_file.write_text("DEEPSEEK_API_KEY=test\n")
    assert client.post("/api/chat", json=request).headers["X-Intent-Provider"] == "deepseek"
