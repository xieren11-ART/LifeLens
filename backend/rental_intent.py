"""Chinese housing requests shared by the listing and experience searches."""

import re
import unicodedata

# A location or other qualifier can separate the verb from the housing noun.
HOUSING_REQUEST = r"(?:找|搜|租|推荐|有没有|有无)[^，。！？；\n,.!?;]{0,48}?(?:房子|住房|房间|房屋|住处|公寓|房源)"

_RENTAL_TERMS_EN = r"(?:rent|rentals?|rental listings|properties for rent|homes for rent)"
_ISLAND = r"(?:singapore|sg)"
_ISLAND_LISTINGS = re.compile(
    r"(?:我想|我要|想要|想|请)?(?:帮我找|帮我搜|看看)?(?:在|去)?\s*"
    r"(?:(?:整个)?新加坡(?:全岛)?|全岛)?[\s,]*的?\s*(?:租房(?:子)?|找房(?:子)?|租屋|(?:出租|在租)?房源|房屋出租)"
    rf"|{_ISLAND} {_RENTAL_TERMS_EN}|{_RENTAL_TERMS_EN}(?: (?:in )?{_ISLAND})?",
    re.I,
)


def requests_island_listings(text: str) -> bool:
    """Only complete, unfiltered rental searches; advice and qualified queries go through normal parsing."""
    query = " ".join(unicodedata.normalize("NFKC", text).split()).strip(" .,!?:。")
    return bool(_ISLAND_LISTINGS.fullmatch(query))


def requests_rental_guide(text: str) -> bool:
    if re.fullmatch(r"(?:想看|推荐|看看|有无|有没有)?(?:一份)?避坑指南[吗呢？?！!。\s]*", text.strip()):
        return True
    return bool(re.search(r"避坑|攻略|指南", text) and
                re.search(r"租房|租屋|找房|房源|房子|看房|租约|校外住宿", text))
