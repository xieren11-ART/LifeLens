"""Filter indexed Singapore rental ads. Never fetch the PropertyGuru pages."""
from __future__ import annotations

import re
from dataclasses import dataclass
from html import unescape
from urllib.parse import urlencode, urlsplit

from rental_index import search_index

HOST = "www.propertyguru.com.sg"
NUMBER = r"(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?"
RANGE = re.compile(rf"(?:月租|预算|租金|budget)\s*(?:在|为|between)?\s*(?:S\$|SGD)?\s*({NUMBER})\s*(?:新币|SGD)?\s*(?:[-–~至到]|and)\s*(?:S\$|SGD)?\s*({NUMBER})", re.I)
MONEY = r"(?:S\$|SGD|\$)?\s*"
CAP = re.compile(rf"(?:月租|租金|预算|不超过|最多|上限|budget|up to|under)\s*(?:每月|不超过|最多|上限|为|是|约|在|of|is|up to|under)?\s*{MONEY}({NUMBER})", re.I)
MONTHLY = re.compile(rf"(?:S\$|SGD)\s*({NUMBER})\s*(?:/\s*(?:mo(?:nth)?|月)\b|per month|monthly|每月)|月租\s*{MONEY}({NUMBER})", re.I)
PLACES = {
    "NTU": ("Nanyang Technological University", "南洋理工大学", "南洋理工"),
    "NUS": ("National University of Singapore", "新加坡国立大学", "新加坡国大"),
    "Clementi": ("金文泰",), "Jurong West": ("裕廊西",), "Jurong East": ("裕廊东",),
    "Boon Lay": ("文礼",), "Pioneer": ("先驱",), "Tampines": ("淡滨尼",),
    "Queenstown": ("女皇镇",), "Woodlands": ("兀兰",), "Bedok": ("勿洛",),
    "Novena": ("诺维娜",), "Orchard": ("乌节",), "Tiong Bahru": ("中峇鲁",),
    "Toa Payoh": ("大巴窑",), "Ang Mo Kio": ("宏茂桥",), "Bukit Timah": ("武吉知马",),
    "Buona Vista": ("波那维斯达",), "Bishan": ("碧山",), "Yishun": ("义顺",),
}
ROOM = re.compile(r"单间|普通房|主人房|主卧|次卧|合租|(?:common|master|single|private)\s+(?:bed)?room|room rental|room for rent|rent a room", re.I)
WHOLE = re.compile(r"整租|整套|(?:whole|entire) (?:unit|flat|apartment|house)|studio (?:apartment|for rent)|\bstudio\b", re.I)
RENTAL = re.compile(r"租房|找房|房源|租一?间|rent(?:al)?\b", re.I)
DETAIL = re.compile(r"/listing/(?:[a-z]+-)*for-rent-[\w%-]+-(\d+)/?", re.ASCII | re.I)


def mentioned(text: str, word: str) -> bool:
    if word.isascii():
        return re.search(r"(?<![a-z])" + re.escape(word) + r"(?![a-z])", text, re.I) is not None
    return word in text


def locations(text: str) -> list[str]:
    return [name for name, aliases in PLACES.items()
            if any(mentioned(text, term) for term in (name, *aliases))]


@dataclass(frozen=True)
class Preferences:
    places: tuple[str, ...]
    budget: float | None
    room: str
    minimum: float | None = None

    @classmethod
    def read(cls, text: str, budget: float | None = None):
        explicit_budget = budget
        match = CAP.search(text)
        if match:
            cap = float(match[1].replace(",", ""))
            budget = min(budget, cap) if budget is not None else cap
        minimum = None
        bounds = RANGE.search(text)
        if bounds:
            minimum, upper = sorted(float(v.replace(",", "")) for v in bounds.groups())
            budget = min(upper, explicit_budget) if explicit_budget is not None else upper
        room_text = re.sub(r"(?:不想|不考虑|不要|不接受|不)(?:整租|整套|合租|单间)", "", text)
        room = "单间" if ROOM.search(room_text) else "整套" if WHOLE.search(room_text) else ""
        if not room and re.search(r"不(?:想|考虑|要|接受)?合租", text):
            room = "整套"
        return cls(tuple(locations(text)), budget, room, minimum)

    @property
    def keywords(self) -> str:
        room = {"单间": "common or master room", "整套": "whole unit"}.get(self.room, "property")
        search_places = [f"{name} {PLACES[name][0]}" if name in {"NTU", "NUS"} else name
                         for name in self.places]
        parts = [*search_places, room, "for rent Singapore PropertyGuru listing"]
        if self.budget is not None:
            parts.append(f"under SGD {self.budget:g} per month")
        return " ".join(parts)

    @property
    def summary(self) -> str:
        values = list(self.places)
        if self.minimum is not None:
            values.append(f"月租下限 S${money(self.minimum)}")
        if self.budget is not None:
            values.append(f"月租上限 S${money(self.budget)}")
        if self.room:
            values.append(self.room)
        return " · ".join(values) or "新加坡出租房源"

    def native_link(self) -> str:
        path = "/property-for-rent" + ("/room-rental" if self.room == "单间" else "")
        query = {}
        keywords = " ".join([*self.places, *(["whole unit"] if self.room == "整套" else [])])
        if keywords:
            query["freetext"] = keywords
        if self.minimum is not None:
            query["minPrice"] = f"{self.minimum:g}"
        if self.budget is not None:
            query["maxPrice"] = f"{self.budget:g}"
        return f"https://{HOST}{path}" + ("?" + urlencode(query) if query else "")


