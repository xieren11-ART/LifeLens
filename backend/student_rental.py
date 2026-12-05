"""Rental decisions that benefit from the tenant's own numbers or a primary source."""
import re
from unicodedata import normalize

from knowledge import get_record
from rent_currency import CNY, SGD, NUM, quantity


MONTHS = r"(?:[一二两三四五六七八九十零〇]+|\d{1,2})"
PLAN = re.compile(rf"押\s*({MONTHS})\s*(?:个?月)?\s*付\s*({MONTHS})(?![\d一二两三四五六七八九十零〇年周天])")
COST_QUESTION = re.compile(r"多少|合计|总共|准备|预算|算|首付|首期|首笔|那如果|改成|改为")
MONEY = re.compile(rf"(?P<p>{SGD}|{CNY})?\s*(?P<n>{NUM})\s*(?P<s>{SGD}|{CNY})?", re.I)
RENT_LABEL = re.compile(r"(?:月租(?:金)?|租金|房租|一个月|每个?月)(?:每个?月)?[是为约：:\s]*$", re.I)
PER_MONTH = re.compile(r"\s*(?:/月|每个?月|一个月)")
SHORT_AMOUNT = re.compile(rf"\s*(?:{SGD}|{CNY})?\s*{NUM}\s*(?:{SGD}|{CNY})?\s*[。！]?\s*", re.I)
PAY_VIEW = re.compile(r"(?:先|预先|必须|要求)(?:转账?|付[款钱]?|交|给钱|汇款).{0,30}?(?:才|再|才能|安排|预约).{0,12}?(?:看房|看屋)|(?:看房|看屋)(?:之)?前.{0,14}(?:要|让|要求|先)(?:我)?(?:转|付|交)", re.I)
NEGATED_PAY = re.compile(r"(?:不必|不用|无需|不需要|不要|没要求|没有要求)(?:我)?\s*(?:先|预先)?(?:转|付|交|给|汇)")


def rent_amount(text):
    values = []
    for match in MONEY.finditer(text):
        if not (RENT_LABEL.search(text[:match.start()]) or PER_MONTH.match(text[match.end():])
                or SHORT_AMOUNT.fullmatch(text)):
            continue
        currency = match["s"] or match["p"]
        if not currency:
            continue
        values.append((quantity(match["n"]), "S$" if re.fullmatch(SGD, currency, re.I) else "人民币 "))
    return values[0] if len(values) == 1 else None


def display(amount):
    return f"{amount:,.2f}".rstrip("0").rstrip(".")


def move_in_cost(question, previous):
    text = normalize("NFKC", question).strip()
    prior = normalize("NFKC", previous).strip()
    plan = PLAN.search(text)
    prior_plan = PLAN.search(prior)
    if not plan and prior_plan and SHORT_AMOUNT.fullmatch(text):
        plan = prior_plan
    else:
        changing_plan = prior_plan and re.fullmatch(
            r"(?:那|如果|是|改为|改成|换成|呢|了|吗|[，。？?\s])*", PLAN.sub("", text))
        if not plan or not (COST_QUESTION.search(text) or changing_plan or PLAN.fullmatch(text.strip(" ？?呢"))):
            return None
    if (len(PLAN.findall(text)) > 1 or re.search(r"退(?:还)?多少|能退|退回|(?:中介费|印花税|佣金)(?:怎么算|多少|多少钱)", text)
            or re.search(r"(?:多少|多少钱)(?:中介费|印花税|佣金)", text)):
        return None
    amount = rent_amount(text)
    if (not amount and prior_plan and not re.search(r"\d|另[一外]|换.*房|人民币|新币", PLAN.sub("", text))
            and re.match(r"那|如果|改|换成|押", text)):
        amount = rent_amount(prior)
    if not amount:
        return "要算首笔押金和预付房租，这间房的月租是多少？请带上币种，例如「1,200 新币」。"
    rent, currency = amount
    deposit, advance = (int(quantity(n)) for n in plan.groups())
    return (f"按你给的月租 {currency}{display(rent)} 算，押金和预付房租合计 {currency}{display(rent * (deposit + advance))}。"
            f"押金 {deposit} 个月是 {currency}{display(rent * deposit)}，预付 {advance} 个月房租是 "
            f"{currency}{display(rent * advance)}。其他费用需按实际约定另算。")


