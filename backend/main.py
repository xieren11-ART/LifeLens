"""LifeLens 文字分析接口。"""

from __future__ import annotations

import json
import os
from pathlib import Path

from fastapi import FastAPI, HTTPException, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from analyze import (
    FORBIDDEN_PHRASES,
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
import listing_followup


def load_local_env() -> None:
    path = Path(__file__).resolve().parent / ".env"
    if not path.is_file():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip("\"'"))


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
app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins(),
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


class ChatResponse(BaseModel):
    reply: str
    alerts: list[Alert]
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


@app.post("/api/chat", response_model=ChatResponse, response_model_exclude_none=True)
def chat(body: ChatRequest, response: Response):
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
    turn = answer_turn(
        cleaned,
        body.budget_sgd,
        body.sources,
        research=body.summarize,
    )
    alerts = drop_forbidden(turn["alerts"])
    if body.summarize:
        question = users[-1]
        if body.budget_sgd is not None:
            question += f"（月租预算上限 {body.budget_sgd:g} 新币）"
        summary = rental_advice(question, alerts, FORBIDDEN_PHRASES)
        reply = "\n".join(filter(None, [summary["notice"], *(point["text"] for point in summary["points"])]))
        return {"summary": summary, "reply": reply, "alerts": alerts, "batch_id": listing_followup.remember(question, alerts)}
    reply = strip_forbidden(turn["reply"]) or EMPTY_REPLY
    return {"reply": reply, "alerts": alerts}


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request, exc: RequestValidationError):
    return UTF8JSONResponse(status_code=422, content={"detail": "请求字段不正确"})
