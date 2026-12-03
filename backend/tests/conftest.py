import pytest


@pytest.fixture(autouse=True)
def disable_live_deepseek(monkeypatch):
    monkeypatch.setenv("DEEPSEEK_API_KEY", "")
