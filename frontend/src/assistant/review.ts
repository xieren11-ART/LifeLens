import contractReadings from '../../../knowledge/contract_readings.json'
import records from '../../../knowledge/records.json'

export const knowledge = records
export type Tool = 'chat' | 'contract' | 'viewing'
export const toolNames: Record<Tool, string> = { chat: '沟通分析', contract: '合同鉴别', viewing: '看房辅助' }
export type Citation = { title: string; url: string; type: string; note?: string }
export type Finding = {
  id: string
  title: string
  status: string
  quote?: string
  tip: string
  ask?: string
  viewingCheck?: { id: string; listingAction: string }
  page?: number
  summary?: string
  evidence?: { id: number; page: number | null; text: string }[]
  experience?: { answer?: string; title: string; url: string; passage: string; kind: string }
  sources: Citation[]
}
export function sources(...ids: string[]): Citation[] {
  return ids.flatMap((id) => {
    const r = knowledge.find((record) => record.id === 'sg-' + id)
    return r ? [{ title: r.title, url: r.url, type: r.type }] : []
  })
}
export const templateSource = sources('cea-tenancy-agreement-template')[0]
export { contractReadings }
const lines = (text: string) =>
  text
    .split(/[\n。；;！？!?]+|(?<=[a-z])\.\s+(?=[A-Z])/)
    .map((s) => s.trim())
    .filter(Boolean)
export function excerpt(line: string, pattern: RegExp) {
  const start = Math.max(0, line.search(pattern) - 45)
  return line.slice(start, start + 200)
}
const deposit =
  /订金|定金|押金|保留费|占位费|转账|付款|转钱|(?:转|付|交)\s*(?:S\$|SGD|¥)?\s*\d|deposit|transfer|pay\b/i
const demand =
  /先.{0,12}(?:交|付|转|汇)|预付|预交|交.{0,15}(?:才能|才给)|必须.{0,8}(?:交|付|转)|(?:交|转|付).{0,14}(?:订金|定金|才安排)/i
