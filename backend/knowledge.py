"""读取 knowledge/records.json。D 以后替换同一文件，这里不另做一套检索。"""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

RECORDS_PATH = Path(__file__).resolve().parent.parent / "knowledge" / "records.json"


@lru_cache(maxsize=1)
def load_records() -> tuple[dict, ...]:
    data = json.loads(RECORDS_PATH.read_text(encoding="utf-8"))
    if not isinstance(data, list):
        raise ValueError("knowledge/records.json 必须是数组")
    return tuple(data)


def get_record(record_id: str) -> dict | None:
    for record in load_records():
        if record.get("id") == record_id:
            return record
    return None


def search_records(text: str) -> list[dict]:
    hits: list[dict] = []
    for record in load_records():
        keywords = record.get("keywords") or []
        if any(isinstance(keyword, str) and keyword and keyword in text for keyword in keywords):
            hits.append(record)
    return hits
