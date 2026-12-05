"""Find publicly indexed Xiaohongshu notes about renting and living in Singapore."""
from __future__ import annotations

import re
import random
from html import unescape
from urllib.parse import urlencode, urlsplit

import httpx

from propertyguru import CAMPUSES, CampusMatch, NUMBER, Preferences, campus_match, listing_details, listing_intent, locations
from guide_topic import GuideTopic, discovery_query, place_terms, reading_area
from rental_index import search_sites
from zhihu_search import search_global
from xhs_note_links import NOTE_HOSTS, checked_rows, note_link
from rental_intent import HOUSING_REQUEST, requests_rental_guide

SOURCE = "xiaohongshu"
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
        if campus_match(areas, title, passage) == CampusMatch.OTHER:
            continue
        if not SINGAPORE.search(content) and not found:
            continue
        if areas and not local and (found or OFFER.search(title)):
            continue
        if not all(re.search(TOPICS[t], content, re.I) for t in topics):
            continue
        label = ("提及 " + "、".join(local)) if local else "新加坡生活参考"
        priority = (int(bool(local)), sum(bool(re.search(TOPICS[t], title, re.I)) for t in topics),
                    "xsec_token=" in link[1])
        key, url = link
        if key not in picked or priority > picked[key][0]:
            picked[key] = (priority, (title, url, label, passage[:500]))
    return [note for _, note in sorted(picked.values(), key=lambda item: item[0], reverse=True)]


# These titles were published on the authors' public note lists. Keep author
# links distinct from readable note permalinks and from current rental offers.
SAVED_GUIDE_TITLES = (
    ("🏠 新加坡租房：别让合约变成你的“索命符”！", "莉莉安SG房地产",
     "https://www.xiaohongshu.com/user/profile/5ed71f79000000000101d22d"),
    ("留学生必看！新加坡租房保姆级攻略🔥", "CMLinkSG",
     "https://www.xiaohongshu.com/user/profile/63e1c6db00000000270282f4"),
    ("新加坡租房😭踩N个坑才挖到的学生公寓", "新加坡留学SagePaths",
     "https://www.xiaohongshu.com/user/profile/6004fa1300000000010046fb"),
)



# Public original posts, kept as independent readings when the live index is sparse.
LIFE_READINGS = (
    ("我在新加坡地铁留意到一个细节…", "https://www.rednote.com/en/discovery/item/6a7072c00000000008011d2a", "公共交通"),
    ("🇸🇬NUS学姐带你逛吃买打卡｜国立大学全攻略", "https://www.rednote.com/zh/discovery/item/68d275b8000000000e027904", "留学生活"),
    ("🇸🇬在新加坡！本地人带我来吃巷子里的日料", None, "饮食"),
)
LIFE_TOPICS = {topic: pattern for topic, pattern in TOPICS.items() if topic != "租房"}
LIFE_TOPICS["日常生活"] = r"日常生活|生活经验|在坡生活|邻里生活|daily life|life in singapore"
LIFE_AD = re.compile(r"招租|转租|出租|直租|房源介绍|找室友|房产经纪|加微信|带看|招商|折扣码|团购链接|民宿|跟团游|days? itinerary|promo code", re.I)


# Exact titles from public author indexes. A profile URL is never presented as a note permalink.
PROFILE_LIFE = (
    ("✨📍 NTU EEE专属绿野徒步｜Mandai Boardwalk", "5f31de11000000000100750b", "留学生活"),
    ("🇸🇬FairPrice东北部新开！有点厉害！", "5f2f77eb0000000001004fd0", "超市买菜"),
    ("🇸🇬新加坡｜CBD午餐有帕尼尼吃！", "5e8167460000000001003c55", "饮食"),
    ("🇸🇬终于有人讲清鱼尾狮怎么去了！附路线✅", "5fb37c340000000001000d84", "公共交通"),
    ("新加坡本地人带路的福建菜，真的有点东西…", "598f17405e87e76ab0b899aa", "饮食"),
    ("原来这几天新加坡人都来这里买家电呀‼️", "598f17405e87e76ab0b899aa", "日常生活"),
    ("🇸🇬新加坡五一丝滑回国全流程💨", "63e1c6db00000000270282f4", "留学生活"),
)


