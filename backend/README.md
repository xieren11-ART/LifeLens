# LifeLens 分析服务

`POST /api/analyze` 接收房源文字，返回提醒。默认使用规则分析，不需要模型账号。字段约定见仓库根目录 README。

Python 3.10 或以上。本机可用 Python 3.12。

## 启动

在仓库根目录执行：

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
cd ..
python -m uvicorn main:app --app-dir backend --reload --port 8000
```

Windows PowerShell 激活虚拟环境用 `.\backend\.venv\Scripts\Activate.ps1`，其余命令相同。

浏览器打开 http://127.0.0.1:8000/docs 。展开 `POST /api/analyze`，点 Try it out，贴上根目录 README 里的订金请求，点 Execute。

- 默认模式应看到 200、订金原句，以及 CEA 来源。
- 把 `text` 改成空白，应看到 422。
- `GET /health` 返回当前模式。

复制 `backend/.env.example` 为 `backend/.env` 后可改配置。`.env` 不会进入仓库。改 `CORS_ORIGINS` 或模式后需要重启。

## 模式

| `ANALYZE_MODE` | 行为 |
| --- | --- |
| `rules` | 默认。识别订金要求、否定句、缺地址和可选预算。 |
| `example` | 固定回复，`message` 含「联调 002」，响应头 `X-Analyze-Mode: example`。 |
| `model` | 调用 OpenAI 兼容接口。模型只返回原文片段和资料 `id`；服务端核对原句后再填写 `title`、`url`、`type`。 |

模型相关变量只在 `model` 模式使用：`MODEL_BASE_URL`、`MODEL_API_KEY`、`MODEL_NAME`。密钥只放在 `backend/.env` 或部署环境，不要写进提示词或提交。调用失败时接口返回 503，正文含 `"retryable": true`。

## 检查

```bash
cd backend
source .venv/bin/activate
python -m pytest
```

资料种子在 `knowledge/records.json`，目前只有 CEA 防租房诈骗页这一条。D 以后直接替换这个文件。
