"""Match Zhihu reading to the question in both the search page and the assistant."""
import re
import unicodedata

from propertyguru import CAMPUSES, PLACES, CampusMatch, campus_match, locations

SINGAPORE = re.compile(r"新加坡|狮城|坡县|新币|组屋|南洋理工|(?<![a-z])(?:Singapore|SGD|HDB|NTU|NUS)(?![a-z])", re.I)
HOUSING = re.compile(r"租房|租屋|出租|房源|租住|找房|看房|租赁|租约|房租|租金|押金|房东|租客|租户|合租|校外住宿|学生宿舍|宿舍|住宿|室友|看屋|\b(?:rent(?:al|ing)?|tenan(?:t|cy)|landlord|lease|accommodation|housing|dormitor(?:y|ies))\b", re.I)
TOPICS = tuple(re.compile(pattern, re.I) for pattern in (
    r"押金|订金|定金|保证金|deposit", r"合同|合约|簽約|签约|租约|contract|tenancy agreement|lease",
    r"水电|电费|水费|utilities", r"退租|退房|交接|move.out", r"防骗|避骗|诈骗|骗局|scam",
    r"通勤|交通|地铁|公交|校车|步行|commut|\bMRT\b",
    r"预算|开销|花费|总成本|费用|租金|房租|月租|便宜|省钱|划算|affordab|budget|cost of living|monthly rent",
    r"房型|组屋|共管公寓|学生公寓|学生宿舍|\b(?:HDB|condo)\b",
    r"做饭|做菜|炒菜|开火|下厨|煮饭|轻煮|厨房|烹饪|cook|kitchen",
    r"宠物|养猫|养狗|猫狗|\bpets?\b", r"空调|冷气|air[ -]?con",
    r"室友|舍友|合租|分摊|roommates?|flatmates?|housemates?|shared (?:flat|house)",
    r"买菜|菜场|超市|生鲜|grocer|supermarket|wet market",
    r"中介|经纪|佣金|agent|commission",
    r"维修|修理|报修|repair", r"订金|定金|先交|先转|转账|预付|保留房|付款|预订",
))
# These details are more discriminating than words such as "contract" or "deposit".
SPECIFIC_TOPICS = tuple(re.compile(p, re.I) for p in (
    r"common (?:bed)?room|master (?:bed)?room|主人房|普通房|独卫|卫浴|卫生间|en.suite|bathroom",
    r"提前(?:回国|退租|解约|搬走|终止)|提早退|解约|违约|break clause|early termination",
    r"水渍|破损|拍照|留证|验房|交房清单|房屋状况|condition report|inventory list",
    r"light cooking|轻煮|小煮|简单烹饪|煎炒|油烟|stir.fry",
))
# Strip context and conversational filler before matching an unfamiliar subject.
FILLER = re.compile(r"新加坡|留学生?|租房|租屋|租客|房东|房子|房源|附近|找房|攻略|指南|经验|"
                    r"的?单人?间|整套|整租|的房|第一次|初次|新生|刚来|刚到|打算|准备去|入门|注意事项|避坑|避雷|左右|以内|以下|以上|新币|人民币|一个月|想找|请问|能不能|可不可以|可以|能否|是否|怎么|如何|为什么|什么|想知道|"
                    r"应该|需要|推荐|注意|了解|哪些|帮我|一下|一个|一些|自己|有没有|"
                    r"\b(?:singapore|rent(?:al|ing)?|the|what|how|can|for|and|with)\b", re.I)


class GuideTopic:
    def __init__(self, question):
        self.patterns = [p for p in SPECIFIC_TOPICS if p.search(question)] or [p for p in TOPICS if p.search(question)]
        remainder = question
        for place in locations(question):
            for alias in (place, *PLACES[place]):
                remainder = re.sub(re.escape(alias), " ", remainder, flags=re.I)
        chunks = re.findall(r"[\u4e00-\u9fff]{2,}|[a-z]{3,}", FILLER.sub(" ", remainder.lower()))
        self.words = set()
        for chunk in chunks:
            if chunk.isascii():
                self.words.add(chunk)
            else:
                self.words.update(chunk[i:i + 2] for i in range(len(chunk) - 1))

    @property
    def focused(self):
        return bool(self.patterns or self.words)

    def score(self, text):
        if self.patterns:
            return sum(bool(pattern.search(text)) for pattern in self.patterns)
        return sum(word in text.lower() for word in self.words)


