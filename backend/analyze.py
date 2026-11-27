"""从房源文字提取提醒。quote 必须是用户原文中的连续片段。"""

from __future__ import annotations

import re

from knowledge import get_record

DEPOSIT_RECORD_ID = "sg-cea-rental-scams"
EXAMPLE_QUOTE = "先交 300 新币订金可以保留房源"
EXAMPLE_MESSAGE = "联调 002：请先核实出租方身份和看房安排。"

_NEGATION = re.compile(r"不必|不用|无需|勿|不要|别交|先看房|可先看房|看房后再|看房后")
_DEMAND = re.compile(r"先交|预付|预收|需要交|要交|必须交|交订金|订金可以保留|保留房源")
_CLAUSE_SPLIT = re.compile(r"[，。；;！？!\n]+")
_RENT = re.compile(r"月租\s*\d+(?:\.\d+)?\s*新币")
_AMOUNT = re.compile(r"\d+(?:\.\d+)?")
_LOCATION_KNOWN = re.compile(r"地址|校区|步行|分钟|路|街")
_LANDLORD_DIRECT = re.compile(r"房东直租|业主直租|房东自己出租|业主自己出租")
_CLAIMS_AGENT = re.compile(r"中介|property agent", re.IGNORECASE)
FORBIDDEN_PHRASES = ("违法", "诈骗", "已验证安全", "规定要求")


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


def drop_forbidden(alerts: list[dict]) -> list[dict]:
    kept: list[dict] = []
    for alert in alerts:
        message = str(alert.get("message") or "")
        if any(phrase in message for phrase in FORBIDDEN_PHRASES):
            continue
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


def deposit_alert(text: str, quote: str) -> dict:
    record = get_record(DEPOSIT_RECORD_ID)
    include_register = not landlord_without_agent_claim(text)
    return {
        "quote": quote,
        "message": deposit_message(record, include_register),
        "sources": deposit_sources(record, include_register),
    }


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


def analyze_rules(text: str, budget_sgd: float | None) -> list[dict]:
    alerts: list[dict] = []
    clause = deposit_clause(text)
    if clause:
        alerts.append(deposit_alert(text, clause))
    location = location_alert(text)
    if location:
        alerts.append(location)
    budget = budget_alert(text, budget_sgd)
    if budget:
        alerts.append(budget)
    return alerts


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
