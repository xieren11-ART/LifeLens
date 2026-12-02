"""Source-backed reading for Singapore rental searches with incomplete results."""

from knowledge import get_record
from propertyguru import locations


# Previously read source pages, kept separate from live hits and from listing
# evidence. These recommendations remain useful when a provider is unavailable.
SOCIAL_READINGS = {
    "experience": [
        ("在新加坡租房要注意什么？ · Xin 的回答",
         "https://www.zhihu.com/en/answer/952344330",
         "已收录的知乎回答（2019）。作者建议看房时确认附带哪些家具、电器，并分享了自己的租约如何约定空调清洗和维修。可用这些问题核对自己的合同。"),
        ("在新加坡租房要注意什么？ · 新加坡房产 Darren 的回答",
         "https://www.zhihu.com/en/answer/955878143",
         "已收录的知乎回答（2019）。作者介绍了单间与整租的区别，以及看房前如何用 PropertyGuru 比较挂牌。文中的历史价格仅供了解当时的情况。"),
    ],
    "xiaohongshu": [
        ("小坡岛租房 · 新加坡吉宝湾公寓看房笔记",
         "https://www.rednote.com/en/discovery/item/69ba44c2000000001a02b2d6",
         "已收录的小红书房源介绍。作者展示了 Bukit Merah 的 Caribbean at Keppel Bay，列出地址、邻近地铁站和公寓设施。可作看房示例，当前租金、可租状态及到校距离仍需核实。"),
    ],
}


def reference_readings(text: str, platform: str, places: tuple[str, ...] = ()) -> list[dict]:
    return [{"quote": text.strip(), "message": description,
             "sources": [{"type": platform + "_reading", "title": title, "url": url}]}
            for title, url, description in SOCIAL_READINGS[platform]
            if not places or not (area := locations(title + " " + description)) or set(area).intersection(places)]


def guide_alerts(text: str, places: tuple[str, ...]) -> list[dict]:
    steps = []
    if "NTU" in places:
        steps.append(("先圈定看房区域。NTU 住宿办公室列出的邻近住宅区包括裕廊西、文礼和裕廊东。可以用这三个地名分别找房，再用具体地址核对到校路线。",
                      "NTU 住宿办公室 · 校外住宿指南",
                      "https://www.ntu.edu.sg/life-at-ntu/accommodation/alternative-housing-options"))
    cea = get_record("sg-cea-rental-scams")
    if cea:
        steps.extend([
            ("联系中介时，用广告上的手机号查询 CEA 公共名册，并与正在联系你的号码核对。只看名片上的姓名或注册号，仍有可能遇到冒名者。",
             "CEA · 按电话号码核对中介", cea["next_step"]["url"]),
            ("约看房时，先实地确认房源。对方要求先转订金才给地址或保留看房名额时，先暂停付款。",
             "CEA · 看房前的付款提醒", cea["url"]),
        ])
    steps.append(("签私宅租约前，把押金退还条件、水电费由谁承担、维修责任逐项和房东谈清楚，并写进合同。可以对照 CEA 提供的租约模板。",
                  "CEA · 私宅租赁清单与合同模板",
                  "https://www.cea.gov.sg/consumers/transacting-on-your-own/renting-or-renting-out-a-private-residential-property/"))
    return [{"quote": text.strip(), "message": step,
             "sources": [{"type": "rental_guide", "title": title, "url": url}]}
            for step, title, url in steps]
