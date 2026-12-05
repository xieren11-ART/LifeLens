"""Read-only retrieval of rental guidance from Zhihu's knowledge API."""
import os
import re
import time
from urllib.parse import urlsplit

import httpx

from propertyguru import CampusMatch, campus_match, locations
from guide_topic import GuideTopic, HOUSING, SINGAPORE, TOPICS

SOURCE = "zhihu_knowledge"
STATUS = "zhihu_knowledge_status"
URL = "https://developer.zhihu.com/api/v1/knowledge/search"
GUIDANCE = re.compile(r"避坑|防骗|押金|订金|定金|合同|签约|租约|注意|核实|清单|指南|攻略|退租|退房|风险|看房前|租房流程")
SPECIFIC_LISTING = re.compile(r"第[零〇一二两三四五六七八九十百0-9]+[间套条个]|(?:这|那|哪)(?:一)?(?:套|间|条|几套|几间|几条|个房源)|这批|挂牌上")
MESSAGES = {
    "unrelated": "知识库返回了资料，但没有匹配这条租房问题的片段。",
    "empty": "知乎知识库本次没有找到相关资料。",
    "unconfigured": "服务端尚未配置知乎 Access Secret。",
    "denied": "知乎知识库鉴权失败或无访问权限。请确认密钥，并登录直答知识库完成首次初始化。",
    "limited": "知乎知识库暂时限流或额度已用完，请稍后再试或查看账号额度。",
    "failed": "本次未能取得知乎知识库资料，请稍后重试。",
}


def source_url(value):
    if isinstance(value, str):
        try:
            url = urlsplit(value)
            if url.scheme in {"https", "http"} and url.hostname and not url.username and not url.password:
                return value
        except ValueError:
            pass
    return ""


def search(question: str) -> tuple[str, list[dict]]:
    secret = os.environ.get("ZHIHU_ACCESS_SECRET", "").strip()
    if not secret:
        return "unconfigured", []
    ids = [s.strip() for s in os.environ.get("ZHIHU_KNOWLEDGE_BASE_IDS", "").split(",") if s.strip()]
    scope = {"KnowledgeBaseIDs": ids} if ids else {"RecallScopes": ["public"]}
    query = question if "新加坡" in question else "新加坡租房：" + question
    try:
        response = httpx.post(URL, json={"Query": query, **scope, "Limit": 3}, headers={
            "Authorization": f"Bearer {secret}", "X-Request-Timestamp": str(int(time.time()))}, timeout=10)
        if response.status_code in (401, 403):
            return "denied", []
        if response.status_code == 429:
            return "limited", []
        body = response.json()
        code = body.get("Code") if isinstance(body, dict) else None
        if code == 20001:
            return "denied", []
        if code == 30001:
            return "limited", []
        if not response.is_success or code != 0:
            return "failed", []
        rows = body.get("Data", {}).get("Items")
    except (httpx.HTTPError, ValueError, AttributeError):
        return "failed", []
    if not isinstance(rows, list):
        return "failed", []
    places = locations(question)
    topic = GuideTopic(question)
    docs = []
    seen = set()
    for row in rows:
        if not isinstance(row, dict):
            continue
        title, snippets = row.get("DocName"), row.get("Content")
        if not isinstance(title, str) or not title.strip() or not isinstance(snippets, list):
            continue
        relevant = []
        for snippet in snippets:
            if not isinstance(snippet, str) or not snippet.strip():
                continue
            if campus_match(places, title, snippet) == CampusMatch.OTHER:
                continue
            evidence = title + " " + snippet
            if not HOUSING.search(evidence) or (not ids and not SINGAPORE.search(evidence)):
                continue
            if topic.focused and not topic.score(evidence):
                continue
            relevant.append(snippet.strip())
        passage = "\n".join(dict.fromkeys(relevant))[:1600]
        url = source_url(row.get("OriginUrl"))
        key = (str(row.get("KnowledgeBaseID") or ""), str(row.get("RecallContentID") or "") or url or (title.strip(), passage))
        if passage and key not in seen:
            docs.append({"id": len(docs) + 1, "kind": "知乎知识库", "title": title.strip(), "url": url, "passage": passage})
            seen.add(key)
    if docs:
        return "ok", docs
    return ("unrelated" if rows else "empty"), []


def key_sentences(passage, topic):
    """Select verbatim excerpts, keeping the selected sentences in reading order."""
    candidates = []
    word_matches = [re.compile(re.escape(word), re.I) for word in sorted(topic.words, key=lambda w: (-len(w), w))]
    patterns = (*topic.patterns, *word_matches, HOUSING, *TOPICS)
    # Keep an immediately following qualification with the statement it limits.
    parts = re.split(r"(?:(?<=[。！？!?])|(?<=\.)\s+(?=[A-Z])|\n+)(?!\s*(?:但|不过|除非|However\b|Unless\b|But\b))", passage)
    for sentence in dict.fromkeys(part.strip() for part in parts):
        if not 4 <= len(sentence) <= 180:
            continue
        score = topic.score(sentence)
        focus = next((m.group() for p in patterns if (m := p.search(sentence))), "")
        if score or focus:
            candidates.append((score, bool(HOUSING.search(sentence)), sentence, focus))
    best = sorted(candidates, key=lambda c: (c[0], c[1]), reverse=True)
    selected = []
    remaining = 180
    for score, _, sentence, focus in best:
        if best[0][0] and not score:
            break
        if len(sentence) <= remaining:
            selected.append({"text": sentence, "focus": focus})
            remaining -= len(sentence)
        if len(selected) == 2:
            break
    return sorted(selected, key=lambda point: passage.index(point["text"]))


def search_alerts(question: str) -> list[dict]:
    status, docs = search(question)
    message = f"检索到 {len(docs)} 篇知识库资料。" if docs else MESSAGES[status]
    alerts = [{"quote": question, "message": message, "_kb_status": status,
               "sources": [{"type": STATUS, "title": "知乎知识库", "url": ""}]}]
    topic = GuideTopic(question)
    for doc in docs:
        alerts.append({"quote": question, "message": doc["passage"], "_passage": doc["passage"],
                       "highlights": key_sentences(doc["passage"], topic),
                       "sources": [{"type": SOURCE, "title": doc["title"], "url": doc["url"]}]})
    return alerts
