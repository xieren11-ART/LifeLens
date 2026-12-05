from datetime import date
from decimal import Decimal
import json

import pytest
from fastapi.testclient import TestClient

import deepseek_intent
import main
import propertyguru
import rent_currency


def row(price):
    return {"url": f"https://www.propertyguru.com.sg/listing/hdb-for-rent-test-{price}",
            "title": "Room", "excerpt": f"Common room near NTU, S$ {price} /mo"}


@pytest.mark.parametrize("query", [
    "预算 5000 人民币以内", "月租最多人民币五千元", "RMB 5,000以内", "¥5000元以内",
    "5000元人民币以下", "5000块人民币以内", "人民币预算不超过5000元", "CNY 5k以内",
])
def test_explicit_yuan_budget(query, monkeypatch):
    monkeypatch.setattr(rent_currency, "yuan_rate", lambda _: (Decimal("0.19377"), date(2026, 12, 1)))
    text, note = rent_currency.normalize_budget(query)
    assert propertyguru.Preferences.read(text).budget == 968.85
    assert "5,000" in note and "S$968.85" in note and "2026-12-01" in note


def test_mixed_currency_ranges_and_deposit(monkeypatch):
    monkeypatch.setattr(rent_currency, "yuan_rate", lambda _: (Decimal("0.19377"), date(2026, 12, 1)))
    for q, bounds in [("人民币5000元至6000元", (968.85, 1162.62)), ("S$800至5000人民币", (800, 968.85)),
                      ("押金500人民币，月租1000新币以内", (None, 1000))]:
        text, _ = rent_currency.normalize_budget(q)
        prefs = propertyguru.Preferences.read(text)
        assert (prefs.minimum, prefs.budget) == bounds


def test_search_requests_refine_same_candidates_and_reapply_known_cap(monkeypatch):
    monkeypatch.setenv("ANALYZE_MODE", "rules")
    calls = []
    def search(query):
        calls.append(query)
        return {"status": "ok", "items": [row(n) for n in (900, 1000, 1001, 1200, 1201)]}
    monkeypatch.setattr(propertyguru, "search_index", search)
    monkeypatch.setattr("analyze.guide_alerts", lambda *args: [])
    monkeypatch.setattr(main, "review_candidates", lambda alerts, *a, **kw: (alerts, {}))
    monkeypatch.setattr(main, "rental_advice", lambda *a, **kw: {"status": "listings", "notice": "", "points": []})
    monkeypatch.setenv("DEEPSEEK_API_KEY", "test")
    # A valid model response can still miss the explicit ceiling.
    monkeypatch.setattr(deepseek_intent, "_chat", lambda *args: json.dumps(dict(
        kind="listings", places=["NTU"], room="单间", minimum=None, maximum=None, target=None, rent_quote="")))
    client = TestClient(main.app)
    def run(question, previous=None):
        reply = client.post("/api/chat", json={"messages": [{"role": "user", "content": question}],
                            "summarize": True, "sources": ["propertyguru"], "previous_batch_id": previous})
        assert reply.status_code == 200
        data = reply.json()
        return data["batch_id"], {a["sources"][0]["url"].split('-')[-1] for a in data["alerts"] if a["sources"][0]["type"] == "listing"}
    batch, first = run("NTU附近找单间，1200新币以内")
    second_batch, second = run("1000新币以内", batch)
    assert first == {"900", "1000", "1001", "1200"} and second == {"900", "1000"}
    assert len(calls) == 1
    run("2000新币以内", second_batch)
    assert len(calls) == 2 and "2000" in calls[-1]
    run("金文泰找单间，900新币以内", batch)
    assert len(calls) == 3


def test_no_plausible_but_wrong_results_when_rate_unavailable(monkeypatch):
    monkeypatch.setenv("ANALYZE_MODE", "rules")
    def offline(*args):
        raise rent_currency.CurrencyError("暂时无法确认人民币参考汇率")
    monkeypatch.setattr(rent_currency, "yuan_rate", offline)
    monkeypatch.setattr(propertyguru, "search_index", lambda *a: pytest.fail("unconverted rent"))
    client = TestClient(main.app)
    for q, reason in [("预算5000人民币", "汇率"), ("月租1000元以内", "人民币还是新币")]:
        result = client.post("/api/chat", json={"messages": [{"role":"user","content":q}],
                             "summarize":True, "sources":["propertyguru"]}, headers={"accept":"application/x-ndjson"})
        assert result.status_code == 422 and reason in result.json()["detail"]


def test_yuan_stream_uses_converted_cap_and_reports_exchange_date(monkeypatch):
    monkeypatch.setenv("ANALYZE_MODE", "rules")
    monkeypatch.setattr(rent_currency, "yuan_rate", lambda _: (Decimal("0.19377"), date(2026, 12, 1)))
    def index(query):
        assert "up to SGD 968.85" in query
        return {"status": "ok", "items": [row(900), row(1000)]}
    monkeypatch.setattr(propertyguru, "search_index", index)
    monkeypatch.setattr("analyze.guide_alerts", lambda *args: [])
    monkeypatch.setattr(main, "review_candidates", lambda alerts, *a, **kw: (alerts, {}))
    monkeypatch.setattr(main, "rental_advice", lambda *a, **kw: {"status":"listings","notice":"","points":[]})
    response = TestClient(main.app).post("/api/chat", json={"summarize": True, "sources": ["propertyguru"],
        "messages": [{"role": "user", "content": "5000人民币以内的房源"}]}, headers={"accept":"application/x-ndjson"})
    frames = [json.loads(line) for line in response.text.splitlines()]
    assert frames[-1]["stage"] == "done"
    for frame in frames:
        result = frame["result"]
        assert "968.85" in result["currency_note"] and "2026-12-01" in result["currency_note"]
        assert [a["sources"][0]["url"].split("-")[-1] for a in result["alerts"] if a["sources"][0]["type"] == "listing"] == ["900"]
