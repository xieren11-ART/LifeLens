import json

from fastapi.testclient import TestClient
from main import app
import viewing_plan

client = TestClient(app)


def request_plan(monkeypatch, text, summary, tasks):
    monkeypatch.setenv("DEEPSEEK_API_KEY", "test")
    monkeypatch.setattr(viewing_plan, "_chat", lambda *args: json.dumps({"summary": summary, "items": tasks}))
    return client.post("/api/viewing/plan", json={"text": text})


def test_keeps_source_evidence_and_excludes_invented_price_and_missing_quotes(monkeypatch):
    text = "有独卫，照片没看到窗户。"
    task = {"title": "查看卧室窗户", "action": "请房东展示卧室窗户。", "quote": "照片没看到窗户", "status": "待确认"}
    result = request_plan(monkeypatch, text, "有独卫，照片未展示窗户。", [
        task, task, {"status": "未知"}, dict(task, title="问通勤距离", quote="靠近学校"),
        dict(task, title="确认收费", action="另加30元。")])
    assert result.json()["items"] == [task]


def test_rejects_unsubstantiated_numeric_summary(monkeypatch):
    response = request_plan(monkeypatch, "下午施工", "每天施工12小时。", [
        {"title":"听噪音", "action":"请在下午试听。", "quote":"下午施工", "status":"现场复核"}])
    assert response.status_code == 503


def test_unrelated_input_and_failed_generation_have_different_responses(monkeypatch):
    monkeypatch.setenv("DEEPSEEK_API_KEY", "test")
    monkeypatch.setattr(viewing_plan, "_chat", lambda *_: '{"relevant":false,"summary":"请补充房源情况","items":[]}')
    response = client.post("/api/viewing/plan", json={"text":"请写一首关于月亮的诗。"})
    assert response.status_code == 422 and "看房" in response.json()["detail"]
    assert request_plan(monkeypatch, "想测卧室网络。", "卧室网速", []).status_code == 503


def test_adds_only_distinct_grounded_extra_actions_after_direct_checks(monkeypatch):
    original = "有独卫，主卧带可移动书桌。"
    direct = {"title": "核对卫生间使用权", "status": "现场复核", "quote": "有独卫", "action": "请对方指出能独用的卫生间。"}
    drain = dict(direct, status="补充提醒", title="试试淋浴地漏", action="放水看看地漏旁会不会积水。")
    desk = dict(drain, title="确认移动书桌后能否用电", quote="主卧带可移动书桌", action="把书桌移到想用的位置，看看电线能否接到插座。")
    tasks = [dict(direct, status="补充提醒"), drain, dict(drain, title="看看淋浴排水"),
             dict(desk, quote="卧室没有插座"), dict(desk, action="需要另付30元。"), direct, desk,
             dict(desk, title="检查桌子是否稳固", action="试试桌面是否平稳。")]
    response = request_plan(monkeypatch, original, "现场看看卫生间和书桌。", tasks)
    assert response.status_code == 200
    assert response.json()["items"] == [direct, drain, desk]
    assert request_plan(monkeypatch, original, "试一下排水。", [drain]).status_code == 503
