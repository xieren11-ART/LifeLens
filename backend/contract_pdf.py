"""Read a tenant's PDF using Zhihu's asynchronous document parser."""
import asyncio
import os
import re
import time
from urllib.parse import urlsplit

import httpx
from fastapi import APIRouter, HTTPException, Request

router = APIRouter()
UPLOAD = "https://developer.zhihu.com/resources/v1/files"
TASKS = "https://developer.zhihu.com/api/v1/pdf-parse/tasks"
MAX_FILE = 100 * 1024 * 1024


def headers(secret):
    return {"Authorization": f"Bearer {secret}", "X-Request-Timestamp": str(int(time.time()))}


def data(response):
    body = response.json()
    code = body.get("Code") if isinstance(body, dict) else None
    if code in (30001, 30002, 40003) or response.status_code == 429:
        raise HTTPException(429, "知乎 PDF 解析暂时限流或额度已用完")
    if code == 20001 or response.status_code in (401, 403):
        raise HTTPException(503, "当前账号未获知乎 PDF 解析权限")
    if not response.is_success or code != 0 or not isinstance(body.get("Data"), dict):
        raise ValueError("invalid API response")
    return body["Data"]


def page_texts(result):
    pages = {}
    for page in result["pages"]:
        number = page["page"]
        if type(number) is not int or number < 0 or number in pages:
            raise ValueError("invalid page number")
        pages[number] = "\n".join(block["content"].strip() for block in page["blocks"]
                                  if isinstance(block.get("content"), str) and block["content"].strip())
    return [{"number": n + 1, "text": pages[n]} for n in sorted(pages)]


@router.post("/api/contract/pdf")
async def read_pdf(request: Request):
    if request.headers.get("content-type", "").split(";")[0] != "application/pdf":
        raise HTTPException(415, "请选择 PDF 文件")
    secret = os.environ.get("ZHIHU_ACCESS_SECRET", "").strip()
    if not secret:
        raise HTTPException(503, "未配置知乎 PDF 解析")
    contents = bytearray()
    async for chunk in request.stream():
        if len(contents) + len(chunk) > MAX_FILE:
            raise HTTPException(413, "知乎支持最大 100 MB 的 PDF")
        contents.extend(chunk)
    if b"%PDF-" not in contents[:1024]:
        raise HTTPException(422, "文件缺少 PDF 标头")
    try:
        async with httpx.AsyncClient(timeout=45) as client:
            upload = data(await client.post(UPLOAD, headers=headers(secret),
                                files={"file": ("contract.pdf", bytes(contents), "application/pdf")}))
            task = data(await client.post(TASKS, headers=headers(secret), json={"file_id": upload["file_id"]}))
            task_id = task["task_id"]
            if not isinstance(task_id, str) or not re.fullmatch(r"[\w-]+", task_id):
                raise ValueError("invalid task")
            end = time.monotonic() + 180
            while task["task_status"] in {"pending", "running"}:
                if await request.is_disconnected():
                    raise HTTPException(499, "已取消读取")
                if time.monotonic() >= end:
                    raise HTTPException(504, "知乎 PDF 解析等待超时")
                await asyncio.sleep(2)
                task = data(await client.get(f"{TASKS}/{task_id}", headers=headers(secret)))
            if task["task_status"] != "succeeded":
                raise ValueError("parse failed")
            # Fetch the signed download separately, without the API credential.
            url = task["result"]["url"]
            if urlsplit(url).scheme != "https":
                raise ValueError("invalid download")
            download = await client.get(url)
            download.raise_for_status()
            return {"pages": page_texts(download.json())}
    except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError) as exc:
        raise HTTPException(502, "知乎未返回可用的 PDF 正文") from exc
