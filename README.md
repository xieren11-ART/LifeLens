# LifeLens 留学生租房助手

LifeLens 帮助在新加坡租房的留学生读懂房源信息，在需要核实细节时主动提醒。黑客松第一版面向手机浏览器，前端使用 React 和 TypeScript，后端使用 Python 和 FastAPI。当前仓库包含团队协作说明和首轮联调约定。

第一次开工，请和自己的 AI 一起读 [团队协作规则](AGENTS.md)。按角色动手时看 [四人开发操作手册](docs/development-handbook.md)；E 从 [用户研究与测试任务单](docs/user-research-testing.md) 的最高优先级开始。后续更新这些文档也走任务分支和 PR，合并后队友更新本地 `main` 就能拿到。

## 四个人怎样开始

| 角色 | 第一条任务分支 | 第一项任务 | 谁来接 |
| --- | --- | --- | --- |
| A · 产品和系统集成 | `docs/a01-team-start` | 整理开工说明、分工和第一次联调步骤 | B/C/D 按说明开工。联调时 A 用手机测试，再给 E 测试地址 |
| B · UI 和前端 | `feature/b01-alert-card` | 在 `frontend/` 实现房源文字输入和提醒卡，再接分析接口 | 与 C 联调，在页面显示后端回复 |
| C · 后端和 AI | `feature/c01-analyze-api` | 在 `backend/` 实现分析接口，先返回固定示例，再接检索和模型 | 给 B 和 A 接口地址、请求和实际回复 |
| D · 知识库 | `feature/d01-knowledge` | 在 `knowledge/` 准备第一条可核查资料，区分官方规定和经验建议 | C 用于检索，E 核查依据 |

C 的这一项已经开工，实际分支是 `feature/analyze-api`，沿用该分支，不另开 `feature/c01-analyze-api`。

E 负责用户研究和测试。各模块由对应成员在第一次提交时创建目录。

## 第一次前后端联调

B 和 C 可以先采用以下接口约定。调整字段时，在同一份 README 更新示例，并让调用接口的队友一起确认。

网页向 `POST /api/analyze` 发送 JSON。以下房源文字为虚构测试数据。

```json
{"text":"月租 1000 新币，先交 300 新币订金可以保留房源。"}
```

第一轮可以用固定回复验证连接。下面的提醒是测试文案，空的来源列表表示尚未接入核查资料。

```json
{
  "alerts": [
    {
      "quote": "先交 300 新币订金可以保留房源",
      "message": "请先核实出租方身份和看房安排。",
      "sources": []
    }
  ]
}
```

接入知识库后，每条来源使用 `title`、`url` 和 `type`。双方先约定 `type` 用 `official` 表示官方资料，`experience` 表示经验分享。没有提醒时返回 `{"alerts":[]}`。

## 分析模式与可选预算

`text` 仍然是唯一必填字段。上面的请求和第一轮固定回复继续用于连通性验收。服务默认按规则做真实分析，不需要模型账号。启动方式见 `backend/README.md`。

设置环境变量 `ANALYZE_MODE=example` 时，成功回复的 `message` 含「联调 002」，响应头 `X-Analyze-Mode` 为 `example`。这是示例模式，不是模型结论。

默认 `ANALYZE_MODE=rules`（或不设置）时，同一条订金文字会带来源。`quote` 必须能在用户原文里找到。

```json
{
  "alerts": [
    {
      "quote": "先交 300 新币订金可以保留房源",
      "message": "这笔订金建议先核实，只能作为核实建议。看房或租房本身不需要先付款，可先和持牌中介实地看房确认房源存在。对先交订金只能提示值得先核实。只有对方自称持牌中介时，才用广告或联系电话搜公共名册。对方自称持牌中介时，可以用他广告上或联系用的电话号码在 CEA 公共名册搜索；搜不到中介个人页面，说明该号码没在 CEA 登记。即使查到姓名和注册编号，仍可能是冒用，不能视为已经安全。",
      "sources": [
        {
          "title": "Rental scams",
          "url": "https://www.cea.gov.sg/consumers/rental-scams/",
          "type": "official"
        },
        {
          "title": "CEA Public Register（名册搜索，不是本条证据页）",
          "url": "https://eservices.cea.gov.sg/aceas/public-register/",
          "type": "official"
        }
      ]
    }
  ]
}
```

可选字段 `budget_sgd` 表示用户预算上限，单位新币。不传时行为与旧请求相同。请 B 确认是否采用这个字段。

预算 900、月租 1000 时，订金提醒之外多一条超预算提醒。请求：

```json
{"text":"月租 1000 新币，先交 300 新币订金可以保留房源。","budget_sgd":900}
```

超预算那一条的形状：

```json
{
  "quote": "月租 1000 新币",
  "message": "月租 1000 新币高于你设定的预算 900 新币。水电等其他费用仍未知。",
  "sources": []
}
```

同一段文字把 `budget_sgd` 改为 1300 时，没有这条超预算提醒，订金提醒仍在。空白 `text` 返回 422。没有值得提醒的内容返回 `{"alerts":[]}`。模型超时或回复无法解析时返回 503，正文含 `"retryable": true`，不会伪装成空提醒。

**第一次怎么验收**　C 改一句测试回复，B 用网页提交房源文字，A 在手机上看到改过的新文字。接入真实分析后，E 再用两条样例测试，一条提到预付订金，一条只提供月租，检查触发原句和提醒是否对应。

## 用自己的 Agent 协作

1. 接受邀请，把仓库克隆到自己的电脑。打开仓库根目录，告诉 AI：“先读 AGENTS.md 和 README.md。我负责【任务编号】，这次交给【对接人】，验收方法是【怎么试、应看到什么】。”
2. 从最新 `main` 为新任务建分支。首轮用上表名称；同一任务已有分支就沿用，在任务记录里写实际名称。C 的分析接口沿用 `feature/analyze-api`。
3. AI 可以改文件、跑检查，成员明确要求时可在任务分支执行本地 Commit。本人检查改动，在 GitHub Desktop 完成尚未做的 Commit，再亲自点 Publish branch 或 Push origin，随后点 Create Pull Request，目标选 `main`。
4. 对接人在 PR 留下“用什么输入、实际看到什么”。A（谢豪杰）用 Codex 审查这次改动，核对测试和待解决问题，再由 A 本人点 Merge pull request。合并后成员更新本地 `main`，再开下一项任务。
