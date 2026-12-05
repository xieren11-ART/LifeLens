import json
from threading import Event

from fastapi.testclient import TestClient

import analyze
import main


def test_fast_source_published_before_slow_source_with_stable_final_order(monkeypatch):
    delivered = Event()
    a = {"quote": "单间", "message": "S$990/月", "_passage": "internal excerpt",
         "sources": [{"title": "Farrer Park", "url": "https://example.org/room", "type": "listing"}]}
    b = {**a, "sources": [{**a["sources"][0], "type": "experience"}]}

    def slow_source(*args, **kwargs):
        assert delivered.wait(1), "Fast source was blocked by another provider"
        return [b]

    def received(alerts):
        if a in alerts and b not in alerts:
            delivered.set()

    monkeypatch.setattr(analyze, "rental_experience", slow_source)
    monkeypatch.setattr(analyze, "listing_alerts", lambda *a_, **kw: [a])
    result = analyze.analyze_rules("新加坡单间", None, ["propertyguru", "experience"],
                                   research=True, allow_model=False, on_sources=received)
    assert delivered.is_set()
    assert result.index(b) < result.index(a)


def test_chat_stream_keeps_evidence_private_and_returns_same_final_shape(monkeypatch):
    raw = {"quote": "单间", "message": "S$990/月", "_raw_title": "long title", "_passage": "internal excerpt",
           "sources": [{"type": "listing", "title": "Studio", "url": "https://example.org/room"}]}
    def answer(*args, on_sources=None, **kwargs):
        if on_sources:
            on_sources([raw])
        return {"alerts": [raw], "reply": ""}
    monkeypatch.setattr(main, "answer_turn", answer)
    monkeypatch.setattr(main, "review_candidates", lambda alerts, *a, **kw: (alerts, {"total": 1, "reviewed": 0}))
    monkeypatch.setattr(main, "rental_advice", lambda *a, **kw: {"points": [], "notice": "完成", "status": "listings"})
    payload = {"messages": [{"role": "user", "content": "新加坡单间"}], "sources": ["propertyguru"], "summarize": True}
    client = TestClient(main.app)
    frames = [json.loads(line) for line in client.post("/api/chat", json=payload, headers={"Accept": "application/x-ndjson"}).text.splitlines()]
    assert [f["stage"] for f in frames] == ["sources", "review", "done"]
    assert "internal excerpt" not in str(frames)
    normal = client.post("/api/chat", json=payload).json()
    final = frames[-1]["result"]
    assert final.pop("batch_id") and normal.pop("batch_id")
    assert final == normal

    def fail(*args, **kwargs):
        raise RuntimeError("private diagnostics")
    monkeypatch.setattr(main, "review_candidates", fail)
    interrupted = client.post("/api/chat", json=payload, headers={"Accept": "application/x-ndjson"}).text
    assert json.loads(interrupted.splitlines()[-1]) == {"stage": "error"}
    assert "private diagnostics" not in interrupted