def life_alerts(text: str, areas=None, recent_titles=()) -> list[dict]:
    areas = locations(text) if areas is None else areas
    topics = matches(text, LIFE_TOPICS)
    terms = [m.group() for name in topics if (m := re.search(LIFE_TOPICS[name], text, re.I))]
    base = ["新加坡", *(terms or ["留学生", "通勤", "买菜"]), "本地生活经验"]
    query = " ".join([*place_terms(areas), *base])
    candidates = {}

    def add(title, url, subject, origin, passage="", profile=False):
        scope = reading_area(areas, title, passage)
        if scope == CampusMatch.OTHER:
            return
        content = " ".join([title, passage, subject])
        relevant = bool(set(topics).intersection([subject, *matches(content, LIFE_TOPICS)]))
        if re.search("买菜|超市|菜场|生鲜", text):
            relevant = bool(re.search("买菜|超市|菜场|生鲜|grocer|supermarket", content, re.I))
        quality = {"本次检索": 2, "公开索引": 1, "已收录": 0}[origin]
        rank = (scope, relevant, quality)
        if title in candidates and rank <= candidates[title][0]:
            return
        kind = "xiaohongshu_profile_life" if profile else "xiaohongshu_life" if url else "xiaohongshu_life_search"
        scope_label = "学校或周边" if scope == CampusMatch.REQUESTED and CAMPUSES.intersection(areas) else "所选区域" if scope == CampusMatch.REQUESTED else "新加坡生活"
        alert = {"quote": text.strip(), "message": " · ".join([scope_label, subject, origin]),
                 "sources": [{"type": kind, "title": title, "url": url or title_search(title)}]}
        candidates[title] = (rank, alert)

    def collect(rows):
        for title, url, _, passage in select_notes(rows, [], []):
            content = title + " " + passage
            subjects = matches(content, LIFE_TOPICS)
            if subjects and not (OFFER_TITLE.search(title) or OWNER_OFFER.search(content) or LIFE_AD.search(content)):
                add(title, url, next((s for s in topics if s in subjects), subjects[0]), "本次检索", passage)
        for row in rows:
            title = row["title"]
            subjects = matches(title, LIFE_TOPICS)
            if (row.get("indexed_note_title") and subjects and (SINGAPORE.search(title) or locations(title))
                    and not OFFER_TITLE.search(title) and not LIFE_AD.search(title)):
                add(title, None, subjects[0], "公开索引")

    try:
        collect(search_index(query, NOTE_HOSTS))
    except INDEX_ERRORS:
        pass
    if not any((not areas or rank[0] == CampusMatch.REQUESTED) and (not topics or rank[1])
               for rank, _ in candidates.values()):
        collect(public_note_rows(query))
    if areas and not candidates:
        collect(public_note_rows(" ".join(base)))

    for title, url, subject in LIFE_READINGS:
        add(title, url, subject, "已收录")
    for title, author_id, subject in PROFILE_LIFE:
        add(title, "https://www.xiaohongshu.com/user/profile/" + author_id, subject, "已收录", profile=True)

    recency = {title: i for i, title in enumerate(recent_titles)}
    choices = list(candidates.values())
    # Prefer local material, then unread articles. Shuffle only equivalent candidates.
    random.shuffle(choices)
    def priority(choice):
        (scope, relevant, quality), alert = choice
        title = alert["sources"][0]["title"]
        return scope, relevant, -recency.get(title, -1), quality
    choices.sort(key=priority, reverse=True)
    selected, seen = [], set()
    for _, alert in choices:
        source = alert["sources"][0]
        link = note_link(source["url"])
        identity = link[0] if link else source["title"]
        if identity not in seen:
            selected.append(alert)
            seen.add(identity)
        if len(selected) == 3:
            break
    return selected


