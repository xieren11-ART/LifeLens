"""Find publicly indexed Xiaohongshu notes about renting and living in Singapore."""
from __future__ import annotations

import re
from html import unescape
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

import httpx

from propertyguru import NUMBER, Preferences, listing_details, listing_intent, locations
from zhihu_search import search_global
from rental_intent import HOUSING_REQUEST, requests_rental_guide

SOURCE = "xiaohongshu"
NOTE_HOSTS = ("www.xiaohongshu.com", "www.rednote.com")
NOTE_PATH = re.compile(r"/(?:explore|discovery/item|user/profile/[0-9a-f]{24})/([0-9a-f]{24})/?", re.I)
SINGAPORE = re.compile(r"新加坡|狮城|坡岛|🇸🇬|singapore|(?<![a-z])sg(?![a-z])", re.I)
AREAS = {
    "NUS": r"新加坡国立大学|(?<![美英中法国韩德泰])国大(?!学)|(?<![a-z])nus(?![a-z])|national university of singapore",
    "NTU": r"南洋理工|(?<![a-z])ntu(?![a-z])|nanyang technological",
    "金文泰": r"金文泰|clementi", "裕廊": r"裕廊|jurong",
    "女皇镇": r"女皇镇|queenstown", "淡滨尼": r"淡滨尼|tampines",
    "波那维斯达": r"波那维斯达|buona vista", "兀兰": r"兀兰|woodlands",
}
OFFER = re.compile(r"\b(?:room|apartment|condo|flat|house|studio) for rent\b|房源介绍|公寓出租|单间出租|招租|转租", re.I)
TOPICS = {
    "租房": rf"租房|租屋|租住|月租|租客|租户|租赁|退租|退押金|签租约|租金|房租|找房|看房|房源|校外住宿|租房间|合租|整租|出租|直租|招租|转租|长租|单间|普通房|主人房|室友|公寓|房东|租约|押金|订金|宿舍|\brent(?:al|als|ing|ed)?\b|housing|rooms? available|{HOUSING_REQUEST}",
    "公共交通": r"公交|公共交通|地铁|通勤|巴士|交通卡|mrt\b|commut|public transport",
    "生活开销": r"生活费|生活开销|生活成本|物价|日常开销|cost of living",
    "饮食": r"吃饭|饮食|美食|食堂|小贩中心|买菜|超市|hawker|grocer",
    "手机卡": r"手机卡|流量卡|电话卡|sim card",
    "留学生活": r"留学生活|校园生活|开学准备|留学日常|student life",
}


OFFER_TITLE = re.compile(
    r"招租|转租|直租|出租|找室友|寻室友|roommate wanted|looking for (?:a |an? )?(?:flatmate|roommate)|"
    r"\b(?:rooms?|apartment|condo|flat|house|studio|unit)\s+(?:is\s+)?(?:for rent|available|to let)\b", re.I)
OWNER_OFFER = re.compile(
    r"房东直租|本人(?:出租|转租)|我(?:有一间|的房间.{0,6}转租)|现有.{0,12}(?:出租|招租)|"
    r"(?:my|our) (?:room|apartment|flat) is (?:available|for rent)|"
    r"(?:I am|I'm|we are) (?:renting out|subletting)", re.I)
NOT_OFFER = re.compile(r"求租|求转租|求推荐|想租|已租出|已出租|已转租|已下架|已找到室友|(?:already rented|no longer available|looking for (?:a |an )?(?:room|apartment)\b)", re.I)
RENT_LINE = re.compile(r"月租|/月|新币|新元|S\$|SGD|附近|出租|转租", re.I)
GUIDANCE = re.compile(
    r"避坑|踩坑|踩.{1,3}坑|防骗|被骗|骗局|攻略|指南|注意事项|看房清单|签约清单|租房清单|"
    r"(?:租房|找房|看房|签约|退租|租屋)(?:的)?(?:经验|教训|流程)|"
    r"checklist|scams?|red flags?|(?:renting|rental|tenant)[\w\s'-]{0,30}(?:tips|guide|mistakes)|"
    r"(?:tips|guide) (?:for|to|on) (?:renting|tenants)", re.I)
