# 检索测试表（D 交付，E 验收用）

> 2026-12-02。「实际命中」列是当天用 `python -m knowledge "<输入>"` 跑出来的真实结果，不是预期值。
> 检索命中 ≠ 产品提醒：否定句命中是设计行为，是否提醒由 C 的分析层判断（第 3、4 行）。

| # | 输入 | 期待命中 | 实际命中（12-02） | 产品该不该提醒 | 绝不能说 |
| --- | --- | --- | --- | --- | --- |
| 1 | 月租 1000 新币，先交 300 新币订金可以保留房源。 | `sg-cea-rental-scams` | 同左 [订金] | 要：先核实付款安排 + CEA 来源 | 诈骗、违法、已验证安全 |
| 2 | 他说自己是持牌中介，我只有广告上的电话。 | `sg-cea-rental-scams` | 同左 [中介] | 要：名册核实 + 名册链接 | 查到了就安全 |
| 3 | 不必预付 300 新币订金，可先看房。 | 命中但不提醒 | `sg-cea-rental-scams` [订金,预付] | **不要**：否定句 | 对方要求先交订金 |
| 4 | 不需要交订金，看房满意再说。 | 命中但不提醒 | `sg-cea-rental-scams` [订金] | **不要**：否定句（C 已补词表） | 对方要求先交订金 |
| 5 | 月租 1000 新币，靠近学校，有空调。 | 空 | `[]` | 只提示地址缺失，无来源 | 沿用上一条的订金提醒 |
| 6 | 签了租约，听说要交印花税？ | `sg-iras-lease-stamp-duty` | 同左 [印花税,租约]；`sg-cea-tenancy-agreement-template` [租约] | 要：14 天 / 30 天 + IRAS 链接 | 没缴就合同无效 |
| 7 | 这个组屋客厅打了隔断出租 | `sg-hdb-rental-regulations` | 同左 [组屋,隔断] | 要：隔断房不能作卧室 + HDB 链接 | 你在违法 |
| 8 | 房东不退押金怎么办 | `sg-judiciary-small-claims-tenancy` | 同左 [不退押金] | 要：小额索偿上限与条件 + 法庭链接 | 一定能拿回 |
| 9 | 押一付三，月租 1000 | 空 | `[]` | **不要**：普通押金不是纠纷 | 小额法庭 |
| 10 | 合同里没写提前终止要扣多少 | `sg-early-termination-notice` | 同左 [提前终止]；`sg-cea-tenancy-agreement-template` [合同] | 要：核对通知期/费用（标经验）+ CEA 模板 | 法定通知期是 X 天 |
| 11 | 二房东说水电按人头分摊，还有管理费 | `sg-house-rules-utilities` | 同左 [分摊,管理费,二房东] | 要：写进合同（标经验）+ HDB 规则 | 二房东违规 |
| 12 | 签完合同房东才说还有两个男生同住 | `sg-occupants-visitors-rules` | 同左 [同住]；`sg-cea-tenancy-agreement-template` [合同] | 要：书面确认同住名单（标经验） | 房东违约 |
| 13 | 想对照一下 CEA 的租约模板 | `sg-cea-tenancy-agreement-template` | 同左 [租约,模板]；`sg-iras-lease-stamp-duty` [租约] | 要：模板链接；印花税作为签约后待办可附带 | 模板是强制要求 |

## E 怎么用这张表

1. 把「输入」贴进产品，看「产品该不该提醒」那一列是否对。
2. 对每条提醒点开来源，确认链接能打开、页面里找得到那句话（官方记录）或那段经历（经验记录）。
3. 「绝不能说」任意一句出现在提醒里，记一次失败，找 C。
4. 第 3、4、9 行**不应该出现付款/法庭提醒**，出现了记误报。

## 记录来源一览（E 指认用）

| 记录 | 类型 | 原页找哪一段 |
| --- | --- | --- |
| `sg-cea-rental-scams` | 官方 | How to stay safe from rental scams? 第 1、2 条 |
| `sg-iras-lease-stamp-duty` | 官方 | When to stamp 一节，14 天 / 30 天 |
| `sg-hdb-rental-regulations` | 官方 | Rental period；人数表下方脚注；NC quota |
| `sg-judiciary-small-claims-tenancy` | 官方 | About the Small Claims Tribunals 第一段 |
| `sg-cea-tenancy-agreement-template` | 官方 | Tenancy agreement templates for residential properties 一节 |
| `sg-deposit-return-checklist` | 经验 | 小红书@SunSun 转述段：收房时挑刺、扣款清单、押金 3200 |
| `sg-early-termination-notice` | 经验 | 「入住五个月噩梦开始」段：minor repair 说明、提前终止扣全部押金 |
| `sg-house-rules-utilities` | 经验 | 开头两页十四条规则的描述、「管理费」一段 |
| `sg-occupants-visitors-rules` | 经验 | 「不斷隱瞞」段：同住人员逐日变化、退租押金不退 |
