"""知乎 OAuth 登录：授权跳转、换取 token、服务端会话。

app_key 与 OAuth access token 只在后端使用。浏览器拿到的只有一个不含身份信息的
会话 cookie，前端永远看不到 token，也就不可能把它写进日志或 URL。
"""

from __future__ import annotations

import os
import secrets
import time
from dataclasses import dataclass, field
from urllib.parse import urlencode, urlsplit

import httpx
from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import RedirectResponse

AUTHORIZE_URL = "https://openapi.zhihu.com/authorize"
TOKEN_URL = "https://openapi.zhihu.com/access_token"
PROFILE_URL = "https://openapi.zhihu.com/user"

STATE_COOKIE = "lifelens_zhihu_state"
PENDING_COOKIE = "lifelens_zhihu_pending"
SESSION_COOKIE = "lifelens_session"
STATE_TTL = 600
DEFAULT_REDIRECT_URI = "http://127.0.0.1:8000/api/auth/zhihu/callback"
MAX_NAME = 60
MAX_TEXT = 160

router = APIRouter(prefix="/api/auth", tags=["auth"])


class OAuthError(Exception):
    """只携带短原因码，不回显 app_key、code 或 token。"""

    def __init__(self, code: str):
        self.code = code
        super().__init__(code)


@dataclass(frozen=True)
class Config:
    app_id: str
    app_key: str
    redirect_uri: str
    web_url: str

    @property
    def secure(self) -> bool:
        return self.redirect_uri.startswith("https://")


@dataclass
class Session:
    token: str
    expires_at: float
    user: dict = field(default_factory=dict)


SESSIONS: dict[str, Session] = {}
STARTS: dict[str, float] = {}
PENDING: dict[str, tuple[float, Session]] = {}


def config() -> Config | None:
    app_id = os.environ.get("ZHIHU_APP_ID", "").strip()
    app_key = os.environ.get("ZHIHU_APP_KEY", "").strip()
    if not app_id or not app_key:
        return None
    redirect_uri = os.environ.get("ZHIHU_OAUTH_REDIRECT_URI", "").strip() or DEFAULT_REDIRECT_URI
    origin = urlsplit(redirect_uri)
    web_url = (os.environ.get("LIFELENS_WEB_URL", "").strip() or f"{origin.scheme}://{origin.netloc}").rstrip("/")
    return Config(app_id=app_id, app_key=app_key, redirect_uri=redirect_uri, web_url=web_url)


def require_config() -> Config:
    cfg = config()
    if cfg is None:
        raise HTTPException(
            status_code=503,
            detail="知乎登录尚未配置：请在后端 .env 填写 ZHIHU_APP_ID 与 ZHIHU_APP_KEY。",
        )
    return cfg


def reset_sessions() -> None:
    SESSIONS.clear()
    STARTS.clear()
    PENDING.clear()


def _purge(now: float) -> None:
    for key, session in list(SESSIONS.items()):
        if session.expires_at <= now:
            SESSIONS.pop(key, None)
    for key, deadline in list(STARTS.items()):
        if deadline <= now:
            STARTS.pop(key, None)
    for key, (deadline, _) in list(PENDING.items()):
        if deadline <= now:
            PENDING.pop(key, None)


def current_session(request: Request) -> Session | None:
    sid = request.cookies.get(SESSION_COOKIE, "")
    if not sid:
        return None
    _purge(time.time())
    return SESSIONS.get(sid)


def authorize_url(cfg: Config, state: str) -> str:
    return AUTHORIZE_URL + "?" + urlencode(
        {
            "redirect_uri": cfg.redirect_uri,
            "app_id": cfg.app_id,
            "response_type": "code",
            "state": state,
        }
    )


def exchange(code: str, cfg: Config) -> dict:
    """用授权码换取 access token。业务 code 20000 表示成功，只看 access_token 是否存在。"""
    form = {
        "app_id": cfg.app_id,
        "app_key": cfg.app_key,
        "grant_type": "authorization_code",
        "redirect_uri": cfg.redirect_uri,
        "code": code,
    }
    try:
        response = httpx.post(TOKEN_URL, data=form, timeout=10)
        body = response.json()
    except (httpx.HTTPError, ValueError) as exc:
        raise OAuthError("token_request_failed") from exc
    token = body.get("access_token") if isinstance(body, dict) else None
    if not response.is_success or not isinstance(token, str) or not token.strip():
        raise OAuthError("token_rejected")
    try:
        ttl = int(body.get("expires_in"))
    except (TypeError, ValueError):
        ttl = 3600
    return {"access_token": token.strip(), "expires_in": ttl if ttl > 0 else 3600}


def _text(value) -> str:
    return value.strip()[:MAX_TEXT] if isinstance(value, str) else ""


def profile_fields(payload) -> dict:
    """协议未给出用户信息 schema，只取常见的名字/主页/头像字段，缺失就留空。"""
    if not isinstance(payload, dict):
        return {}
    data = payload.get("Data") or payload.get("data")
    data = data if isinstance(data, dict) else {}
    merged = {**payload, **data}
    lowered = {str(k).lower(): v for k, v in merged.items()}
    name = _text(lowered.get("fullname") or lowered.get("name"))[:MAX_NAME]
    url = _text(lowered.get("url"))
    avatar = _text(lowered.get("avatar_path") or lowered.get("avatarurl") or lowered.get("avatar"))
    headline = _text(lowered.get("headline"))
    if url and not url.startswith(("https://", "http://")):
        url = ""
    if avatar and not avatar.startswith(("https://", "http://")):
        avatar = ""
    user = {"name": name, "url": url, "avatar": avatar, "headline": headline}
    return {k: v for k, v in user.items() if v}


