"""Read short cached excerpts from Exa's public, rate-limited search index."""
from __future__ import annotations

import json
import re
from functools import lru_cache
from time import monotonic

import httpx

TOOL = "web_search_advanced_exa"
ENDPOINT = "https://mcp.exa.ai/mcp?tools=" + TOOL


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


@lru_cache(maxsize=64)
def public_rows(query: str, domains: tuple[str, ...], count: int, length: int, mode: str, window: int) -> list[dict]:
    # Only searches that complete are cached. Limit traffic during a demo.
    args = {
        "query": query, "numResults": count, "type": mode,
        "includeDomains": list(domains),
        "textMaxCharacters": length,
    }
    response = httpx.post(
        ENDPOINT, headers={"Accept": "application/json, text/event-stream"},
        json={"jsonrpc": "2.0", "id": 1, "method": "tools/call",
              "params": {"name": TOOL, "arguments": args}}, timeout=15,
    )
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
        rows = public_rows(query, domains, 20, 1800, "auto", int(monotonic() // 300))
        items = listing_items(rows)
    except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError):
        return {"status": "failed", "items": []}
    return {"status": "ok" if items else "empty", "items": items}


def search_index(query: str) -> dict:
    try:
        rows = public_rows(query, ("propertyguru.com.sg/listing/",), 50, 8000, "lite", int(monotonic() // 300))
        items = listing_items(rows)
    except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError):
        return {"status": "failed", "items": []}
    return {"status": "ok" if items else "empty", "items": items}
