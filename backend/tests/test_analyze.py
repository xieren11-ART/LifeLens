import pytest
from fastapi.testclient import TestClient

from analyze import drop_forbidden
from knowledge import search_records
from main import app
from model_client import ModelError, parse_candidates, propose

DEPOSIT_TEXT = "月租 1000 新币，先交 300 新币订金可以保留房源。"
DEPOSIT_QUOTE = "先交 300 新币订金可以保留房源"
CEA_SOURCE = {
    "title": "Rental scams",
    "url": "https://www.cea.gov.sg/consumers/rental-scams/",
    "type": "official",
}
REGISTER_SOURCE = {
    "title": "CEA Public Register（名册搜索，不是本条证据页）",
    "url": "https://eservices.cea.gov.sg/aceas/public-register/",
    "type": "official",
}
FORBIDDEN = ("违法", "诈骗", "已验证安全", "规定要求")


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.setenv("ANALYZE_MODE", "rules")
    return TestClient(app)


def test_deposit_alert_uses_official_source(client):
    response = client.post("/api/analyze", json={"text": DEPOSIT_TEXT})
    assert response.status_code == 200
    assert response.headers["x-analyze-mode"] == "rules"
    alerts = response.json()["alerts"]
    assert len(alerts) == 1
    alert = alerts[0]
    assert alert["quote"] == DEPOSIT_QUOTE
    assert alert["quote"] in DEPOSIT_TEXT
    assert "建议先核实" in alert["message"]
    assert "看房或租房本身不需要先付款" in alert["message"]
    assert "只有对方自称持牌中介时" in alert["message"]
    assert "公共名册" in alert["message"]
    assert "不能视为已经安全" in alert["message"]
    assert "冒用" in alert["message"]
    for phrase in FORBIDDEN:
        assert phrase not in alert["message"]
    assert alert["sources"] == [CEA_SOURCE, REGISTER_SOURCE]
    assert "必须在 CEA 登记" not in alert["message"]


def test_near_school_does_not_reuse_deposit_alert(client):
    text = "月租 1000 新币，靠近学校，有空调。"
    response = client.post("/api/analyze", json={"text": text})
    assert response.status_code == 200
    alerts = response.json()["alerts"]
    assert len(alerts) == 1
    alert = alerts[0]
    assert alert["quote"] == "靠近学校"
    assert alert["quote"] in text
    assert "订金" not in alert["quote"]
    assert "订金" not in alert["message"]
    assert alert["sources"] == []
    assert "地址" in alert["message"] or "校区" in alert["message"]


def test_landlord_direct_omits_register_link(client):
    text = "房东直租，月租 1000 新币，先交 300 新币订金可以保留房源。"
    response = client.post("/api/analyze", json={"text": text})
    assert response.status_code == 200
    alerts = response.json()["alerts"]
    deposit = next(alert for alert in alerts if alert["quote"] == DEPOSIT_QUOTE)
    assert "建议先核实" in deposit["message"]
    assert "看房或租房本身不需要先付款" in deposit["message"]
    assert "必须在 CEA 登记" not in deposit["message"]
    assert deposit["sources"] == [CEA_SOURCE]
    assert REGISTER_SOURCE["url"] not in response.text
    for phrase in FORBIDDEN:
        assert phrase not in deposit["message"]


def test_forbidden_phrase_drops_the_alert_instead_of_rewriting_it():
    kept = drop_forbidden(
        [
            {"quote": "先交订金", "message": "已验证安全", "sources": []},
            {"quote": "月租 1000 新币", "message": "高于预算", "sources": []},
        ]
    )
    assert kept == [{"quote": "月租 1000 新币", "message": "高于预算", "sources": []}]


def test_negated_deposit_does_not_claim_a_demand(client):
    response = client.post(
        "/api/analyze",
        json={"text": "不必预付 300 新币订金，可先看房。"},
    )
    assert response.status_code == 200
    assert response.json() == {"alerts": []}


def test_blank_text_is_rejected(client, monkeypatch):
    for text in ("", "   ", "\n"):
        response = client.post("/api/analyze", json={"text": text})
        assert response.status_code == 422
        assert response.json()["detail"] == "text 不能为空"
    monkeypatch.setenv("ANALYZE_MODE", "example")
    example = client.post("/api/analyze", json={"text": "  "})
    assert example.status_code == 422


def test_rent_only_returns_empty_alerts(client):
    response = client.post("/api/analyze", json={"text": "月租 1000 新币。"})
    assert response.status_code == 200
    assert response.json() == {"alerts": []}


def test_text_only_request_still_works(client):
    response = client.post("/api/analyze", json={"text": DEPOSIT_TEXT})
    assert response.status_code == 200
    assert response.json()["alerts"][0]["quote"] == DEPOSIT_QUOTE