RENTAL_SUBJECT = re.compile(r"租房|租屋|找房|看房|租客|租金|租约|房租|房东|校外住宿|押金|租赁|退租|转租|房源|\b(?:rent(?:al|ing)?|tenants?|tenancy)\b", re.I)
GUIDE_QUERY = "新加坡租房 避坑指南 看房清单 签租约 押金"
INDEX_ERRORS = (httpx.HTTPError, ValueError, TypeError, KeyError, AttributeError)
# Only a monthly rent is comparable to the user's budget. A standalone deposit,
# utility charge, or foreign-currency figure is not a monthly SGD rent.
MONTHLY_PRICE = re.compile(
    rf"(?:月租(?:金)?|每月租金|monthly rent)\s*[:：]?\s*(?:SGD|S\$|\$)?\s*(?P<label>{NUMBER})(?P<label_scale>[k千万])?"
    rf"|(?<![a-z0-9$.,])(?:S\$|SGD|\$)?\s*(?P<period>{NUMBER})(?P<period_scale>[k千万])?\s*(?:新币|新元|新加坡元|SGD)?\s*"
    r"(?:/\s*(?:月|mo(?:nth)?\b)|每月|per month\b)", re.I)
RENT_RANGE = re.compile(
    rf"{NUMBER}[k千万]?\s*(?:新币|新元|SGD)?\s*(?:[-–—~至到]|to)\s*(?:SGD|S\$|\$)?\s*{NUMBER}", re.I)
FOREIGN = re.compile(r"USD|US\$|HK\$|HKD|RMB|CNY|MYR|人民币|美元|港币|马币|英镑|欧元", re.I)


def matches(text: str, patterns: dict[str, str]) -> list[str]:
    return [name for name, pattern in patterns.items() if re.search(pattern, text, re.I)]


def note_link(raw: str) -> tuple[str, str] | None:
    try:
        url = urlsplit(raw)
    except ValueError:
        return None
    if url.scheme != "https":
        return None
    if url.netloc.lower() in {"rednote.com", "www.rednote.com"}:
        match = re.fullmatch(r"/(?:(?:en|zh)/)?discovery/item/([0-9a-f]{24})/?", url.path, re.I)
        if match:
            return match[1].lower(), "https://www.rednote.com" + url.path.rstrip("/")
        return None
    if url.netloc.lower() not in {"www.xiaohongshu.com", "xiaohongshu.com"}:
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
        raw = str(row.get("text") or " ".join(s for s in (row.get("highlights") or []) if isinstance(s, str)))
        body = re.split(r"(?im)^(?:相关推荐|相关笔记|more like this|recommended posts|comments)\s*$", raw)[0]
        headings = {title.casefold(), str(row.get("title") or "").strip().casefold()}
        passage = note_text(" ".join(line for line in body.splitlines() if line.strip().casefold() not in headings
                            and (not row.get("text") or len(line.strip()) > 12 or RENT_LINE.search(line))
                            and not re.search(r"行吟信息科技|沪ICP|马当路388号|营业执照|9501-3888", line)))
        content = title + " " + passage
        found = set(matches(content, AREAS)) | set(locations(content))
        local = [area for area in areas if area in found]
        if not SINGAPORE.search(content) and not found:
            continue
        if areas and not local and (found or OFFER.search(title)):
            continue
        if not all(re.search(TOPICS[t], content, re.I) for t in topics):
            continue
        label = ("提及 " + "、".join(local)) if local else "新加坡生活参考"
        priority = (int(bool(local)), sum(bool(re.search(TOPICS[t], title, re.I)) for t in topics))
        key, url = link
        if key not in picked or priority > picked[key][0]:
            picked[key] = (priority, (title, url, label, passage[:500]))
    return [note for _, note in sorted(picked.values(), key=lambda item: item[0], reverse=True)]


# These titles were published on the authors' public note lists. Keep author
# links distinct from readable note permalinks and from current rental offers.
SAVED_GUIDE_TITLES = (
    ("留学生必看！新加坡租房保姆级攻略🔥", "CMLinkSG",
     "https://www.xiaohongshu.com/user/profile/63e1c6db00000000270282f4"),
    ("新加坡租房😭踩N个坑才挖到的学生公寓", "新加坡留学SagePaths",
     "https://www.xiaohongshu.com/user/profile/6004fa1300000000010046fb"),
)



