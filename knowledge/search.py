"""D 的知识检索入口。C 从这里调用，不再另做一套检索（开发手册"四个人在仓库里的工作边界"）。

    from knowledge import search_records
    hits = search_records("月租 1000 新币，先交 300 新币订金可以保留房源。")
    # 没有相关依据时返回 []

命令行（仓库根目录）：python -m knowledge "要检索的文字"　／　python -m knowledge --check

检索只做关键词包含匹配，不看语义：否定句（"不必预付订金"）同样会命中，
是否提醒由 C 的分析层判断。每条命中返回完整记录，另加 matched_keywords 说明为什么命中。
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

RECORDS_PATH = Path(__file__).resolve().parent / "records.json"
VALID_TYPES = ("official", "experience")
REQUIRED_FIELDS = ("id", "title", "url", "type", "supports", "keywords")


def load_records(path: Path = RECORDS_PATH) -> list[dict]:
    """读取记录文件。每次都重新读，改完 records.json 不用重启服务。"""
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    if not isinstance(data, list) or not all(isinstance(item, dict) for item in data):
        raise ValueError(f"{path} 必须是对象数组")
    return data


def get_record(record_id: str, records: list[dict] | None = None) -> dict | None:
    for record in (load_records() if records is None else records):
        if record.get("id") == record_id:
            return record
    return None


def search_records(text: str, records: list[dict] | None = None) -> list[dict]:
    """按 keywords 包含匹配；命中的关键词越多排越前，同分保持文件顺序。没有命中返回 []。"""
    if not isinstance(text, str) or not text.strip():
        return []
    haystack = text.lower()
    scored: list[tuple[int, int, dict]] = []
    for order, record in enumerate(load_records() if records is None else records):
        matched = [
            keyword
            for keyword in record.get("keywords") or []
            if isinstance(keyword, str) and keyword and keyword.lower() in haystack
        ]
        if matched:
            scored.append((-len(matched), order, {**record, "matched_keywords": matched}))
    scored.sort(key=lambda item: (item[0], item[1]))
    return [record for _, _, record in scored]


def _missing(value) -> bool:
    if value is None:
        return True
    if isinstance(value, str):
        return not value.strip()
    if isinstance(value, (list, dict)):
        return not value
    return False


def _is_url(value) -> bool:
    return isinstance(value, str) and value.startswith(("http://", "https://"))


def validate_records(records: list[dict]) -> list[str]:
    """返回问题列表，空列表表示通过。检查重复 ID、缺字段、非法来源类型和写坏的链接。"""
    problems: list[str] = []
    seen: set[str] = set()
    for index, record in enumerate(records):
        if not isinstance(record, dict):
            problems.append(f"第 {index + 1} 条不是对象")
            continue
        label = f"第 {index + 1} 条（{record.get('id')}）"
        for field in REQUIRED_FIELDS:
            if _missing(record.get(field)):
                problems.append(f"{label} 缺字段 {field}")
        record_id = record.get("id")
        if isinstance(record_id, str) and record_id.strip():
            if record_id in seen:
                problems.append(f"{label} ID 重复")
            seen.add(record_id)
        if record.get("type") not in VALID_TYPES:
            problems.append(f"{label} type 必须是 {'/'.join(VALID_TYPES)}")
        if not _is_url(record.get("url")):
            problems.append(f"{label} url 必须是 http(s) 链接")
        keywords = record.get("keywords")
        if not isinstance(keywords, list) or not all(
            isinstance(keyword, str) and keyword.strip() for keyword in keywords
        ) or not keywords:
            problems.append(f"{label} keywords 必须是非空字符串数组")
        step = record.get("next_step")
        if step is None:
            continue
        if not isinstance(step, dict):
            problems.append(f"{label} next_step 必须是对象")
            continue
        if _missing(step.get("title")):
            problems.append(f"{label} next_step 缺 title")
        if not _is_url(step.get("url")):
            problems.append(f"{label} next_step.url 必须是 http(s) 链接")
        if step.get("type") not in VALID_TYPES:
            problems.append(f"{label} next_step.type 必须是 {'/'.join(VALID_TYPES)}")
    return problems


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m knowledge.search", description="知识库检索 / 校验")
    parser.add_argument("query", nargs="?", help="要检索的房源或问题文字")
    parser.add_argument("--check", action="store_true", help="只校验 records.json，不检索")
    args = parser.parse_args(argv)
    # Windows 管道下默认用系统编码，统一成 UTF-8，C 复制输出时不会乱码
    sys.stdout.reconfigure(encoding="utf-8")

    if args.check:
        records = load_records()
        problems = validate_records(records)
        for problem in problems:
            print(problem)
        if problems:
            return 1
        print(f"records.json 校验通过，共 {len(records)} 条")
        return 0
    if not args.query:
        parser.print_help()
        return 2
    print(json.dumps(search_records(args.query), ensure_ascii=False, indent=2))
    return 0
