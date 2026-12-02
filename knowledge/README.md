# knowledge/ 可检索资料（D）

| 文件 | 作用 |
| --- | --- |
| `records.json` | 可引用条目。只放 E 能在原网页指出支持段落的资料；待核查池不进这里 |
| `search.py` | 检索入口，C 从这里调用。`load_records` / `get_record` / `search_records` / `validate_records` |
| `__init__.py` | 导出上面前三个函数，`from knowledge import search_records` 即可用 |
| `__main__.py` | 命令行：`python -m knowledge "文字"` |
| `tests/test_search.py` | 原词 / 同义 / 无关三类问法、排序、校验、命令行复现 |
| `test-table.md` | 13 条输入 → 期待记录 → 实际命中 → 该不该提醒 → 绝不能说。E 验收直接用 |
| `contract-clauses.md` | 合同鉴别：6 类条款核对表（核什么 / 红旗 / 依据记录 / 官方锚点 / 追问话术），对齐 B 的 `ContractClause` |
| `zhihu-search.md` | 知乎搜索接入说明：命令、HTTP 契约、真实成功/失败返回、字段、红线、团队实际在用的能力 |

## 给 C：三步接上

1. 删除 `backend/knowledge.py`。它占用了 `knowledge` 这个模块名，不删的话 `knowledge/` 包导不进来。
2. `backend/pytest.ini` 改成 `pythonpath = . ..`（原来是 `pythonpath = .`）。
3. 启动命令不变，在仓库根目录执行 `python -m uvicorn main:app --app-dir backend --reload --port 8000`。
   `from knowledge import get_record, load_records, search_records` 三处 import 都不用改。

接口和原来一致，只有两点不同：`load_records()` 返回 list（原先是 tuple），并且每次调用重读文件，改完 `records.json` 不用重启。

2026-11-28 已用 C 分支 9cbeb11 的 `backend/` 加这份 `knowledge/` 验证：19 个测试通过，`/api/analyze` 返回的 `sources` 是 CEA 证据页和名册页。2026-11-30 起 C 的分支已直接使用本目录（删除了 `backend/knowledge.py`，规则模式走 `search_records`）。

## 命令行

在仓库根目录（Python 3.10+）：

```bash
python -m knowledge "月租 1000 新币，先交 300 新币订金可以保留房源。"
python -m knowledge --check
```

第一条的真实输出（2026-11-28）：

```json
[
  {
    "id": "sg-cea-rental-scams",
    "title": "Rental scams",
    "url": "https://www.cea.gov.sg/consumers/rental-scams/",
    "type": "official",
    "region": "SG",
    "topic": "看房前被要求付款时如何核实",
    "supports": "对方自称持牌中介时，可以用他广告上或联系用的电话号码在 CEA 公共名册搜索；搜不到中介个人页面，说明该号码没在 CEA 登记。",
    "deposit_supports": "看房或租房本身不需要先付款，可先和持牌中介实地看房确认房源存在。对先交订金只能提示值得先核实。",
    "applies_when": "对方自称中介",
    "does_not_apply_when": "房东自己出租",
    "page_updated": "2026-06-25",
    "verified_on": "2026-11-26",
    "next_step": {
      "title": "CEA Public Register（名册搜索，不是本条证据页）",
      "url": "https://eservices.cea.gov.sg/aceas/public-register/",
      "type": "official"
    },
    "keywords": ["订金", "中介", "预付", "付款"],
    "matched_keywords": ["订金"]
  }
]
```

`--check` 输出 `records.json 校验通过，共 N 条`（N 为当前记录数）；有问题时逐行列出并返回 1。

## 三类问法（测试用例）

| 类型 | 输入 | 期待 | 实际 |
| --- | --- | --- | --- |
| 原词 | 月租 1000 新币，先交 300 新币订金可以保留房源。 | `sg-cea-rental-scams`，命中「订金」 | 一致 |
| 同义 | 还没看房，对方就要求先付款。 | `sg-cea-rental-scams`，命中「付款」 | 一致 |
| 同义 | 他说自己是持牌中介，我只有广告上的电话。 | `sg-cea-rental-scams`，命中「中介」 | 一致 |
| 无关 | 月租 1000 新币，靠近学校，有空调。 | `[]` | `[]` |

否定句「不必预付 300 新币订金，可先看房。」同样命中——这是检索层的预期行为，见下面的边界。

## 测试

```bash
python -m pytest knowledge/tests -q      # 仓库根目录
python -m pytest -q                      # 或 cd knowledge 后
```

需要 `pytest`（8.x）。没有的话先 `python -m pip install pytest`。

## 边界

- 检索只做关键词包含匹配，不做语义判断。命中的记录要不要变成提醒、怎么说，由 C 的分析层决定。
- 无关问题返回 `[]`。不要为了有结果而硬塞一条链接。
- 每条命中 = 完整记录 + `matched_keywords`（说明为什么命中）。命中的关键词越多排越前，同分保持文件顺序。

## 加一条记录

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `id` | 是 | 稳定且唯一，如 `sg-cea-rental-scams` |
| `title` / `url` / `type` | 是 | 给前端的来源三件套。`type` 只能是 `official` 或 `experience` |
| `supports` | 是 | 这条资料能支持的一句结论，C 会原样放进 message |
| `keywords` | 是 | 检索词，非空字符串数组。同义词写在这里，不写进代码 |
| `region` / `topic` / `applies_when` / `does_not_apply_when` | 建议 | 适用范围，随命中一起返回 |
| `deposit_supports` | 可选 | 专门对应「先交订金」那句的结论 |
| `page_updated` / `verified_on` | 建议 | 页面标注更新日 ≠ 规定生效日；`verified_on` 是本人打开原页核查的日期 |
| `next_step` | 可选 | 用户可执行的下一步：`title` / `url` / `type` |

加完运行 `python -m knowledge --check`，会查重复 ID、缺字段、非法来源类型和写坏的链接。

待办：「定金」是「订金」的同义写法，可以加进 keywords；「押金」是正常费用，单独出现不应触发付款核实，加之前先想清楚。
