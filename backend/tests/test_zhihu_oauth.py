import time

import pytest
from fastapi.testclient import TestClient

import zhihu_oauth
import zhihu_user
from main import app

client = TestClient(app)
COOKIE = zhihu_oauth.SESSION_COOKIE
STATE = zhihu_oauth.STATE_COOKIE


@pytest.fixture(autouse=True)
def _clean(monkeypatch):
    client.cookies.clear()
    zhihu_oauth.reset_sessions()
    monkeypatch.delenv("ZHIHU_APP_ID", raising=False)
    monkeypatch.delenv("ZHIHU_APP_KEY", raising=False)
    monkeypatch.delenv("ZHIHU_OAUTH_REDIRECT_URI", raising=False)
    monkeypatch.delenv("LIFELENS_WEB_URL", raising=False)
    monkeypatch.delenv("ZHIHU_ACCESS_SECRET", raising=False)


def configured(monkeypatch):
    monkeypatch.setenv("ZHIHU_APP_ID", "app-123")
    monkeypatch.setenv("ZHIHU_APP_KEY", "key-secret")
    monkeypatch.setenv("LIFELENS_WEB_URL", "http://localhost:5173")


def start_auth():
    return client.get("/api/auth/zhihu/start", follow_redirects=False).cookies[STATE]


class Reply:
    def __init__(self, payload, status=200):
        self._payload = payload
        self.status_code = status

    def json(self):
        return self._payload

    @property
    def is_success(self):
        return 200 <= self.status_code < 300


def test_unconfigured_login_explains_what_is_missing():
    response = client.get("/api/auth/zhihu/start", follow_redirects=False)
    assert response.status_code == 503
    assert "ZHIHU_APP_ID" in response.json()["detail"]
    status = client.get("/api/auth/status").json()
    assert status == {"provider": "zhihu", "configured": False, "logged_in": False, "user": None, "expires_at": None}


def test_start_redirects_with_state_cookie_and_no_secret(monkeypatch):
    configured(monkeypatch)
    response = client.get("/api/auth/zhihu/start", follow_redirects=False)
    assert response.status_code == 302
    location = response.headers["location"]
    assert location.startswith("https://openapi.zhihu.com/authorize?")
    assert "app_id=app-123" in location and "response_type=code" in location
    assert "redirect_uri=http%3A%2F%2F127.0.0.1%3A8000%2Fapi%2Fauth%2Fzhihu%2Fcallback" in location
    assert "key-secret" not in location and "app_key" not in location
    state = response.cookies.get(STATE)
    assert state and ("state=" + state) in location


def test_callback_exchanges_authorization_code_and_hides_token(monkeypatch):
    configured(monkeypatch)
    start = client.get("/api/auth/zhihu/start", follow_redirects=False)
    state = start.cookies.get(STATE)
    seen = {}

    def fake_post(url, data, timeout):
        seen.update(url=url, data=data)
        return Reply({"code": 20000, "access_token": "oauth-token", "token_type": "Bearer", "expires_in": 3600})

    monkeypatch.setattr(zhihu_oauth.httpx, "post", fake_post)
    def fake_profile(url, headers, timeout):
        assert url == zhihu_oauth.PROFILE_URL
        assert headers["Authorization"] == "Bearer oauth-token"
        assert "X-OAuth-Token" not in headers
        return Reply({"fullname": "测试用户", "avatar_path": "https://picx.zhimg.com/example.jpg"})

    monkeypatch.setattr(zhihu_oauth.httpx, "get", fake_profile)
    response = client.get(
        "/api/auth/zhihu/callback",
        params={"authorization_code": "ticket-1", "state": state},
        cookies={STATE: state},
        follow_redirects=False,
    )
    assert response.status_code == 302
    assert response.headers["location"] == "http://localhost:5173/?view=app&zhihu=ok#profile"
    assert seen["url"] == "https://openapi.zhihu.com/access_token"
    assert seen["data"]["code"] == "ticket-1"
    assert seen["data"]["grant_type"] == "authorization_code"
    assert seen["data"]["app_key"] == "key-secret"
    body = response.headers["location"]
    assert "oauth-token" not in body and "ticket-1" not in body
    session_cookie = response.cookies.get(COOKIE)
    assert session_cookie and session_cookie != "oauth-token"
    status = client.get("/api/auth/status", cookies={COOKIE: session_cookie}).json()
    assert status["logged_in"] is True
    assert status["user"]["name"] == "测试用户"
    assert status["user"]["avatar"] == "https://picx.zhimg.com/example.jpg"
    assert status["expires_at"] > time.time()


