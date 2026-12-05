"""知乎搜索。只读 ZHIHU_ACCESS_SECRET，不记录密钥和正文。"""

from __future__ import annotations

import hashlib
import logging
import os
import re
import time
from datetime import date

import httpx
from urllib.parse import urlsplit

from guide_topic import GuideTopic, reading_area, discovery_query, is_rental_reading
from propertyguru import CampusMatch, locations
from rental_index import search_sites

logger = logging.getLogger(__name__)

SEARCH_URL = "https://developer.zhihu.com/api/v1/content/zhihu_search"
GLOBAL_URL = "https://developer.zhihu.com/api/v1/content/global_search"
UNAVAILABLE = "可到知乎继续查找相关回答。"

_SENTENCE = re.compile(r"(?<=[。！？!?])\s*")
_EMPH = re.compile(r"</?em>", re.IGNORECASE)
_cache: dict[tuple[str, ...], dict] = {}


def clear_cache() -> None:
    _cache.clear()


def _secret_mark(secret: str) -> str:
    return hashlib.sha256(secret.encode()).hexdigest()[:16]


def first_sentences(content: str, limit: int = 2) -> str:
    plain = _EMPH.sub("", str(content or ""))
    pieces = [part.strip() for part in _SENTENCE.split(plain.strip()) if part.strip()]
    return "".join(pieces[:limit])


def search_zhihu(query: str, get=None) -> dict:
    return _search(SEARCH_URL, query, {"Query": query.strip(), "Count": 10}, get)


def public_rental_answers(query: str) -> list[dict]:
    """Use the independent public index when the platform has no relevant answer."""
    places = locations(query)
    topic = GuideTopic(query)
    def articles(items):
        answers = []
        for item in items:
            try:
                url = urlsplit(item["url"])
            except (ValueError, KeyError):
                continue
            if (url.scheme not in {"http", "https"} or url.netloc not in {"www.zhihu.com", "zhuanlan.zhihu.com", "zhihu.com"}
                    or not re.fullmatch(r"/(?:question/\d+(?:/answer/\d+)?|(?:en/)?answer/\d+|p/\d+|tardis/bd/art/\d+)/?", url.path)):
                continue
            passage = item.get("passage") or item.get("excerpt") or ""
            passage = re.split(r"(?im)^\s*(?:Other answers under this question|更多回答|其他回答|相关推荐)\s*$", passage)[0].strip()
            title = item.get("title") or ""
            if (passage and is_rental_reading(title, passage, topic)
                    and reading_area(places, title, passage) != CampusMatch.OTHER):
                answers.append({**item, "passage": passage})
        return answers
    native = articles(search_global(query, ("www.zhihu.com", "zhuanlan.zhihu.com"))["items"])
    def matches_request(item):
        content = item["title"] + " " + (item.get("passage") or item.get("excerpt") or "")
        return (not places or reading_area(places, item["title"], content) == CampusMatch.REQUESTED) and (not topic.focused or topic.score(content))
    if any(matches_request(item) for item in native):
        return native
    indexed = articles(search_sites(discovery_query(query, places), ("zhihu.com",))["items"])
    return indexed + native


def search_global(query: str, hosts=None, get=None) -> dict:
    text = query.strip()
    params = {"Query": text, "Count": 20}
    if hosts is not None:
        if not hosts:
            return {"status": "skipped", "items": []}
        params["Filter"] = " OR ".join(f'host=="{host}"' for host in hosts)
    return _search(GLOBAL_URL, text, params, get)


def _search(url: str, query: str, params: dict, get=None) -> dict:
    text = query.strip()
    secret = os.environ.get("ZHIHU_ACCESS_SECRET", "").strip()
    if not text or not secret:
        return {"status": "skipped", "items": []}
    key = (date.today().isoformat(), _secret_mark(secret), url, text, str(params.get("Filter") or ""))
    cached = _cache.get(key)
    if cached is not None:
        return cached
    getter = get or _http_get
    try:
        status_code, body = getter(
            url,
            {
                "Authorization": f"Bearer {secret}",
                "X-Request-Timestamp": str(int(time.time())),
                "Content-Type": "application/json",
            },
            params,
        )
    except (httpx.HTTPError, ValueError, TypeError) as exc:
        logger.info("zhihu search unavailable error=%s", type(exc).__name__)
        result = {"status": "failed", "items": []}
    else:
        result = _interpret(status_code, body)
        if result["status"] == "failed":
            code = body.get("Code") if isinstance(body, dict) else None
            logger.info("zhihu search unavailable http=%s code=%s", status_code, code)
    if result["status"] != "failed":
        _cache[key] = result
    return result


def _http_get(url: str, headers: dict, params: dict) -> tuple[int, dict]:
    response = httpx.get(url, headers=headers, params=params, timeout=20.0)
    body = response.json()
    if url == GLOBAL_URL and isinstance(body, dict) and body.get("Code") == 30001:
        time.sleep(1.1)
        headers = {**headers, "X-Request-Timestamp": str(int(time.time()))}
        response = httpx.get(url, headers=headers, params=params, timeout=20.0)
        body = response.json()
    if not isinstance(body, dict):
        raise ValueError("知乎返回不是对象")
    return response.status_code, body


def _interpret(status_code: int, body: dict) -> dict:
    if status_code != 200 or not isinstance(body, dict) or body.get("Code") != 0:
        return {"status": "failed", "items": []}
    data = body.get("Data")
    raw_items = data.get("Items") if isinstance(data, dict) else None
    if not isinstance(raw_items, list) or not raw_items:
        return {"status": "empty", "items": []}
    items = []
    seen: set[str] = set()
    for raw in raw_items:
        item = _post(raw)
        if item is None or item["id"] in seen:
            continue
        seen.add(item["id"])
        items.append(item)
    if not items:
        return {"status": "empty", "items": []}
    return {"status": "ok", "items": items}


def _post(raw: object) -> dict | None:
    if not isinstance(raw, dict):
        return None
    title = str(raw.get("Title") or "").strip()
    url = str(raw.get("Url") or "").strip()
    if not title or not url.startswith(("http://", "https://")):
        return None
    content_id = str(raw.get("ContentID") or url)
    return {
        "id": content_id,
        "title": title,
        "author": str(raw.get("AuthorName") or "").strip() or "知乎网友",
        "excerpt": first_sentences(str(raw.get("ContentText") or "")),
        "passage": _EMPH.sub("", str(raw.get("ContentText") or ""))[:1800],
        "url": url,
    }
