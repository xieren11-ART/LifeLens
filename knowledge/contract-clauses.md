# 合同鉴别：条款核对清单（D → C、B）

> 2026-12-02。A 点名"研究合同鉴别"，B 的 `ContractReview.tsx` 已定好数据形状，本文给后端每一类条款的**核对依据、官方锚点和追问话术**。

## 定位：首版做"条款核对"，不做"真伪鉴别"

- 输入：用户**粘贴的合同文字**（PDF 上传放第二版）。
- 输出：按条款类别逐条核对——合同里**找到了**就引用原文并提示该核什么；**没找到**就标"建议补充"。这正好对应产品原则"缺失信息主动提示"。
- 不做（手册红线）：判定合同无效/违法；替用户算期限或违约金；对"这条合不合法"下结论。手册原话："合同基础检查也先对准一个具体问题，例如从文本中引用实际写出的日期；缺日期时要求补充，避免替用户算出无法证实的期限。"

## 与 B 的 `ContractClause` 字段对齐

| B 的字段 | 由谁给 | 说明 |
| --- | --- | --- |
| `id` / `title` | 本文下方条款表 | 6 类，id 固定 |
| `risk` / `riskLabel` | 后端按规则映射 | 合同**缺**这条 → `medium`「建议补充」；合同**有**但命中红旗词 → `high`「待确认」；其余 `low` |
| `status` | 后端 | `未找到` / `待确认` / `已找到` |
| `originalQuote` | 后端 | **必须是合同原文里的连续片段**；找不到时为空且 `hasOriginal=false` |
| `why` | 本文「核什么」 | 一两句 |
| `officialTitle` / `officialSource` / `officialUrl` | 本文「官方锚点」 | 没有官方锚点的类别**留空**，不要填首页链接；B 现在假数据里的 `https://www.cea.gov.sg/` 必须换掉 |
| `negotiate` | 本文「追问话术」 | 用户可直接发给对方的一句英文 |

## 条款核对表

### 1. 租期与合规 `tenancy-compliance`

- 核什么：租期起止是否写明；组屋最短 6 个月；整套/房间人数是否超上限；出租的是否是 HDB 原始卧室（隔断房、客厅不能租）。
- 红旗词：`短租`、`3 个月`、`月付`、`隔断`、`客厅`、`床位`。
- 依据记录：`sg-hdb-rental-regulations`（官方）。
- 官方锚点：HDB · Regulations for Renting a Flat or a Bedroom from Open Market · https://www.hdb.gov.sg/renting-a-flat/renting-from-open-market/regulations
- 追问：*Could you confirm the lease start and end dates, and whether the room is an original HDB bedroom?*

### 2. 押金 `deposit`

- 核什么：押金金额、退还时间、可扣款的情形、扣款时是否提供单据；入住当天拍照留证。
- 红旗词：`不退`、`一律不退`、`概不退还`、`扣除全部`。
- 依据记录：`sg-deposit-return-checklist`（经验）；纠纷救济走 `sg-judiciary-small-claims-tenancy`（官方）。
- 官方锚点：State Courts · File a small claim · https://www.judiciary.gov.sg/civil/file-small-claim（作为 next_step，不作为条款本身的依据）
- 追问：*Could you confirm when the deposit will be returned, what deductions may apply, and whether receipts will be provided for any deduction?*

### 3. 提前解约与维修责任 `early-termination`

- 核什么：提前解约的通知期和费用；哪些情况（房屋无法居住）可以无责终止；维修费用由谁承担、租客单次承担上限（合同常写 minor repair 金额）。
- 红旗词：`提前终止`、`没收`、`全部押金`、`minor repair`、`无论何种原因`。
- 依据记录：`sg-early-termination-notice`（经验）。
- 官方锚点：无法规规定通知期；对照 CEA 模板中的终止条款（`sg-cea-tenancy-agreement-template`，官方）。
- 追问：*Could you clarify the notice period, any charges for ending the tenancy early, and whether I can terminate without penalty if the unit becomes uninhabitable?*

### 4. 费用与分摊 `utilities-and-fees`

- 核什么：租金之外还有哪些费用（水电、网络、管理费、空调清洗）；水电按实际用量还是按人头分摊；口头规则一律要求写进合同。
- 红旗词：`管理费`、`按人头`、`口头`、`另行收取`。
- 依据记录：`sg-house-rules-utilities`（经验）。
- 官方锚点：签约后 14 天内缴印花税——`sg-iras-lease-stamp-duty`（官方，作为"签约后待办"提醒，不是条款）。
- 追问：*Could you list all additional fees (utilities, internet, management, air-con servicing) and how utilities are split, in the contract?*

### 5. 同住人员与房屋规则 `occupants-and-house-rules`

- 核什么：同住人员名单、卫生间使用、房东是否进入公共空间、访客规则、作息限制。
- 红旗词：`同住`、`访客`、`禁止`、`留宿`、`房东进入`。
- 依据记录：`sg-occupants-visitors-rules`（经验）。
- 官方锚点：无；对照 CEA 模板中租客与使用条款。
- 追问：*Could you list all occupants and the house rules (guests, use of common areas, landlady access) in the contract?*

### 6. 模板对照 `template-reference`

- 核什么：合同与 CEA 模板相比缺了哪些常见条款（双方证件号、地址、租期、租金是否含水电、物品清单、通知期、立即终止情形）。
- 依据记录：`sg-cea-tenancy-agreement-template`（官方）。
- 官方锚点：CEA · Agreements and checklists · https://www.cea.gov.sg/real-estate-professionals/agreements-and-checklists/（页面标注 2026-08-14 更新）
- 不出 `negotiate`，只在页首给"下载模板对照"的链接。

## CEA 模板核实结果（B 假数据里那条）

- **存在。** CEA 页面"Tenancy agreement templates for residential properties"一节：*Contracting parties are free to negotiate the terms and conditions of the tenancy before entering into a tenancy agreement.* 下面有组屋版和私宅版两份 PDF；同页还有租客一侧的租房核对清单。
- B 现在填的 `officialUrl: https://www.cea.gov.sg/` 是首页，**不是来源**，换成上面那个页面。`officialTitle` 改成「CEA 租约模板（组屋 / 私宅）」。

## 缺失信息规则

- 条款类别在合同里**找不到**对应文字：`status=未找到`，`why` 写"合同里没有找到关于 X 的条款，建议补充"，`originalQuote` 留空。**不要替用户猜默认值**（例如"押金通常一个月"）。
- 找到了但只写了金额没写退还时间：`status=待确认`，只提示缺的那一项。
- 用户只贴了一页：在页首说明"只核对了粘贴的内容"。

## 红线

1. 不说合同无效、违法、不公平；只说"与常见做法不同，建议确认"。
2. 不替用户算通知期、违约金、退还日期。
3. 经验类记录只能标「网友经验」，不得标官方；页面里官方锚点和经验依据分开显示。
4. `originalQuote` 必须能在粘贴的原文里找到，找不到就留空。

## 给 C 的实现路径

1. 切片：按换行和编号（`1.`、`1.1`、`（a）`）把合同切成条款段。
2. 定位：每类条款用上表关键词在条款段里找；命中的段作为 `originalQuote`（截到 200 字以内）。
3. 取依据：对命中的段调 `search_records(段落)`，按返回记录的 `type` 分官方/经验填 `official*` 和 `why`。
4. 没命中的类别走"缺失信息规则"。
5. 模型只用来做第 1、2 步的切片和改写，依据和链接一律从记录取——和现有 `/api/analyze` 的原则一致。
