"""Normalize explicitly denominated yuan amounts before interpreting a rental search."""
from datetime import date
from decimal import Decimal, ROUND_FLOOR, ROUND_CEILING
from functools import lru_cache
import re
from time import monotonic
from unicodedata import normalize

import httpx

CNY = r"(?:人民币|人民幣|RMB|CNY|CN¥|¥)"
SGD = r"(?:新加坡元|新币|新元|坡币|SGD|S\$)"
CURRENCY = rf"(?:{CNY}|{SGD})"
NUM = r"(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?[千萬万kK]?|[零〇一二两三四五六七八九十百千万]+)"
AMOUNTS = re.compile(
    rf"(?P<p1>{CURRENCY})?\s*(?P<n1>{NUM})\s*(?:块钱?|元)?\s*(?P<u1>{CURRENCY})?"
    rf"(?:\s*(?P<sep>[-–—~至到])\s*(?P<p2>{CURRENCY})?\s*(?P<n2>{NUM})\s*(?:块钱?|元)?\s*(?P<u2>{CURRENCY})?)?", re.I)
DIGITS = {c: i for i, c in enumerate("零一二三四五六七八九")} | {"两": 2, "〇": 0}
UNITS = {"十": 10, "百": 100, "千": 1000, "万": 10000}
SCALES = UNITS | {"K": 1000, "k": 1000, "萬": 10000}
RATE_URL = "https://api.frankfurter.dev/v1/latest"


class CurrencyError(ValueError):
    pass


@lru_cache(maxsize=1)
def yuan_rate(window: int) -> tuple[Decimal, date]:
    try:
        response = httpx.get(RATE_URL, params={"base": "CNY", "symbols": "SGD"}, timeout=4)
        response.raise_for_status()
        data = response.json()
        day = date.fromisoformat(data["date"])
        rate = Decimal(str(data["rates"]["SGD"]))
        if data["base"] != "CNY" or not rate.is_finite() or rate <= 0 or not 0 <= (date.today() - day).days <= 10:
            raise ValueError
        return rate, day
    except (httpx.HTTPError, ValueError, ArithmeticError, KeyError, TypeError) as exc:
        raise CurrencyError("暂时无法确认人民币参考汇率，请稍后重试，或把月租预算写成新币。") from exc


def quantity(token: str) -> Decimal:
    if token[0].isascii():
        scale = SCALES.get(token[-1], 1)
        return Decimal((token[:-1] if scale != 1 else token).replace(",", "")) * scale
    if all(c in DIGITS for c in token):
        return Decimal("".join(str(DIGITS[c]) for c in token))
    total = group = digit = 0
    last_unit = 1
    for c in token:
        if c in DIGITS:
            digit = DIGITS[c]
        else:
            last_unit = UNITS[c]
            if c == "万":
                total += (group + digit or 1) * last_unit
                group = 0
            else:
                group += (digit or 1) * last_unit
            digit = 0
    # 一千五 is 1500, while 一千零五 is 1005.
    if len(token) > 1 and token[-2] in UNITS and digit:
        digit *= max(1, last_unit // 10)
    return Decimal(total + group + digit)


def normalize_budget(text: str) -> tuple[str, str]:
    value = normalize("NFKC", text)
    # A bare 元 can refer to either currency in a Singapore housing search.
    if not re.search(CURRENCY, value, re.I):
        if re.fullmatch(rf"\s*{NUM}\s*(?:元|块钱?)\s*", value) or re.search(rf"{NUM}\s*(?:元|块钱?)(?:以内|以下|以上|左右|[/／]月)|(?:月租|预算|租金|每月)[^，,。]{{0,8}}?{NUM}\s*(?:元|块钱?)", value):
            raise CurrencyError("你说的预算是人民币还是新币？请在金额后写上币种，例如「5000 人民币以内」。")
        return text, ""
    if not re.search(CNY, value, re.I):
        return text, ""
    value = re.sub(rf"({CNY})\s*((?:月租)?预算(?:是|为)?|不超过|最多|不高于|至少|不少于|约)+(?=\s*{NUM})",
                   lambda m: m[0][len(m[1]):] + m[1], value, flags=re.I)
    conversions = []
    day = None

    def convert(match):
        nonlocal day
        codes = [match['u1'] or match['p1'], match['u2'] or match['p2']]
        if not any(code and re.fullmatch(CNY, code, re.I) for code in codes):
            return match[0]
        rate, day = yuan_rate(int(monotonic() // 3600))
        result = []
        for i, key in enumerate(('n1', 'n2')):
            if not match[key]:
                continue
            amount = quantity(match[key])
            if re.fullmatch(CNY, codes[i] or codes[1-i], re.I):
                if amount > 100_000_000:
                    raise CurrencyError("人民币金额过大，请核对每月预算。")
                before = value[:match.start()].rstrip()
                after = value[match.end():].lstrip()
                # Strict upper limits are reduced by one cent in rent_bounds.
                round_up = (bool(match['n2']) and i == 0) or bool(re.search(
                    r"(?:至少|不低于|不少于|下限|(?<!不)低于|(?<!不)少于|小于|under|less than)$", before, re.I)
                    or re.match(r"(?:及?以上|起步)", after))
                converted = (amount * rate).quantize(Decimal('.01'), rounding=ROUND_CEILING if round_up else ROUND_FLOOR)
                conversions.append(f"人民币 {amount:,f} 元约合 S${converted:,.2f}")
                amount = converted
            result.append(f"{amount:f}新币")
        return (match['sep'] or '').join(result)

    result = AMOUNTS.sub(convert, value)
    if re.search(CNY, result, re.I) and re.search(r'预算|以内|以下|不超过|月租上限', value):
        raise CurrencyError("请把人民币月租预算写成明确的数额，例如「每月 5000 人民币以内」。")
    if not conversions:
        return text, ""
    return result, "，".join(dict.fromkeys(conversions)) + f"（Frankfurter 参考汇率，{day}）。"
