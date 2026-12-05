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

## 知乎 OAuth 登录

在后端环境或 `backend/.env` 填写 `ZHIHU_APP_ID`、`ZHIHU_APP_KEY` 和已登记的 `ZHIHU_OAUTH_REDIRECT_URI`，然后重启。测试包使用本机 HTTP 回调时，启动器会监听回调的固定端口。例如登记 `http://127.0.0.1:8000/api/auth/zhihu/callback`，即可从 `http://127.0.0.1:8000/?view=app#profile` 发起登录。部署环境使用本应用已登记的 HTTPS 回调地址。

默认回到回调地址同一来源的「我的」页。开发时若由 Vite 代理 API，请从同一前端地址发起登录，并把该地址下的 `/api/auth/zhihu/callback` 登记为回调。单独配置 `LIFELENS_WEB_URL` 时，需保证前端能使用回调写入的会话 cookie。

- `GET /api/auth/zhihu/start` 发起授权。`GET /api/auth/zhihu/callback` 交换授权码，并使用 OAuth Bearer 令牌读取本人昵称和头像。
- 如果知乎未回传 `state`，回到「我的」显示授权账号昵称，由用户确认或取消。待确认时不建立已登录会话。发起记录和待确认记录均限时、单次使用。
- `GET /api/auth/status` 获取状态，`POST /api/auth/zhihu/confirm` 确认账号，`POST /api/auth/zhihu/logout` 退出。会话保存在单个服务进程内，到期或重启后需重新登录。
- 读取授权用户的近期创作和收藏还需要服务端 `ZHIHU_ACCESS_SECRET`。仅登录和读取基本资料使用 OAuth 应用凭证。
- 真实验收时，从「我的」授权到知乎，核对返回的本人昵称、刷新后的会话和退出后的状态。

## DeepSeek 沟通分析

「助手 → 沟通分析」在浏览器本机识别聊天截图。用户可以校正说话人和金额，按「分析对话」后，前端将框内文字提交给 `POST /api/chat/review`。本机在 `backend/.env` 配置 `DEEPSEEK_API_KEY` 后重启即可启用，模型名沿用 `DEEPSEEK_MODEL`。

模型结合前后文给出中文解读并选取依据，后端从用户提交的文字中提取引用。普通约看也会说明双方谈妥的事项。模型不可用或返回的依据无法核对时，页面标明使用本地规则。点击「收藏」可把分析保存到当前浏览器。

## DeepSeek 搜房需求理解

在本机 `backend/.env` 填写 `DEEPSEEK_API_KEY`，然后在搜索首页输入「我想在国大附近自己租一间，月租顶多一千五」。首次填好密钥后，下次搜索会读取它。更换已加载的密钥或模型后需重启。服务会先询问 DeepSeek，再用识别出的地点、房型和月租筛选所选来源。默认使用 `deepseek-flash`，可用 `DEEPSEEK_MODEL` 指定支持 JSON 输出的模型。公开网页搜索通过 DeepSeek Search API 获取来源链接和页面摘录，知乎继续根据资料整理建议。

首页请求 `POST /api/chat` 且 `summarize: true` 时，响应头 `X-Intent-Provider` 记录需求解析方式。「新加坡租房」等全岛找房关键词使用 `rules-island-listings`，直接检索所选来源。`deepseek` 表示使用模型解析。其他以 `rules-` 开头的值表示使用本地回退规则。

## 知乎知识库

搜索页勾选「知乎」会同时查询知乎回答和知识库。首次使用，请用密钥所属账号访问 https://zhida.zhihu.com/repositories/square 完成初始化。在服务端的 `backend/.env` 设置 `ZHIHU_ACCESS_SECRET` 并重启。默认只查公开范围；在 `ZHIHU_KNOWLEDGE_BASE_IDS` 中填入团队允许本服务所有用户阅读的库 ID 后，改为只查这些库。知识库命中不会当作挂牌或房源条件。正式接口说明见 https://developer.zhihu.com/docs?key=knowledge_search 。

搜索通过 `POST /api/chat` 发送 `summarize: true` 及来源 `zhihu_knowledge`。每次查询最多返回三篇文档。结果包含状态和带文档名的片段，有原始链接时支持跳转。搜完可用「问看山」按新问题检索签约和避坑资料；核对某套房源的条件仍使用当批挂牌。


首页搜索在请求头中发送 `Accept: application/x-ndjson`。响应每行是一条 JSON，`sources` 是已返回的来源，`review` 和 `reviewed` 表示正在核对或已核对，`done` 携带完整结果和追问编号。每帧的 `result` 是当前完整快照，可直接替换上一帧；中断帧为 `{"stage":"error"}`。省略该请求头时，接口仍一次返回原有 JSON。房源的 `reading.translations` 可包含简体中文标题及字段，`reading.facts` 保留原文。

搜索首页支持人民币预算，例如「5000 人民币以内」。服务按 Frankfurter 最近发布的 CNY/SGD 参考汇率换算，页面通过 `currency_note` 展示金额与日期。金额只写「元」且币种不明，或汇率暂不可用时，页面会提示用户补充信息。

首页在下一次搜索时传回上一次完成的 `previous_batch_id`。在同一批次有效期内，仅收紧明确的月租上限会复用已有的 PropertyGuru 和小红书招租候选，并重新筛价。修改地点或放宽预算会重新检索。房源原价仍以新币显示。

未配置 `DEEPSEEK_API_KEY` 时，公开网页搜索使用 Exa，可在本机 `backend/.env` 设置 `EXA_API_KEY` 或使用其公共额度。遇到限流或上游中断时，同一查询可复用最近 24 小时的本地索引记录，页面标明收录时间。

## 看房清单

`POST /api/viewing/plan` 接收 `{"text":"普通房带独卫"}`。回复的 `items` 先列原文事项，随后可有最多两项 `status` 为「补充提醒」的现场动作。每项的 `quote` 是输入中可核对的线索，例如「带独卫」，`action` 可以据此建议试浴室排水。前端将补充项与原有事项放入同一份可勾选的清单。

## 合同 PDF 与知乎经验

在「助手 → 合同鉴别」点击加号，选择「PDF · 知乎解析」。前端将所选文件交给本机的 `POST /api/contract/pdf`，服务端用 `ZHIHU_ACCESS_SECRET` 上传到知乎、等待解析完成并取回逐页正文。PDF 文件上限为 100 MB。解析不可用或有空白页时，浏览器尝试提取文字，并对扫描页做文字识别。[知乎 PDF 解析接口](https://developer.zhihu.com/docs?key=pdf_parse)

核对前可编辑识别文字。「逐条核对」会用命中的条款主题查知乎知识库，再将相关合同原句和资料片段交给知乎直答。结果标明经验出处，有 PDF 页码时也会显示。知识库范围沿用上文的配置。没有匹配片段时，押金及小额维修等主题可以使用已有出处的经验整理。
