"""代表已授权的知乎用户读取其公开创作与收藏。

必须同时具备：开放平台 Access Secret（鉴权调用方）与当前会话里的 OAuth token
（指明被代表的用户）。会话 token 过期或鉴权失败时直接停止，不回退到 Secret 所属账号。
"""

from __future__ import annotations

import time

import httpx
from fastapi import APIRouter, HTTPException, Query, Request

from zhihu_oauth import current_session

BASE = "https://developer.zhihu.com/api/v1/user"
MAX_LIMIT = 20
MESSAGES = {
    "login_required": "需要先用知乎登录。",
    "expired": "知乎登录已过期，请重新登录。",
    "unconfigured": "服务端尚未配置知乎 Access Secret。",
    "denied": "知乎鉴权失败或该账号未授权这部分数据。",
    "limited": "知乎接口暂时限流或额度已用完，请稍后再试。",
    "failed": "本次未能取得知乎数据，请稍后重试。",
}

router = APIRouter(prefix="/api/zhihu", tags=["zhihu"])


def _secret() -> str:
    import os

    return os.environ.get("ZHIHU_ACCESS_SECRET", "").strip()


def _fetch(path: str, params: dict, token: str, secret: str) -> tuple[str, list]:
    try:
        response = httpx.get(
            BASE + path,
            params=params,
            headers={
                "Authorization": f"Bearer {secret}",
                "X-OAuth-Token": token,
                "X-Request-Timestamp": str(int(time.time())),
                "Content-Type": "application/json",
            },
            timeout=10,
        )
        if response.status_code in (401, 403):
            return "denied", []
        if response.status_code == 429:
            return "limited", []
        body = response.json()
        code = body.get("Code") if isinstance(body, dict) else None
        if code == 20001:
            return "denied", []
        if code in (30001, 30002):
            return "limited", []
        if not response.is_success or code != 0:
            return "failed", []
        items = (body.get("Data") or {}).get("Items")
    except (httpx.HTTPError, ValueError, AttributeError):
        return "failed", []
    return ("ok", items) if isinstance(items, list) else ("failed", [])


def _clean(value, size: int) -> str:
    return value.strip()[:size] if isinstance(value, str) else ""


def _link(value) -> str:
    text = _clean(value, 300)
    return text if text.startswith(("https://", "http://")) else ""


def _ready(request: Request) -> tuple[dict, str, str]:
    session = current_session(request)
    if session is None:
        raise HTTPException(401, MESSAGES["login_required"])
    if session.expires_at <= time.time():
        raise HTTPException(401, MESSAGES["expired"])
    secret = _secret()
    if not secret:
        raise HTTPException(503, MESSAGES["unconfigured"])
    return session.user, session.token, secret


@router.get("/me/contents")
def my_contents(
    request: Request,
    limit: int = Query(10, ge=1, le=MAX_LIMIT),
    offset: int = Query(0, ge=0),
) -> dict:
    user, token, secret = _ready(request)
    status, rows = _fetch(
        "/contents",
        {"ContentType": "all", "Limit": limit, "Offset": offset, "SortField": "ts", "SortOrder": "desc"},
        token,
        secret,
    )
    if status != "ok":
        raise HTTPException(401 if status == "denied" else 503, MESSAGES[status])
    items = [
        {
            "type": _clean(row.get("ContentType"), 20),
            "title": _clean(row.get("Title"), 160),
            "summary": _clean(row.get("Summary"), 300),
            "url": _link(row.get("Url")),
        }
        for row in rows
        if isinstance(row, dict) and _clean(row.get("Title"), 160)
    ]
    return {"provider": "zhihu", "user": user, "items": items}


@router.get("/me/favorites")
def my_favorites(request: Request, limit: int = Query(10, ge=1, le=MAX_LIMIT)) -> dict:
    user, token, secret = _ready(request)
    status, rows = _fetch("/collections", {"Limit": limit}, token, secret)
    if status != "ok":
        raise HTTPException(401 if status == "denied" else 503, MESSAGES[status])
    items = [
        {
            "type": _clean(row.get("ContentType"), 20),
            "title": _clean(row.get("Title"), 160),
            "summary": _clean(row.get("Summary"), 300),
            "url": _link(row.get("Url")),
            "author": _clean((row.get("Author") or {}).get("Name"), 60) if isinstance(row.get("Author"), dict) else "",
        }
        for row in rows
        if isinstance(row, dict) and _clean(row.get("Title"), 160)
    ]
    return {"provider": "zhihu", "user": user, "items": items}
