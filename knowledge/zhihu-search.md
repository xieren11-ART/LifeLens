# 知乎搜索接入说明（D → C）

> D3 验证的是"团队能不能调、调了返回什么"。产品里调用知乎的代码归 C（backend/），本文只给：命令、HTTP 契约、一次真实成功返回、一次真实失败返回、字段和红线。
> 实调记录：2026-11-28 两次、2026-11-29 一次，均 `Code 0`。额度：知乎搜索 5000 次/日/账号。

## 调用方式

**CLI（D 本机复现用，和 HTTP 等价）**

```bash
zhihu-cli search zhihu --query "新加坡 租房 押金 不退" --count 10
```

**HTTP（产品后端用这个）**

```http
GET https://developer.zhihu.com/api/v1/content/zhihu_search?Query=新加坡 租房 押金 不退&Count=10
Authorization: Bearer <ZHIHU_ACCESS_SECRET>
X-Request-Timestamp: <秒级 Unix 时间戳>
Content-Type: application/json
```

- `Query` 必填；`Count` 可选，默认 10，最大 10，无分页（`HasMore` 固定 `false`）。
- 密钥放 `backend/.env` 的 `ZHIHU_ACCESS_SECRET`，只读环境变量；不进仓库、不进日志、不回前端。
- 用 `httpx` 调时 timeout 建议 20s，和 `model_client.py` 一致。

## 一次成功返回（真实）

2026-11-29，query「新加坡 租房 押金 不退」。原返回 10 条，这里只保留第 1 条，`ContentText` 截断到 160 字（原文 1183 字）。

```json
{
  "Code": 0,
  "Message": "success",
  "Data": {
    "HasMore": false,
    "SearchHashId": "ca9d347a2188972435078fec87cfe880",
    "Items": [
      {
        "Title": "留学生落地才发现,房子已被租给别人?留学圈的“杀租盘”,41万押金难追回 - 知乎",
        "Headline": "通关密码 ukdiy1",
        "ContentType": "Article",
        "ContentID": "-3020590527519798998",
        "AuthorSignature": "fu-guo-da-shu",
        "ContentText": "合同看不懂。 很多合同是英文或者当地语言写的，专业词汇一多，懒得细看，稀里糊涂就签了字。 文化差异。 有些国家的租房规则和国内完全不同。押金怎么收、退房标准是什么、能不能转租——在国内可能不是问题，在国外就成了纠纷的导火索。 这几条实操建议，帮你避开90%的“杀租盘” 这些都是从真实案例里总结出来的。 租房前，先查中介 …（截断，原文 1183 字）",
        "Url": "https://zhuanlan.zhihu.com/p/2040837597702919879?utm_medium=openapi_platform&utm_source=b38f6831b176",
        "CommentCount": 0,
        "VoteUpCount": 0,
        "AuthorName": "腐国大叔",
        "AuthorAvatar": "https://picx.zhimg.com/50/66a0c49a300b5e4f3a7a82ada447f0a1_l.jpg?source=bbf6831d",
        "AuthorBadge": "https://picx.zhimg.com/v2-2ddc5cc683982648f6f123616fb4ec09_l.png?source=32738c0c",
        "AuthorBadgeText": "成都德纵世纪出国留学咨询服务有限公司 法定代表人",
        "EditTime": 1779353639,
        "CreateTime": 1779353638,
        "AuthorityLevel": "2",
        "RankingScore": 0.93884337
      }
    ]
  }
}
```

## 一次失败返回（真实）

故意用错误 token 触发。**注意：HTTP 状态码是 200**，错误在 body 的 `Code` 里，后端必须先看 `Code` 再看 `Data`。

```http
HTTP/1.1 200
```

```json
{"Code":20001,"Message":"Authorization failed","Data":null}
```

其他 `Code`（来自官方文档，未逐一触发）：`10001` 参数错误（如 `Query` 为空）、`30001` 频率限制或当日额度耗尽、`90001` 内部错误。网络超时按 `httpx` 异常处理。

后端处理建议（与现有模型失败逻辑一致）：

```python
resp = httpx.get(url, headers=headers, timeout=20.0)
body = resp.json()
if resp.status_code != 200 or body.get("Code") != 0:
    # 记录 body.get("Code")，返回"知乎经验暂不可用"，不要返回 []
```

## 字段

| 字段 | 说明 |
| --- | --- |
| `Title` / `ContentType` / `ContentID` | 标题；`Article` 或 `Answer`；内容 id |
| `ContentText` | **摘录**，约 300–1200 字，**不一定是文章开头**（上例就是从中间一段开始的），不是全文 |
| `Url` | 带 `utm_medium=openapi_platform&utm_source=…` 溯源参数，展示时原样保留 |
| `AuthorName` / `AuthorBadgeText` | 作者昵称；认证文案（机构号会显示公司名） |
| `VoteUpCount` / `CommentCount` | 赞数、评论数；这些结果普遍很低，不能当质量指标 |
| `CreateTime` / `EditTime` | Unix 秒 |
| `AuthorityLevel` / `RankingScore` | 平台给的权威等级和排序分，**不等于可信**（上例作者认证是留学公司法人） |

## 红线（写进分析逻辑）

1. 展示只用：标题 + 作者 + 摘录前一两句 + 原链接。不贴全文，不改写。
2. 一律标「知乎网友经验」，不标官方；不能把帖子内容当政策复述。
3. 失败或额度耗尽时提示「知乎经验暂不可用」，**不能伪装成空列表，也不能影响官方记录的提醒**。
4. 做缓存（同一 query 当天复用）和去重；额度按账号按日计。
5. 结果里机构号、营销号占多数，见 `AuthorityLevel` 一行。

## 团队实际在用的能力（2026-12-02 盘点，给 A 写计划书）

| 能力 | 接口 | 谁接入 | D 实调 | 在作品中的作用 |
| --- | --- | --- | --- | --- |
| 知乎搜索 | `GET /api/v1/content/zhihu_search` | C（`backend/zhihu_search.py`）、A | ✅ 3 次 | 房源文字 → 找网友经验，标 experience 附在提醒卡 |
| 全网搜索 | `GET /api/v1/content/global_search` | C（同文件 `search_global`） | 未实调 | 知乎以外的公开来源 |
| 知乎直答（作为模型） | `POST https://developer.zhihu.com/v1/chat/completions` | A（`backend/model_client.py`） | 未实调 | 意图识别与追问回答的模型层 |
| 知识库检索 | `GET /api/v1/knowledge/search` | A（`backend/zhihu_knowledge.py`） | 未实调 | 搜索页勾选「知乎」时同时查团队知识库；需在 zhida.zhihu.com/repositories/square 初始化 |

D 只对「知乎搜索」做过端到端实调并留有成功/失败样本；其余三项以 A、C 分支代码为准，计划书里如需写"已实调"，请对应负责人补一次调用记录。