@pytest.mark.parametrize("accept", [True, False])
def test_missing_state_requires_confirmation_of_the_returned_account(monkeypatch, accept):
    configured(monkeypatch)
    start_auth()
    monkeypatch.setattr(zhihu_oauth.httpx, "post", lambda *a, **k: Reply({"access_token": "tok", "expires_in": 60}))
    monkeypatch.setattr(zhihu_oauth.httpx, "get", lambda *a, **k: Reply({"fullname": "测试用户"}))
    result = client.get("/api/auth/zhihu/callback", params={"code": "legacy"}, follow_redirects=False)
    assert result.headers["location"].endswith("&zhihu=confirm#profile")
    before = client.get("/api/auth/status").json()
    assert before["logged_in"] is False and before["pending_name"] == "测试用户"
    result = client.post("/api/auth/zhihu/confirm", params={"accept": accept},
                         headers={"Origin": "http://localhost:5173", "X-LifeLens-Action": "confirm"})
    assert result.status_code == 200
    after = client.get("/api/auth/status").json()
    assert after["logged_in"] is accept and "pending_name" not in after


def test_profile_failure_does_not_create_login(monkeypatch):
    configured(monkeypatch)
    state = start_auth()
    monkeypatch.setattr(zhihu_oauth.httpx, "post", lambda *a, **k: Reply({"access_token": "tok"}))
    monkeypatch.setattr(zhihu_oauth.httpx, "get", lambda *a, **k: Reply({}, status=403))
    result = client.get("/api/auth/zhihu/callback", params={"code": "test", "state": state}, follow_redirects=False)
    assert "profile_failed" in result.headers["location"]
    assert client.get("/api/auth/status").json()["logged_in"] is False


@pytest.mark.parametrize(
    "params,cookies,reason",
    [
        ({"authorization_code": "t"}, {}, "state_missing"),
        ({"authorization_code": "t", "state": "other"}, {STATE: "abc"}, "state_mismatch"),
        ({"error": "access_denied", "state": "abc"}, {STATE: "abc"}, "denied"),
        ({"state": "abc"}, {STATE: "abc"}, "missing_code"),
    ],
)
def test_callback_rejects_untrusted_requests_without_creating_session(monkeypatch, params, cookies, reason):
    configured(monkeypatch)
    monkeypatch.setattr(zhihu_oauth.httpx, "post", lambda *a, **k: pytest.fail("must not exchange"))
    if cookies:
        state = start_auth()
        cookies = {STATE: state}
        params = {k: state if v == "abc" else v for k, v in params.items()}
    response = client.get("/api/auth/zhihu/callback", params=params, cookies=cookies, follow_redirects=False)
    assert response.status_code == 302
    assert reason in response.headers["location"]
    assert COOKIE not in response.cookies
    assert zhihu_oauth.SESSIONS == {}


def test_rejected_token_does_not_leak_app_key(monkeypatch):
    configured(monkeypatch)
    monkeypatch.setattr(zhihu_oauth.httpx, "post", lambda *a, **k: Reply({"code": 40001, "message": "bad"}, status=400))
    response = client.get(
        "/api/auth/zhihu/callback",
        params={"authorization_code": "t"},
        cookies={STATE: start_auth()},
        follow_redirects=False,
    )
    location = response.headers["location"]
    assert "token_rejected" in location
    assert "key-secret" not in location and "app-123" not in location


def test_network_failure_is_reported_as_token_request_failed(monkeypatch):
    configured(monkeypatch)

    def boom(*a, **k):
        raise zhihu_oauth.httpx.ConnectError("down")

    monkeypatch.setattr(zhihu_oauth.httpx, "post", boom)
    response = client.get(
        "/api/auth/zhihu/callback",
        params={"authorization_code": "t"},
        cookies={STATE: start_auth()},
        follow_redirects=False,
    )
    assert "token_request_failed" in response.headers["location"]