const denied =
  /(?:不用|不必|不需要|无需|不要|不收|不要求|别|不会要求).{0,15}(?:先|预|交|付|转|订金|定金|押金)|(?:no need|need not|don't|do not|never|no deposit).{0,32}(?:pay|transfer|deposit)?/i
const afterViewing =
  /(?:先看房|看房(?:满意)?(?:以?后|之后)).{0,8}(?:再|才|后|决定).{0,8}(?:付|交|转)|(?:pay|transfer).{0,25}(?:after|following) (?:the |your )?viewing/i

// Override a pre-viewing deposit alert only for an unconditional correction by the same labelled speaker.
export function withdrawnViewingDeposit(text: string) {
  const turns = text.trim().split(/\n(?=[^\n:：]{1,32}[:：])/u)
  const last = turns[turns.length - 1]
  const author = (turn: string) => /^(中介[甲乙丙]?|房东[甲乙丙]?|agent(?: [\w-]+)?|landlord(?: [\w-]+)?)\s*[:：]/i.exec(turn)?.[1].toLowerCase()
  const speaker = author(last)
  const prior = turns.slice(0, -1).filter(turn => author(turn) && /订金|定金|预付|留房费|deposit|holding fee/i.test(turn))
  if (!speaker || !prior.length || prior.some(turn => author(turn) !== speaker) || !prior.some(turn => /约看|看房|view(?:ing)?/i.test(turn))) return
  if (!/(?:撤回|取消|作废).{0,18}(?:订金|定金|付款要求|预付|留房费)|(?:订金|定金|付款要求|预付|留房费).{0,18}(?:取消|撤回|作废)|\b(?:withdraw|cancel)(?:led)?\b.{0,32}(?:deposit|payment|holding fee)/i.test(last) ||
    !/(?:不用|不需要|无需|不必)(?:先)?(?:付款|付钱|交钱|付任何钱)|看房.{0,6}前.{0,3}不收(?:钱|费|款)|\b(?:no (?:payment|deposit) (?:is )?(?:needed|required)|(?:don['’]t|do not) (?:need|have) to pay)/i.test(last)) return
  if (/[?？]|如果|除非|只要|是否|其中|只取消|还没|尚未|没有取消|不(?:能|会|可)?(?:取消|撤回)|但[是需仍要]|不过|仍要|还要|改(?:收|付|为)|\b(?:if|unless|but|instead|not (?:cancelled|withdrawn))\b/i.test(last)) return
  if (/已(?:经)?(?:转账|付了|交了)|退还|退款|两[套笔]|\b(?:refund|already (?:paid|sent))\b/i.test(text)) return
  const clauses = last.split(/[，,。；;！!.\n]/u)
  if (clauses.some(clause => /(?:转|交|付|汇|收).{0,12}(?:\d|费用|押金|定金|订金|服务费)|\b(?:pay|send|transfer|wire)\b/i.test(clause) &&
    !/取消|撤回|作废|无需|不用|不必|不收|不需要|\b(?:withdraw|cancel|no|not|don['’]t)\b/i.test(clause))) return
  return last
}

export function concernsWithdrawnDeposit(quote: string) {
  return /订金|定金|预付|留房费|deposit|holding fee/i.test(quote) &&
    /看房|约看|撤回|取消|作废|view(?:ing)?|withdraw|cancel/i.test(quote) &&
    !/已(?:经)?(?:转|付|交)|退款|退还|可退|不退|没收|扣除|收款人|手续费|服务费|决定|其他(?:人|租客)|refund|forfeit|\b(?:already (?:paid|sent)|another tenant|service fee|payee)\b/i.test(quote)
}

function englishPaymentFindings(text: string): Finding[] {
  // OCR can put the fee or its purpose in a new paragraph within the same bubble.
  // Split the original string so quotes keep its amounts, punctuation and line breaks.
  const turnBreak = /\n[ \t]*\n(?!\s*(?:deposit|holding fee|booking fee|to (?:reserve|secure|hold))\b)|\n(?=[\p{L}][\p{L} .'-]{0,28}[:：])|^[ \t]*\d{1,2}:\d{2}[ \t]*$|[!?;。！？；]|\.(?=\s|$)|\b(?:but|however)\b/imu
  const parts = text.split(turnBreak).map(part => part.trim()).filter(Boolean)
  const action = /\b(?:pay|send|transfer|wire)\b/i
  const money = /\b(?:deposit|payment|holding fee|booking fee|money|funds)\b|(?:\$|SGD\s*)\s*\d/i
  const deadline = /\b(?:tonight|today|now|immediately|by (?:noon|midnight|\d{1,2}(?::\d{2})?\s*(?:am|pm)))\b/i
  const advance = /\b(?:in advance|upfront|first|before (?:you |we |the |a )?(?:can |arrange )?(?:view(?:ing)?|see(?:ing)?|visit(?:ing)?)|(?:reserve|secure|hold) (?:the|this|your) (?:room|unit|flat))\b/i
  const negative = /\b(?:no (?:need|deposit|payment)|not (?:required to|asking you to) (?:pay|send|transfer|wire)|(?:don['’]t|do not|need not|never|can['’]t|cannot)(?: have to| need to)?\s+(?:pay|send|transfer|wire)|(?:deposit|payment) (?:is not|isn['’]t) (?:required|necessary))/i
  const afterInspection = /\b(?:after|following) (?:you |we |your |the |a )?(?:have )?(?:view|see|visit|sign|move[ -]in)|\b(?:view(?:ing)?|see (?:the|this) room) first/i
  const tenantOffer = /\b(?:i|we) (?:can|will|want to|would like to) (?:pay|send|transfer|wire)\b/i
  // A tenant asking whether payment is needed is not an instruction. OCR may read "I" as "|".
  const tenantQuestion = /\b(?:do|must|should|can|could|may|am|are)\s+(?:i|we|\|)\s+(?:(?:need|have|want|supposed|required|expected) to\s+)?(?:pay|send|transfer|wire)\b/i
  let index = -1
  for (const [i, part] of parts.entries()) {
    const sentence = part.replace(/\s+/g, ' ')
    if (/\b(?:I|we) (?:withdraw|cancel)(?:led)? (?:my |the |that |our )?(?:earlier |previous )?(?:payment|deposit|holding.fee) request|\b(?:no (?:deposit|payment) is (?:needed|required)|you (?:do not|don['’]t) (?:need|have) to pay anything) before (?:the )?viewing/i.test(sentence) &&
      !/\b(?:if|whether|can we|could we|do we|tenant:)\b/i.test(sentence)) {
      index = -1
      continue
    }
    const verb = sentence.match(action)
    if (!verb || negative.test(sentence) || afterInspection.test(sentence) || tenantOffer.test(sentence) || tenantQuestion.test(sentence)) continue
    const instruction = sentence.slice(verb.index)
    if ((money.test(instruction) && deadline.test(sentence)) ||
      (advance.test(instruction) && (money.test(instruction) || /^pay\b/i.test(instruction)))) index = i
  }
  if (index < 0) return []
  const request = parts[index]
  const findings: Finding[] = [{
    id: 'payment',
    title: deadline.test(request) ? '对方提出限时付款' : '看房前的付款要求',
    status: '建议核实', quote: excerpt(request, action),
    tip: '先约看房，核实出租方身份，再确认押金用途、退款条件和收款人。',
    ask: 'Could we view the room first and confirm the deposit terms in writing?',
    sources: sources('cea-rental-scams'),
  }]
  const scarcity = /\bother\s+(?:students|tenants|applicants|people)\s+(?:are\s+)?(?:interested|waiting)|\b(?:can['’]t|cannot)\s+guarantee\b[\s\S]{0,45}\bavailable\b/i
  const pressure = parts.slice(Math.max(0, index - 2), index + 3).find(part => scarcity.test(part) && !/\b(?:no|aren['’]t any)\s+other\b/i.test(part))
  if (pressure) findings.push({
    id: 'pressure', title: '对方在催你做决定', status: '建议核实', quote: excerpt(pressure, scarcity),
    tip: '对方提到房间可能留不住。可以要求确认可看房的时间，给自己留出核实和决定的时间。',
    sources: [],
  })
  return findings
}

export function reviewChat(text: string): Finding[] {
  const notes: Finding[] = []
  const sentences = lines(text)
  const add = (id: string, title: string, match: RegExp, tip: string, refs: string[], candidates = sentences) => {
    const sentence = candidates.find((s) => match.test(s))
    if (sentence)
      notes.push({
        id,
        title,
        status: '建议核实',
        quote: excerpt(sentence, match),
        tip,
        sources: sources(...refs),
      })
  }
  const clauses = text.split(/[，,。；;！!\n]+|(?<=[？?])|但是|不过|但(?=要|得|先)/).map(s => s.trim())
  const payment: string[] = []
  for (const [i, clause] of clauses.entries()) {
    if (/[？?]|假设|(?:如果|假如|要是)有人|要不要|用不用|需不需要/.test(clause)) continue
    if (!/租客[：:]|能否|可不可以|如果|假如|(?:没|不|别|不要)(?:有)?(?:取消|撤回|作废)/.test(clause) &&
      /(?:取消|撤回|作废)(?:刚才|之前|先前|原先|前面)?的?(?:预付|付款|订金|定金|留房费)(?:要求|安排)|看房前(?:不用|不必|无需|不需要)(?:交|付)(?:任何)?(?:钱|费用|订金|定金)/.test(clause)) {
      payment.length = 0
      continue
    }
    if (!denied.test(clause) && !afterViewing.test(clause) && demand.test(clause) &&
      (deposit.test(clause) || /才(?:能|给|安排|发)|保留房源/.test(clauses[i + 1] || ''))) payment.push(clause)
  }
  add(
    'payment',
    '看房前的付款要求',
    demand,
    '先暂停转账，实地看房并核实出租方身份、收款人和付款用途。',
    ['cea-rental-scams'],
    payment,
  )
  for (const finding of englishPaymentFindings(text)) {
    if (!notes.some(note => note.id === finding.id)) notes.push(finding)
  }
  add('payee', '核对第三方收款授权', /(?:押金|房租|租金).{0,10}转给(?:我|他|她)的?(?:亲戚|朋友|家人|表[兄弟姐妹]|同事)/,
    '请对方说明实际收款人与合同签约人的关系，并提供可核对的书面授权。', ['cea-rental-scams'],
    sentences.filter(s => !/(?:不用|不必|不要|禁止|不能).{0,10}转给/.test(s)))
  if (!notes.some(n => n.id === 'pressure')) add('pressure', '核实后再答复', /(?:今天|今晚|现在).{0,6}(?:必须|就要|就得).{0,5}(?:答复|决定|回复)/,
    '对方要求限时决定，可以先确认疑点，再给答复。', [])
  add(
    'agent',
    '用实际联系号码核实中介',
    /持牌中介|中介.{0,12}(?:电话|注册|号码)|property agent/i,
    '用对方实际联系你的电话号码在 CEA 公共名册查询，核对注册资料。',
    ['cea-rental-scams'],
  )
  if (notes.some((n) => n.id === 'agent')) {
    const register = knowledge.find((r) => r.id === 'sg-cea-rental-scams')?.next_step
    if (register) notes.find((n) => n.id === 'agent')!.sources.push(register)
  }
  if (!/\d+\s*(?:号|路|街)|\d+\s+[A-Za-z]+\s+(?:St|Ave|Rd)|邮编.{0,5}\d{6}/i.test(text))
    add(
      'address',
      '通勤地点待确认',
      /靠近学校|离学校很近|near campus/i,
      '请对方提供门牌、邮编和校区入口，再查实际通勤路线。',
      [],
    )
  add(
    'stamp',
    '核对印花税办理时间',
    /印花税|stamp duty/i,
    'IRAS 区分签署地点。在新加坡签署一般为签署后 14 天内，在海外签署一般为文件送抵新加坡后 30 天内。请按实际情况核对。',
    ['iras-lease-stamp-duty'],
  )
  if (/组屋|\bHDB\b/i.test(text))
    add(
      'partition',
      '核对出租空间',
      /隔断|客厅|partition/i,
      '向出租方确认是否为 HDB 原始卧室，并核对 HDB 的出租规定。',
      ['hdb-rental-regulations'],
    )
  add(
    'dispute',
    '整理押金与扣款凭据',
    /不退(?:还)?押金|押金.{0,7}(?:被扣|不退|没收)|deposit.{0,16}(?:withheld|not returned)/i,
    '保留交接照片、扣款清单及收据。小额索偿一般适用于不超过两年的住宅租约，通常上限为 S$20,000，双方书面同意时为 S$30,000。可按法院条件核对是否适用。',
    ['deposit-return-checklist', 'judiciary-small-claims-tenancy'],
  )
  add(
    'termination',
    '把通知期与提前解约费用写清',
    /提前(?:终止|解约|退租)|early termination/i,
    '请对方列明通知期、扣费依据，以及维修期间无法居住时如何处理。',
    ['early-termination-notice', 'cea-tenancy-agreement-template'],
  )
  add(
    'fees',
    '确认费用分摊方式',
    /管理费|按人头|水电.{0,10}分摊|按表另付|administration fee|billed separately|metered separately/i,
    '请列明租金包含哪些费用，另付项目按什么单价或分摊方式结算，再核对账单。',
    ['house-rules-utilities', ...(/组屋|二房东|hdb/i.test(text) ? ['hdb-rental-regulations'] : [])],
  )
  add(
    'occupants',
    '书面确认同住人员',
    /同住|合住人数|其他住户|other occupants/i,
    '请确认签约时实际住几人、谁共用卫生间及访客安排，并留存书面记录。',
    ['occupants-visitors-rules'],
  )
  add(
    'template',
    '对照 CEA 租约模板',
    /租约模板|合同模板|tenancy template/i,
    '选组屋或私宅对应的模板，逐项比对双方约定。',
    ['cea-tenancy-agreement-template'],
  )
  return withdrawnViewingDeposit(text)
    ? notes.filter(f => !(['payment', 'pressure'].includes(f.id) && concernsWithdrawnDeposit(f.quote || '')))
    : notes
}

type Clause = {
  id: string
  title: string
  terms: RegExp
  concern: RegExp
  check: string
  ask: string
  refs: string[]
}
const repairTerms = /维修|修理|修缮|小修|空调.{0,12}(?:保养|清洗|维护)|(?:保养|清洗|维护).{0,8}空调|\brepairs?\b|air[- ]?(?:con(?:dition(?:er|ing)?)?|conditioning).{0,30}(?:servic|clean|maint)|(?:servic\w*|clean\w*|maintenance)\s+(?:of\s+)?(?:the\s+)?air[- ]?con/i
const earlyExitTerms = /提前.{0,4}(?:解约|终止|退租)|termination|notice period/i
const handoverTerms = /押金|保证金|入住交接|交接清单|物品清单|\bdeposit\b|\binventory\b|condition report/i
const clauses: Clause[] = [
  {
    id: 'tenancy-compliance',
    title: '租期与出租范围',
    terms:
      /租期|起租|到期|租赁期限|组屋|lease term|term of (?:the )?lease|term:\s*\d|commenc|tenancy period|lease starts/i,
    concern: /隔断|短租|客厅|床位|partition|(?:3|三)\s*个?月|月付/i,
    check: '核对起止日期和所租房间。组屋还需核对可出租卧室及人数。',
    ask: 'Could you confirm the start and end dates and which room is included?',
    refs: [],
  },
  {
    id: 'deposit',
    title: '押金',
    terms: /押金|保证金|security deposit|\bdeposit\b/i,
    concern: /不退|全部扣除|扣除全部|没收|non.refundable|forfeit/i,
    check: '核对金额、退还时间、可扣款情形及单据。',
    ask: 'When will my deposit be returned, and what receipts will you provide for deductions?',
    refs: ['deposit-return-checklist'],
  },
  {
    id: 'early-termination',
    title: '提前解约与维修责任',
    terms: new RegExp(earlyExitTerms.source + '|' + repairTerms.source, 'i'),
    concern: /全部押金|无论何种原因|没收|forfeit|minor repair/i,
    check: '核对通知期、退租费用及每次维修由谁承担。',
    ask: 'What notice and fees apply if I leave early, and who covers repairs?',
    refs: ['early-termination-notice', 'cea-tenancy-agreement-template'],
  },
  {
    id: 'utilities-and-fees',
    title: '费用与分摊',
    terms: /租金|月租|水电|管理费|网络费|电费|monthly rent|rent payable|stamp (?:fees?|dut(?:y|ies))|maintenance fees?|utilities|internet|wi-?fi|servicing/i,
    concern: /另行|口头|按人头|另收|额外|管理费|additional fee/i,
    check: '核对月租包含哪些费用，再确认另收项目的金额和承担方。',
    ask: 'Which fees are included in the rent, and how are the others split?',
    refs: ['house-rules-utilities'],
  },
  {
    id: 'occupants-and-house-rules',
    title: '同住人员与房屋规则',
    terms: /同住|访客|留宿|室友|房东进入|occupants?|visitors?|guests?|house rules/i,
    concern: /禁止|进入|随时|without notice/i,
    check: '核对同住人数、访客、共用空间及房东入内的安排。',
    ask: 'Who lives here, and what rules apply to guests and access to the room?',
    refs: ['occupants-visitors-rules'],
  },
]
function contractExcerpt(line: string, topic: RegExp) {
  if (line.length <= 300) return line
  let start = Math.max(0, line.search(topic) - 75)
  while (start > 0 && /[a-z0-9]/i.test(line[start - 1]) && /[a-z0-9]/i.test(line[start])) start--
  let end = Math.min(start + 300, line.length)
  while (end > start && /[a-z0-9]/i.test(line.charAt(end)) && /[a-z0-9]/i.test(line[end - 1])) end--
  return line.slice(start, end > start ? end : start + 300).trim()
}
export function reviewContract(text: string): Finding[] {
  const chunks = lines(text)
  return clauses.map((c) => {
    const matches = chunks.filter((s) => c.terms.test(s))
    const substantive = matches.filter(s => !/[:：]$/.test(s))
    const candidates = substantive.length ? substantive : matches
    const flagged = candidates.find((s) => c.concern.test(s))
    const quote = flagged || candidates.find(line => line.length > 24) || candidates[0]
    let missing = ''
    if (quote && c.id === 'deposit') {
      const timeline =
        /(?:退还|退回|返还|退回押金).{0,18}(?:日|天|周|月|后|前)|(?:日|天|周|月|退租时).{0,12}(?:退还|退回|返还)|return.{0,30}(?:days|weeks|within)|within.{0,20}(?:days|weeks)/i
      const depositClauses = chunks.filter(
        (s, i) => c.terms.test(s) || (i > 0 && c.terms.test(chunks[i - 1]) && /退还|退回|返还|return/i.test(s)),
      )
      if (!depositClauses.some((s) => timeline.test(s))) missing = '请补充押金的退还时间。'
    }
    if (quote && c.id === 'tenancy-compliance') {
      const date =
        /\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}月\s*\d{1,2}\s*[日号]|\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\b(?:\d{1,2}\s+[a-z]{3,9}|[a-z]{3,9}\s+\d{1,2}),?\s+\d{4}/gi
      const dates = text.match(date) || []
      if (dates.length < 2) missing = '请补充这段租期对应的起止日期，并核对出租范围。'
    }
    const references = sources(
      ...(c.id === 'tenancy-compliance' && /组屋|\bHDB\b/i.test(text) ? ['hdb-rental-regulations'] : c.refs),
    )
    let ask = c.ask
    if (c.id === 'deposit' && handoverTerms.test(text)) references.push(contractReadings.handover)
    if (c.id === 'early-termination' && matches.some(s => repairTerms.test(s))) {
      references.push(contractReadings.repairs)
      if (!matches.some(s => earlyExitTerms.test(s))) {
        ask = 'What is my limit per repair, who pays the balance, and who arranges and pays for air-con servicing?'
      }
    }
    return {
      id: c.id,
      title: c.title,
      status: !quote ? '建议补充' : flagged || missing ? '待确认' : '已找到',
      quote: quote && contractExcerpt(quote, flagged ? c.concern : c.terms),
      page: quote ? Number(Array.from(text.slice(0, text.indexOf(quote)).matchAll(/^【PDF (?:第 (\d+) 页|结束)】$/gm)).pop()?.[1]) || undefined : undefined,
      tip: missing || c.check,
      ask,
      sources: references,
    }
  })
}

// Offline checks apply only to details the user actually mentioned.
const viewingTopics = [
  ['room', '确认卧室的窗户和通风', /窗户|外窗|无窗|通风|windows?|ventilation/i, '请对方展示你要租的那间卧室，现场查看窗户朝向、能否打开和通风情况。'],
  ['noise', '在休息时段听噪音', /工地|施工|噪[音声]|夜班|吵|construction|noisy/i, '按你实际休息的时段去房间，关窗听一会儿，并问清噪音通常持续到什么时候。'],
  ['pets', '确认养宠许可', /宠物|养猫|养狗|有猫|有狗|带.{0,4}[猫狗]|房东.{0,5}[猫狗]|\bpets?\b/i, '看房前向房东确认书面养宠条件；若需要管理处同意，查看对这间房的具体答复。'],
  ['access', '实走无台阶的进屋路线', /轮椅|台阶|无障碍|坡道|wheelchair|step.free/i, '从楼外走到房间入口，确认台阶旁有没有可用的坡道或其他通道，以及电梯能否到达。'],
  ['door-width', '实测房门的通行净宽', /门(?:的)?(?:净)?宽|door(?:way)? width/i, '打开房门，量最窄处的实际净宽，与自己的通行需求对照。'],
  ['internet', '在卧室测试网络', /wi[\s‑-]?fi|网速|网口|网课|断线|视频会议|internet connection/i, '在要租的卧室用自己的设备连接网络，试一次视频通话，确认是否稳定。'],
  ['bath', '核对卫生间使用权', /独卫|卫生间|厕所|卫浴|bathroom|en.suite/i, '让房东指明这间卧室对应的卫生间，核对使用范围并试一下水压。'],
  ['people', '核对出租空间', /合住|合租|同住|独住|室友|合用|roommate|shared/i, '按描述对照实际出租的区域，看看卧室、厨房和入口分别由谁使用。'],
  ['address', '实走到学校的路线', /学校|校区|通勤|地铁|步行|campus|station|\b(?:NUS|NTU|MRT)\b/i, '用具体门牌和你的目的地规划路线，按平常出发时间走一遍。'],
  ['cost', '核对月租及账单范围', /月租|租金|每月|水电|电费|rent|utilities|S\$/i, '对照报价逐项确认月租、包含的账单，以及是否有使用上限。'],
  ['cooking', '查看实际可用的厨房', /做饭|轻煮|开火|炒菜|cook|厨房/i, '让对方说明允许的烹饪方式，现场查看可用的灶具和储物空间。'],
  ['handover', '记录交接和维修安排', /交接|维修|漏水|家具|损坏|inventory|repairs?/i, '请对方一起检查原文提到的设施，拍下现状并记下由谁处理。'],
] as const

export function viewingClauses(text: string) {
  return text.split(/[\n，。；;！!]|,(?!\d)|(?<=[?？])/u).map(s => s.trim()).filter(Boolean)
}
export function reviewViewing(text: string): Finding[] {
  const clauses = viewingClauses(text)
  const unknown = /吗|是否|能否|没看到|没拍到|不清楚|不知道|待确认|没说|不确定|担心|先问|想带|没量|断线|未知|却说|[？?]/
  const findings: Finding[] = []
  for (const [id, title, pattern, tip] of viewingTopics) {
    const matches = clauses.filter(line => pattern.test(line))
    if (!matches.length) continue
    const quote = matches.find(s => unknown.test(s)) || matches[0]
    findings.push({id, title, quote, tip, status: unknown.test(quote) ? '信息缺失' : '现场复核', sources: []})
  }
  return findings.sort((a, b) => Number(a.status === '现场复核') - Number(b.status === '现场复核'))
}
