import httpx
import pytest

from zhihu_search import SEARCH_URL, clear_cache, first_sentences, search_zhihu

SECRET = "test-secret-not-real"
QUERY = "新加坡 租房 押金 不退"
POST_URL = (
    "https://zhuanlan.zhihu.com/p/2040837597702919879"
    "?utm_medium=openapi_platform&utm_source=b38f6831b176"
)
TITLE = "留学生落地才发现,房子已被租给别人?留学圈的“杀租盘”,41万押金难追回 - 知乎"
CONTENT = (
    "合同看不懂。 很多合同是英文或者当地语言写的，专业词汇一多，懒得细看，稀里糊涂就签了字。"
    " 文化差异。 有些国家的租房规则和国内完全不同。押金怎么收、退房标准是什么、能不能转租"
    "——在国内可能不是问题，在国外就成了纠纷的导火索。"
)
SUCCESS = {
    "Code": 0,
    "Message": "success",
    "Data": {
        "HasMore": False,
        "Items": [
            {
                "Title": TITLE,
                "ContentID": "-3020590527519798998",
                "ContentText": CONTENT,
                "Url": POST_URL,
                "AuthorName": "腐国大叔",
                "VoteUpCount": 0,
                "AuthorityLevel": "2",
            }
        ],
    },
}
AUTH_FAILED = {"Code": 20001, "Message": "Authorization failed", "Data": None}


@pytest.fixture(autouse=True)
def _reset(monkeypatch):
    monkeypatch.delenv("ZHIHU_ACCESS_SECRET", raising=False)
    clear_cache()


def test_excerpt_keeps_only_the_first_two_sentences():
    excerpt = first_sentences(CONTENT)
    assert excerpt.startswith("合同看不懂。")
    assert "稀里糊涂就签了字。" in excerpt
    assert "文化差异" not in excerpt
    assert "1183" not in excerpt


def test_missing_secret_skips_without_calling_zhihu():
    def fail(*_args, **_kwargs):
        raise AssertionError("没有密钥时不应请求知乎")

    result = search_zhihu(QUERY, get=fail)
    assert result == {"status": "skipped", "items": []}


def test_success_reads_items_only_when_code_is_zero(monkeypatch):
    monkeypatch.setenv("ZHIHU_ACCESS_SECRET", SECRET)
    calls = []

    def fake_get(url, headers, params):
        calls.append((url, headers, params))
        return 200, SUCCESS

    result = search_zhihu(QUERY, get=fake_get)
    assert result["status"] == "ok"
    item = result["items"][0]
    assert item["title"] == TITLE
    assert item["author"] == "腐国大叔"
    assert item["url"] == POST_URL
    assert item["id"] == "-3020590527519798998"
    assert "文化差异" not in item["excerpt"]
    assert calls[0][0] == SEARCH_URL
    assert calls[0][1]["Authorization"] == f"Bearer {SECRET}"
    assert calls[0][2] == {"Query": QUERY, "Count": 10}
    search_zhihu(QUERY, get=fake_get)
    assert len(calls) == 1


def test_empty_items_are_a_real_miss(monkeypatch):
    monkeypatch.setenv("ZHIHU_ACCESS_SECRET", SECRET)
    body = {"Code": 0, "Message": "success", "Data": {"Items": []}}
    result = search_zhihu(QUERY, get=lambda *_args: (200, body))
    assert result == {"status": "empty", "items": []}


@pytest.mark.parametrize("code", [20001, 10001, 30001, 90001])
def test_nonzero_code_is_failure_even_when_http_is_200(monkeypatch, code):
    monkeypatch.setenv("ZHIHU_ACCESS_SECRET", SECRET)
    body = {"Code": code, "Message": "Authorization failed", "Data": None}
    result = search_zhihu(QUERY, get=lambda *_args: (200, body))
    assert result == {"status": "failed", "items": []}


def test_timeout_is_failure(monkeypatch):
    monkeypatch.setenv("ZHIHU_ACCESS_SECRET", SECRET)

    def fake_get(*_args):
        raise httpx.TimeoutException("timed out")

    result = search_zhihu(QUERY, get=fake_get)
    assert result == {"status": "failed", "items": []}


def test_logs_keep_the_code_and_drop_secret_and_excerpt(monkeypatch, caplog):
    monkeypatch.setenv("ZHIHU_ACCESS_SECRET", SECRET)
    caplog.set_level("INFO")
    search_zhihu(QUERY, get=lambda *_args: (200, AUTH_FAILED))
    text = caplog.text
    assert "code=20001" in text
    assert SECRET not in text
    assert "合同看不懂" not in text
    assert "Authorization failed" not in text
