import json

import pytest
from fastapi.testclient import TestClient

import conversation_review as review
from main import app
from model_client import ModelRateLimited

client = TestClient(app)
TEXT = "Can I view the room?\nPlease send S$200\n\nholding fee to reserve the room."
OBS = {"first": 2, "last": 3, "topic": "payment", "stance": "check",
       "explanation": "对方要求先付 S$200 留房，应先核实付款条件。", "ask": "Can I view the room first?"}


def submit(monkeypatch, observations, text=TEXT):
    monkeypatch.setenv("DEEPSEEK_API_KEY", "test")
    def chat(url, key, payload):
        lines = json.loads(payload["messages"][-1]["content"])
        assert lines[0]["id"] == 1
        assert all(x["text"] in text for x in lines)
        return json.dumps({"observations": observations})
    monkeypatch.setattr(review, "_chat", chat)
    return client.post("/api/chat/review", json={"text": text})


def test_quote_is_taken_from_original_including_ocr_breaks(monkeypatch):
    result = submit(monkeypatch, [OBS])
    assert result.status_code == 200
    assert result.json()["provider"] == "deepseek"
    assert result.json()["observations"][0]["quote"] == TEXT.split("\n", 1)[1]


@pytest.mark.parametrize("change", [{"first": 0}, {"last": 4}, {"first": 3, "last": 1},
                                    {"explanation": "请先转 S$900。"}, {"stance": "safe"}])
def test_invalid_evidence_is_not_returned_as_an_analysis(monkeypatch, change):
    result = submit(monkeypatch, [{**OBS, **change}])
    assert result.status_code == 503
    assert result.json()["detail"] in {"model_unavailable", "model_ungrounded"}


def test_valid_finding_survives_a_second_ungrounded_claim(monkeypatch):
    result = submit(monkeypatch, [OBS, {**OBS, "last": 8}]).json()
    assert result["partial"] is True
    assert len(result["observations"]) == 1
    assert result["observations"][0]["quote"] in TEXT


def test_missing_key_and_rate_limit_are_distinct_from_normal_conversation(monkeypatch):
    def limited(*_):
        raise ModelRateLimited()
    monkeypatch.setattr(review, "_chat", limited)
    assert client.post("/api/chat/review", json={"text": TEXT}).json()["detail"] == "model_not_configured"
    monkeypatch.setenv("DEEPSEEK_API_KEY", "test")
    assert client.post("/api/chat/review", json={"text": TEXT}).status_code == 429
    result = submit(monkeypatch, [{**OBS, "first": 1, "last": 2, "stance": "routine",
                                   "explanation": "对方已经说明可以先看房。", "ask": ""}],
                    "Do I need to pay a deposit?\nNo payment is needed.")
    assert result.json()["observations"][0]["stance"] == "routine"
    assert submit(monkeypatch, [], "12:40 ✓✓").json()["observations"] == []
