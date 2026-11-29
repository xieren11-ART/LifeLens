"""可选的模型适配。模型只提议原文片段和资料 ID，不提供链接。"""

from __future__ import annotations

import json
import os
import re
import time

import httpx

PUBLIC_ERROR = "分析暂时失败，请重试"
ZHIDA_URL = "https://developer.zhihu.com/v1/chat/completions"
ZHIDA_MODEL = "zhida-fast-1p5"


class ModelError(Exception):
    def __init__(self, message: str = PUBLIC_ERROR):
        super().__init__(message)


_FENCE = re.compile(r"^```(?:json)?\s*|\s*```$", re.IGNORECASE)

_SYSTEM_PROMPT = (
    "你只从给定资料中选择记录。回复一个 JSON 对象，不要写其他文字。"
    '格式：{"candidates":[{"quote":"必须是用户原文中的连续片段","record_id":"资料 id"}]}。'
    "没有适用资料时 candidates 为空数组。"
    "不要编造链接、金额或资料 id。否定句不要当成对方提出了付款要求。"
)

_GAP_SYSTEM = (
    "用简短中文回复用户，帮助他核实这段租房文字。"
    "不要写违法、诈骗、已验证安全、规定要求。"
    "如果下面某条资料适用，在最后单独一行写 record_id: 资料id，否则不要写这一行。"
    "不要编造链接、金额或资料 id。"
)


def parse_candidates(content: str) -> list[dict]:
    if not isinstance(content, str):
        raise ModelError()
    text = _FENCE.sub("", content.strip())
    try:
        data = json.loads(text)
    except json.JSONDecodeError as exc:
        raise ModelError() from exc
    if isinstance(data, dict):
        data = data.get("candidates", data.get("quotes"))
    if not isinstance(data, list):
        raise ModelError()
    return [item for item in data if isinstance(item, dict)]


def _catalog(records: list[dict]) -> str:
    brief = []
    for record in records:
        brief.append(
            {
                "id": record.get("id"),
                "type": record.get("type"),
                "supports": record.get("supports"),
                "keywords": record.get("keywords") or [],
            }
        )
    return json.dumps(brief, ensure_ascii=False)


def propose(text: str, records: list[dict]) -> list[dict]:
    base = os.environ.get("MODEL_BASE_URL", "").strip().rstrip("/")
    key = os.environ.get("MODEL_API_KEY", "").strip()
    name = os.environ.get("MODEL_NAME", "").strip()
    if not base or not key or not name:
        raise ModelError()
    url = base if base.endswith("/chat/completions") else f"{base}/chat/completions"
    payload = {
        "model": name,
        "temperature": 0,
        "messages": [
            {"role": "system", "content": _SYSTEM_PROMPT},
            {
                "role": "user",
                "content": "资料：\n" + _catalog(records) + "\n\n待分析文字：\n" + text,
            },
        ],
    }
    return parse_candidates(_chat(url, key, payload))


def propose_gap(text: str, records: list[dict]) -> list[dict]:
    secret = os.environ.get("ZHIHU_ACCESS_SECRET", "").strip()
    if not secret or not str(text or "").strip():
        return []
    payload = {
        "model": ZHIDA_MODEL,
        "stream": False,
        "messages": [
            {"role": "system", "content": _SYSTEM_PROMPT},
            {
                "role": "user",
                "content": "资料：\n" + _catalog(records) + "\n\n待分析文字：\n" + text,
            },
        ],
    }
    try:
        return parse_candidates(_chat(ZHIDA_URL, secret, payload, timestamp=True))
    except ModelError:
        return []


def answer_gap(text: str, records: list[dict], history: list[dict] | None = None) -> dict:
    current = str(text or "").strip()
    secret = os.environ.get("ZHIHU_ACCESS_SECRET", "").strip()
    if not secret or not current:
        return {"status": "skipped", "text": ""}
    payload = {
        "model": ZHIDA_MODEL,
        "stream": False,
        "messages": [
            {"role": "system", "content": _GAP_SYSTEM},
            *_prior_messages(history),
            {
                "role": "user",
                "content": "资料：\n" + _catalog(records) + "\n\n待分析文字：\n" + current,
            },
        ],
    }
    try:
        content = _chat(ZHIDA_URL, secret, payload, timestamp=True)
    except ModelError:
        return {"status": "failed", "text": ""}
    reply = str(content or "").strip()
    if not reply:
        return {"status": "empty", "text": ""}
    return {"status": "ok", "text": reply}


def _prior_messages(history: list[dict] | None) -> list[dict]:
    items = []
    for item in history or []:
        if not isinstance(item, dict):
            continue
        role = str(item.get("role") or "").strip().lower()
        content = str(item.get("content") or "").strip()
        if role in ("user", "assistant") and content:
            items.append({"role": role, "content": content})
    if items and items[-1]["role"] == "user":
        items = items[:-1]
    return items[-6:]


def _chat(url: str, key: str, payload: dict, *, timestamp: bool = False) -> str:
    headers = {"Authorization": f"Bearer {key}"}
    if timestamp:
        headers["X-Request-Timestamp"] = str(int(time.time()))
    try:
        response = httpx.post(
            url,
            headers=headers,
            json=payload,
            timeout=20.0,
        )
        response.raise_for_status()
        body = response.json()
        return body["choices"][0]["message"]["content"]
    except ModelError:
        raise
    except (httpx.HTTPError, json.JSONDecodeError, KeyError, IndexError, TypeError) as exc:
        raise ModelError() from exc
