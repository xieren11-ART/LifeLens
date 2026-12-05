"""从房源文字提取提醒。quote 必须是用户原文中的连续片段。"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor, as_completed
from functools import partial
import random
import re
from urllib.parse import urlencode

from knowledge import get_record, load_records, search_records
from model_client import answer_gap
import propertyguru
from guide_topic import GuideTopic, is_rental_reading, reading_area, reading_title, search_query
from deepseek_intent import SearchIntent
from rental_guide import SAVED_ANSWER_TITLES, guide_alerts, reference_readings
from rental_intent import requests_rental_guide
import xiaohongshu
from zhihu_search import UNAVAILABLE, public_rental_answers, search_zhihu
from rental_index import search_sites

DEPOSIT_RECORD_ID = "sg-cea-rental-scams"
EXAMPLE_QUOTE = "先交 300 新币订金可以保留房源"
EXAMPLE_MESSAGE = "联调 002：请先核实出租方身份和看房安排。"

_NEGATION = re.compile(r"不必|不用|不需要|无需|没说|不是|勿|不要|别交|先看房|可先看房|看房后再|看房后")
_DEMAND = re.compile(r"先交|预付|预收|需要交|要交|必须交|交订金|订金可以保留|保留房源")
_CLAUSE_SPLIT = re.compile(r"[，。；;！？!\n]+")
_RENT = re.compile(r"月租\s*\d+(?:\.\d+)?\s*新币")
_AMOUNT = re.compile(r"\d+(?:\.\d+)?")
_LOCATION_KNOWN = re.compile(r"地址|校区|步行|分钟|路|街")
_LANDLORD_DIRECT = re.compile(r"房东直租|业主直租|房东自己出租|业主自己出租")
_CLAIMS_AGENT = re.compile(r"中介|property agent", re.IGNORECASE)
FORBIDDEN_PHRASES = ("违法", "诈骗", "已验证安全", "规定要求")
EMPTY_REPLY = "这段里没有需要另行核实的记录。"
ZHIDA_UNAVAILABLE = "这次未生成补充建议，请重新分析。"
EXPERIENCE_SOURCE = "experience"
SOURCE_POOL = ThreadPoolExecutor(max_workers=8, thread_name_prefix="lifelens-search")
LISTING_UNAVAILABLE = "未能读取房源，请到原站查看"
_RECORD_LINE = re.compile(r"(?im)^[ \t]*record_id:\s*([A-Za-z0-9_-]+)[ \t]*$")
LISTING_SITES = {
    "propertyguru": ("www.propertyguru.com.sg", "PropertyGuru"),
    "ninety_nine": ("www.99.co", "99.co"),
    "edgeprop": ("www.edgeprop.sg", "EdgeProp"),
    "carousell": ("www.carousell.sg", "Carousell"),
}
_PLACE = re.compile(r"[A-Za-z]{4,}|[\u4e00-\u9fff]{2,8}(?:路|街|区|站)")
_PLACE_STOP = {
    "room",
    "rooms",
    "rent",
    "near",
    "with",
    "from",
    "this",
    "that",
    "hdb",
    "condo",
    "agent",
    "month",
}
_LISTING_HINT = re.compile(r"月租|订金|押金|新币|房源|组屋|租约|印花税|HDB|condo|room", re.IGNORECASE)
_QUESTION = re.compile(r"[？?]|呢$|吗$")
_FOLLOW_TOPIC = ("订金", "印花税", "组屋", "押金", "中介", "租约")


def clauses(text: str) -> list[str]:
    return [part.strip() for part in _CLAUSE_SPLIT.split(text) if part.strip()]


def _format_amount(value: float) -> str:
    if value.is_integer():
        return str(int(value))
    return str(value)


def is_negated_deposit(quote: str) -> bool:
    return "订金" in quote and _NEGATION.search(quote) is not None


def deposit_clause(text: str) -> str | None:
    for clause in clauses(text):
        if "订金" not in clause or _NEGATION.search(clause) or not _DEMAND.search(clause):
            continue
        return clause
    return None


def public_source(record: dict) -> dict:
    return {
        "title": record["title"],
        "url": record["url"],
        "type": record["type"],
    }


def landlord_without_agent_claim(text: str) -> bool:
    return _LANDLORD_DIRECT.search(text) is not None and _CLAIMS_AGENT.search(text) is None


def strip_forbidden(text: str) -> str:
    cleaned = str(text or "")
    for phrase in FORBIDDEN_PHRASES:
        cleaned = cleaned.replace(phrase, "")
    return cleaned.strip()


def drop_forbidden(alerts: list[dict]) -> list[dict]:
    kept: list[dict] = []
    for alert in alerts:
        message = str(alert.get("message") or "")
        if any(phrase in message for phrase in FORBIDDEN_PHRASES):
            if not any(s["type"] == "web_rental_guide" for s in alert["sources"]):
                continue
            alert = {**alert, "message": "打开原文查看租房注意事项。"}
        kept.append(alert)
    return kept


def deposit_message(record: dict | None, include_register: bool) -> str:
    deposit_supports = ""
    supports = ""
    if record:
        deposit_supports = str(record.get("deposit_supports") or "").strip()
        supports = str(record.get("supports") or "").strip()
    if not deposit_supports:
        deposit_supports = "看房或租房本身不需要先付款。对先交订金只能建议先核实。"
    lead = "这笔订金建议先核实，只能作为核实建议。"
    if include_register:
        register = supports or "只有对方自称持牌中介时，才用广告或联系电话在 CEA 公共名册搜索。"
        return (
            f"{lead}{deposit_supports}"
            f"只有对方自称持牌中介时，才用广告或联系电话搜公共名册。{register}"
            "即使查到姓名和注册编号，仍可能是冒用，不能视为已经安全。"
        )
    return (
        f"{lead}{deposit_supports}"
        "房东自己出租时，不要把中介名册查询套用到对方身上。不能视为已经安全。"
    )


def message_for_record(record: dict) -> str:
    if record.get("id") == DEPOSIT_RECORD_ID:
        return deposit_message(record, include_register=True)
    support = str(record.get("supports") or "").strip() or "请对照来源自行核实。"
    return f"建议核实：{support}"


def deposit_sources(record: dict | None, include_register: bool) -> list[dict]:
    if not record or record.get("type") not in ("official", "experience"):
        return []
    sources = [public_source(record)]
    step = record.get("next_step") if include_register else None
    if isinstance(step, dict) and step.get("type") in ("official", "experience"):
        title = str(step.get("title") or "").strip()
        url = str(step.get("url") or "").strip()
        if title and url:
            sources.append({"title": title, "url": url, "type": step["type"]})
    return sources


def deposit_alert(text: str, quote: str, record: dict | None = None) -> dict:
    if record is None:
        record = get_record(DEPOSIT_RECORD_ID)
    include_register = not landlord_without_agent_claim(text)
    return {
        "quote": quote,
        "message": deposit_message(record, include_register),
        "sources": deposit_sources(record, include_register),
    }


def quote_from_match(text: str, record: dict) -> str | None:
    keywords = record.get("matched_keywords") or record.get("keywords") or []
    for keyword in keywords:
        if isinstance(keyword, str) and keyword and keyword in text:
            return keyword
    return None


def suggestion_alert(text: str, record: dict) -> dict | None:
    quote = quote_from_match(text, record)
    if not quote or record.get("type") not in ("official", "experience"):
        return None
    return {
        "quote": quote,
        "message": message_for_record(record),
        "sources": deposit_sources(record, include_register=True),
    }


def alert_for_record(text: str, record: dict) -> dict | None:
    if record.get("id") == "sg-cea-tenancy-agreement-template":
        if not re.search(r"模板|条款|对照|核对合同|查看合同|核对租约|tenancy agreement template", text, re.I):
            return None
    if record.get("id") == "sg-iras-lease-stamp-duty" and not re.search(r"印花税|盖章|stamp duty", text, re.I):
        return None
    if record.get("id") == DEPOSIT_RECORD_ID:
        clause = deposit_clause(text)
        if not clause:
            return None
        return deposit_alert(text, clause, record)
    return suggestion_alert(text, record)


def budget_alert(text: str, budget_sgd: float | None) -> dict | None:
    if budget_sgd is None:
        return None
    match = _RENT.search(text)
    if not match:
        return None
    quote = match.group(0)
    amount = _AMOUNT.search(quote)
    if amount is None:
        return None
    rent = float(amount.group(0))
    if rent <= budget_sgd:
        return None
    return {
        "quote": quote,
        "message": (
            f"月租 {_format_amount(rent)} 新币高于你设定的预算 {_format_amount(float(budget_sgd))} 新币。"
            "水电等其他费用仍未知。"
        ),
        "sources": [],
    }


def location_alert(text: str) -> dict | None:
    if "靠近学校" not in text or _LOCATION_KNOWN.search(text):
        return None
    return {
        "quote": "靠近学校",
        "message": "具体地址、校区和步行时间仍未知，看房前可以向对方追问。",
        "sources": [],
    }


def normalize_sources(sources: list[str] | None) -> list[str]:
    if sources is None:
        return [EXPERIENCE_SOURCE]
    allowed = [EXPERIENCE_SOURCE, xiaohongshu.SOURCE, *LISTING_SITES]
    picked: list[str] = []
    for item in sources:
        if item in allowed and item not in picked:
            picked.append(item)
    return picked


def official_alerts(alerts: list[dict]) -> list[dict]:
    kept = []
    for alert in alerts:
        if any(source.get("type") == "official" for source in alert.get("sources") or []):
            kept.append(alert)
    return kept


def analyze_rules(
    text: str,
    budget_sgd: float | None,
    sources: list[str] | None = None,
    *,
    allow_model: bool = True,
    research: bool = False,
    search_external: bool = True,
    history: list[dict] | None = None,
    intent: SearchIntent | None = None,
    prefs: propertyguru.Preferences | None = None,
    on_sources=None, recent_reading_titles=(),
) -> list[dict]:
    selected = normalize_sources(sources)
    alerts: list[dict] = []
    for record in search_records(text):
        alert = alert_for_record(text, record)
        if alert:
            alerts.append(alert)
    location = location_alert(text)
    if location:
        alerts.append(location)
    budget = budget_alert(text, budget_sgd)
    if budget:
        alerts.append(budget)
    gap_note = None
    gap_failed = False
    prefs = prefs or (intent.preferences(budget_sgd) if intent else propertyguru.Preferences.read(text, budget_sgd))
    wants_listings = intent.kind == "listings" if intent else propertyguru.listing_intent(text, prefs)
    searching_rentals = "propertyguru" in selected and wants_listings
    asks_for_guide = intent.kind == "guide" if intent else requests_rental_guide(text)
    rental_research = research and (wants_listings
                                   or "租房" in xiaohongshu.matches(text, xiaohongshu.TOPICS)
                                   or asks_for_guide)
    if (allow_model and EXPERIENCE_SOURCE in selected and not searching_rentals
            and not official_alerts(alerts) and not _negated_deposit_text(text)):
        gap_note, gap_failed, matched = _gap_reply(text, history)
        alerts = matched + alerts
    if search_external:
        jobs = []
        if xiaohongshu.SOURCE in selected:
            def notes():
                found = xiaohongshu.note_alerts(text, prefs, kind=intent.kind if intent else None)
                if research:
                    found = [*found, *xiaohongshu.life_alerts(text, prefs.places, recent_reading_titles)]
                return found
            jobs.append(notes)
        officials = official_alerts(alerts)
        if EXPERIENCE_SOURCE in selected:
            if research or (searching_rentals and not officials):
                jobs.append(partial(rental_experience, text, prefs, research=research, recent_titles=recent_reading_titles))
            else:
                jobs.append(partial(experience_alerts, text, officials, selected))
        if (not intent or wants_listings) and any(site in selected for site in LISTING_SITES):
            jobs.append(partial(listing_alerts, text, selected, prefs, wants_listings=wants_listings))
        if research and len(jobs) > 1:
            futures = {SOURCE_POOL.submit(job): index for index, job in enumerate(jobs)}
            groups = [[] for _ in jobs]
            for future in as_completed(futures):
                group = future.result()
                groups[futures[future]] = group
                if on_sources and group:
                    on_sources([*alerts, *(a for group in groups for a in group)])
            alerts.extend(a for group in groups for a in group)
        else:
            for job in jobs:
                alerts.extend(job())
            if on_sources and alerts:
                on_sources(alerts)
        if rental_research and selected:
            kinds = {s["type"] for alert in drop_forbidden(alerts) for s in alert["sources"]}
            expected = {"propertyguru": "listing", EXPERIENCE_SOURCE: "experience", "xiaohongshu": "xiaohongshu_listing"}
            if asks_for_guide or any(kind not in kinds for source, kind in expected.items() if source in selected):
                alerts.extend(guide_alerts(text, prefs.places))
    if gap_note:
        alerts.append(gap_note)
    elif gap_failed and not alerts:
        quote = text.strip()
        if quote:
            alerts.append({"quote": quote, "message": ZHIDA_UNAVAILABLE, "sources": []})
    return alerts


def _negated_deposit_text(text: str) -> bool:
    return any(is_negated_deposit(clause) for clause in clauses(text))


def split_gap_reply(content: str) -> tuple[str, list[str]]:
    raw = str(content or "")
    record_ids = _RECORD_LINE.findall(raw)
    body = strip_forbidden(_RECORD_LINE.sub("", raw))
    return body, record_ids


def official_from_gap(text: str, record_ids: list[str]) -> list[dict]:
    alerts: list[dict] = []
    seen: set[str] = set()
    for record_id in record_ids:
        record = get_record(str(record_id))
        if not record or record.get("type") not in ("official", "experience"):
            continue
        if record.get("id") == DEPOSIT_RECORD_ID:
            clause = deposit_clause(text)
            if not clause or clause in seen:
                continue
            alerts.append(deposit_alert(text, clause, record))
            seen.add(clause)
            continue
        quote = quote_from_match(text, record)
        if not quote or quote in seen:
            continue
        alert = suggestion_alert(text, record)
        if alert:
            alerts.append(alert)
            seen.add(quote)
    return alerts


def _gap_reply(text: str, history: list[dict] | None) -> tuple[dict | None, bool, list[dict]]:
    gap = answer_gap(text, list(load_records()), history)
    status = gap.get("status")
    if status == "failed":
        return None, True, []
    if status != "ok":
        return None, False, []
    body, record_ids = split_gap_reply(str(gap.get("text") or ""))
    matched = official_from_gap(text, record_ids)
    quote = text.strip()
    note = None
    if body and quote and quote in text:
        note = {"quote": quote, "message": body, "sources": []}
    return note, False, matched


def experience_alerts(text: str, officials: list[dict], sources: list[str]) -> list[dict]:
    if EXPERIENCE_SOURCE not in sources:
        return []
    alerts = []
    for quote in _experience_quotes(text, officials):
        alerts.extend(_experience_for_quote(quote, propertyguru.locations(text)))
    return alerts


def rental_experience(text: str, prefs: propertyguru.Preferences, *, research: bool = False, recent_titles=()) -> list[dict]:
    query = search_query(text, prefs.places)
    topic = GuideTopic(text)
    result = search_zhihu(query)
    ranked = ranked_experiences(text, prefs, result["items"], topic, recent_titles)
    if research:
        allow_general = bool(prefs.places or prefs.room or re.search(r"租房|租屋|租客|房源|住宿|留学|学生", text))
        local_label = "涉及所选地点的租房经验"
        general_label = "新加坡通用租房参考"
        local = [a for a in ranked if not prefs.places or a["message"] == local_label]
        indexed = []
        if not local:
            indexed = ranked_experiences(text, prefs, public_rental_answers(query), topic, recent_titles)
            local = [a for a in indexed if not prefs.places or a["message"] == local_label]
        if local and not (prefs.room and prefs.places and len(local) == 1):
            return local

        saved_local, saved_general = [], []
        for alert in reference_readings(text, EXPERIENCE_SOURCE):
            title = alert["sources"][0]["title"]
            passage = alert["message"]
            scope = reading_area(prefs.places, title, passage)
            if scope == propertyguru.CampusMatch.OTHER:
                continue
            score = topic.score(title + " " + passage)
            if scope == propertyguru.CampusMatch.REQUESTED:
                if not topic.focused or score:
                    saved_local.append((score, alert))
            elif not propertyguru.CAMPUSES.intersection(propertyguru.locations(title + " " + passage)):
                saved_general.append((score, {**alert, "_passage": passage, "message": general_label}))
        local.extend(a for _, a in sorted(saved_local, key=lambda item: -item[0]))
        general = [a for a in [*ranked, *indexed] if a["message"] == general_label]
        if allow_general and not local and not general and not any(score for score, _ in saved_general):
            # Drop the campus for this retry but keep the student's actual subject.
            general_query = "新加坡 留学生 租房 看房 避坑 攻略"
            terms = [m.group() for pattern in topic.patterns if (m := pattern.search(text))]
            general_query = " ".join([general_query, *terms])
            def city_guides(rows):
                return [a for a in ranked_experiences(text, prefs, rows, GuideTopic(""), recent_titles)
                        if a["message"] == general_label]
            general = city_guides(search_zhihu(general_query)["items"])
            if not general:
                general = city_guides(public_rental_answers(general_query))
        random.shuffle(saved_general)
        general.extend(a for score, a in saved_general
                       if allow_general or not topic.focused or score)
        if topic.patterns:
            focused = [a for a in general if topic.score(a["sources"][0]["title"] + " " + a.get("_passage", ""))]
            if local or focused:
                general = focused
        recency = {title: i for i, title in enumerate(recent_titles)}
        general.sort(key=lambda a: (-topic.score(a["sources"][0]["title"] + " " + a.get("_passage", "")),
                                    recency.get(a["sources"][0]["title"], -1)))
        seen, suggestions = set(), []
        for alert in [*local, *general]:
            url = alert["sources"][0]["url"].split("?")[0].rstrip("/")
            key = url.split("/answer/")[-1] if "/answer/" in url else url
            if key not in seen:
                seen.add(key)
                suggestions.append(alert)
        if suggestions:
            return suggestions[:4]
        return [{"quote": text.strip(), "message": "暂无能回答这个问题的知乎攻略。", "sources": [
            {"type": "experience_search", "title": "去知乎搜索这个问题",
             "url": "https://www.zhihu.com/search?" + urlencode({"type": "content", "q": query})}]}]
    if ranked:
        return ranked
    if result["status"] == "failed":
        return [{"quote": text.strip(), "message": UNAVAILABLE, "sources": []}]
    return []


def ranked_experiences(text, prefs, items, topic, recent_titles=()):
    ranked = []
    recency = {title: i for i, title in enumerate(recent_titles)}
    for item in items:
        title = item.get("title") or ""
        passage = item.get("passage") or item.get("excerpt") or ""
        if not is_rental_reading(title, passage, topic):
            continue
        campus = reading_area(prefs.places, title, passage)
        if campus == propertyguru.CampusMatch.OTHER:
            continue
        content = title + " " + passage
        specific = campus == propertyguru.CampusMatch.REQUESTED
        score = topic.score(content)
        if topic.focused and not score:
            continue
        alert = _experience_alert(text.strip(), item)
        if not re.search(r"[一-鿿]", title):
            answer = re.search(r"/answer/(\d+)/?(?:[?#].*)?$", item["url"])
            if answer and answer[1] in SAVED_ANSWER_TITLES:
                title = SAVED_ANSWER_TITLES[answer[1]]
                alert["sources"][0]["title"] = title
        alert["message"] = "涉及所选地点的租房经验" if specific else "新加坡通用租房参考"
        ranked.append((campus, propertyguru.campus_match(prefs.places, title), topic.score(title), score,
                       -recency.get(title, -1), bool(re.search(r"[一-鿿]", title)), bool(re.search(r"经验|指南|攻略|避坑|租房|renting", title, re.I)), specific, alert))
    ranked.sort(key=lambda entry: entry[:-1], reverse=True)
    alerts, urls, titles = [], set(), set()
    for *_, alert in ranked:
        source = alert["sources"][0]
        url = source["url"].split("?")[0].rstrip("/")
        answer = re.search(r"/answer/(\d+)$", url)
        if answer:
            url = "answer/" + answer[1]
        title = reading_title(source["title"])
        if url not in urls and title not in titles:
            alerts.append(alert)
            urls.add(url)
            titles.add(title)
    return alerts[:4]


def _experience_quotes(text: str, officials: list[dict]) -> list[str]:
    quotes: list[str] = []
    for official in officials:
        quote = str(official.get("quote") or "").strip()
        if quote and quote in text and quote not in quotes:
            quotes.append(quote)
    if quotes:
        return quotes
    fallback = text.strip()
    if fallback and fallback in text:
        return [fallback]
    return []


def _experience_query(quote: str) -> str:
    snippet = " ".join(quote.split())
    if len(snippet) > 80:
        snippet = snippet[:80]
    if "租房" not in snippet:
        snippet = f"{snippet} 新加坡 租房"
    return snippet


def _experience_for_quote(quote: str, places=()) -> list[dict]:
    result = search_zhihu(_experience_query(quote))
    status = result.get("status")
    if status in ("skipped", "empty"):
        return []
    if status != "ok":
        return [{"quote": quote, "message": UNAVAILABLE, "sources": []}]
    topic = GuideTopic(quote)
    matched = []
    for item in result.get("items") or []:
        title = item.get("title") or ""
        passage = item.get("passage") or item.get("excerpt") or ""
        if propertyguru.campus_match(places, title, passage) == propertyguru.CampusMatch.OTHER:
            continue
        if not topic.focused or topic.score(title + " " + passage):
            matched.append(item)
    return [_experience_alert(quote, item) for item in matched[:2]]


def _experience_alert(quote: str, item: dict) -> dict:
    title = item.get("title") or ""
    return {
        "quote": quote,
        "message": "",
        "_passage": item.get("passage") or item.get("excerpt") or "",
        "sources": [{"title": title, "url": item.get("url"), "type": "experience"}],
    }


def listing_query(text: str) -> str | None:
    rent = _RENT.search(text)
    place = ""
    for found in _PLACE.findall(text):
        if found.lower() in _PLACE_STOP:
            continue
        if found in text or found.lower() in text.lower():
            place = found
            break
    if rent is None and not place:
        return None
    parts = []
    if place:
        parts.append(place)
    if rent is not None:
        parts.append(rent.group(0).strip())
    parts.append("租房")
    return " ".join(parts)


def listing_quote(text: str) -> str | None:
    rent = _RENT.search(text)
    if rent is not None and rent.group(0) in text:
        return rent.group(0)
    for found in _PLACE.findall(text):
        if found.lower() in _PLACE_STOP:
            continue
        if found in text:
            return found
    return None


def listing_alerts(text: str, sources: list[str], prefs: propertyguru.Preferences | None = None,
                   *, wants_listings: bool | None = None) -> list[dict]:
    alerts = []
    if "propertyguru" in sources:
        prefs = prefs or propertyguru.Preferences.read(text)
        if wants_listings or (wants_listings is None and propertyguru.listing_intent(text, prefs)):
            alerts.extend(propertyguru.search_alerts(text, prefs))
    others = [name for name in sources if name != "propertyguru"]
    alerts.extend(_other_listing_alerts(text, others))
    return alerts


def _other_listing_alerts(text: str, sources: list[str]) -> list[dict]:
    chosen = [(name, LISTING_SITES[name]) for name in sources if name in LISTING_SITES]
    if not chosen:
        return []
    query = listing_query(text)
    quote = listing_quote(text)
    if not query or not quote:
        return []
    result = search_sites(query, tuple(host for _, (host, _label) in chosen))
    status = result.get("status")
    if status == "skipped":
        return []
    if status == "empty":
        return [_missing_listing(quote, chosen)]
    if status != "ok":
        return [{"quote": quote, "message": LISTING_UNAVAILABLE, "sources": []}]
    grouped: dict[str, list[dict]] = {name: [] for name, _site in chosen}
    for item in result.get("items") or []:
        url = str(item.get("url") or "")
        for name, (host, label) in chosen:
            if len(grouped[name]) >= 2 or not _host_matches(url, host):
                continue
            grouped[name].append(_listing_alert(quote, item, label))
            break
    alerts = []
    missing = []
    for name, site in chosen:
        if grouped[name]:
            alerts.extend(grouped[name])
        else:
            missing.append((name, site))
    if missing:
        alerts.append(_missing_listing(quote, missing))
    return alerts


def _missing_listing(quote: str, chosen: list[tuple[str, tuple[str, str]]]) -> dict:
    labels = "、".join(label for _name, (_host, label) in chosen)
    return {
        "quote": quote,
        "message": f"本次没有搜到{labels}的房源。",
        "sources": [],
    }


def _host_matches(url: str, host: str) -> bool:
    bare = host[4:] if host.startswith("www.") else host
    netloc = url.split("/")[2].lower() if "://" in url else ""
    netloc = netloc.split(":")[0]
    return netloc in {host.lower(), bare.lower()}


def _listing_alert(quote: str, item: dict, label: str) -> dict:
    title = item.get("title") or ""
    excerpt = item.get("excerpt") or ""
    return {
        "quote": quote,
        "message": f"{label}上的房源广告。{title}。{excerpt}",
        "_passage": excerpt,
        "sources": [{"title": title, "url": item.get("url"), "type": "listing"}],
    }


def looks_like_listing(text: str) -> bool:
    if not _LISTING_HINT.search(text):
        return False
    return not (len(text) < 24 and _QUESTION.search(text.strip()))


def answer_turn(messages: list[dict], budget_sgd: float | None, sources: list[str] | None, *,
                research: bool = False, intent: SearchIntent | None = None, prefs=None, on_sources=None, recent_reading_titles=()) -> dict:
    users = [str(item.get("content") or "").strip() for item in messages if item.get("role") == "user"]
    users = [item for item in users if item]
    if not users:
        return {"reply": EMPTY_REPLY, "alerts": []}
    current = users[-1]
    earlier = [item for item in users[:-1] if looks_like_listing(item)]
    if looks_like_listing(current):
        listing = current
        text = current
        follow_up = False
    else:
        listing = earlier[-1] if earlier else ""
        text = f"{listing}\n{current}".strip()
        follow_up = bool(listing)
    if follow_up:
        preview = analyze_rules(listing, budget_sgd, sources, allow_model=False, search_external=False)
        if _follow_up_covered(current, preview):
            alerts = preview
            return {"reply": _reply_from(alerts), "alerts": alerts}
    alerts = analyze_rules(text, budget_sgd, sources, allow_model=not research, research=research,
                           history=messages, intent=intent, prefs=prefs, on_sources=on_sources, recent_reading_titles=recent_reading_titles)
    return {"reply": _reply_from(alerts), "alerts": alerts}


def _follow_up_covered(question: str, alerts: list[dict]) -> bool:
    for alert in official_alerts(alerts):
        quote = str(alert.get("quote") or "")
        if quote and quote in question:
            return True
        if any(topic in question and topic in quote for topic in _FOLLOW_TOPIC):
            return True
    return False


def _reply_from(alerts: list[dict]) -> str:
    parts = [str(alert.get("message") or "").strip() for alert in alerts]
    parts = [part for part in parts if part]
    if not parts:
        return EMPTY_REPLY
    return "\n".join(parts)


def example_alerts(text: str) -> list[dict]:
    quote = EXAMPLE_QUOTE if EXAMPLE_QUOTE in text else text.strip()
    return [{"quote": quote, "message": EXAMPLE_MESSAGE, "sources": []}]


def alerts_from_candidates(text: str, candidates: list) -> list[dict]:
    alerts: list[dict] = []
    seen: set[str] = set()
    if not isinstance(candidates, list):
        return alerts
    for candidate in candidates:
        if not isinstance(candidate, dict):
            continue
        quote = str(candidate.get("quote") or "").strip()
        record_id = candidate.get("record_id")
        if not quote or quote not in text or quote in seen:
            continue
        if not record_id:
            continue
        record = get_record(str(record_id))
        if not record or record.get("type") not in ("official", "experience"):
            continue
        if record.get("id") == DEPOSIT_RECORD_ID:
            if "订金" not in quote or is_negated_deposit(quote) or not _DEMAND.search(quote):
                continue
            alert = deposit_alert(text, quote)
        else:
            alert = {
                "quote": quote,
                "message": message_for_record(record),
                "sources": [public_source(record)],
            }
        seen.add(quote)
        alerts.append(alert)
    return alerts
