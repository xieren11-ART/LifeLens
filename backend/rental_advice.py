"""Build a cited answer from material retrieved for this search only."""
import re
from collections import Counter
from urllib.parse import urlsplit

from model_client import ModelError, summarize_evidence

SOURCE_NAMES = {"experience": "知乎经验", "xiaohongshu_note": "小红书笔记",
                "listing": "房源挂牌摘要", "official": "官方资料"}
NUMBERS = re.compile(r"\d[\d,]*(?:\.\d+)?")
NO_EVIDENCE = "这次没有找到足以回答问题的资料。可以换一个区域、放宽预算，或勾选其他来源再搜。"


def evidence_for(alerts: list[dict]) -> list[dict]:
    documents = []
    seen = set()
    counts = Counter()
    for alert in alerts:
        # An official alert may also include an action link, e.g. a register to look up an agent.
        if not alert["sources"]:
            continue
        source = alert["sources"][0]
        kind = source["type"]
        url = source["url"]
        if kind not in SOURCE_NAMES or counts[kind] >= 5 or url in seen:
            continue
        if urlsplit(url).scheme not in {"https", "http"}:
            continue
        if kind in {"experience", "xiaohongshu_note"}:
            passage = str(alert.get("_passage") or "")
        else:
            passage = alert["message"]
        passage = " ".join(passage.split())
        if not passage or passage in {source["title"], "摘要符合已识别条件"}:
            continue
        documents.append({"id": len(documents) + 1, "kind": SOURCE_NAMES[kind],
                          "title": source["title"], "passage": passage[:1600], "url": url})
        counts[kind] += 1
        seen.add(url)
    return documents


def source_link(doc: dict) -> dict:
    return {"title": doc["title"], "url": doc["url"], "kind": doc["kind"]}


def numbers_in(text: str) -> set[str]:
    return {n.replace(",", "") for n in NUMBERS.findall(text)}


def checked_points(raw: dict, question: str, documents: list[dict], forbidden: tuple[str, ...]) -> list[dict]:
    by_id = {doc["id"]: doc for doc in documents}
    result = []
    points = raw.get("points")
    if not isinstance(points, list):
        return []
    for point in points[:3]:
        if not isinstance(point, dict):
            continue
        text = point.get("text")
        refs = point.get("references")
        if not isinstance(text, str) or not text.strip() or len(text) > 400 or not isinstance(refs, list) or not refs:
            continue
        if re.search(r"https?://|www\.", text, re.I) or any(term in text for term in forbidden):
            continue
        cited = {}
        for ref in refs:
            if not isinstance(ref, dict) or type(ref.get("id")) is not int:
                break
            doc = by_id.get(ref["id"])
            quote = ref.get("quote")
            if not doc or not isinstance(quote, str) or len(quote.strip()) < 2 or quote.strip() not in doc["passage"]:
                break
            cited[doc["id"]] = doc
        else:
            supported = question + " " + " ".join(d["title"] + " " + d["passage"] for d in cited.values())
            if numbers_in(text) <= numbers_in(supported):
                result.append({"text": text.strip(), "sources": [source_link(d) for d in cited.values()]})
    return result


def answer(question: str, alerts: list[dict], forbidden: tuple[str, ...]) -> dict:
    documents = evidence_for(alerts)
    return summarize_documents(question, documents, forbidden)


def summarize_documents(question: str, documents: list[dict], forbidden: tuple[str, ...]) -> dict:
    if not documents:
        return {"status": "insufficient", "points": [], "notice": NO_EVIDENCE}
    # Never send source URLs (which may contain share tokens) to the model.
    materials = [{k: d[k] for k in ("id", "kind", "title", "passage")} for d in documents]
    try:
        raw = summarize_evidence(question, materials)
        points = checked_points(raw, question, documents, forbidden)
    except ModelError:
        points = []
    if points:
        return {"status": "generated", "points": points, "notice": ""}
    # Keep the retrieved material useful even when the model is unavailable.
    fallback = []
    used_kinds = set()
    for doc in documents:
        if doc["kind"] in used_kinds:
            continue
        excerpt = doc["passage"]
        sample = excerpt if len(excerpt) <= 70 else excerpt[:70] + "…"
        fallback.append({"text": sample, "sources": [source_link(doc)]})
        used_kinds.add(doc["kind"])
    return {"status": "extracts", "points": fallback, "notice": "这次未能生成有据可查的综合建议，以下是检索到的资料摘录。"}