def detail_url(value: str) -> tuple[str, str] | None:
    try:
        url = urlsplit(value)
    except ValueError:
        return None
    if url.scheme != "https" or url.netloc.lower() not in (HOST, "propertyguru.com.sg"):
        return None
    match = DETAIL.fullmatch(url.path)
    if not match:
        return None
    return match[1], f"https://{HOST}{url.path.rstrip('/')}"


def clean(value: str) -> str:
    return " ".join(re.sub(r"<[^>]+>", " ", unescape(value)).split())


def location_evidence(body: str, place: str) -> bool:
    if place not in {"NTU", "NUS"}:
        return place in locations(body)
    campus = "(?:" + "|".join(map(re.escape, (place, *PLACES[place]))) + ")"
    nearby = r"(?:near(?:by)?|next to|close to|walking distance to|minutes? (?:walk |away )?(?:from|to)|mins? to|靠近|邻近|临近)"
    return bool(re.search(nearby + r"\s*(?:the\s+)?" + campus + r"(?![a-z])", body, re.I)
                or re.search(campus + r"\s*(?:附近|旁边)", body, re.I))


def money(value: float) -> str:
    return f"{value:,.2f}".rstrip("0").rstrip(".")


def listing_candidates(items: list[dict], prefs: Preferences, quote: str) -> list[dict]:
    by_id = {}
    for item in items:
        url = detail_url(str(item.get("url") or ""))
        title = clean(str(item.get("title") or ""))
        if not url or not title:
            continue
        listing_id, link = url
        excerpt = clean(str(item.get("excerpt") or ""))
        body = title + " " + excerpt
        if re.search(r"listing (?:has expired|is (?:no longer available|inactive))|already rented out|已下架|已出租", body, re.I):
            continue
        prices = {float((a or b).replace(",", "")) for a, b in MONTHLY.findall(body)}
        price = next(iter(prices)) if len(prices) == 1 else None
        if prefs.budget is not None and prices and min(prices) > prefs.budget:
            continue
        if prefs.minimum is not None and prices and max(prices) < prefs.minimum:
            continue
        room = bool(ROOM.search(body))
        whole = bool(WHOLE.search(body))
        if (prefs.room == "单间" and whole and not room) or (prefs.room == "整套" and room and not whole):
            continue
        missing = []
        if prefs.places and not any(location_evidence(body, place) for place in prefs.places):
            missing.append("地点或与学校的距离")
        if prefs.budget is not None and price is None:
            missing.append("月租")
        if prefs.room and (room == whole):
            missing.append("房型")
        details = [f"S${money(price)}/月"] if price is not None else []
        if room != whole:
            details.append("单间" if room else "整套")
        details.extend(place for place in prefs.places if location_evidence(body, place))
        status = "待核实：" + "、".join(missing) if missing else "摘要符合已识别条件"
        msg = " · ".join([status, *details])
        title = title.split(", ", 1)[0]
        entry = {"quote": quote, "message": msg, "_passage": excerpt[:1000],
                 "sources": [{"type": "listing", "title": title, "url": link}]}
        if listing_id not in by_id or len(missing) < by_id[listing_id][0]:
            by_id[listing_id] = (len(missing), entry)
    return [entry for _, entry in sorted(by_id.values(), key=lambda x: x[0])]


def listing_intent(text: str, prefs: Preferences) -> bool:
    wants_listings = re.search(r"帮我找|帮我搜|找房源|(?:哪些|什么|推荐|列出|有无|有没有)(?:合适的|可选的)?房源|房源.{0,4}值得看", text)
    if re.search(r"攻略|经验|注意事项|怎么看|避坑", text) and not wants_listings:
        return False
    return bool(prefs.room or prefs.budget is not None or
                RENTAL.search(text) or re.search(r"找房|搜房|查房源", text))


def search_alerts(text: str, prefs: Preferences) -> list[dict]:
    result = search_index(prefs.keywords)
    quote = text.strip()
    candidates = listing_candidates(result["items"], prefs, quote)
    if result["status"] == "failed":
        status = "房源搜索暂不可用，可以重试或到原站查看。"
    elif not result["items"]:
        status = "本次公开索引未找到相关结果，可以到原站继续搜索。"
    elif not candidates:
        status = f"本次公开索引返回 {len(result['items'])} 条结果，筛选后未找到可展示的出租挂牌。"
    else:
        status = (f"本次公开索引返回 {len(result['items'])} 条结果，筛选去重后有 {len(candidates)} 条候选挂牌。"
                  "请到原站确认在租状态。")
    header = {
        "quote": quote,
        "message": f"PropertyGuru · {prefs.summary}。{status}",
        "sources": [{"type": "listing_search", "title": "到 PropertyGuru 继续筛选",
                     "url": prefs.native_link()}],
    }
    return [header, *candidates]
