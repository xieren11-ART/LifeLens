"""Read search preferences from the user's words before looking up rental evidence."""
import os
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

from model_client import ModelError, _chat
from propertyguru import PLACES, Preferences
from rental_intent import requests_island_listings


class SearchIntent(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)

    kind: Literal["listings", "guide", "other"]
    places: list[str] = Field(max_length=len(PLACES))
    room: Literal["单间", "整套", ""]
    minimum: float | None = Field(ge=0)
    maximum: float | None = Field(ge=0)
    target: float | None = Field(ge=0)
    rent_quote: str

    @model_validator(mode="after")
    def check_fields(self):
        if any(place not in PLACES for place in self.places):
            raise ValueError("unknown area")
        if self.minimum is not None and self.maximum is not None and self.minimum > self.maximum:
            raise ValueError("invalid rent range")
        return self

    def preferences(self, form_budget: float | None) -> Preferences:
        limits = [v for v in (self.maximum, form_budget) if v is not None]
        return Preferences(tuple(dict.fromkeys(self.places)), min(limits, default=None),
                           self.room, self.minimum, self.target)


PROMPT = (
    "你解析 LifeLens 新加坡租房用户的意图。只输出 JSON，不回答问题，不调用搜索。"
    "找可租住房、只输入月租预算或同时要房源和经验都是 listings；只问租房攻略经验是 guide；其他问题是 other。"
    "只有地点和找房关键词也要查 listings。搜全岛时 places 留空，没提房型和预算就不补条件。"
    "places 仅写用户希望居住或靠近的地点，忽略明确排除的地点。NUS 或国大指新加坡国立大学，NTU 或南洋理工指新加坡南洋理工大学，英文缩写不区分大小写。支持的标准地名："
    + "、".join(PLACES) + "。room 仅在明确需要合住的独立房间或整套时填单间或整套，否则为空字符串。"
    "金额按每月新加坡元。maximum 是硬上限，minimum 是硬下限，target 是理想价格。"
    "约一千五是 target=1500，上不封顶不能设 maximum。不得把订金、通勤时间、外币当月租。"
    "没说的金额用 null。有金额时 rent_quote 逐字复制含租金要求的用户原文，没提就用空字符串。"
    '返回格式示例：{"kind":"listings","places":["NUS"],"room":"单间","minimum":null,'
    '"maximum":1500,"target":null,"rent_quote":"月租最多一千五"}。'
)


def understand(question: str) -> tuple[SearchIntent | None, str]:
    if requests_island_listings(question):
        return SearchIntent(kind="listings", places=[], room="", minimum=None, maximum=None,
                            target=None, rent_quote=""), "rules-island-listings"
    key = os.environ.get("DEEPSEEK_API_KEY", "").strip()
    if not key:
        return None, "rules-no-key"
    payload = {
        "model": os.environ.get("DEEPSEEK_MODEL") or "deepseek-flash",
        "messages": [{"role": "system", "content": PROMPT}, {"role": "user", "content": question}],
        "thinking": {"type": "disabled"},
        "response_format": {"type": "json_object"},
        "max_tokens": 500,
    }
    try:
        content = _chat("https://api.deepseek.com/chat/completions", key, payload)
        intent = SearchIntent.model_validate_json(content)
        if any(v is not None for v in (intent.minimum, intent.maximum, intent.target)):
            if not intent.rent_quote.strip() or intent.rent_quote not in question:
                return None, "rules-invalid"
    except ModelError:
        return None, "rules-unavailable"
    except (ValidationError, TypeError):
        return None, "rules-invalid"
    return intent, "deepseek"