# Neighbourhoods help retrieve area guides when the author did not name the university.
CAMPUS_AREAS = {
    "NUS": ("金文泰", "肯特岗", "多佛", "Clementi", "Kent Ridge", "Dover"),
    "NTU": ("裕廊西", "文礼", "先驱", "Jurong West", "Boon Lay", "Pioneer"),
}


def place_terms(places):
    terms = []
    for place in places:
        if place in CAMPUS_AREAS:
            english, chinese = PLACES[place][:2]
            terms.extend((place, chinese, english))
        else:
            terms.append(place)
    return terms


OTHER_SG_CAMPUS = re.compile(
    r"新加坡(?:管理大学|管理学院|科技设计大学|理工大学|社科大学|新跃社科大学)|"
    r"Singapore (?:Management University|Institute of Management|University of Technology and Design|"
    r"Institute of Technology|University of Social Sciences)|(?<![a-z])(?:SMU|SUTD|SUSS)(?![a-z])", re.I)


def reading_area(places, title, passage=""):
    if CAMPUSES.intersection(places) and OTHER_SG_CAMPUS.search(title):
        return CampusMatch.OTHER
    campus = campus_match(places, title, passage)
    if campus != CampusMatch.GENERAL:
        return campus
    content = (title + " " + passage).casefold()
    if any(term.casefold() in content for place in places for term in CAMPUS_AREAS.get(place, ())):
        return CampusMatch.REQUESTED
    found = set(locations(content))
    if found.intersection(places):
        return CampusMatch.REQUESTED
    if CAMPUSES.intersection(places) and any(term.casefold() in title.casefold()
            for school, terms in CAMPUS_AREAS.items() if school not in places for term in terms):
        return CampusMatch.OTHER
    if places and (found.intersection(CAMPUSES) or found and not CAMPUSES.intersection(places)):
        return CampusMatch.OTHER
    return CampusMatch.GENERAL


def search_query(question, places=()):
    parts = [question.strip()]
    if not re.search(r"新加坡|singapore", question, re.I):
        parts.append("新加坡")
    if not re.search(r"租房|租屋", question):
        parts.append("租房")
    parts.extend(p for p in place_terms(places) if p.casefold() not in question.casefold())
    if any(p in CAMPUS_AREAS for p in places):
        parts.append("校外住宿 租房经验")
    return " ".join(parts)


def discovery_query(question, places=()):
    """Build a compact platform search, keeping unfamiliar topics in the original wording."""
    topic = GuideTopic(question)
    terms = [match.group() for pattern in topic.patterns if (match := pattern.search(question))]
    for place in places:
        if place in PLACES:
            terms.extend(place_terms([place]))
            if place in CAMPUS_AREAS:
                terms.extend(CAMPUS_AREAS[place][:2])
            else:
                terms.append(PLACES[place][-1])
    if not topic.patterns and topic.words:
        terms.append(question.strip())
    if not terms:
        terms = ["留学生", "选房", "看房", "签约"]
    if amount := re.search(r"\d[\d,.]*\s*(?:人民币|新币|新元|SGD|元|左右|以内|以下)", question, re.I):
        terms.append(amount.group())
    return " ".join(dict.fromkeys(["新加坡", "租房", *terms, "经验"]))


def is_rental_reading(title, passage, topic=None):
    text = title + " " + passage
    if re.search(r"不(?:含|包括)(?:房租|住宿)|(?:excluding|without) (?:the )?rent", title, re.I):
        return False
    if not SINGAPORE.search(text) or not (HOUSING.search(text) or "学生公寓" in text):
        return False
    return bool(HOUSING.search(title) or "学生公寓" in title or topic and topic.score(title))

def reading_title(title):
    title = unicodedata.normalize("NFKC", title).casefold()
    return re.sub(r"[^\w]", "", re.sub(r"[-–—]\s*知乎\s*$", "", title))


def evidence_excerpt(passage, topic):
    """Lead with a contiguous passage that mentions the subject when available."""
    if not topic or not topic.focused:
        return passage
    sentences = list(re.finditer(r"[^。！？!?\n]+[。！？!?]?", passage))
    if not sentences:
        return passage
    best = max(sentences, key=lambda match: topic.score(match.group()))
    if topic.score(best.group()):
        return passage[best.start():].strip()
    return passage