def matches_area(areas, title, passage=""):
    if not areas:
        return True
    campus = campus_match(areas, title, passage)
    if CAMPUSES.intersection(areas):
        return campus == CampusMatch.REQUESTED
    content = title + " " + passage
    return bool(set(areas).intersection([*locations(content), *matches(content, AREAS)]))


def public_note_rows(query):
    result = search_sites(query, ("xiaohongshu.com", "rednote.com"))
    rows = [{"title": row["title"], "url": row["url"], "text": row["excerpt"]} for row in result["items"]]
    checked = checked_rows(rows)
    # A publicly indexed title can be searched by name even when the note now opens a login page.
    known_urls = {row["url"] for row in checked}
    for row in rows:
        if row["url"] not in known_urls and note_link(row["url"]):
            title = re.sub(r"\s*[-|｜]\s*(?:小红书|rednote)\s*$", "", note_text(row["title"]), flags=re.I)
            checked.append({"title": title, "url": title_search(title), "indexed_note_title": True})
    return checked


def guide_titles(rows: list[dict], text: str, places=None) -> list[dict]:
    places = locations(text) if places is None else places
    topic = GuideTopic(text)
    guides = {}
    for row in rows:
        if row.get("indexed_note_title"):
            title = row["title"]
            if is_guide(title) and (SINGAPORE.search(title) or locations(title)):
                guides.setdefault(title, ("", row["url"]))
            continue
        url = str(row.get("url") or "").split("?")[0]
        if url.startswith("http://www.xiaohongshu.com/"):
            url = "https://" + url.removeprefix("http://")
        if not re.fullmatch(r"https://(?:www\.)?xiaohongshu\.com/user/profile/[a-f0-9]{24}/?", url, re.I):
            continue
        author = re.sub(r"\s*[-|]\s*小红书$", "", str(row.get("title") or "")).strip()
        if not author:
            continue
        for line in str(row.get("text") or "").splitlines():
            title = line.strip()
            if (5 <= len(title) <= 45 and (SINGAPORE.search(title) or locations(title))
                    and (RENTAL_SUBJECT.search(title) or re.search(r"学生公寓|学生宿舍|合租", title))
                    and (GUIDANCE.search(title) or topic.patterns and topic.score(title))
                    and not OFFER_TITLE.search(title)
                    and not re.search(r"演唱会|酒店预订|旅游|短住|小红书号|佣金|中介费|\d+[元新]|https?://|IP属地", title)):
                guides.setdefault(title, (author, url))
    for title, author, url in SAVED_GUIDE_TITLES:
        guides.setdefault(title, (author, url))
    guides = {title: source for title, source in guides.items() if matches_area(places, title)
              and (not topic.focused or topic.score(title))}
    return [{"quote": text.strip(), "message": author or "公开索引 · 按标题查找",
             "sources": [{"type": "xiaohongshu_title" if author else "xiaohongshu_life_search", "title": title, "url": url}]}
            for title, (author, url) in list(guides.items())[:3]]


def search_index(query: str, hosts) -> list[dict]:
    result = search_global(query, hosts)
    if result["status"] in {"failed", "skipped"}:
        raise ValueError("Zhihu search unavailable")
    rows = [{"title": item["title"], "url": item["url"], "text": item["passage"]} for item in result["items"]]
    return checked_rows(rows) if hosts == NOTE_HOSTS else rows