# Public original posts, kept as independent readings when the live index is sparse.
LIFE_READINGS = (
    ("新加坡地铁上的一个小细节：背包放在哪里", "6a7072c00000000008011d2a", "公共交通"),
    ("NUS 学姐带你逛吃买打卡｜国立大学全攻略", "68d275b8000000000e027904", "留学生活"),
    ("在新加坡！本地人带我来吃巷子里的日料", "6a156575000000003502d92e", "饮食"),
)
LIFE_TOPICS = {topic: pattern for topic, pattern in TOPICS.items() if topic != "租房"}
LIFE_TOPICS["日常生活"] = r"日常生活|生活经验|在坡生活|邻里生活|daily life|life in singapore"
LIFE_AD = re.compile(r"招租|转租|出租|直租|房源介绍|找室友|房产经纪|加微信|带看|招商|折扣码|团购链接|民宿|跟团游|days? itinerary|promo code", re.I)


def life_alerts(text: str, areas=()) -> list[dict]:
    topics = matches(text, LIFE_TOPICS)
    terms = topics or (["生活开销", "买菜", "食堂"] if re.search(r"便宜|预算|省钱|开销", text) else ["通勤", "买菜", "食堂"])
    query = " ".join(["新加坡", *areas, *terms, "本地生活经验"])
    try:
        rows = search_index(query, NOTE_HOSTS)
    except INDEX_ERRORS:
        rows = []

    ranked = []
    for title, url, _, passage in select_notes(rows, [], []):
        content = title + " " + passage
        subjects = matches(content, LIFE_TOPICS)
        if (not subjects or not (SINGAPORE.search(content) or matches(content, AREAS))
                or OFFER_TITLE.search(content) or OWNER_OFFER.search(content) or LIFE_AD.search(content)):
            continue
        score = (any(topic in subjects for topic in topics), any(area.casefold() in content.casefold() for area in areas),
                 bool(matches(title, LIFE_TOPICS)))
        ranked.append((score, (title, url, subjects[0], "本次检索")))
    picks = [item for _, item in sorted(ranked, key=lambda row: row[0], reverse=True)]
    saved = sorted(LIFE_READINGS, key=lambda item: (item[2] in topics, any(area in item[0] for area in areas)), reverse=True)
    picks.extend((title, "https://www.rednote.com/en/discovery/item/" + note_id, subject, "已收录")
                 for title, note_id, subject in saved)

    alerts = []
    seen = set()
    for title, url, subject, origin in picks:
        note_id, _ = note_link(url)
        if note_id in seen:
            continue
        seen.add(note_id)
        alerts.append({"quote": text.strip(), "message": subject + " · " + origin,
                       "sources": [{"type": "xiaohongshu_life", "title": title, "url": url}]})
        if len(alerts) == 3:
            break
    return alerts

def guide_titles(rows: list[dict], text: str) -> list[dict]:
    guides = {}
    for row in rows:
        url = str(row.get("url") or "").split("?")[0]
        if not re.fullmatch(r"https://(?:www\.)?xiaohongshu\.com/user/profile/[a-f0-9]{24}/?", url, re.I):
            continue
        author = re.sub(r"\s*[-|]\s*小红书$", "", str(row.get("title") or "")).strip()
        if not author:
            continue
        for line in str(row.get("text") or "").splitlines():
            title = line.strip()
            if (5 <= len(title) <= 45 and SINGAPORE.search(title)
                    and re.search(r"租房|租屋|找房|校外住宿|学生公寓|学生宿舍", title)
                    and re.search(r"攻略|清单|避坑|指南|经验", title)
                    and not re.search(r"演唱会|酒店预订|旅游|短住|小红书号|佣金|中介费|\d+[元新]|https?://|IP属地", title)):
                guides.setdefault(title, (author, url))
    for title, author, url in SAVED_GUIDE_TITLES:
        guides.setdefault(title, (author, url))
    return [{"quote": text.strip(), "message": author,
             "sources": [{"type": "xiaohongshu_title", "title": title, "url": url}]}
            for title, (author, url) in list(guides.items())[:3]]


def search_index(query: str, hosts) -> list[dict]:
    result = search_global(query, hosts)
    if result["status"] in {"failed", "skipped"}:
        raise ValueError("Zhihu search unavailable")
    return [{"title": item["title"], "url": item["url"], "text": item["passage"]} for item in result["items"]]


