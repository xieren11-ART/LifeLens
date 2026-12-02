"""Filter indexed Singapore rental ads. Never fetch the PropertyGuru pages."""
from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from html import unescape
from urllib.parse import urlencode, urlsplit

from rental_index import search_index
from rental_intent import HOUSING_REQUEST

HOST = "www.propertyguru.com.sg"
NUMBER = r"(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?"
MONEY = r"(?:S\$|SGD|\$)?\s*"
RENT_LABEL = r"(?:月租金?|房租|租金|租房预算|预算|每月|budget|monthly rent)"
FLOOR = r"不低于|不少于|不低过|至少|最低|下限|at least|no less than|>=|≥"
CEILING = r"不超过|不高于|不多于|最多|最高|上限|up to|at most|no more than|<=|≤"
ABOVE = r"高于|超过|大于|more than|over|>"
BELOW = r"低于|少于|小于|less than|under|<"
APPROX = r"大约|大概|约|around|about"
UNIT = r"新加坡元|新币|新元|SGD"
PERIOD = r"/\s*(?:月|mo(?:nth)?)|一个月|每月|per month"
# Parse an amount together with its comparison, optionally consuming a whole range.
RENT_AMOUNT = re.compile(
    rf"(?P<label>{RENT_LABEL})?\s*(?:为|是|在|of|is)?\s*"
    rf"(?P<op>{FLOOR}|{CEILING}|{ABOVE}|{BELOW}|{APPROX}|between)?\s*"
    rf"(?P<currency>S\$|SGD|\$)?\s*(?P<amount>{NUMBER})\s*(?P<unit>{UNIT})?\s*"
    rf"(?:(?:[-–—~至到]|and)\s*{MONEY}(?P<end>{NUMBER})\s*(?P<end_unit>{UNIT})?)?\s*"
    rf"(?P<period>{PERIOD})?\s*(?P<suffix>及?以上|及?以下|以内|起(?:步)?|左右|上下)?", re.I)
FEE = r"(?:押金|订金|定金|中介费|水电费?|手续费|佣金|deposit|agent fee)"
FEE_PREFIX = re.compile(FEE + r"(?:\s*(?:为|是|要|约|大约|最多|至少|不超过))?\s*$", re.I)
FEE_SUFFIX = re.compile(FEE, re.I)


def rent_bounds(text: str, budget: float | None) -> tuple[float | None, float | None, float | None]:
    minimum = target = None
    for clause in re.split(r"[。;!?、\n]|(?<!\d),|,(?!\d)", text):
        for match in RENT_AMOUNT.finditer(clause):
            before = clause[:match.start()].rstrip()
            after = clause[match.end():].lstrip()
            if FEE_PREFIX.search(before) or (not match["label"] and FEE_SUFFIX.match(after)):
                continue
            if not any(match[k] for k in ("label", "unit", "end_unit", "currency", "period", "op", "suffix")):
                continue
            # Comparison words also describe commute times, floor area, and lease length.
            if re.match(r"(?:分钟|公里|米|平米|平方|个月|年|个人|人|间卧室|minutes?\b|km\b|sqft\b)", after, re.I):
                continue
            amount = float(match["amount"].replace(",", ""))
            op, suffix = match["op"] or "", match["suffix"] or ""
            if match["end"]:
                low, high = sorted((amount, float(match["end"].replace(",", ""))))
            elif re.fullmatch(FLOOR, op, re.I) or suffix in {"以上", "及以上", "起", "起步"}:
                low, high = amount, None
            elif re.fullmatch(ABOVE, op, re.I):
                low, high = round(amount + 0.01, 2), None
            else:
                low, high = None, round(amount - 0.01, 2) if re.fullmatch(BELOW, op, re.I) else amount
                if re.fullmatch(APPROX, op, re.I) or suffix in {"左右", "上下"}:
                    target = amount
            if low is not None:
                minimum = max(low, minimum) if minimum is not None else low
            if high is not None:
                budget = min(high, budget) if budget is not None else high
    return minimum, budget, target


