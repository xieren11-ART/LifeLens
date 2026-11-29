import pytest
from fastapi.testclient import TestClient

from analyze import (
    LISTING_UNAVAILABLE,
    ZHIDA_UNAVAILABLE,
    drop_forbidden,
    listing_alerts,
    listing_query,
)
from knowledge import search_records
from main import app
from model_client import ModelError, answer_gap, parse_candidates, propose
from zhihu_search import GLOBAL_URL, SEARCH_URL, UNAVAILABLE, clear_cache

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
    monkeypatch.delenv("ZHIHU_ACCESS_SECRET", raising=False)
    clear_cache()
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


def test_three_negation_phrases_do_not_raise_a_deposit_alert(client):
    for text in ("不需要交订金", "没说要交订金", "不是先交订金"):
        response = client.post("/api/analyze", json={"text": text})
        assert response.status_code == 200
        assert response.json() == {"alerts": []}, text


def test_stamp_duty_uses_iras_record_not_cea(client):
    response = client.post("/api/analyze", json={"text": "租约要缴印花税。"})
    assert response.status_code == 200
    alerts = response.json()["alerts"]
    assert len(alerts) == 1
    alert = alerts[0]
    assert alert["quote"] == "印花税"
    assert alert["quote"] in "租约要缴印花税。"
    assert alert["message"].startswith("建议核实：")
    assert alert["sources"][0]["url"] == (
        "https://www.iras.gov.sg/taxes/stamp-duty/for-property/"
        "basics-of-stamp-duty-for-property/learning-the-basics-for-properties"
    )
    assert alert["sources"][0]["type"] == "official"
    assert CEA_SOURCE["url"] not in response.text
    assert REGISTER_SOURCE["url"] not in response.text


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


ZHIHU_URL = (
    "https://zhuanlan.zhihu.com/p/2040837597702919879"
    "?utm_medium=openapi_platform&utm_source=b38f6831b176"
)
ZHIHU_TITLE = "留学生落地才发现,先交订金后房子已被租给别人? - 知乎"
ZHIHU_TEXT = (
    "合同看不懂。 很多合同是英文或者当地语言写的，专业词汇一多，懒得细看，稀里糊涂就签了字。"
    " 文化差异。 有些国家的租房规则和国内完全不同。"
)
ZHIHU_SUCCESS = {
    "Code": 0,
    "Message": "success",
    "Data": {
        "Items": [
            {
                "Title": ZHIHU_TITLE,
                "ContentID": "-3020590527519798998",
                "ContentText": ZHIHU_TEXT,
                "Url": ZHIHU_URL,
                "AuthorName": "腐国大叔",
            }
        ]
    },
}


def _stub_zhihu(monkeypatch, status_code, body):
    monkeypatch.setenv("ZHIHU_ACCESS_SECRET", "test-secret-not-real")
    clear_cache()
    calls = []

    def fake_get(url, headers, params):
        calls.append((url, dict(params)))
        assert "test-secret-not-real" == headers["Authorization"].removeprefix("Bearer ")
        if url == GLOBAL_URL:
            assert params["Count"] == 20
        else:
            assert params["Count"] == 10
        return status_code, body

    monkeypatch.setattr("zhihu_search._http_get", fake_get)
    return calls


def test_zhihu_success_appends_experience_and_keeps_deposit(client, monkeypatch):
    calls = _stub_zhihu(monkeypatch, 200, ZHIHU_SUCCESS)
    response = client.post("/api/analyze", json={"text": DEPOSIT_TEXT})
    assert response.status_code == 200
    alerts = response.json()["alerts"]
    assert alerts[0]["sources"] == [CEA_SOURCE, REGISTER_SOURCE]
    experience = alerts[1]
    assert experience["quote"] == DEPOSIT_QUOTE
    assert experience["quote"] in DEPOSIT_TEXT
    assert experience["message"] == ""
    assert "合同看不懂" not in response.text
    assert experience["sources"] == [
        {"title": ZHIHU_TITLE, "url": ZHIHU_URL, "type": "experience"}
    ]
    assert calls[0][0] == SEARCH_URL
    assert calls[0][1]["Query"] == f"{DEPOSIT_QUOTE} 新加坡 租房"
    assert all(url != GLOBAL_URL for url, _params in calls)


