import pytest


@pytest.fixture(autouse=True)
def disable_live_deepseek(monkeypatch):
    monkeypatch.setenv("DEEPSEEK_API_KEY", "")


@pytest.fixture(autouse=True)
def isolate_public_social_index(monkeypatch):
    for module in ("zhihu_search", "xiaohongshu"):
        monkeypatch.setattr(module + ".search_sites", lambda *_: {"status": "empty", "items": []})