MONTHLY = re.compile(rf"(?:S\$|SGD)\s*({NUMBER})\s*(?:/\s*(?:mo(?:nth)?|月)\b|per month|monthly|每月)|月租\s*{MONEY}({NUMBER})", re.I)
PLACES = {
    "NTU": ("Nanyang Technological University", "南洋理工大学", "南洋理工"),
    "NUS": ("National University of Singapore", "新加坡国立大学", "新加坡国大"),
    "Clementi": ("金文泰",), "Jurong West": ("裕廊西",), "Jurong East": ("裕廊东",),
    "Boon Lay": ("文礼",), "Pioneer": ("先驱",), "Tampines": ("淡滨尼",),
    "Queenstown": ("女皇镇",), "Woodlands": ("兀兰",), "Bedok": ("勿洛",),
    "Novena": ("诺维娜",), "Orchard": ("乌节",), "Tiong Bahru": ("中峇鲁",),
    "Toa Payoh": ("大巴窑",), "Ang Mo Kio": ("宏茂桥",), "Bukit Timah": ("武吉知马",),
    "INSEAD": ("欧洲工商管理学院",), "Bukit Merah": ("红山",), "Keppel Bay": ("吉宝湾",),
    "Buona Vista": ("波那维斯达",), "Bishan": ("碧山",), "Yishun": ("义顺",),
}
ROOM = re.compile(r"单人?间|普通房|主人房|主卧|次卧|合租|(?:common|master|single|private)\s+(?:bed)?room|room rental|room for rent|rent a room", re.I)
WHOLE = re.compile(r"整租|整套|(?:whole|entire) (?:unit|flat|apartment|house)|studio (?:apartment|for rent)|\bstudio\b", re.I)
RENTAL = re.compile(rf"租房|找房|房源|租一?间|长租|rent(?:al)?\b|{HOUSING_REQUEST}", re.I)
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
    target: float | None = None

    @classmethod
    def read(cls, text: str, budget: float | None = None):
        text = unicodedata.normalize("NFKC", text)
        minimum, budget, target = rent_bounds(text, budget)
        room_text = re.sub(r"(?:不想|不考虑|不要|不接受|不)(?:整租|整套|合租|单人?间)", "", text)
        room = "单间" if ROOM.search(room_text) else "整套" if WHOLE.search(room_text) else ""
        if not room and re.search(r"不(?:想|考虑|要|接受)?合租", text):
            room = "整套"
        return cls(tuple(locations(text)), budget, room, minimum, target)

    @property
    def keywords(self) -> str:
        room = {"单间": "common or master room", "整套": "whole unit"}.get(self.room, "property")
        search_places = [f"{name} {PLACES[name][0]}" if name in {"NTU", "NUS"} else name
                         for name in self.places]
        parts = [*search_places, room, "for rent Singapore PropertyGuru listing"]
        if self.minimum is not None:
            parts.append(f"at least SGD {self.minimum:g} per month")
        if self.budget is not None:
            parts.append(f"up to SGD {self.budget:g} per month")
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
    proximity = nearby + r"\s*(?:the\s+)?" + campus + r"(?![a-z])|" + campus + r"\s*(?:附近|旁边)"
    for match in re.finditer(proximity, body, re.I):
        if not re.search(r"(?:\bnot(?: very)?|\bnever|不在|不|并非)\s*$", body[:match.start()], re.I):
            return True
    return False


def money(value: float) -> str:
    return f"{value:,.2f}".rstrip("0").rstrip(".")


def listing_details(body: str, prefs: Preferences, price: float | None, *, generic_room: bool = False) -> list[str] | None:
    if prefs.budget is not None and (price is None or price > prefs.budget):
        return None
    if prefs.minimum is not None and (price is None or price < prefs.minimum):
        return None
    room = generic_room or bool(ROOM.search(body))
    whole = bool(WHOLE.search(body))
    if prefs.room and (room == whole or (prefs.room == "单间") != room):
        return None
    matched_places = [place for place in prefs.places if location_evidence(body, place)]
    if prefs.places and not matched_places:
        return None
    details = [f"S${money(price)}/月"] if price is not None else []
    if room != whole:
        details.append("单间" if room else "整套")
    details.extend("挂牌注明靠近 " + place if place in {"NTU", "NUS"} else place for place in matched_places)
    return details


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
        details = listing_details(body, prefs, price, generic_room=title.casefold() == "room")
        if details is None:
            continue
        msg = " · ".join(details) or "挂牌未注明月租或房型"
        original_title = title
        title = title.split(", ", 1)[0]
        passage = "\n".join(clean(line) for line in str(item.get("excerpt") or "").splitlines() if line.strip())
        entry = {"quote": quote, "message": msg, "_passage": passage[:8000], "_raw_title": original_title,
                 "sources": [{"type": "listing", "title": title, "url": link}]}
        anchor = prefs.target if prefs.target is not None else prefs.minimum
        distance = abs(anchor - price) if anchor is not None and price is not None else 0
        rank = (distance, price is None)
        if listing_id not in by_id or rank < by_id[listing_id][0]:
            by_id[listing_id] = (rank, entry)
    return [entry for _, entry in sorted(by_id.values(), key=lambda x: x[0])]


def listing_intent(text: str, prefs: Preferences) -> bool:
    wants_listings = re.search(r"帮我找|帮我搜|找房源|(?:哪些|什么|推荐|列出|有无|有没有)(?:合适的|可选的)?房源|房源.{0,4}值得看", text)
    if re.search(r"攻略|经验|注意事项|怎么看|避坑", text) and not wants_listings:
        return False
    return bool(prefs.room or prefs.minimum is not None or prefs.budget is not None or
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
        "_criteria": prefs.summary, "_index_status": result["status"],
        "message": f"PropertyGuru · {prefs.summary}。{status}",
        "sources": [{"type": "listing_search", "title": "到 PropertyGuru 继续筛选",
                     "url": prefs.native_link()}],
    }
    return [header, *candidates]