def web_guides(text: str, query: str) -> list[dict]:
    try:
        rows = search_index(query, None)
    except INDEX_ERRORS:
        return []
    guides = []
    seen = set()
    publishers = {"shicheng.news": "狮城新闻", "zhihu.com": "知乎", "thepaper.cn": "澎湃新闻",
                  "zaobao.com.sg": "联合早报"}
    for row in rows:
        title = note_text(row.get("title") or "")
        passage = note_text(row.get("text") or "")
        url = row.get("url") or ""
        try:
            parsed = urlsplit(url)
            host = (parsed.hostname or "").lower()
        except ValueError:
            continue
        if (parsed.scheme not in {"http", "https"} or not host or parsed.username or parsed.password
                or not parsed.path.strip("/") or any(host == d or host.endswith("." + d) for d in ("xiaohongshu.com", "rednote.com"))):
            continue
        if (not SINGAPORE.search(title + passage) or not re.search(r"[一-鿿]", title)
                or not RENTAL_SUBJECT.search(title) or not re.search(
                    r"避坑|防骗|骗局|诈骗|陷阱|押金|注意|清单|攻略|指南|提醒|核实|核对|签约|怎么|如何|经验", title)
                or OFFER_TITLE.search(title) or not passage or url in seen):
            continue
        publisher = next((label for domain, label in publishers.items()
                          if host == domain or host.endswith("." + domain)), host.removeprefix("www."))
        if f" | {publisher}" in title:
            title = title.split(f" | {publisher}", 1)[0].strip()
        excerpt = passage[:150].rstrip()
        guides.append({"quote": text.strip(), "message": excerpt + ("…" if len(passage) > 150 else ""),
                       "_passage": passage, "sources": [
                           {"type": "web_rental_guide", "title": f"{publisher} · {title}", "url": url}]})
        seen.add(url)
        if len(guides) == 3:
            break
    return guides


def indexed_alerts(text, notes, kind):
    alerts = []
    for title, url, label, passage in notes:
        if kind == "xiaohongshu_guide" and label == "新加坡生活参考":
            label = "新加坡通用租房指南"
        if passage and kind != "xiaohongshu_listing":
            excerpt = " ".join(passage.split()[:22])[:125].rstrip()
            label += " · " + excerpt + ("…" if len(excerpt) < len(passage) else "")
        alerts.append({"quote": text.strip(), "message": label, "_passage": passage, "sources": [
            {"type": kind, "title": title, "url": url}]})
    return alerts


def search_header(text, message, query):
    url = "https://www.xiaohongshu.com/search_result?" + urlencode({"keyword": query})
    return {"quote": text.strip(), "message": message, "sources": [
        {"type": "xiaohongshu_search", "title": "到小红书继续搜索", "url": url}]}


def monthly_rent(body: str) -> float | None:
    if FOREIGN.search(body):
        return None
    ranges = list(RENT_RANGE.finditer(body))
    prices = set()
    scale = {"k": 1000, "千": 1000, "万": 10000}
    for match in MONTHLY_PRICE.finditer(body):
        if any(match.start() < span.end() and span.start() < match.end() for span in ranges):
            return None
        amount = float((match["label"] or match["period"]).replace(",", ""))
        unit = (match["label_scale"] or match["period_scale"] or "").lower()
        prices.add(amount * scale.get(unit, 1))
    return prices.pop() if len(prices) == 1 else None


def rental_offers(notes, prefs, areas):
    offers = []
    for title, url, label, passage in notes:
        body = title + " " + passage
        if (not (OFFER_TITLE.search(title) or OWNER_OFFER.search(passage))
                or NOT_OFFER.search(body) or GUIDANCE.search(title)
                or "?" in title or "？" in title or (areas and label == "新加坡生活参考")):
            continue
        details = listing_details(body, prefs, monthly_rent(body))
        if details is not None:
            offers.append((title, url, " · ".join(details) or label, passage))
    return offers


def is_guide(title):
    return (RENTAL_SUBJECT.search(title) and GUIDANCE.search(title)
            and not re.search(r"酒店|旅行|旅游|演唱会|短住|装修|改造|布置|民宿|hotel|vacation", title, re.I))