def test_budget_changes_only_the_budget_alert(client):
    over = client.post("/api/analyze", json={"text": DEPOSIT_TEXT, "budget_sgd": 900})
    under = client.post("/api/analyze", json={"text": DEPOSIT_TEXT, "budget_sgd": 1300})
    assert over.status_code == 200
    assert under.status_code == 200
    over_alerts = over.json()["alerts"]
    under_alerts = under.json()["alerts"]

    budget = next(alert for alert in over_alerts if "预算" in alert["message"])
    assert budget["quote"] == "月租 1000 新币"
    assert budget["quote"] in DEPOSIT_TEXT
    assert budget["sources"] == []
    assert "1000" in budget["message"]
    assert "900" in budget["message"]
    assert any(alert["quote"] == DEPOSIT_QUOTE for alert in over_alerts)
    assert any(
        alert["sources"] and alert["sources"][0]["type"] == "official"
        for alert in over_alerts
    )

    assert not any("预算" in alert["message"] for alert in under_alerts)
    assert any(alert["quote"] == DEPOSIT_QUOTE for alert in under_alerts)


def test_example_mode_is_labeled(client, monkeypatch):
    monkeypatch.setenv("ANALYZE_MODE", "example")
    response = client.post("/api/analyze", json={"text": DEPOSIT_TEXT})
    assert response.status_code == 200
    assert response.headers["x-analyze-mode"] == "example"
    alert = response.json()["alerts"][0]
    assert "联调 002" in alert["message"]
    assert alert["quote"] == DEPOSIT_QUOTE
    assert alert["sources"] == []


def test_model_source_comes_from_record_not_model(client, monkeypatch):
    monkeypatch.setenv("ANALYZE_MODE", "model")

    def fake(text, records):
        return [
            {
                "quote": DEPOSIT_QUOTE,
                "record_id": "sg-cea-rental-scams",
                "title": "伪造标题",
                "url": "https://evil.example/bad",
                "message": "对方已是诈骗",
            }
        ]

    monkeypatch.setattr("main.propose", fake)
    response = client.post("/api/analyze", json={"text": DEPOSIT_TEXT, "budget_sgd": 900})
    assert response.status_code == 200
    alerts = response.json()["alerts"]
    deposit = next(alert for alert in alerts if alert["quote"] == DEPOSIT_QUOTE)
    assert deposit["sources"] == [CEA_SOURCE, REGISTER_SOURCE]
    assert "伪造" not in deposit["message"]
    assert "已是诈骗" not in deposit["message"]
    assert "evil.example" not in response.text
    assert any("预算" in alert["message"] for alert in alerts)


def test_model_drops_quote_that_is_not_in_the_input(client, monkeypatch):
    monkeypatch.setenv("ANALYZE_MODE", "model")

    def fake(text, records):
        return [
            {
                "quote": "先交 999 新币订金可以保留房源",
                "record_id": "sg-cea-rental-scams",
            }
        ]

    monkeypatch.setattr("main.propose", fake)
    response = client.post("/api/analyze", json={"text": "月租 1000 新币。"})
    assert response.status_code == 200
    assert response.json() == {"alerts": []}


def test_model_drops_negated_deposit(client, monkeypatch):
    monkeypatch.setenv("ANALYZE_MODE", "model")

    def fake(text, records):
        return [{"quote": "不必预付 300 新币订金", "record_id": "sg-cea-rental-scams"}]

    monkeypatch.setattr("main.propose", fake)
    response = client.post(
        "/api/analyze",
        json={"text": "不必预付 300 新币订金，可先看房。"},
    )
    assert response.status_code == 200
    assert response.json() == {"alerts": []}


def test_model_failure_is_retryable_and_not_an_empty_alert_list(client, monkeypatch):
    monkeypatch.setenv("ANALYZE_MODE", "model")

    def fake(text, records):
        raise ModelError()

    monkeypatch.setattr("main.propose", fake)
    response = client.post("/api/analyze", json={"text": DEPOSIT_TEXT})
    assert response.status_code == 503
    body = response.json()
    assert body["retryable"] is True
    assert "alerts" not in body
    assert body != {"alerts": []}


def test_unknown_mode_is_retryable(client, monkeypatch):
    monkeypatch.setenv("ANALYZE_MODE", "nope")
    response = client.post("/api/analyze", json={"text": DEPOSIT_TEXT})
    assert response.status_code == 503
    assert response.json()["retryable"] is True


def test_health(client):
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "mode": "rules"}


def test_parse_candidates_accepts_fenced_json_and_rejects_garbage():
    raw = """```json
{"candidates":[{"quote":"先交 300 新币订金可以保留房源","record_id":"sg-cea-rental-scams"}]}
```"""
    parsed = parse_candidates(raw)
    assert parsed[0]["record_id"] == "sg-cea-rental-scams"
    with pytest.raises(ModelError):
        parse_candidates("not json")


def test_propose_requires_configuration(monkeypatch):
    monkeypatch.delenv("MODEL_BASE_URL", raising=False)
    monkeypatch.delenv("MODEL_API_KEY", raising=False)
    monkeypatch.delenv("MODEL_NAME", raising=False)
    with pytest.raises(ModelError):
        propose("月租 1000 新币。", [])


def test_deposit_text_matches_cea_record():
    hits = search_records(DEPOSIT_TEXT)
    assert [record["id"] for record in hits] == ["sg-cea-rental-scams"]
    assert search_records("月租 1000 新币，靠近学校，有空调。") == []
