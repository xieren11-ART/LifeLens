from urllib.parse import parse_qs, urlsplit

import httpx
import pytest
from fastapi.testclient import TestClient

import xiaohongshu as xhs
from main import app


def row(n, title, text="", path="explore", query=""):
    return {"title": title, "url": f"https://www.xiaohongshu.com/{path}/{n:024x}{query}",
            "highlights": [text]}


Q = "新加坡国立大学附近房源"
ROWS = [
    row(1, "新加坡租房避坑 - 小红书"),
    row(2, "NUS 校外租房", query="?xsec_token=public-example&utm_source=example"),
    row(2, "NUS 校外租房", path="discovery/item"),
    row(3, "新加坡美食"),
    row(4, "香港租房"),
    row(5, "NTU 租房攻略"),
    row(6, "新加坡 NUS 租房", path="user/profile"),
    row(7, "美国大学租房生活"),
]


def test_rank_and_deduplicate_relevant_note_pages(monkeypatch):
    queries = []
    def search(query, _window):
        queries.append(query)
        return ROWS
    monkeypatch.setattr(xhs, "search_index", search)
    header, campus, generic = xhs.note_alerts(Q)
    assert queries == ["新加坡 NUS 租房"]
    assert "2 篇" in header["message"]
    assert parse_qs(urlsplit(header["sources"][0]["url"]).query)["keyword"] == queries
    assert campus["sources"][0]["type"] == "xiaohongshu_note"
    assert campus["message"] == "提及 NUS"
    assert campus["sources"][0]["url"].endswith("?xsec_token=public-example")
    assert generic["message"] == "新加坡生活参考"


@pytest.mark.parametrize("url", [
    "https://www.xiaohongshu.com/search_result?keyword=NUS",
    "https://www.xiaohongshu.com/user/profile/" + "a"*24,
    "https://www.xiaohongshu.com.example.org/explore/" + "a"*24,
    "https://xhslink.com/example", "http://www.xiaohongshu.com/explore/" + "a"*24,
])
def test_rejects_other_links(url):
    assert xhs.note_link(url) is None


def test_only_selected_sources_make_requests(monkeypatch):
    monkeypatch.setenv("ANALYZE_MODE", "rules")
    monkeypatch.delenv("ZHIHU_ACCESS_SECRET", raising=False)
    def forbidden(*args, **kwargs):
        pytest.fail("Unexpected call to a disabled source")
    monkeypatch.setattr("analyze.answer_gap", forbidden)
    monkeypatch.setattr("analyze.search_zhihu", forbidden)
    monkeypatch.setattr("analyze.search_global", forbidden)
    monkeypatch.setattr(xhs, "search_index", lambda q, w: ROWS)
    client = TestClient(app)
    reply = client.post("/api/chat", json={"messages": [{"role":"user","content":Q}], "sources":["xiaohongshu"]})
    assert reply.status_code == 200
    assert {s["type"] for a in reply.json()["alerts"] for s in a["sources"]} == {"xiaohongshu_note", "xiaohongshu_search"}
    monkeypatch.setattr(xhs, "search_index", forbidden)
    reply = client.post("/api/analyze", json={"text":"先交 300 新币订金可以保留房源", "sources":[]})
    assert reply.status_code == 200 and "xiaohongshu" not in reply.text


def test_error_differs_from_empty_and_both_keep_native_search(monkeypatch):
    monkeypatch.setattr(xhs, "search_index", lambda q, w: [])
    empty, = xhs.note_alerts(Q)
    def fail(q, w):
        raise httpx.ReadTimeout("timeout")
    monkeypatch.setattr(xhs, "search_index", fail)
    failed, = xhs.note_alerts(Q)
    assert "未找到" in empty["message"]
    assert "暂不可用" in failed["message"]
    assert empty["sources"] == failed["sources"]
