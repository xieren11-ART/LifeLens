import json
import subprocess
import sys
from pathlib import Path

import pytest

from knowledge.search import get_record, load_records, search_records, validate_records

ROOT = Path(__file__).resolve().parents[2]
RECORD_ID = "sg-cea-rental-scams"
ORIGINAL_TEXT = "月租 1000 新币，先交 300 新币订金可以保留房源。"


def write_records(tmp_path: Path, records: list[dict]) -> Path:
    path = tmp_path / "records.json"
    path.write_text(json.dumps(records, ensure_ascii=False), encoding="utf-8")
    return path


def test_current_file_loads_and_passes_validation():
    records = load_records()
    ids = [record["id"] for record in records]
    assert RECORD_ID in ids
    assert len(ids) == len(set(ids))
    assert validate_records(records) == []


def test_original_phrase_hits_via_keyword():
    hits = search_records(ORIGINAL_TEXT)
    assert [hit["id"] for hit in hits] == [RECORD_ID]
    assert hits[0]["matched_keywords"] == ["订金"]
    assert hits[0]["type"] == "official"
    assert hits[0]["url"] == "https://www.cea.gov.sg/consumers/rental-scams/"


@pytest.mark.parametrize(
    "text, keyword",
    [
        ("还没看房，对方就要求先付款。", "付款"),
        ("他说自己是持牌中介，我只有广告上的电话。", "中介"),
    ],
)
def test_paraphrase_hits_through_another_keyword(text, keyword):
    hits = search_records(text)
    assert [hit["id"] for hit in hits] == [RECORD_ID]
    assert keyword in hits[0]["matched_keywords"]


def test_unrelated_text_returns_empty_list():
    assert search_records("月租 1000 新币，靠近学校，有空调。") == []
    assert search_records("") == []
    assert search_records("   ") == []


def test_negated_sentence_is_still_a_lexical_hit():
    """检索只看关键词；否定句要不要提醒由 C 的分析层判断（手册：D 查找对记录，C 查解释）。"""
    hits = search_records("不必预付 300 新币订金，可先看房。")
    assert [hit["id"] for hit in hits] == [RECORD_ID]


def test_hit_keeps_source_type_and_scope():
    hit = search_records("先交订金")[0]
    assert hit["applies_when"] == "对方自称中介"
    assert hit["does_not_apply_when"] == "房东自己出租"
    assert hit["next_step"]["url"].startswith("https://")


def test_more_keyword_hits_rank_first(tmp_path):
    path = write_records(
        tmp_path,
        [
            {"id": "b", "title": "B", "url": "https://b.example/", "type": "experience", "supports": "x", "keywords": ["付款"]},
            {"id": "a", "title": "A", "url": "https://a.example/", "type": "official", "supports": "x", "keywords": ["订金", "付款"]},
        ],
    )
    records = load_records(path)
    assert [hit["id"] for hit in search_records("先付订金再付款", records)] == ["a", "b"]
    assert get_record("b", records)["title"] == "B"
    assert get_record("zzz", records) is None


def test_validation_reports_problems():
    bad = [
        {"id": "dup", "title": "A", "url": "https://a.example/", "type": "official", "supports": "s", "keywords": ["k"]},
        {
            "id": "dup",
            "title": "B",
            "url": "cea.gov.sg",
            "type": "blog",
            "supports": "",
            "keywords": [],
            "next_step": {"title": "", "url": "nope", "type": "link"},
        },
    ]
    joined = "\n".join(validate_records(bad))
    assert "ID 重复" in joined
    assert "缺字段 supports" in joined
    assert "type 必须是" in joined
    assert "url 必须是" in joined
    assert "keywords 必须是" in joined
    assert "next_step 缺 title" in joined


def run_cli(*args: str) -> subprocess.CompletedProcess:
    return subprocess.run(
        [sys.executable, "-m", "knowledge", *args],
        cwd=ROOT,
        capture_output=True,
        text=True,
        encoding="utf-8",
    )


def test_cli_is_reproducible_from_repo_root():
    result = run_cli(ORIGINAL_TEXT)
    assert result.returncode == 0, result.stderr
    assert [hit["id"] for hit in json.loads(result.stdout)] == [RECORD_ID]


def test_cli_check_reports_record_count():
    result = run_cli("--check")
    assert result.returncode == 0, result.stderr
    assert "校验通过，共" in result.stdout and "条" in result.stdout