def web_guides(text: str, query: str, places=()) -> list[dict]:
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
        if (campus_match(places, title, passage) == CampusMatch.OTHER
                or not SINGAPORE.search(title + passage) or not re.search(r"[一-鿿]", title)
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


def title_search(query):
    return "https://www.xiaohongshu.com/search_result?" + urlencode({"keyword": query})


def search_header(text, message, query):
    url = title_search(query)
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
            if prefs.rows and prefs.rows.xiaohongshu is not None:
                rows = prefs.rows.xiaohongshu
            else:
                rows = search_index(query, NOTE_HOSTS)
                if prefs.rows and rows:
                    prefs.rows.xiaohongshu = rows
        except INDEX_ERRORS:
            failed = True
        offers = rental_offers(select_notes(rows, areas, ["租房"]), prefs, areas)
        if offers:
            message = f"按「{prefs.summary}」找到 {len(offers)} 篇小红书招租笔记。在租状态请向发布者确认。"
            return [search_header(text, message, query), *indexed_alerts(text, offers, "xiaohongshu_listing")]

    topic = GuideTopic(text)
    guide_query = discovery_query(text, areas) + " 避坑指南"
    def recommendations(rows):
        hits = []
        for note in select_notes(rows, areas, ["租房"]):
            title, _, _, passage = note
            content = title + " " + passage
            if not matches_area(areas, title, passage) or OFFER_TITLE.search(title) or OWNER_OFFER.search(passage):
                continue
            if not (is_guide(title) or (topic.patterns and topic.score(title) and RENTAL_SUBJECT.search(content))):
                continue
            if topic.focused and not topic.score(content):
                continue
            hits.append(note)
        return sorted(hits, key=lambda n: (topic.score(n[0]), topic.score(n[3])), reverse=True)[:5]

    try:
        rows = rows + search_index(guide_query, NOTE_HOSTS)
    except INDEX_ERRORS:
        pass
    guides = recommendations(rows)
    if not guides:
        rows = rows + public_note_rows(guide_query)
        guides = recommendations(rows)
    message = "推荐与问题相关的小红书租房经验。" if guides else "暂未找到与这个问题匹配的小红书租房原帖。"
    if looking and failed:
        message = "本次未能取得小红书挂牌。" + message
    elif looking:
        message = f"小红书未找到能确认符合「{prefs.summary}」的房源。" + message
    alerts = [search_header(text, message, guide_query)]
    alerts[0]["sources"][0]["title"] = "去小红书搜「" + guide_query.removesuffix(" 避坑指南") + "」"
    if guides:
        return [*alerts, *indexed_alerts(text, guides, "xiaohongshu_guide")]
    alerts.extend(guide_titles(rows, text, areas))
    if not areas and re.search(r"室友|舍友|合租", text):
        alerts.append({"quote": text.strip(), "message": "COLIVEGURU · 共居运营方的小红书主页摘录",
                       "sources": [{"type": "xiaohongshu_profile_life", "title": "发现与室友同住时应避免的陷阱",
                                    "url": "https://www.xiaohongshu.com/user/profile/6350b28c000000001901cb55"}]})
    related = web_guides(text, guide_query, areas)
    alerts.extend(related)
    if not areas and not topic.focused and not related:
        alerts.append({"quote": text.strip(), "message":
            "2023 年，AsiaOne 就一篇小红书租房帖采访了新加坡房东。房东确认，照片里的房间没有窗户，只有风扇。"
            "看房时可以请对方拍下你要租的卧室，指出窗户和空调的位置，再问空调使用时段和电费。",
            "sources": [
                {"type": "xiaohongshu_case", "title": "到小红书按原帖标题搜索",
                 "url": title_search("🇸🇬现在的屋主怎么了？")},
                {"type": "case_report", "title": "AsiaOne 房东采访和原帖截图",
                 "url": "https://www.asiaone.com/singapore/i-wont-want-live-here-even-if-you-pay-me-landlord-offers-windowless-store-room-pasir-ris"},
            ]})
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
    if ("租房" in topics or requests_rental_guide(text) or
            (not topics and (GuideTopic(text).patterns or listing_intent(text, prefs)))):
        return rental_alerts(text, prefs, areas)

    query = " ".join([text.strip(), "新加坡", *areas, *topics])
    notes = []
    if not topics:
        status = "可以输入租房、通勤、生活开销等话题，或直接到小红书搜索。"
    else:
        try:
            notes = [n for n in select_notes(search_index(query, NOTE_HOSTS), areas, topics) if matches_area(areas, n[0], n[3])]
        except INDEX_ERRORS:
            status = "可到小红书继续查找相关笔记。"
        else:
            status = (f"公开索引中找到 {len(notes)} 篇相关笔记。" if notes
                      else "公开索引中未找到相关笔记，可以到小红书继续搜索。")
    return [search_header(text, status, query), *indexed_alerts(text, notes, "xiaohongshu_note")]
