"""Chinese housing requests shared by the listing and experience searches."""

import re

# A location or other qualifier can separate the verb from the housing noun.
HOUSING_REQUEST = r"(?:找|搜|租|推荐|有没有|有无)[^，。！？；\n,.!?;]{0,48}?(?:房子|住房|房间|房屋|住处|公寓|房源)"


def requests_rental_guide(text: str) -> bool:
    if re.fullmatch(r"(?:想看|推荐|看看|有无|有没有)?(?:一份)?避坑指南[吗呢？?！!。\s]*", text.strip()):
        return True
    return bool(re.search(r"避坑|攻略|指南", text) and
                re.search(r"租房|租屋|找房|房源|房子|看房|租约|校外住宿", text))