def test_logout_clears_session(monkeypatch):
    configured(monkeypatch)
    monkeypatch.setattr(zhihu_oauth.httpx, "post", lambda *a, **k: Reply({"access_token": "tok", "expires_in": 3600}))
    monkeypatch.setattr(zhihu_oauth.httpx, "get", lambda *a, **k: Reply({"fullname":"测试用户"}))
    state = start_auth()
    login = client.get(
        "/api/auth/zhihu/callback",
        params={"authorization_code": "t", "state": state},
        cookies={STATE: state},
        follow_redirects=False,
    )
    sid = login.cookies.get(COOKIE)
    assert client.get("/api/auth/status", cookies={COOKIE: sid}).json()["logged_in"] is True
    response = client.post("/api/auth/zhihu/logout", cookies={COOKIE: sid})
    assert response.json() == {"provider": "zhihu", "logged_in": False}
    assert sid not in zhihu_oauth.SESSIONS


def test_expired_session_is_not_reported_as_logged_in():
    zhihu_oauth.SESSIONS["old"] = zhihu_oauth.Session(token="t", expires_at=time.time() - 1)
    assert client.get("/api/auth/status", cookies={COOKIE: "old"}).json()["logged_in"] is False
    assert "old" not in zhihu_oauth.SESSIONS


def test_user_data_requires_login_and_never_falls_back_to_secret(monkeypatch):
    monkeypatch.setenv("ZHIHU_ACCESS_SECRET", "secret")
    monkeypatch.setattr(zhihu_user.httpx, "get", lambda *a, **k: pytest.fail("must not call Zhihu"))
    assert client.get("/api/zhihu/me/contents").status_code == 401
    assert client.get("/api/zhihu/me/favorites").status_code == 401


def test_user_data_requires_access_secret(monkeypatch):
    zhihu_oauth.SESSIONS["sid"] = zhihu_oauth.Session(token="tok", expires_at=time.time() + 60)
    response = client.get("/api/zhihu/me/contents", cookies={COOKIE: "sid"})
    assert response.status_code == 503 and "Access Secret" in response.json()["detail"]


def test_user_data_sends_both_credentials_and_filters_rows(monkeypatch):
    monkeypatch.setenv("ZHIHU_ACCESS_SECRET", "secret")
    zhihu_oauth.SESSIONS["sid"] = zhihu_oauth.Session(token="oauth-tok", expires_at=time.time() + 60, user={"name": "谢豪杰"})
    seen = {}

    def fake_get(url, params, headers, timeout):
        seen.update(url=url, params=params, headers=headers)
        return Reply({"Code": 0, "Data": {"Items": [
            {"ContentType": "answer", "Title": "新加坡租房押金", "Summary": "留意押金条款", "Url": "https://www.zhihu.com/answer/1"},
            {"ContentType": "answer", "Title": "   ", "Url": "https://www.zhihu.com/answer/2"},
            {"ContentType": "article", "Title": "坏链接", "Url": "javascript:alert(1)"},
        ]}})

    monkeypatch.setattr(zhihu_user.httpx, "get", fake_get)
    body = client.get("/api/zhihu/me/contents?limit=5", cookies={COOKIE: "sid"}).json()
    assert seen["headers"]["Authorization"] == "Bearer secret"
    assert seen["headers"]["X-OAuth-Token"] == "oauth-tok"
    assert seen["params"]["Limit"] == 5
    assert body["user"] == {"name": "谢豪杰"}
    assert [item["title"] for item in body["items"]] == ["新加坡租房押金", "坏链接"]
    assert body["items"][1]["url"] == ""


def test_user_data_reports_denied_and_limited(monkeypatch):
    monkeypatch.setenv("ZHIHU_ACCESS_SECRET", "secret")
    zhihu_oauth.SESSIONS["sid"] = zhihu_oauth.Session(token="tok", expires_at=time.time() + 60)
    monkeypatch.setattr(zhihu_user.httpx, "get", lambda *a, **k: Reply({"Code": 20001}, status=200))
    assert client.get("/api/zhihu/me/favorites", cookies={COOKIE: "sid"}).status_code == 401
    monkeypatch.setattr(zhihu_user.httpx, "get", lambda *a, **k: Reply({"Code": 30002}, status=200))
    response = client.get("/api/zhihu/me/favorites", cookies={COOKIE: "sid"})
    assert response.status_code == 503 and "限流" in response.json()["detail"]
