"""Search the selected sites with DeepSeek when configured, or with Exa."""
from __future__ import annotations

import json
import os
import re
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from threading import Lock
from time import monotonic
from urllib.parse import urlsplit

import httpx

import listing_cache

TOOL = "web_search_advanced_exa"
ENDPOINT = "https://mcp.exa.ai/mcp?tools=" + TOOL
DEEPSEEK_SEARCH = "https://api.deepseek.com/v1/tools/search"
_listing_pool = ThreadPoolExecutor(max_workers=4, thread_name_prefix="listing-index")
# A city-wide and a campus search may miss the same cache entry concurrently.
# Identical lookups take the same lock; unrelated queries can run in parallel.
_listing_locks = tuple(Lock() for _ in range(64))


class IndexRateLimited(ValueError):
    pass


# The two providers have independent rate limits.
_retry_after: dict[str, float] = {}


def search_provider() -> str:
    return "deepseek" if os.getenv("DEEPSEEK_API_KEY", "").strip() else "exa"


def result_rows(response: httpx.Response) -> list[dict]:
    response.raise_for_status()
    if "text/event-stream" in response.headers.get("content-type", ""):
        events = [json.loads(line[5:]) for line in response.text.splitlines() if line.startswith("data:")]
        reply = next((event for event in events if event.get("id") == 1), {})
    else:
        reply = response.json()
    result = reply.get("result") or {}
    if result.get("isError") or not result.get("content"):
        raise ValueError("Search unavailable")
    items = []
    for block in result["content"]:
        if block.get("type") != "text":
            continue
        data = json.loads(block["text"])
        if not isinstance(data["results"], list):
            raise ValueError("Invalid index results")
        items.extend(row for row in data["results"] if isinstance(row, dict))
    return items


def deepseek_rows(response: httpx.Response, domains: tuple[str, ...], length: int) -> list[dict]:
    response.raise_for_status()
    results = response.json()["results"]
    if not isinstance(results, list):
        raise ValueError("Invalid DeepSeek search results")
    scopes = [urlsplit("https://" + domain) for domain in domains]
    rows = []
    for row in results:
        if not isinstance(row, dict) or not isinstance(row.get("url"), str) or not row.get("title"):
            continue
        try:
            url = urlsplit(row["url"])
            host = url.hostname or ""
        except ValueError:
            continue
        if url.scheme not in ("https", "http") or not any(
            (host == scope.netloc or host.endswith("." + scope.netloc)) and url.path.startswith(scope.path)
            for scope in scopes
        ):
            continue
        passage = row.get("content") or row.get("snippet") or ""
        rows.append({"title": row["title"], "url": row["url"], "text": passage[:length]})
    return rows


def exa_search(query: str, domains: tuple[str, ...], count: int, length: int, mode: str) -> httpx.Response:
    args = {
        "query": query, "numResults": count, "type": mode,
        "includeDomains": list(domains),
        "textMaxCharacters": length,
    }
    headers = {"Accept": "application/json, text/event-stream"}
    if api_key := os.getenv("EXA_API_KEY", "").strip():
        headers["x-api-key"] = api_key
    return httpx.post(
        ENDPOINT, headers=headers,
        json={"jsonrpc": "2.0", "id": 1, "method": "tools/call",
              "params": {"name": TOOL, "arguments": args}}, timeout=15,
    )


@lru_cache(maxsize=64)
def public_rows(query: str, domains: tuple[str, ...], count: int, length: int, mode: str, window: int, provider: str) -> list[dict]:
    if monotonic() < _retry_after.get(provider, 0.0):
        raise IndexRateLimited()
    if provider == "deepseek":
        sites = " OR ".join("site:" + scope.split("/", 1)[0] for scope in domains)
        # DeepSeek accepts up to 128 Unicode characters, including site operators.
        terms = " ".join(query.split())[:127 - len(sites)].rstrip()
        response = httpx.post(
            DEEPSEEK_SEARCH, headers={"Authorization": "Bearer " + os.environ["DEEPSEEK_API_KEY"].strip()},
            json={"query": f"{terms} {sites}", "count": count, "need_content": True}, timeout=15,
        )
    else:
        response = exa_search(query, domains, count, length, mode)
    if response.status_code == 429:
        delay = response.headers.get("Retry-After", "")
        if delay.isascii() and delay.isdigit() and len(delay) <= 9:
            _retry_after[provider] = max(_retry_after.get(provider, 0.0), monotonic() + int(delay))
        raise IndexRateLimited()
    if provider == "deepseek":
        return deepseek_rows(response, domains, length)
    return result_rows(response)


def listing_items(rows: list[dict]) -> list[dict]:
    items = []
    for row in rows:
        # Keep the indexed advert's details and description. FAQ, area guides
        # and recommended properties are not evidence about this listing.
        text = re.split(r"(?im)^#{1,5}\s+(?:FAQs?\b|similar (?:listings|properties)|recommended (?:listings|properties)|Singapore Popular Areas)", row.get("text") or "", maxsplit=1)[0]
        items.append({"url": row["url"], "title": row["title"],
                      "excerpt": text.strip() or " ".join(row.get("highlights") or [])})
    return items


def search_sites(query: str, domains: tuple[str, ...]) -> dict:
    if not domains:
        return {"status": "skipped", "items": []}
    try:
        rows = public_rows(query, domains, 20, 1800, "auto", int(monotonic() // 300), search_provider())
        items = listing_items(rows)
    except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError):
        return {"status": "failed", "items": []}
    return {"status": "ok" if items else "empty", "items": items}


def _live_listings(query: str) -> dict:
    try:
        provider = search_provider()
        window = int(monotonic() // 300)
        with _listing_locks[hash((provider, query)) % len(_listing_locks)]:
            rows = public_rows(query, ("propertyguru.com.sg/listing/",), 50, 8000, "lite", window, provider)
        items = listing_items(rows)
    except IndexRateLimited:
        return {"status": "rate_limited", "items": []}
    except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError):
        return {"status": "failed", "items": []}
    return {"status": "ok" if items else "empty", "items": items}


def search_index(query: str, *area_queries: str) -> dict:
    if area_queries:
        batches = list(_listing_pool.map(_live_listings, (query, *area_queries)))
    else:
        batches = [_live_listings(query)]
    errors = [b["status"] for b in batches if b["status"] in {"rate_limited", "failed"}]
    items = [item for batch in batches for item in batch["items"]]
    if not errors:
        listing_cache.save(query, items)
        return {"status": "ok" if items else "empty", "items": items}
    if items:
        # Preserve the last complete snapshot if only some areas could be searched.
        return {"status": "ok", "items": items, "partial": True}
    failure = "rate_limited" if "rate_limited" in errors else "failed"
    snapshot = listing_cache.recent(query)
    if snapshot:
        return {**snapshot, "cause": failure}
    return {"status": failure, "items": []}
