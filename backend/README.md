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

## DeepSeek 搜房需求理解

在本机 `backend/.env` 填写 `DEEPSEEK_API_KEY`，然后在搜索首页输入「我想在国大附近自己租一间，月租顶多一千五」。首次填好密钥后，下次搜索会读取它。更换已加载的密钥或模型后需重启。服务会先询问 DeepSeek，再用识别出的地点、房型和月租筛选所选来源。默认使用 `deepseek-flash`，可用 `DEEPSEEK_MODEL` 指定支持 JSON 输出的模型。房源资料仍由原有检索服务提供，知乎继续根据资料整理建议。

首页请求 `POST /api/chat` 且 `summarize: true` 时，响应头 `X-Intent-Provider` 为 `deepseek` 表示已采用该模型的解析。以 `rules-` 开头表示本次采用本地规则（未配置密钥、接口不可用或解析无效）。

## 知乎知识库

搜索页勾选「知乎」会同时查询知乎回答和知识库。首次使用，请用密钥所属账号访问 https://zhida.zhihu.com/repositories/square 完成初始化。在服务端的 `backend/.env` 设置 `ZHIHU_ACCESS_SECRET` 并重启。默认只查公开范围；在 `ZHIHU_KNOWLEDGE_BASE_IDS` 中填入团队允许本服务所有用户阅读的库 ID 后，改为只查这些库。知识库命中不会当作挂牌或房源条件。正式接口说明见 https://developer.zhihu.com/docs?key=knowledge_search 。

搜索通过 `POST /api/chat` 发送 `summarize: true` 及来源 `zhihu_knowledge`。每次查询最多返回三篇文档。结果包含状态和带文档名的片段，有原始链接时支持跳转。搜完可用「问看山」按新问题检索签约和避坑资料；核对某套房源的条件仍使用当批挂牌。


首页搜索在请求头中发送 `Accept: application/x-ndjson`。响应每行是一条 JSON，`sources` 是已返回的来源，`review` 和 `reviewed` 表示正在核对或已核对，`done` 携带完整结果和追问编号。每帧的 `result` 是当前完整快照，可直接替换上一帧；中断帧为 `{"stage":"error"}`。省略该请求头时，接口仍一次返回原有 JSON。房源的 `reading.translations` 可包含简体中文标题及字段，`reading.facts` 保留原文。