def test_zhihu_auth_failure_keeps_official_alerts(client, monkeypatch):
    _stub_zhihu(monkeypatch, 200, {"Code": 20001, "Message": "Authorization failed", "Data": None})
    deposit = client.post("/api/analyze", json={"text": DEPOSIT_TEXT})
    assert deposit.status_code == 200
    deposit_alerts = deposit.json()["alerts"]
    assert deposit_alerts[0]["sources"] == [CEA_SOURCE, REGISTER_SOURCE]
    assert deposit_alerts[-1]["message"] == UNAVAILABLE
    assert deposit.json() != {"alerts": []}

    clear_cache()
    stamp = client.post("/api/analyze", json={"text": "租约要缴印花税。"})
    assert stamp.status_code == 200
    stamp_alerts = stamp.json()["alerts"]
    assert stamp_alerts[0]["quote"] == "印花税"
    assert stamp_alerts[0]["sources"][0]["type"] == "official"
    assert stamp_alerts[-1]["message"] == UNAVAILABLE


def test_zhihu_unrelated_posts_still_keep_a_link(client, monkeypatch):
    body = {
        "Code": 0,
        "Message": "success",
        "Data": {
            "Items": [
                {
                    "Title": "新加坡租房要准备哪些材料",
                    "ContentID": "unrelated-1",
                    "ContentText": "先看合同。",
                    "Url": "https://zhuanlan.zhihu.com/p/111",
                    "AuthorName": "租房笔记",
                }
            ]
        },
    }
    _stub_zhihu(monkeypatch, 200, body)
    response = client.post("/api/analyze", json={"text": DEPOSIT_TEXT, "sources": ["experience"]})
    assert response.status_code == 200
    alerts = response.json()["alerts"]
    experience = next(
        alert for alert in alerts if any(source.get("type") == "experience" for source in alert["sources"])
    )
    assert experience["sources"] == [
        {
            "title": "新加坡租房要准备哪些材料",
            "url": "https://zhuanlan.zhihu.com/p/111",
            "type": "experience",
        }
    ]


def test_zhihu_search_runs_without_an_official_keyword(client, monkeypatch):
    monkeypatch.setattr(
        "analyze.answer_gap",
        lambda text, records, history=None: {"status": "skipped", "text": ""},
    )
    calls = _stub_zhihu(monkeypatch, 200, ZHIHU_SUCCESS)
    text = "要先转一笔钱才能保留这间房。"
    response = client.post("/api/analyze", json={"text": text, "sources": ["experience"]})
    assert response.status_code == 200
    alerts = response.json()["alerts"]
    experience = next(alert for alert in alerts if alert["sources"])
    assert experience["quote"] == text
    assert experience["sources"][0]["type"] == "experience"
    assert experience["sources"][0]["url"] == ZHIHU_URL
    assert calls[0][1]["Query"] == f"{text} 新加坡 租房"


def test_zhihu_empty_items_do_not_add_a_source(client, monkeypatch):
    _stub_zhihu(monkeypatch, 200, {"Code": 0, "Message": "success", "Data": {"Items": []}})
    response = client.post("/api/analyze", json={"text": DEPOSIT_TEXT})
    assert response.status_code == 200
    alerts = response.json()["alerts"]
    assert len(alerts) == 1
    assert alerts[0]["sources"] == [CEA_SOURCE, REGISTER_SOURCE]
    assert UNAVAILABLE not in response.text


def test_chat_placeholder_role_is_not_an_empty_conversation(client):
    response = client.post(
        "/api/chat",
        json={"messages": [{"role": "string", "content": "月租 1000 新币，先交 300 新币订金可以保留房源。"}]},
    )
    assert response.status_code == 422
    assert response.json()["detail"] == "role 必须是 user 或 assistant"


