"""可选的模型适配。模型只提议原文片段和资料 ID，不提供链接。"""

from __future__ import annotations

import json
import os
import re

import httpx

PUBLIC_ERROR = "分析暂时失败，请重试"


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


def _chat(url: str, key: str, payload: dict) -> str:
    try:
        response = httpx.post(
            url,
            headers={"Authorization": f"Bearer {key}"},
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
