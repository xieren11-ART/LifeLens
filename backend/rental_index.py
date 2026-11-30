"""Read short cached excerpts from Exa's public, rate-limited search index."""
from __future__ import annotations

import json
from functools import lru_cache
from time import monotonic

import httpx

TOOL = "web_search_advanced_exa"
ENDPOINT = "https://mcp.exa.ai/mcp?tools=" + TOOL


def read_items(response: httpx.Response) -> list[dict]:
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
        for row in data["results"]:
            items.append({"url": row["url"], "title": row["title"],
                          "excerpt": " ".join(row.get("highlights") or [])})
    return items


@lru_cache(maxsize=64)
def _lookup(query: str, time_window: int) -> list[dict]:
    # Only searches that complete are cached. Limit traffic during a demo.
    args = {
        "query": query, "numResults": 50, "type": "lite",
        "includeDomains": ["propertyguru.com.sg/listing/"],
        "enableHighlights": True, "highlightsMaxCharacters": 900,
    }
    response = httpx.post(
        ENDPOINT, headers={"Accept": "application/json, text/event-stream"},
        json={"jsonrpc": "2.0", "id": 1, "method": "tools/call",
              "params": {"name": TOOL, "arguments": args}}, timeout=15,
    )
    return read_items(response)


def search_index(query: str) -> dict:
    try:
        items = _lookup(query, int(monotonic() // 300))
    except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError):
        return {"status": "failed", "items": []}
    return {"status": "ok" if items else "empty", "items": items}