def fetch_profile(token: str) -> dict:
    """Only establish a session after identifying the authorized account."""
    try:
        response = httpx.get(
            PROFILE_URL,
            headers={"Authorization": f"Bearer {token}", "Accept": "application/json"},
            timeout=8,
        )
        if response.is_success:
            user = profile_fields(response.json())
            if user.get("name"):
                return user
    except (httpx.HTTPError, ValueError, AttributeError):
        pass
    raise OAuthError("profile_failed")


def _landing(cfg: Config, status: str, reason: str = "") -> RedirectResponse:
    query = {"view": "app", "zhihu": status}
    if reason:
        query["reason"] = reason
    response = RedirectResponse(f"{cfg.web_url}/?{urlencode(query)}#profile", status_code=302,
                                headers={"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"})
    response.delete_cookie(STATE_COOKIE, path="/api/auth")
    return response


@router.get("/status")
def status(request: Request, response: Response) -> dict:
    response.headers["Cache-Control"] = "no-store"
    _purge(time.time())
    pending = PENDING.get(request.cookies.get(PENDING_COOKIE, ""))
    session = current_session(request)
    return {
        "provider": "zhihu",
        "configured": config() is not None,
        "logged_in": session is not None,
        "user": session.user if session else None,
        "expires_at": int(session.expires_at) if session else None,
        **({"pending_name": pending[1].user["name"]} if pending else {}),
    }


@router.get("/zhihu/start")
def start(request: Request) -> RedirectResponse:
    cfg = require_config()
    state = secrets.token_urlsafe(24)
    _purge(time.time())
    STARTS.pop(request.cookies.get(STATE_COOKIE, ""), None)
    PENDING.pop(request.cookies.get(PENDING_COOKIE, ""), None)
    STARTS[state] = time.time() + STATE_TTL
    response = RedirectResponse(authorize_url(cfg, state), status_code=302)
    response.set_cookie(
        STATE_COOKIE,
        state,
        max_age=STATE_TTL,
        httponly=True,
        samesite="lax",
        secure=cfg.secure,
        path="/api/auth",
    )
    return response


@router.get("/zhihu/callback")
def callback(
    request: Request,
    authorization_code: str = "",
    code: str = "",
    state: str = "",
    error: str = "",
) -> RedirectResponse:
    cfg = require_config()
    expected = request.cookies.get(STATE_COOKIE, "")
    if STARTS.pop(expected, 0) <= time.time():
        return _landing(cfg, "error", "state_missing")
    if state and state != expected:
        return _landing(cfg, "error", "state_mismatch")
    if error:
        return _landing(cfg, "error", "denied")
    ticket = authorization_code.strip() or code.strip()
    if not ticket:
        return _landing(cfg, "error", "missing_code")
    try:
        token = exchange(ticket, cfg)
        user = fetch_profile(token["access_token"])
    except OAuthError as exc:
        return _landing(cfg, "error", exc.code)
    session = Session(token["access_token"], time.time() + token["expires_in"], user)
    if not state:
        # The provider can omit state. Show the returned account for explicit first-party confirmation.
        pending = secrets.token_urlsafe(32)
        PENDING[pending] = (min(session.expires_at, time.time() + STATE_TTL), session)
        response = _landing(cfg, "confirm")
        response.set_cookie(PENDING_COOKIE, pending, max_age=STATE_TTL, httponly=True,
                            samesite="lax", secure=cfg.secure, path="/api/auth")
        return response
    response = _landing(cfg, "ok")
    _set_session(cfg, request, response, session)
    return response


def _set_session(cfg: Config, request: Request, response: Response, session: Session) -> None:
    SESSIONS.pop(request.cookies.get(SESSION_COOKIE, ""), None)
    sid = secrets.token_urlsafe(32)
    SESSIONS[sid] = session
    response.set_cookie(
        SESSION_COOKIE,
        sid,
        max_age=max(1, int(session.expires_at - time.time())),
        httponly=True,
        samesite="lax",
        secure=cfg.secure,
        path="/",
    )


@router.post("/zhihu/confirm")
def confirm(request: Request, response: Response, accept: bool = True) -> dict:
    cfg = require_config()
    if request.headers.get("origin") != cfg.web_url or request.headers.get("X-LifeLens-Action") != "confirm":
        raise HTTPException(403, "请在 LifeLens 的「我的」页确认账号。")
    pending = PENDING.pop(request.cookies.get(PENDING_COOKIE, ""), None)
    if not pending or pending[0] <= time.time():
        raise HTTPException(409, "本次授权已过期，请重新登录。")
    response.delete_cookie(PENDING_COOKIE, path="/api/auth")
    if accept:
        _set_session(cfg, request, response, pending[1])
    return {"confirmed": accept}


@router.post("/zhihu/logout")
def logout(request: Request, response: Response) -> dict:
    PENDING.pop(request.cookies.get(PENDING_COOKIE, ""), None)
    response.delete_cookie(PENDING_COOKIE, path="/api/auth")
    sid = request.cookies.get(SESSION_COOKIE, "")
    if sid:
        SESSIONS.pop(sid, None)
    response.delete_cookie(SESSION_COOKIE, path="/")
    return {"provider": "zhihu", "logged_in": False}