def test_chat_user_message_returns_the_deposit_alert(client):
    response = client.post(
        "/api/chat",
        json={
            "messages": [
                {"role": "user", "content": "月租 1000 新币，先交 300 新币订金可以保留房源。"}
            ]
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert body["alerts"][0]["quote"] == DEPOSIT_QUOTE
    assert "建议先核实" in body["reply"]


def test_listing_empty_names_the_sites(monkeypatch):
    monkeypatch.setattr(
        "analyze.search_global",
        lambda query, hosts: {"status": "empty", "items": []},
    )
    alerts = listing_alerts("Clementi 月租 1000 新币。", ["propertyguru", "ninety_nine"])
    assert alerts[0]["quote"] == "月租 1000 新币"
    assert alerts[0]["quote"] in "Clementi 月租 1000 新币。"
    assert "PropertyGuru、99.co 暂时不在知乎全网索引里，没有搜到房源。" == alerts[0]["message"]
    assert alerts[0]["sources"] == []


def test_listing_failure_stays_unavailable(monkeypatch):
    monkeypatch.setattr(
        "analyze.search_global",
        lambda query, hosts: {"status": "failed", "items": []},
    )
    alerts = listing_alerts("Clementi 月租 1000 新币。", ["propertyguru"])
    assert alerts == [
        {"quote": "月租 1000 新币", "message": LISTING_UNAVAILABLE, "sources": []}
    ]


def test_listing_without_place_or_rent_does_not_search(monkeypatch):
    def fail(query, hosts):
        raise AssertionError("should not search")

    monkeypatch.setattr("analyze.search_global", fail)
    alerts = listing_alerts("这间房可以养一只猫吗", ["propertyguru"])
    assert alerts == []


def test_listing_names_sites_without_matching_links(monkeypatch):
    monkeypatch.setattr(
        "analyze.search_global",
        lambda query, hosts: {
            "status": "ok",
            "items": [
                {
                    "url": "https://www.propertyguru.com.sg/listing/1",
                    "title": "Clementi room",
                    "excerpt": "月租广告。",
                }
            ],
        },
    )
    alerts = listing_alerts("Clementi 月租 1000 新币。", ["propertyguru", "ninety_nine"])
    assert alerts[0]["sources"][0]["type"] == "listing"
    assert "PropertyGuru" in alerts[0]["message"]
    assert alerts[1]["message"] == "99.co 暂时不在知乎全网索引里，没有搜到房源。"
    assert alerts[1]["sources"] == []


def test_chat_reply_includes_deposit_and_listing_notice(client, monkeypatch):
    monkeypatch.setattr(
        "analyze.search_global",
        lambda query, hosts: {"status": "empty", "items": []},
    )
    response = client.post(
        "/api/chat",
        json={
            "messages": [{"role": "user", "content": DEPOSIT_TEXT}],
            "sources": ["propertyguru"],
        },
    )
    assert response.status_code == 200
    reply = response.json()["reply"]
    assert "建议先核实" in reply
    assert "PropertyGuru 暂时不在知乎全网索引里，没有搜到房源。" in reply
    assert reply.index("建议先核实") < reply.index("PropertyGuru")


def test_chat_shows_zhida_reply_without_forbidden_words(client, monkeypatch):
    monkeypatch.setattr(
        "analyze.answer_gap",
        lambda text, records, history=None: {
            "status": "ok",
            "text": "这句话是典型的租房诈骗信号，不要转钱。\nrecord_id: sg-cea-rental-scams",
        },
    )
    response = client.post(
        "/api/chat",
        json={"messages": [{"role": "user", "content": "要先转一笔钱才能保留这间房。"}]},
    )
    assert response.status_code == 200
    body = response.json()
    assert "诈骗" not in body["reply"]
    assert "不要转钱" in body["reply"]
    assert "record_id" not in body["reply"]
    assert all(source.get("type") != "official" for alert in body["alerts"] for source in alert["sources"])


def test_chat_attaches_official_source_when_the_text_has_the_keyword(client, monkeypatch):
    monkeypatch.setattr("analyze.search_records", lambda text: [])
    monkeypatch.setattr(
        "analyze.answer_gap",
        lambda text, records, history=None: {
            "status": "ok",
            "text": "这笔和印花税有关，建议对照税务局。\nrecord_id: sg-iras-lease-stamp-duty",
        },
    )
    response = client.post(
        "/api/chat",
        json={"messages": [{"role": "user", "content": "租约要缴印花税。"}]},
    )
    assert response.status_code == 200
    body = response.json()
    official = next(alert for alert in body["alerts"] if alert["sources"])
    assert official["quote"] == "印花税"
    assert official["sources"][0]["type"] == "official"
    assert "建议核实" in body["reply"]
    assert "record_id" not in body["reply"]
    assert body["reply"].index("建议核实") < body["reply"].index("建议对照税务局")


def test_chat_skips_zhida_when_rules_match(client, monkeypatch):
    def fail(text, records, history=None):
        raise AssertionError("should not call zhida")

    monkeypatch.setattr("analyze.answer_gap", fail)
    response = client.post(
        "/api/chat",
        json={"messages": [{"role": "user", "content": DEPOSIT_TEXT}]},
    )
    assert response.status_code == 200
    assert "建议先核实" in response.json()["reply"]


def test_chat_zhida_failure_is_not_a_503(client, monkeypatch):
    monkeypatch.setattr(
        "analyze.answer_gap",
        lambda text, records, history=None: {"status": "failed", "text": ""},
    )
    response = client.post(
        "/api/chat",
        json={"messages": [{"role": "user", "content": "要先转一笔钱才能保留这间房。"}]},
    )
    assert response.status_code == 200
    assert response.json()["reply"] == ZHIDA_UNAVAILABLE
    assert response.json()["alerts"][0]["message"] == ZHIDA_UNAVAILABLE


def test_chat_zhida_failure_keeps_the_listing_notice(client, monkeypatch):
    monkeypatch.setattr(
        "analyze.answer_gap",
        lambda text, records, history=None: {"status": "failed", "text": ""},
    )
    monkeypatch.setattr(
        "analyze.search_global",
        lambda query, hosts: {"status": "empty", "items": []},
    )
    response = client.post(
        "/api/chat",
        json={
            "messages": [{"role": "user", "content": "Clementi 月租 1000 新币。"}],
            "sources": ["propertyguru"],
        },
    )
    assert response.status_code == 200
    reply = response.json()["reply"]
    assert "PropertyGuru 暂时不在知乎全网索引里，没有搜到房源。" in reply
    assert ZHIDA_UNAVAILABLE not in reply


def test_chat_blank_zhida_reply_stays_the_empty_sentence(client, monkeypatch):
    monkeypatch.setattr(
        "analyze.answer_gap",
        lambda text, records, history=None: {"status": "empty", "text": ""},
    )
    response = client.post(
        "/api/chat",
        json={"messages": [{"role": "user", "content": "要先转一笔钱才能保留这间房。"}]},
    )
    assert response.status_code == 200
    assert response.json() == {
        "reply": "这段里没有需要另行核实的记录。",
        "alerts": [],
    }


def test_answer_gap_puts_the_current_sentence_last(monkeypatch):
    monkeypatch.setenv("ZHIHU_ACCESS_SECRET", "test-secret-not-real")
    seen = {}

    def fake(url, key, payload, timestamp=False):
        seen["payload"] = payload
        seen["timestamp"] = timestamp
        assert key == "test-secret-not-real"
        return "可以先问清看房时间。"

    monkeypatch.setattr("model_client._chat", fake)
    result = answer_gap(
        "要先转一笔钱才能保留这间房。",
        [{"id": "sg-cea-rental-scams", "keywords": ["订金"]}],
        [
            {"role": "user", "content": "我想问一下"},
            {"role": "assistant", "content": "好的"},
            {"role": "user", "content": "要先转一笔钱才能保留这间房。"},
        ],
    )
    assert result == {"status": "ok", "text": "可以先问清看房时间。"}
    messages = seen["payload"]["messages"]
    assert messages[0]["role"] == "system"
    assert "record_id" in messages[0]["content"]
    assert messages[1] == {"role": "user", "content": "我想问一下"}
    assert messages[2] == {"role": "assistant", "content": "好的"}
    assert messages[-1]["role"] == "user"
    assert messages[-1]["content"].endswith("要先转一笔钱才能保留这间房。")
    assert seen["timestamp"] is True


def test_answer_gap_failure_returns_empty_text(monkeypatch):
    monkeypatch.setenv("ZHIHU_ACCESS_SECRET", "test-secret-not-real")

    def fake(url, key, payload, timestamp=False):
        raise ModelError()

    monkeypatch.setattr("model_client._chat", fake)
    assert answer_gap("要先转钱。", []) == {"status": "failed", "text": ""}


def test_deposit_text_matches_cea_record():
    hits = search_records(DEPOSIT_TEXT)
    assert [record["id"] for record in hits] == ["sg-cea-rental-scams"]
    assert search_records("月租 1000 新币，靠近学校，有空调。") == []
