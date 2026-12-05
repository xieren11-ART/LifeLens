# A07 知乎直答逐条读取租房资料

A 在 C 的 `feature/analyze-api` 提交 `25fddce` 上接续开发。B 的页面和 C 的后端沿用原来的搜索入口。逐条提取在 `backend/candidate_review.py`，分类结果展示在 `frontend/src/components/CandidateReviews.tsx`。

## B、C 如何对接

搜索页照常调用 `POST /api/chat` 并传 `summarize: true`。后端先完成各平台原有的检索、筛选和去重，然后每批最多把六条候选的标题和摘录交给知乎直答，最后生成综合建议。检索入口链接和官方风险提示沿用原有展示方式。

- `review_counts.total` 是本次进入逐条提取的候选数，`review_counts.reviewed` 是至少有一处原文依据通过核对的条数。
- 单条 `alerts[].reading` 包含内容类型 `category`、分类依据 `category_quote`、各字段的原文 `facts` 和判断说明 `assessment`。类型为 `listing`、`guide`、`mixed` 或 `unknown`。缺失字段表示待核实。模型超时、遗漏编号或没有可核对原文时，保留候选及来源链接，省略该条的 `reading`。
- `monthly_rent_sgd` 是原文能核实的月租；`known_monthly_sgd` 是加上已知固定附加费的月支出，可能不含按实分摊的水电。已知支出超过预算时标记 `over_budget` 并单独展示。房源卡按月租排序，并在原文提供时显示 `room_type`（房型）、`tenant_terms`（入住条件）、`availability`（挂牌或入住时间）和 `commute`（交通）。继续追问会带上此次检索中保留的房源，包括有明确招租依据的笔记。

## 如何验收

遇到知乎直答限流时，页面给出尚待处理的条数。服务在同一进程内最多保留 512 条已核对资料十分钟。稍后再次搜索时，来源、标题和摘录都相同的候选可以直接复用，预算按本次输入重算。

1. 按现有前后端说明启动，在后端配置 `ZHIHU_ACCESS_SECRET`，打开 `/?view=search`。输入“找 NUS 附近的单间，预算 1500 新币，要能炒菜”。展开一条结果的“查看摘录依据”，对照月租、做饭条件和原始链接。
2. 在仓库根目录用后端测试环境执行 `PYTHONPATH=backend:. python -m pytest -q backend/tests/test_candidate_review.py`。45 条固定样例分成八批，第 45 条的来源应能同时出现在综合建议和追问里。另有用例覆盖超预算、否定词、批次失败和跨来源误引。
