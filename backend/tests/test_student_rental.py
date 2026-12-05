import pytest
from fastapi.testclient import TestClient

import guide_followup
import listing_followup
import main
import rental_advice
from model_client import ModelRateLimited
from student_rental import direct_answer


@pytest.mark.parametrize(("question", "previous", "expected"), [
    ("月租1200新币，押一付一要准备多少？", "", "S$2,400"),
    ("那押二付一呢？", "房租每月1200新币，押一付一多少钱", "S$3,600"),
    ("人民币五千", "押一付三要多少？", "人民币 20,000"),
    ("房租 SGD 900.50，押1付3要多少？", "", "S$3,602"),
    ("月租1200元，押一付一多少钱？", "", "币种"),
    ("另一间房押二付一要多少？", "月租1200新币，押一付一", "月租是多少"),
])
def test_move_in_arithmetic_uses_only_tenant_terms(question, previous, expected):
    point = direct_answer(question, previous)["points"][0]
    assert expected in point["text"] and not point["sources"]


@pytest.mark.parametrize("question", ["看完房签约后才付押金", "看房前不需要先转钱", "中介说不用先付款再看房",
    "押一付一，要付多少中介费？", "押一付一年要多少钱？", "押一付一和押二付一哪个划算？"])
def test_unrelated_or_ambiguous_terms_do_not_get_direct_advice(question):
    assert direct_answer(question) is None


def test_actual_chat_endpoints_then_change_advance(monkeypatch):
    monkeypatch.setattr(main, "answer_turn", lambda *a, **kw: {"alerts": [], "reply": ""})
    client = TestClient(main.app)
    q = "房租每月1200新币，押一付一，我签约要准备多少？"
    first = client.post("/api/chat", json={"messages": [{"role":"user","content":q}],
                        "summarize":True,"sources":["experience"]}).json()
    assert "S$2,400" in first["reply"]
    follow = client.post("/api/chat/follow-up", json={"batch_id":first["batch_id"],"question":"那押二付一呢？"}).json()
    assert "S$3,600" in follow["points"][0]["text"]


@pytest.mark.parametrize(("question", "expected"), [
    ("NUS 房子离地铁五分钟，到教室也这么快吗？", "教学楼"),
    ("广告写 light cooking，我想炒菜行不行？", "用油炒菜"),
    ("普通房还是主人房，我想要独卫。", "这间房"),
    ("空调限时，超出怎么算？", "单价"),
    ("交换结束要提前回国，房子签了一年该怎么办？", "书面通知"),
    ("搬进去才发现水渍，怎么留证？", "房屋状况报告"),
])
def test_first_time_questions_get_actionable_evidence_even_when_model_limited(monkeypatch, question, expected):
    monkeypatch.setattr(guide_followup.zhihu_search,"search_zhihu",lambda q: {"items":[]})
    monkeypatch.setattr(guide_followup.zhihu_search,"public_rental_answers",lambda q: [])
    def limited(*args):
        raise ModelRateLimited()
    monkeypatch.setattr(rental_advice, "summarize_evidence", limited)
    batch = listing_followup.Batch("找 NUS 附近房源",[],0,experience_enabled=True)
    answer = listing_followup.follow_up(batch,question,[],())
    assert expected in answer["points"][0]["text"]
    assert answer["points"][0]["sources"][0]["url"].startswith("https://")


def test_payment_before_viewing_prioritizes_cea():
    answer = direct_answer("我还在国内，中介让我先转三百块才肯安排视频看房，能给吗？")
    point = answer["points"][0]
    assert point["text"].startswith("先别转钱") and "cea.gov.sg" in point["sources"][0]["url"]