def rental_alerts(text, prefs, areas, *, looking=None):
    if looking is None:
        looking = listing_intent(text, prefs) and not requests_rental_guide(text)
        if re.search(r"注意什么|注意事项|怎么退|如何退|怎么办|防骗|骗局|被骗|避雷|怎么签", text):
            looking = False
    query = " ".join(filter(None, ["新加坡", *areas, prefs.room, "出租 转租"]))
    if prefs.budget is not None:
        query += f" 月租{prefs.budget:g}新币以内"
    if prefs.minimum is not None:
        query += f" 月租{prefs.minimum:g}新币以上"
    rows = []
    failed = False
    if looking:
        try:
            rows = search_index(query, NOTE_HOSTS)
        except INDEX_ERRORS:
            failed = True
        offers = rental_offers(select_notes(rows, areas, ["租房"]), prefs, areas)
        if offers:
            message = f"按「{prefs.summary}」找到 {len(offers)} 篇小红书招租笔记。在租状态请向发布者确认。"
            return [search_header(text, message, query), *indexed_alerts(text, offers, "xiaohongshu_listing")]

    # General Singapore guides do not have to match the rent of an individual room.
    # Retrieve them even if the offer search returned unrelated posts.
    focus = [term for term in ("押金", "合同", "水电", "空调", "通勤", "做饭", "退租") if term in text]
    guide_query = " ".join([GUIDE_QUERY, *focus])
    try:
        rows = rows + search_index(guide_query, NOTE_HOSTS)
    except INDEX_ERRORS:
        pass
    guides = [note for note in select_notes(rows, areas, ["租房"]) if is_guide(note[0])]
    guides.sort(key=lambda note: sum(term in note[0] for term in focus), reverse=True)
    message = "推荐新加坡租房避坑帖和看房指南。"
    if looking:
        reason = "小红书房源搜索暂不可用" if failed else f"小红书未找到能确认符合「{prefs.summary}」的房源"
        message = reason + "。" + message
    alerts = [search_header(text, message, guide_query)]
    if guides:
        alerts.extend(indexed_alerts(text, guides, "xiaohongshu_guide"))
    else:
        related = web_guides(text, "新加坡租房 " + " ".join(focus or ["看房", "签约", "押金"]) + " 避坑 防骗 核对 清单")
        if related:
            prefix = (reason + "。") if looking else ""
            return [search_header(text, prefix + "本次未取得可推荐的小红书指南原帖，已补充中文网站的租房指南。", guide_query), *related]
        alerts.append({"quote": text.strip(), "message":
            "2023 年，AsiaOne 就一篇小红书租房帖采访了新加坡房东。房东确认，照片里的房间没有窗户，只有风扇。"
            "看房时可以请对方拍下你要租的卧室，指出窗户和空调的位置，再问空调使用时段和电费。",
            "sources": [
                {"type": "xiaohongshu_case", "title": "小红书原帖", "url": "https://www.xiaohongshu.com/explore/651f56ce000000001c015556"},
                {"type": "case_report", "title": "AsiaOne 房东采访和原帖截图",
                 "url": "https://www.asiaone.com/singapore/i-wont-want-live-here-even-if-you-pay-me-landlord-offers-windowless-store-room-pasir-ris"},
            ]})
        alerts.extend(guide_titles(rows, text))
    return alerts


def note_alerts(text: str, prefs: Preferences | None = None, *, kind: str | None = None) -> list[dict]:
    prefs = prefs or Preferences.read(text)
    if kind in ("listings", "guide"):
        return rental_alerts(text, prefs, list(prefs.places), looking=kind == "listings")
    areas = matches(text, AREAS)
    for place in locations(text):
        if place not in areas and not any(re.search(AREAS[a], place, re.I) for a in areas if a in AREAS):
            areas.append(place)
    topics = matches(text, TOPICS)
    if kind is None and ("租房" in topics or requests_rental_guide(text) or (not topics and listing_intent(text, prefs))):
        return rental_alerts(text, prefs, areas)

    query = " ".join(["新加坡", *areas, *topics])
    notes = []
    if not topics:
        status = "可以输入租房、通勤、生活开销等话题，或直接到小红书搜索。"
    else:
        try:
            notes = select_notes(search_index(query, NOTE_HOSTS), areas, topics)
        except INDEX_ERRORS:
            status = "公开笔记搜索暂不可用，可以到小红书继续搜索。"
        else:
            status = (f"公开索引中找到 {len(notes)} 篇相关笔记。" if notes
                      else "公开索引中未找到相关笔记，可以到小红书继续搜索。")
    return [search_header(text, status, query), *indexed_alerts(text, notes, "xiaohongshu_note")]