def direct_answer(question, previous=""):
    for match in PAY_VIEW.finditer(question):
        if NEGATED_PAY.search(question[max(0, match.start() - 6):match.end()]):
            continue
        record = get_record("sg-cea-rental-scams")
        if record:
            text = "先别转钱。预约看房无需先付款。先实地看房、核对房源。如果对方自称中介，用对方联系你的电话号码查 CEA 公共名册。"
            return {"status": "generated", "notice": "", "points": [{"text": text, "sources": [
                {"kind": "CEA 官方", "title": record["title"], "url": record["url"]},
                {"kind": "CEA 官方", "title": "用电话号码查中介", "url": record["next_step"]["url"]}]}]}
    cost = move_in_cost(question, previous)
    if cost:
        return {"status": "generated", "notice": "", "points": [{"text": cost, "sources": []}]}
    return None


# Reading notes are offered only for matching questions and are kept distinct from listings.
CEA_TEMPLATE = "https://www.cea.gov.sg/docs/default-source/default-document-library/private-residential-tenancy-agreement-%28v1-3%29.pdf"
HOUSE_RULES = "https://www.propertyguru.com.sg/property-investment-questions/i-want-to-rent-out-a-room-735997"
READINGS = [
    (r"common\s*(?:bed)?room|master\s*(?:bed)?room|普通房|主人房|独卫|独立卫浴|自己的卫生间",
     "房型用语", "PropertyGuru · 普通房和主人房", HOUSE_RULES,
     "Common room 是普通房，master room 是主人房。是否独享卫浴要看这间房的具体约定。想要独卫，直接问「卫生间只有我用吗？看房时可以看看入口吗？」"),
    (r"light cooking|轻煮|小煮|简单烹饪", "看房用语", "PropertyGuru · 烹饪与房屋使用约定", HOUSE_RULES,
     "Light cooking 表示只允许简单烹饪。这几个字没有说明能否用油炒菜。把你常做的菜举个例子问房东，并请对方把允许的做法写进租约。"),
    (r"(?:空调|冷气).{0,28}(?:小时|超时|超出|超过|限开|限时)|(?:另收费|限时).{0,8}(?:空调|冷气)",
     "看房用语", "PropertyGuru · 空调使用约定", HOUSE_RULES,
     "空调时段和超时费用要分别确认。仅凭「包水电」和每天能开多久，算不出超时费。请房东写明超时能否继续开、怎样计量、单价多少。"),
    (r"提前(?:回国|退租|搬走|解约|离开)|提前终止|break clause|early termination",
     "租约参考", "CEA · 私宅租约模板", CEA_TEMPLATE,
     "能否提前结束租期，以及提前走还要付多少，取决于你签的条款。先对照起止日、提前终止条件、书面通知期限和费用。签约前可按离境日期谈租期，或请房东写清提前退出条件。"),
    (r"水渍|墙面.{0,6}(?:污|破损)|(?:入住|拿钥匙|交房|搬入).{0,15}(?:留证|拍照|损坏|清单)|condition report",
     "交房参考", "CEA · 私宅租约模板中的房屋状况记录", CEA_TEMPLATE,
     "入住时发现的旧损伤，可以拍下全景和近照，注明位置和日期，发给房东请对方书面确认。CEA 私宅租约模板附有房屋状况报告，可用来记录交房时的状态，双方各留一份。"),
]


def student_readings(question, places):
    docs = [{"kind": kind, "title": title, "url": url, "passage": passage, "student_note": True}
            for pattern, kind, title, url, passage in READINGS if re.search(pattern, question, re.I)]
    if "NUS" in places and re.search(r"离地铁|到学校|到教室|到校区|到教学楼|赶课|通勤.{0,6}(?:多[久长远]|分钟)", question):
        docs.append({"kind": "校园交通", "title": "NUS · 到校交通与换乘",
                     "url": "https://uci.nus.edu.sg/campus-life/campus-services/transportation/getting-to-nus/",
                     "passage": "房源写的步行到地铁时间只覆盖第一段。到 NUS 上课还要算候车、乘车和从车站到教学楼的时间，部分路线还需转校车。给出房源附近的站名和上课楼名，才能比较整段通勤。",
                     "student_note": True})
    return docs
