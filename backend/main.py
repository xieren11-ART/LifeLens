"""LifeLens 文字分析接口。"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import re
from dataclasses import replace
from pathlib import Path
from threading import Event
from typing import Annotated

from fastapi import FastAPI, Header, HTTPException, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field

from analyze import (
    FORBIDDEN_PHRASES,
    SOURCE_POOL,
    alerts_from_candidates,
    analyze_rules,
    answer_turn,
    budget_alert,
    drop_forbidden,
    example_alerts,
    strip_forbidden,
    EMPTY_REPLY,
)
from knowledge import load_records
from model_client import ModelError, propose
from rental_advice import answer as rental_advice
from candidate_review import review_candidates
import listing_followup
import zhihu_knowledge
import deepseek_intent
from viewing_plan import router as viewing_router
from contract_risk import router as contract_risk_router
from contract_pdf import router as contract_pdf_router
from contract_experience import router as contract_experience_router
from conversation_review import router as conversation_review_router
from zhihu_oauth import router as zhihu_oauth_router
from zhihu_user import router as zhihu_user_router
from propertyguru import CAMPUSES, Preferences, SearchRows, budget_context, cap_match, listing_intent, rent_bounds
from rent_currency import CurrencyError, normalize_budget


def load_local_env(only: str | None = None) -> None:
    path = Path(__file__).resolve().parent / ".env"
    if not path.is_file():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key, value = key.strip(), value.strip().strip("\"'")
        if only is not None and key != only:
            continue
        if key == "DEEPSEEK_API_KEY" and not value:
            continue
        os.environ.setdefault(key, value)


load_local_env()


def analyze_mode() -> str:
    return os.environ.get("ANALYZE_MODE", "rules").strip().lower() or "rules"


def cors_origins() -> list[str]:
    raw = os.environ.get(
        "CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173",
    )
    return [item.strip() for item in raw.split(",") if item.strip()]


class UTF8JSONResponse(JSONResponse):
    def render(self, content) -> bytes:
        return json.dumps(content, ensure_ascii=False).encode("utf-8")


app = FastAPI(
    title="LifeLens analyze",
    version="0.1.0",
    default_response_class=UTF8JSONResponse,
)
app.include_router(conversation_review_router)
app.include_router(contract_pdf_router)
app.include_router(contract_risk_router)
app.include_router(viewing_router)
app.include_router(contract_experience_router)
app.include_router(zhihu_oauth_router)
app.include_router(zhihu_user_router)
app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins(),
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


class AnalyzeRequest(BaseModel):
    text: str
    budget_sgd: float | None = Field(default=None, ge=0)
    sources: list[str] | None = None

    model_config = {
        "json_schema_extra": {
            "examples": [
                {"text": "月租 1000 新币，先交 300 新币订金可以保留房源。"},
                {
                    "text": "月租 1000 新币，先交 300 新币订金可以保留房源。",
                    "budget_sgd": 900,
                },
            ]
        }
    }


class Source(BaseModel):
    title: str
    url: str
    type: str


class Alert(BaseModel):
    quote: str
    message: str
    sources: list[Source]


class AnalyzeResponse(BaseModel):
    alerts: list[Alert]


class ChatMessage(BaseModel):
    role: str
    content: str


class ChatRequest(BaseModel):
    previous_batch_id: str | None = Field(default=None, max_length=80)
    messages: list[ChatMessage]
    summarize: bool = False
    budget_sgd: float | None = Field(default=None, ge=0)
    sources: list[str] | None = None

    model_config = {
        "json_schema_extra": {
            "examples": [
                {
                    "messages": [
                        {
                            "role": "user",
                            "content": "月租 1000 新币，先交 300 新币订金可以保留房源。",
                        }
                    ]
                },
                {
                    "messages": [
                        {
                            "role": "user",
                            "content": "Clementi 月租 1000 新币，先交 300 新币订金可以保留房源。",
                        }
                    ],
                    "sources": ["experience", "propertyguru", "ninety_nine"],
                },
            ]
        }
    }


class AdviceSource(BaseModel):
    title: str
    url: str
    kind: str
    excerpt: str | None = None


class AdvicePoint(BaseModel):
    text: str
    sources: list[AdviceSource]


class Advice(BaseModel):
    status: str
    points: list[AdvicePoint]
    notice: str


class CandidateReading(BaseModel):
    translations: dict[str, str] | None = None
    category: str
    category_quote: str
    facts: dict[str, str]
    assessment: str
    monthly_rent_sgd: float | None = None
    known_monthly_sgd: float | None = None
    over_budget: bool = False


class ChatSource(Source):
    snapshot_at: str | None = None


class KnowledgeHighlight(BaseModel):
    text: str
    focus: str


class ChatAlert(Alert):
    sources: list[ChatSource]
    reading: CandidateReading | None = None
    highlights: list[KnowledgeHighlight] | None = None


class ChatResponse(BaseModel):
    currency_note: str | None = None
    reply: str
    alerts: list[ChatAlert]
    review_counts: dict[str, int] | None = None
    summary: Advice | None = None
    batch_id: str | None = None


class BatchQuestion(BaseModel):
    batch_id: str = Field(min_length=1, max_length=80)
    question: str = Field(min_length=1, max_length=800)
    history: list[ChatMessage] = Field(default_factory=list, max_length=6)


@app.post("/api/chat/follow-up", response_model=Advice, response_model_exclude_none=True)
def follow_up(body: BatchQuestion):
    question = body.question.strip()
    if not question:
        raise HTTPException(status_code=422, detail="请输入想追问的问题")
    batch = listing_followup.recall(body.batch_id)
    if batch is None:
        raise HTTPException(status_code=410, detail="这批房源的追问已过期，请重新检索。")
    history = [{"role": m.role, "content": m.content[:1600]} for m in body.history if m.role in ("user", "assistant")]
    return listing_followup.follow_up(batch, question, history, FORBIDDEN_PHRASES)


def _retryable(mode: str) -> UTF8JSONResponse:
    return UTF8JSONResponse(
        status_code=503,
        content={"detail": "分析暂时失败，请重试", "retryable": True},
        headers={"X-Analyze-Mode": mode},
    )


def _alerts_for_mode(
    text: str,
    budget_sgd: float | None,
    mode: str,
    sources: list[str] | None = None,
) -> list[dict]:
    if mode == "example":
        return example_alerts(text)
    if mode == "rules":
        return analyze_rules(text, budget_sgd, sources)
    if mode == "model":
        candidates = propose(text, list(load_records()))
        alerts = alerts_from_candidates(text, candidates)
        extra = budget_alert(text, budget_sgd)
        if extra and all(item["quote"] != extra["quote"] for item in alerts):
            alerts.append(extra)
        return alerts
    raise ModelError()


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "mode": analyze_mode()}


@app.post("/api/analyze", response_model=AnalyzeResponse)
def analyze(body: AnalyzeRequest, response: Response):
    if not body.text or not body.text.strip():
        raise HTTPException(status_code=422, detail="text 不能为空")
    mode = analyze_mode()
    response.headers["X-Analyze-Mode"] = mode
    try:
        alerts = drop_forbidden(
            _alerts_for_mode(body.text, body.budget_sgd, mode, body.sources)
        )
    except ModelError:
        return _retryable(mode)
    return {"alerts": alerts}


def search_preferences(question, intent, form_budget, previous):
    local = Preferences.read(question, form_budget)
    prefs = intent.preferences(form_budget) if intent else local
    # Honour an explicitly named campus beside “附近”, even if intent parsing omitted it.
    named = [place for place in local.places if place in CAMPUSES]
    if (intent and len(named) == 1 and not re.search(r"不要|不在|不想|不考虑|不靠近|远离|排除|除了|离开|不住|不选", question)
            and re.search(r"附近|周边|靠近", question) and set(named) != CAMPUSES.intersection(prefs.places)):
        places = tuple(p for p in prefs.places if p not in CAMPUSES) + tuple(named)
        prefs = replace(prefs, places=places)
        intent = intent.model_copy(update={"places": list(places)})
    cap = cap_match(question)
    if cap and not re.search(r"不封顶|上不设限|超过.{0,4}(也行|也可以)", question):
        # The numeric limit typed by the user wins even if the model overlooks it.
        _, maximum, _ = rent_bounds(cap[0], form_budget)
        if maximum is not None:
            prefs = replace(prefs, budget=maximum)
            if budget_context(question) == "":
                prefs = replace(prefs, minimum=local.minimum, target=local.target)
    if intent and cap and (budget_context(question) == "" or (intent.kind == "other" and listing_intent(question, prefs))):
        intent = intent.model_copy(update={"kind": "listings"})
    rows = SearchRows()
    old = previous.preferences if previous else None
    if old and old.rows and prefs.budget is not None and (old.budget is None or prefs.budget < old.budget):
        context = budget_context(question)
        if (context is not None and context == budget_context(previous.question)
                and (prefs.places, prefs.room, prefs.minimum, prefs.target) == (old.places, old.room, old.minimum, old.target)):
            rows = replace(old.rows)
    return replace(prefs, rows=rows), intent


@app.post("/api/chat", response_model=ChatResponse, response_model_exclude_none=True)
def chat(body: ChatRequest, response: Response, accept: Annotated[str, Header()] = ""):
    cleaned = []
    for item in body.messages:
        role = item.role.strip().lower()
        content = item.content.strip()
        if role not in ("user", "assistant"):
            raise HTTPException(status_code=422, detail="role 必须是 user 或 assistant")
        if content:
            cleaned.append({"role": role, "content": content})
    users = [item["content"] for item in cleaned if item["role"] == "user"]
    if not users:
        raise HTTPException(status_code=422, detail="对话不能为空")
    mode = analyze_mode()
    response.headers["X-Analyze-Mode"] = mode
    if mode == "example":
        alerts = drop_forbidden(example_alerts(users[-1]))
        return {"reply": alerts[0]["message"], "alerts": alerts}
    intent = prefs = None
    currency_note = ""
    question = users[-1]
    if body.summarize:
        previous = listing_followup.recall(body.previous_batch_id) if body.previous_batch_id else None
        try:
            question, currency_note = normalize_budget(question)
        except CurrencyError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        # A budget-only edit keeps the previous location and room conditions.
        if previous and previous.preferences and budget_context(question) in ("", "改成", "改为", "那就", "改到"):
            old_cap, new_cap = cap_match(previous.question), cap_match(question)
            if old_cap and new_cap:
                question = previous.question[:old_cap.start()] + new_cap[0] + previous.question[old_cap.end():]
        last_user = next(item for item in reversed(cleaned) if item["role"] == "user")
        last_user["content"] = question
        if "DEEPSEEK_API_KEY" not in os.environ:
            load_local_env(only="DEEPSEEK_API_KEY")
        intent, provider = deepseek_intent.understand(question)
        prefs, intent = search_preferences(question, intent, body.budget_sgd, previous)
        response.headers["X-Intent-Provider"] = provider
    if body.summarize and "application/x-ndjson" in accept:
        headers = {k: v for k, v in response.headers.items() if k.startswith("x-")}
        headers.update({"Cache-Control": "no-store", "X-Accel-Buffering": "no"})
        return StreamingResponse(search_events(body, cleaned, question, intent, prefs, currency_note),
                                 media_type="application/x-ndjson", headers=headers)
    return finish_chat(body, cleaned, question, intent, prefs, currency_note)


def finish_chat(body, cleaned, question, intent, prefs, currency_note, publish=None, cancelled=None):
    def sources_ready(alerts):
        publish("sources", {"reply": "", "alerts": drop_forbidden(alerts)})

    def batch_ready(alerts, counts):
        publish("review", {"reply": "", "alerts": alerts, "review_counts": counts})

    knowledge = None
    if body.summarize and zhihu_knowledge.SOURCE in (body.sources or []):
        knowledge = SOURCE_POOL.submit(zhihu_knowledge.search_alerts, question)
    previous = listing_followup.recall(body.previous_batch_id) if body.summarize and body.previous_batch_id else None
    recent = previous.recent_reading_titles if previous else ()
    turn = answer_turn(cleaned, body.budget_sgd, body.sources, research=body.summarize,
                       intent=intent, prefs=prefs, on_sources=sources_ready if publish else None, recent_reading_titles=recent)
    alerts = drop_forbidden(turn["alerts"])
    if body.summarize:
        original_question = question
        if body.budget_sgd is not None:
            question += f"（月租预算上限 {body.budget_sgd:g} 新币）"
        if publish:
            publish("review", {"reply": "", "alerts": alerts})
        alerts, counts = review_candidates(alerts, original_question, body.budget_sgd, prefs=prefs,
                                          on_batch=batch_ready if publish else None, cancelled=cancelled)
        if publish and counts.get("reviewed"):
            publish("reviewed", {"reply": "", "alerts": alerts, "review_counts": counts})
        if knowledge is not None:
            alerts.extend(knowledge.result())
        if cancelled and cancelled():
            raise InterruptedError("Search closed")
        guides_selected = body.sources is None or bool({"experience", zhihu_knowledge.SOURCE}.intersection(body.sources))
        summary = rental_advice(question, alerts, FORBIDDEN_PHRASES, rate_limited=bool(counts.get("rate_limited")),
                               student_guides=guides_selected and not any(a.get("_criteria") for a in alerts)
                               and not (intent and intent.kind == "listings"))
        reply = "\n".join(filter(None, [summary["notice"], *(point["text"] for point in summary["points"])]))
        batch_id = listing_followup.remember(question, alerts, experience_enabled=body.sources is None or "experience" in body.sources, preferences=prefs, recent_reading_titles=recent)
        return {"currency_note": currency_note or None, "summary": summary, "review_counts": counts, "reply": reply, "alerts": alerts, "batch_id": batch_id}
    reply = strip_forbidden(turn["reply"]) or EMPTY_REPLY
    return {"reply": reply, "alerts": alerts}


async def search_events(body, cleaned, question, intent, prefs, currency_note):
    loop = asyncio.get_running_loop()
    queue = asyncio.Queue()
    disconnected = Event()

    def publish(stage, payload):
        if disconnected.is_set():
            raise InterruptedError("Search closed")
        # The same response schema protects source excerpts and internal fields in every frame.
        if currency_note:
            payload["currency_note"] = currency_note
        data = ChatResponse.model_validate(payload).model_dump(exclude_none=True)
        loop.call_soon_threadsafe(queue.put_nowait, {"stage": stage, "result": data})

    def run():
        try:
            publish("done", finish_chat(body, cleaned, question, intent, prefs, currency_note, publish, disconnected.is_set))
        except InterruptedError:
            return
        except Exception:
            logging.getLogger(__name__).exception("Search could not finish")
            if not disconnected.is_set():
                loop.call_soon_threadsafe(queue.put_nowait, {"stage": "error"})

    task = asyncio.create_task(asyncio.to_thread(run))
    try:
        while True:
            frame = await queue.get()
            yield json.dumps(frame, ensure_ascii=False) + "\n"
            if frame["stage"] in {"done", "error"}:
                break
    finally:
        disconnected.set()
        task.cancel()


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request, exc: RequestValidationError):
    return UTF8JSONResponse(status_code=422, content={"detail": "请求字段不正确"})
