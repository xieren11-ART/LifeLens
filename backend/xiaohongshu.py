"""Find publicly indexed Xiaohongshu notes about renting and living in Singapore."""
from __future__ import annotations

import json
import re
from functools import lru_cache
from html import unescape
from time import monotonic
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

import httpx

SOURCE = "xiaohongshu"
TOOL = "web_search_advanced_exa"
ENDPOINT = "https://mcp.exa.ai/mcp?tools=" + TOOL
NOTE_PATH = re.compile(r"/(?:explore|discovery/item)/([0-9a-f]{24})/?", re.I)
SINGAPORE = re.compile(r"新加坡|狮城|坡岛|🇸🇬|singapore|(?<![a-z])sg(?![a-z])", re.I)
AREAS = {
    "NUS": r"新加坡国立大学|(?<![美英中法国韩德泰])国大(?!学)|(?<![a-z])nus(?![a-z])|national university of singapore",
    "NTU": r"南洋理工|(?<![a-z])ntu(?![a-z])|nanyang technological",
    "金文泰": r"金文泰|clementi", "裕廊": r"裕廊|jurong",
    "女皇镇": r"女皇镇|queenstown", "淡滨尼": r"淡滨尼|tampines",
    "波那维斯达": r"波那维斯达|buona vista", "兀兰": r"兀兰|woodlands",
}
TOPICS = {
    "租房": r"租房|租屋|租住|租金|房租|找房|看房|房源|合租|整租|转租|单间|公寓|房东|租约|押金|订金|宿舍|rental|rent\b|housing",
    "公共交通": r"公交|公共交通|地铁|通勤|巴士|交通卡|mrt\b|commut|public transport",
    "生活开销": r"生活费|生活开销|生活成本|物价|日常开销|cost of living",
    "饮食": r"吃饭|饮食|美食|食堂|小贩中心|买菜|超市|hawker|grocer",
    "手机卡": r"手机卡|流量卡|电话卡|sim card",
    "留学生活": r"留学生活|校园生活|开学准备|留学日常|student life",
}


def matches(text: str, patterns: dict[str, str]) -> list[str]:
    return [name for name, pattern in patterns.items() if re.search(pattern, text, re.I)]


def note_link(raw: str) -> tuple[str, str] | None:
    try:
        url = urlsplit(raw)
    except ValueError:
        return None
    if url.scheme != "https" or url.netloc.lower() not in {"www.xiaohongshu.com", "xiaohongshu.com"}:
        return None
    match = NOTE_PATH.fullmatch(url.path)
    if not match:
        return None
    share = [(k, v) for k, v in parse_qsl(url.query) if k in {"xsec_token", "xsec_source"}]
    return match[1].lower(), urlunsplit(("https", "www.xiaohongshu.com", url.path, urlencode(share), ""))


def note_text(value: str) -> str:
    return " ".join(re.sub(r"<[^>]*>", " ", unescape(value)).split())


def select_notes(rows: list[dict], areas: list[str], topics: list[str]) -> list[tuple[str, str, str, str]]:
    picked = {}
    for row in rows:
        link = note_link(str(row.get("url") or ""))
        title = re.sub(r"\s*[-|]\s*(?:小红书|REDnote)\s*$", "", note_text(str(row.get("title") or "")), flags=re.I)
        if not link or not title or title in {"小红书", "小红书 - 你的生活指南", "小红书安全验证", "登录小红书"}:
            continue
        passage = note_text(" ".join(s for s in (row.get("highlights") or []) if isinstance(s, str)))
        content = title + " " + passage
        found = matches(content, AREAS)
        local = [area for area in areas if area in found]
        if not SINGAPORE.search(content) and not found:
            continue
        if areas and found and not local:
            continue
        if not topics or not all(re.search(TOPICS[t], content, re.I) for t in topics):
            continue
        label = ("提及 " + "、".join(local)) if local else "新加坡生活参考"
        priority = (int(bool(local)), sum(bool(re.search(TOPICS[t], title, re.I)) for t in topics))
        key, url = link
        if key not in picked or priority > picked[key][0]:
            picked[key] = (priority, (title, url, label, passage[:500]))
    return [note for _, note in sorted(picked.values(), key=lambda item: item[0], reverse=True)]


@lru_cache(maxsize=64)
def search_index(query: str, window: int) -> list[dict]:
    args = {"query": query, "numResults": 50, "type": "lite",
            "includeDomains": ["xiaohongshu.com/explore/", "xiaohongshu.com/discovery/item/"],
            "enableHighlights": True, "highlightsMaxCharacters": 500}
    response = httpx.post(ENDPOINT, headers={"Accept": "application/json, text/event-stream"},
                          json={"jsonrpc": "2.0", "id": 1, "method": "tools/call",
                                "params": {"name": TOOL, "arguments": args}}, timeout=15)
    response.raise_for_status()
    if "text/event-stream" in response.headers.get("content-type", ""):
        events = (json.loads(line[5:]) for line in response.text.splitlines() if line.startswith("data:"))
        payload = next((e for e in events if e.get("id") == 1), {})
    else:
        payload = response.json()
    result = payload["result"]
    if result.get("isError"):
        raise ValueError("Note index unavailable")
    for block in result["content"]:
        if block.get("type") == "text":
            rows = json.loads(block["text"])["results"]
            if isinstance(rows, list):
                return [row for row in rows if isinstance(row, dict)]
    raise ValueError("Missing note index results")


def note_alerts(text: str) -> list[dict]:
    areas = matches(text, AREAS)
    topics = matches(text, TOPICS)
    query = " ".join(["新加坡", *areas, *topics])
    notes = []
    if not topics:
        status = "可以输入租房、通勤、生活开销等话题，或直接到小红书搜索。"
    else:
        try:
            notes = select_notes(search_index(query, int(monotonic() // 300)), areas, topics)
        except (httpx.HTTPError, ValueError, TypeError, KeyError, AttributeError):
            status = "公开笔记搜索暂不可用，可以到小红书继续搜索。"
        else:
            status = (f"公开索引中找到 {len(notes)} 篇相关笔记。" if notes
                      else "公开索引中未找到相关笔记，可以到小红书继续搜索。")
    native_url = "https://www.xiaohongshu.com/search_result?" + urlencode({"keyword": query})
    header = {"quote": text.strip(), "message": status, "sources": [
        {"type": "xiaohongshu_search", "title": "到小红书继续搜索", "url": native_url}]}
    return [header, *({"quote": text.strip(), "message": label, "_passage": passage, "sources": [
        {"type": "xiaohongshu_note", "title": title, "url": url}]} for title, url, label, passage in notes)]
