"""Read-only retrieval of rental guidance from Zhihu's knowledge API."""
import os
import re
import time
from urllib.parse import urlsplit

import httpx

SOURCE = "zhihu_knowledge"
STATUS = "zhihu_knowledge_status"
URL = "https://developer.zhihu.com/api/v1/knowledge/search"
GUIDANCE = re.compile(r"避坑|防骗|押金|订金|定金|合同|签约|租约|注意|核实|清单|指南|攻略|退租|退房|风险|看房前|租房流程")
SINGAPORE = re.compile(r"新加坡|狮城|坡县|新币|组屋|南洋理工|\b(?:Singapore|SGD|HDB|NTU|NUS)\b", re.I)
HOUSING = re.compile(r"租房|租屋|出租|房源|租住|找房|看房|租赁|租约|房租|租金|押金|房东|租客|租户|合租|校外住宿|\b(?:rent(?:al|ing)?|tenan(?:t|cy)|landlord|lease)\b", re.I)
TOPICS = tuple(re.compile(words, re.I) for words in (
    r"押金|订金|定金|保证金|deposit", r"合同|签约|租约|contract|tenancy agreement|lease",
    r"水电|电费|水费|utilities", r"退租|退房|交接|move.out", r"防骗|避骗|诈骗|骗局|scam",
))
SPECIFIC_LISTING = re.compile(r"(?:这|那|哪)(?:一)?(?:套|间|条|几套|几间|几条|个房源)|这批|挂牌上")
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
    focus = [topic for topic in TOPICS if topic.search(question)]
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
            evidence = title + " " + snippet
            if not HOUSING.search(evidence) or (not ids and not SINGAPORE.search(evidence)):
                continue
            if focus and not any(topic.search(evidence) for topic in focus):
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


def search_alerts(question: str) -> list[dict]:
    status, docs = search(question)
    message = f"检索到 {len(docs)} 篇知识库资料。" if docs else MESSAGES[status]
    alerts = [{"quote": question, "message": message, "_kb_status": status,
               "sources": [{"type": STATUS, "title": "知乎知识库", "url": ""}]}]
    for doc in docs:
        alerts.append({"quote": question, "message": doc["passage"], "_passage": doc["passage"],
                       "sources": [{"type": SOURCE, "title": doc["title"], "url": doc["url"]}]})
    return alerts
