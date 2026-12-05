"""Build a cited answer from material retrieved for this search only."""
import re
from collections import Counter
from urllib.parse import urlsplit

from candidate_review import LABELS, reading_text
from guide_topic import GuideTopic, evidence_excerpt
from student_rental import direct_answer, student_readings
from propertyguru import locations
from model_client import ModelError, ModelRateLimited, summarize_evidence

SOURCE_NAMES = {"experience": "知乎经验", "xiaohongshu_note": "小红书笔记",
                "xiaohongshu_guide": "小红书租房指南", "xiaohongshu_listing": "小红书招租笔记",
                "zhihu_knowledge": "知乎知识库", "web_rental_guide": "中文租房指南", "listing": "房源挂牌摘要", "official": "官方资料"}
NUMBERS = re.compile(r"\d[\d,]*(?:\.\d+)?")
NO_EVIDENCE = "这次没有找到足以回答问题的资料。可以换一个区域、放宽预算，或勾选其他来源再搜。"
LIMIT_NOTICE = "相关资料摘录如下。"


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
        reading = alert.get("reading")
        if reading and reading.get("over_budget"):
            continue
        identity = (kind, url or (source["title"], alert["message"])) if kind == "zhihu_knowledge" else url
        if kind not in SOURCE_NAMES or (not reading and counts[kind] >= 5) or identity in seen:
            continue
        if (url or kind != "zhihu_knowledge") and urlsplit(url).scheme not in {"https", "http"}:
            continue
        if reading:
            passage = reading_text(reading) + "。分类依据：" + reading["category_quote"]
        elif kind in {"web_rental_guide", "experience", "xiaohongshu_note", "xiaohongshu_guide", "xiaohongshu_listing"}:
            passage = str(alert.get("_passage") or "")
        else:
            passage = alert["message"]
        passage = " ".join(passage.split())
        if not passage or passage in {source["title"], "摘要符合已识别条件"}:
            continue
        source_name = SOURCE_NAMES[kind]
        if reading:
            source_name += " · " + LABELS[reading["category"]]
        documents.append({"id": len(documents) + 1, "kind": source_name,
                          "title": source["title"], "passage": passage[:1600], "url": url})
        counts[kind] += 1
        seen.add(identity)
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


def screening_result(alerts: list[dict], documents: list[dict]) -> dict | None:
    search = next((a for a in alerts if "_criteria" in a and a["sources"][0]["type"] == "listing_search"), None)
    notice = ""
    if search:
        listings = [a for a in alerts if a["sources"] and a["sources"][0]["type"] == "listing"
                    and not (a.get("reading") or {}).get("over_budget")]
        criteria = search["_criteria"]
        if search["_index_status"] == "cached":
            return {"status": "listings", "points": [], "notice": search["message"].partition("。")[2]}
        if listings:
            points = []
            for listing in listings[:3]:
                source = listing["sources"][0]
                points.append({"text": listing["message"], "sources": [
                    {"title": source["title"], "url": source["url"], "kind": "PropertyGuru"}]})
            notice = f"按「{criteria}」筛出 {len(listings)} 条候选挂牌。在租状态请以原站为准。"
            return {"status": "listings", "points": points, "notice": notice}
        if search["_index_status"] == "rate_limited":
            notice = "房源搜索已限流，可到 PropertyGuru 查看符合条件的挂牌。"
        elif search["_index_status"] == "failed":
            notice = f"本次未能取得 PropertyGuru 的搜索结果，暂时无法核对「{criteria}」。"
        else:
            notice = f"本次 PropertyGuru 检索未找到挂牌资料能确认符合「{criteria}」的房源。"
    if notice or not documents:
        steps = [{"text": a["message"], "sources": [{"title": s["title"], "url": s["url"], "kind": "官方指南"}]}
                 for a in alerts for s in a["sources"] if s["type"] == "rental_guide"]
        if steps:
            return {"status": "guide", "points": steps, "notice": notice}
        if notice:
            return {"status": "listings", "points": [], "notice": notice}
    return None


def answer(question: str, alerts: list[dict], forbidden: tuple[str, ...], *, rate_limited=False, student_guides=False) -> dict:
    direct = direct_answer(question)
    if direct:
        return direct
    documents = evidence_for(alerts)
    notes = student_readings(question, locations(question)) if student_guides else []
    if notes:
        docs = [dict(doc, id=i) for i, doc in enumerate([*notes, *documents], start=1)]
        topic = GuideTopic(question)
        if rate_limited:
            return excerpt_answer(docs, LIMIT_NOTICE, topic)
        return summarize_documents(question, docs, forbidden, excerpt_topic=topic)
    screening = screening_result(alerts, documents)
    if screening and not any(a.get("reading") for a in alerts):
        return screening
    if not documents and any((a.get("reading") or {}).get("over_budget") for a in alerts):
        return {"status": "insufficient", "points": [], "notice": "已核实的房源中有超预算项，详情见下方。其余资料不足以推荐符合预算的房源。"}
    if not documents and screening:
        return screening
    if rate_limited:
        result = excerpt_answer(documents, LIMIT_NOTICE if documents else NO_EVIDENCE)
    else:
        result = summarize_documents(question, documents, forbidden)
    if screening and screening["notice"]:
        result["notice"] = " ".join(filter(None, (screening["notice"], result["notice"])))
    return result


def summarize_documents(question: str, documents: list[dict], forbidden: tuple[str, ...], *, excerpt_topic=None) -> dict:
    if not documents:
        return {"status": "insufficient", "points": [], "notice": NO_EVIDENCE}
    # Never send source URLs (which may contain share tokens) to the model.
    materials = [{k: d[k] for k in ("id", "kind", "title", "passage")} for d in documents]
    try:
        raw = summarize_evidence(question, materials)
        points = checked_points(raw, question, documents, forbidden)
    except ModelRateLimited:
        return excerpt_answer(documents, LIMIT_NOTICE, excerpt_topic)
    except ModelError:
        points = []
    if points:
        return {"status": "generated", "points": points, "notice": ""}
    return excerpt_answer(documents, "相关资料摘录如下。", excerpt_topic)


def excerpt_answer(documents: list[dict], notice: str, topic=None) -> dict:
    notes = [d for d in documents if d.get("student_note")]
    if notes:
        return {"status": "extracts", "notice": notice,
                "points": [{"text": d["passage"], "sources": [source_link(d)]} for d in notes]}
    fallback = []
    used_kinds = set()
    for doc in documents:
        if doc["kind"] in used_kinds:
            continue
        excerpt = evidence_excerpt(doc["passage"], topic)
        sample = excerpt if len(excerpt) <= 70 else excerpt[:70] + "…"
        fallback.append({"text": sample, "sources": [source_link(doc)]})
        used_kinds.add(doc["kind"])
    return {"status": "extracts", "points": fallback, "notice": notice}
