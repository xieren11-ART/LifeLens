import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'

const vite = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
})
after(() => vite.close())
const { reviewChat, reviewContract, reviewViewing, withdrawnViewingDeposit } = await vite.ssrLoadModule('/src/assistant/review.ts')
const { listingReminders, toolReminders, mergeRecent } = await vite.ssrLoadModule('/src/assistant/reminders.ts')
const { pdfBodyLetters, addScannedText } = await vite.ssrLoadModule('/src/assistant/pdfText.ts')
const { completeViewingFindings } = await vite.ssrLoadModule('/src/assistant/viewingExtras.ts')
// The bookmark controls subscribe to browser storage events when the result components load.
globalThis.window = new EventTarget()
const { isListing } = await vite.ssrLoadModule('/src/components/CandidateReviews.tsx')
const { collectReadings } = await vite.ssrLoadModule('/src/components/RentalReadings.tsx')
delete globalThis.window

test('search estimates use only the matching source combination and warm up within 20–30 seconds', async () => {
  const { estimateSearchSeconds, rememberSearchDuration } = await vite.ssrLoadModule('/src/searchTiming.ts')
  const values = new Map()
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => values.get(key), setItem: (key, value) => values.set(key, value),
  } })
  try {
    const sources = ['experience', 'propertyguru']
    for (const ms of [54000, 38000]) rememberSearchDuration(sources, ms)
    const cold = estimateSearchSeconds(sources)
    assert.ok(Number.isInteger(cold) && cold >= 20 && cold <= 30)
    rememberSearchDuration(sources, 41000)
    assert.equal(estimateSearchSeconds([...sources].reverse()), 41)
    const separate = estimateSearchSeconds(['experience'])
    assert.ok(separate >= 20 && separate <= 30)
    for (const ms of [1000, 70000, 160000]) rememberSearchDuration(['propertyguru'], ms)
    const volatile = estimateSearchSeconds(['propertyguru'])
    assert.ok(volatile >= 20 && volatile <= 30)
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor)
    else delete globalThis.localStorage
  }
})

test('student safeguards cover omissions and apply local or shared-housing checks only when relevant', async () => {
  const { withStudentChecks } = await vite.ssrLoadModule('/src/assistant/studentViewingChecks.ts')
  const basic = withStudentChecks('', [])
  assert.deepEqual(basic.map(row => row.id), ['student-payment','student-repairs','student-sharing','student-cost','student-deposit','student-dates','student-escape'])
  assert(basic.every(row => !row.quote && row.sources.every(s => s.url.startsWith('https://')) && row.sources.length))
  const topics = [
    ['HDB 单间，二房东出租', ['hdb','sublet']], ['人在海外，要视频看房', ['remote']],
    ['公寓带空调', ['aircon']], ['室友和我合签一份租约', ['joint']],
    ['在伦敦租整套公寓', []], ['不是组屋，禁止转租', []], ['新加坡月租1600', []],
    ['单间，无空调', []], ['NUS 交换一学期', []], ['二房东转租。原租约禁止转租。', ['sublet']],
  ]
  for (const [text, expected] of topics) {
    const rows = withStudentChecks(text, [])
    assert.deepEqual(rows.filter(row => !basic.some(b => b.id === row.id)).map(row => row.id.slice(8)).sort(), expected.sort(), text)
    assert.deepEqual(withStudentChecks(text, rows), rows)
  }
  const existing = {id:'task-1', title:'核对押金退还与交接清单', status:'待确认', tip:'核对交接凭据', sources:[]}
  assert.match(withStudentChecks('HDB 卧室转租', []).find(row => row.id === 'student-sublet').tip, /HDB 不允许/)
  assert.match(withStudentChecks('不是组屋。这间公寓转租', []).find(row => row.id === 'student-sublet').tip, /业主书面同意/)
  const rows = withStudentChecks('普通房', [existing])
  assert.ok(rows.includes(existing) && !rows.some(r => r.id === 'student-deposit'))
})

test('pre-sign checks cover delayed repairs and the actual household without assuming a fee or an occupant', async () => {
  const { withStudentChecks } = await vite.ssrLoadModule('/src/assistant/studentViewingChecks.ts')
  const get = (text, id) => withStudentChecks(text, []).find(row => row.id === 'student-' + id)
  for (const text of ['', '房东说维修超过200新币他付，没说多快修', '月租 S$2000，设备看起来都很好']) {
    const repair = get(text, 'repairs')
    assert.match(repair.tip, /自付上限.*超出部分谁付/)
    assert.match(repair.tip, /多久回复和派人.*超时.*书面批准/)
    assert.match(repair.ask, /发票.*报销/)
    assert.doesNotMatch(repair.tip + repair.ask, /\d/)
  }
  for (const text of ['房东说只有女租客', '只招女生', '全女合租', 'Female tenants only', 'Women-only household']) {
    const sharing = get(text, 'sharing')
    assert.match(sharing.tip, /房东、家人.*常住.*固定留宿.*写进租约/)
    assert.match(sharing.ask, /有没有男性.*提前书面/)
  }
  const solo = get('整套独住，没有室友', 'sharing')
  assert.doesNotMatch(solo.tip + solo.ask, /男性|全女/)
  assert.match(solo.tip, /若有人同住/)
  const previous = { id:'student-sharing', title:'把实际同住人写下来', tip:'问清几位室友', status:'看房必问', sources:[] }
  const upgraded = withStudentChecks('房东说只有女租客', [previous])
  assert.equal(upgraded.filter(row => row.id === previous.id).length, 1)
  assert.match(upgraded.find(row => row.id === previous.id).tip, /固定留宿/)
  assert.deepEqual(withStudentChecks('房东说只有女租客', upgraded), upgraded)
  for (const [quote, title, id] of [
    ['维修超过200新币房东付', '确认维修响应时限与报修方式', 'student-repairs'],
    ['只有女租客', '核实实际同住人员性别与人数', 'student-sharing'],
  ]) {
    const task = {id:'task-0', title, quote, tip:'让出租方当面确认并写入附件。', status:'待确认', sources:[]}
    const rows = withStudentChecks(quote,[task])
    const merged = rows.find(row => row.id === task.id)
    assert.deepEqual(merged.viewingCheck, {id, listingAction:task.tip})
    assert.equal(merged.quote, quote)
    assert.ok(!rows.some(row => row.id === id))
    assert.deepEqual(withStudentChecks(quote, rows), rows)
  }
})

test('waiting tips show every linked Zhihu post once per round without repeating the preceding pair', async () => {
  const { drawLifeTips, singaporeLifeTips } = await vite.ssrLoadModule('/src/searchLifeTips.ts')
  const sources = new Set(singaporeLifeTips.map(tip => tip.url))
  assert.equal(sources.size, singaporeLifeTips.length)
  let previous = []
  for (let round = 0; round < 5; round++) {
    const seen = new Set()
    for (let i = 0; i < singaporeLifeTips.length; i += 2) {
      const urls = drawLifeTips().map(tip => tip.url)
      assert.equal(urls.length, 2)
      for (const url of urls) {
        assert.ok(['www.zhihu.com', 'zhuanlan.zhihu.com'].includes(new URL(url).hostname))
        assert.ok(!previous.includes(url) && !seen.has(url))
        seen.add(url)
      }
      previous = urls
    }
    assert.deepEqual(seen, sources)
  }
})

test('a price comparison in a guide stays in experience, and a rental offer appears in the list', () => {
  const guide = {
    message: '租房经验', sources: [{ type: 'experience', title: '新加坡租房攻略', url: 'https://example.com/guide' }],
    reading: { category: 'listing', category_quote: '价格：1700 新币/月', facts: {} },
  }
  const offer = {
    ...guide, sources: [{ type: 'experience', title: '金文泰单间转租', url: 'https://example.com/room' }],
    reading: { category: 'listing', category_quote: '现有房间转租', facts: { availability: '可以入住' } },
  }
  assert.equal(isListing(guide), false)
  assert.equal(isListing(offer), true)
  const readings = collectReadings([guide, offer], true, false, true)
  assert.deepEqual(readings.zhihu.map(item => item.source.url), [guide.sources[0].url])
  assert.equal(readings.count, 1)
})

test('the same official guide returned by two sources appears once with its official attribution', () => {
  const row = type => ({ message: '核对租约', sources: [{ type, title: 'CEA 租约模板', url: 'https://example.com/lease' }] })
  const readings = collectReadings([row('web_rental_guide'), row('rental_guide')], true, true, true)
  assert.deepEqual(readings.risks.map(item => item.source.type), ['rental_guide'])
  assert.equal(readings.count, 1)
})

test('existing viewing rows keep their ids and acquire only new, relevant on-site checks', () => {
  const source = '金文泰单间，每月 S$1,200。可以做饭，包水电，有独卫。照片里没看到窗户。'
  const base = reviewViewing(source)
  const full = completeViewingFindings(source, base)
  assert.deepEqual(full.slice(0, base.length), base)
  assert.deepEqual(full.slice(base.length).map(row => row.id), ['extra-drain', 'extra-damp'])
  assert(full.slice(base.length).every(row => row.status === '补充提醒' && source.includes(row.quote)))
  assert.equal(full.at(-1).quote, '照片里没看到窗户')
  assert.deepEqual(completeViewingFindings(source, full), full)
  const covered = [...base, { id:'old-test', title:'在浴室试水', tip:'检查地漏排水和水压。', status:'现场复核' }]
  assert(!completeViewingFindings(source, covered).some(row => row.id === 'extra-drain'))
})

test('preserves novel model suggestions and omits unrelated, duplicate and already-checked actions', () => {
  const base = [{ id:'task-0', title:'实测上课位置的网速', tip:'坐在书桌前开视频会议。', status:'待确认' }]
  const extra = { id:'task-1', title:'在室友同时上网时再打一次视频', tip:'约在室友常用网络的时段试一次。', status:'补充提醒' }
  assert.deepEqual(completeViewingFindings('有独卫，可以做饭，我只关心卧室网速。', [...base, extra, { ...extra, id:'duplicate' }]), [...base, extra])
  assert.deepEqual(completeViewingFindings('要写首诗', []), [])
  assert(!completeViewingFindings('独卫，已实测排水顺畅。', base).some(row => row.id === 'extra-drain'))
  assert(!completeViewingFindings('屋里禁止做饭。', base).some(row => row.id === 'extra-exhaust'))
  assert(!completeViewingFindings('上夜班，担心白天睡觉太吵。', base).some(row => row.id === 'extra-late-entry'))
  assert(completeViewingFindings('经常晚归。', base).some(row => row.id === 'extra-late-entry'))
  assert(!completeViewingFindings('经常晚归。', [{ ...base[0], tip:'请房东带你实测侧门门禁。' }]).some(row => row.id === 'extra-late-entry'))
  const commute = { ...base[0], title:'核实上课路线', tip:'实走从房源到校门的路线。' }
  const irrelevant = [
    { ...extra, title:'试夜间门禁与回家路线', tip:'晚上试门卡。', quote:'靠近学校' },
    { ...extra, title:'试淋浴地漏排水', tip:'打开花洒，观察积水。', quote:'靠近学校' },
  ]
  assert.deepEqual(completeViewingFindings('靠近学校', [commute,...irrelevant]), [commute])
})

test('page numbers and scanner stamps do not establish that a PDF page was read', () => {
  for (const label of ['Page 2 of 2', '第2页 / 共3页', '– 2 –', 'Scanned with CamScanner\nPage 2 of 2', 'TENANCY AGREEMENT']) {
    assert.equal(pdfBodyLetters(label), 0)
  }
  const clause = 'No pets.'
  assert.equal(pdfBodyLetters(clause), 6)
  assert.equal(addScannedText('Page 2 of 2', clause), clause)
  assert.equal(addScannedText('Rent is S$1,200.', 'Rent is S$1,200.\nNo pets.'), 'Rent is S$1,200.\nNo pets.')
})

test('replacing one conversation clears its withdrawn requests and preserves other conversations', () => {
  const other = {id: 'chat:b:reminder:payment'}
  const same = {id: 'chat:a:reminder:payment'}
  const later = {id: 'chat:a:reminder:agent'}
  const legacy = {id: 'chat:payment'}
  const before = [same, other, legacy]
  assert.deepEqual(mergeRecent(before, [], 'chat:a:reminder:'), [other, legacy])
  assert.deepEqual(mergeRecent(before, [later], 'chat:a:reminder:'), [later, other, legacy])
  assert.equal(mergeRecent(before, []), before)
})

test('a confirmed withdrawal supersedes a stale model alert but keeps unrelated findings', async t => {
  const { analyzeConversation } = await vite.ssrLoadModule('/src/assistant/chatReview.ts')
  const original = '中介：先转 S$300 订金才能安排看房。'
  const address = '我：请提供中介的注册号码。'
  const correction = '中介：刚才的订金要求已经取消。无需付款，周六来看房。'
  const text = [original, address, correction].join('\n')
  t.mock.method(globalThis, 'fetch', async () => Response.json({provider: 'deepseek', observations: [
    {topic: 'payment', stance: 'check', quote: original, explanation: '看房前要转订金。', ask: ''},
    {topic: 'agent', stance: 'unclear', quote: address, explanation: '还在等注册号码。', ask: ''},
  ]}))
  const result = await analyzeConversation(text, new AbortController().signal)
  assert.equal(result.findings[0].quote, correction)
  assert.equal(result.findings[0].status, '对话已说明')
  assert.deepEqual(result.reminders.map(f => f.id), ['chat:agent'])
  assert(!reviewChat(text).some(f => f.id === 'payment'))
  for (const tail of [
    '租客：刚才的订金要求已经取消。无需付款。',
    '房东：刚才的订金要求已经取消。无需付款。',
    '中介：如果房东同意，刚才的订金要求就取消，无需付款。',
    '中介：刚才的订金要求已经取消。无需付款，不过要先转 100 新币订房。',
    '中介：刚才的订金要求已经取消。无需付款。请转 200 新币服务费。',
    correction + '\n中介：更正，先交 200 订金才能约看。',
  ]) assert.equal(withdrawnViewingDeposit(original + '\n' + tail), undefined)
})

test('NUS search reminders refer only to returned listings and deduplicate their URLs', () => {
  const listing = { message: '单间', sources: [{ type: 'listing', title: 'Clementi', url: 'https://example.com/room' }] }
  const reminders = listingReminders([listing, listing], 'NUS')
  assert.deepEqual(reminders.map(r => r.id), ['search:NUS:commute', 'search:NUS:utilities'])
  assert.deepEqual(reminders[0].sources, listing.sources)
  const complete = { ...listing, reading: { facts: { commute: '12 mins to NUS', utilities: 'utilities included' } } }
  assert.deepEqual(listingReminders([complete], 'NUS').map(r => r.id), ['search:NUS:availability'])
  assert.deepEqual(listingReminders([], 'NUS'), [])
})

test('an empty listing search retains its actual source status', () => {
  const status = { message: '房源搜索暂不可用', sources: [{ type: 'listing_search', title: '原站', url: 'https://example.com/search' }] }
  const [reminder] = listingReminders([], 'NTU', status)
  assert.equal(reminder.tip, status.message)
  assert.deepEqual(reminder.sources, status.sources)
})

test('recent reminders include viewing gaps and missing clauses without private input', () => {
  const viewing = toolReminders(reviewViewing('可以做饭。照片没看到窗户。'))
  assert(viewing.some(r => r.status === '信息缺失'))
  assert(!viewing.some(r => r.id === 'cooking'))
  assert(toolReminders(reviewContract('租期一年。')).some(r => r.status === '建议补充'))
  assert(toolReminders(reviewChat('先交300新币订金才能看房。')).every(r => !('quote' in r)))
  assert.deepEqual(toolReminders(reviewChat('不需要交订金，可以先看房。')), [])
})

// D's acceptance sentences in knowledge/test-table.md (PR #4).
const examples = [
  ['月租 1000 新币，先交 300 新币订金可以保留房源。', 'payment'],
  ['他说自己是持牌中介，我只有广告上的电话。', 'agent'],
  ['不必预付 300 新币订金，可先看房。', ''],
  ['不需要交订金，看房满意再说。', ''],
  ['月租 1000 新币，靠近学校，有空调。', 'address'],
  ['签了租约，听说要交印花税？', 'stamp'],
  ['这个组屋客厅打了隔断出租', 'partition'],
  ['房东不退押金怎么办', 'dispute'],
  ['押一付三，月租 1000', ''],
  ['合同里没写提前终止要扣多少', 'termination'],
  ['二房东说水电按人头分摊，还有管理费', 'fees'],
  ['签完合同房东才说还有两个男生同住', 'occupants'],
  ['想对照一下 CEA 的租约模板', 'template'],
  ['看房后再交订金。', ''],
  ['不用交订金，但要先转300才安排看房。', 'payment'],
]

for (const [text, expected] of examples) {
  test(text, () => {
    const findings = reviewChat(text)
    assert.deepEqual(findings.map(f => f.id), expected ? [expected] : [])
    for (const item of findings) assert.ok(text.includes(item.quote))
  })
}

test('a wrapped chat deposit request quotes the amount and separates the nearby sales pressure', () => {
  const text = [
    'Would it be possible to arrange a viewing this weekend?',
    'There are two other students interested in the room.',
    'If you really want it, you can transfer a $300\ndeposit tonight. Otherwise, I cannot guarantee it will still be available.',
  ].join('\n\n')
  const [payment, pressure] = reviewChat(text)
  assert.equal(payment.id, 'payment')
  assert.match(payment.quote, /\$300\s+deposit tonight/)
  assert.equal(pressure.id, 'pressure')
  assert.match(pressure.quote, /other students/)
  for (const item of [payment, pressure]) assert(text.includes(item.quote))
  assert.deepEqual(toolReminders([payment, pressure]).map(row => row.id), ['payment', 'pressure'])
})

test('English requests distinguish a transfer deadline from a viewing time or a declined deposit', () => {
  for (const text of [
    'Please send a booking fee by 8 pm.',
    'Please pay before viewing.',
    'You do not need to pay today, but please transfer the deposit tonight.',
  ]) assert.deepEqual(reviewChat(text).map(row => row.id), ['payment'], text)
  for (const text of [
    'You don’t need to transfer a $300 deposit tonight.',
    'Please pay the deposit after the viewing tonight.',
    'Can we view the room tonight and pay the deposit after signing?',
    'Can I transfer a deposit tonight?',
    'You are not required to pay the deposit today.',
    'Other students are interested. It is $950 per month including Wi-Fi.',
  ]) assert.deepEqual(reviewChat(text), [], text)
})

test('holding fee split into two OCR paragraphs still quotes the original instruction', () => {
  const sentence = 'Please send a S$200\n\nholding fee to reserve the room.'
  const text = 'Sunday works. ' + sentence + '\n10:16'
  const [finding] = reviewChat(text)
  assert.equal(finding?.id, 'payment')
  assert(text.includes(finding.quote))
  assert.match(finding.quote, /S\$200\s+holding fee to reserve/)
  assert.deepEqual(reviewChat("Don't send a S$200\n\nholding fee to reserve the room."), [])
  assert.deepEqual(reviewChat('Please send a photo.\n\nTenant: Do I need to pay a deposit before viewing?'), [])
})

test('questions about having to pay do not become requests to pay', () => {
  for (const who of ['I', '|', 'we']) {
    const question = 'Do ' + who + ' need to pay a deposit before the viewing?'
    assert.deepEqual(reviewChat(question + "\n\nNo, you don’t need to pay anything before the viewing."), [])
    const reply = 'Please transfer a $200 deposit before the viewing.'
    const [finding] = reviewChat(question + '\n\n' + reply)
    assert.equal(finding?.id, 'payment')
    assert(reply.includes(finding.quote))
  }
})

test('a partial lease quotes only supplied text and requests missing dates', () => {
  const text = '租期一年。押金一个月。'
  const rows = reviewContract(text)
  assert.equal(rows.find(f => f.id === 'tenancy-compliance').status, '待确认')
  assert.match(rows.find(f => f.id === 'deposit').tip, /退还时间/)
  for (const row of rows) {
    if (row.quote) assert.ok(text.includes(row.quote))
    else assert.equal(row.status, '建议补充')
  }
})

test('viewing questions remain gaps and confirmed facts go to on-site verification', () => {
  const rows = reviewViewing('包水电吗？可以做饭。')
  assert.equal(rows.find(f => f.id === 'cost').status, '信息缺失')
  assert.equal(rows.find(f => f.id === 'cooking').status, '现场复核')
})

test('contract readings follow the supplied clause in Chinese and English', () => {
  const depositUrl = 'https://www.zhihu.com/en/answer/1875806367'
  const repairsUrl = 'https://www.zhihu.com/en/answer/952344330'
  const cases = [
    ['退租时可以从押金扣除家具损坏费用。', 'deposit', depositUrl],
    ['The security deposit covers damage to furniture.', 'deposit', depositUrl],
    ['租客负责定期清洗空调。', 'early-termination', repairsUrl],
    ['The tenant is responsible for quarterly air-con servicing.', 'early-termination', repairsUrl],
    ['Minor repairs shall be paid by the tenant.', 'early-termination', repairsUrl],
  ]
  for (const [text, expectedId, url] of cases) {
    const rows = reviewContract(text)
    const matches = rows.filter(row => row.sources.some(s => s.type === 'zhihu'))
    assert.deepEqual(matches.map(row => row.id), [expectedId])
    assert(text.includes(matches[0].quote))
    assert(matches[0].sources.some(s => s.url === url && s.note))
  }
  const unrelated = reviewContract('提前退租需要书面通知。房内有空调。')
  assert(!unrelated.some(row => row.sources.some(s => s.type === 'zhihu')))
  const handover = reviewContract('The inventory is attached.').find(row => row.id === 'deposit')
  assert.equal(handover.status, '建议补充')
  assert.equal(handover.quote, undefined)
  assert(handover.sources.some(s => s.url === depositUrl))
})

test('PDF review keeps page provenance separate from text appended after the file', () => {
  const text = '【PDF 第 1 页】\nLease starts on 1 June 2026.\n【PDF 第 2 页】\nThe security deposit is refundable.\n【PDF 结束】\nUtilities are included.'
  const findings = reviewContract(text)
  assert.equal(findings.find(f => f.id === 'deposit').page, 2)
  assert.equal(findings.find(f => f.id === 'utilities-and-fees').page, undefined)
})

test('offline viewing checklist follows the listing subjects and keeps window uncertainty', () => {
  const a = reviewViewing('不是合住，有独卫，照片没看到窗户。')
  const b = reviewViewing('我上夜班，担心工地白天太吵。')
  assert.ok(a.some(f => f.id === 'bath' && f.status === '现场复核'))
  assert.ok(a.some(f => f.id === 'room' && f.status === '信息缺失'))
  assert.deepEqual(b.map(f => f.id), ['noise'])
})

test('local payment reminders follow the latest instruction and distinguish a hypothetical', () => {
  const cancelled = '中介：先交 S$300 才能约看房。\n中介：更正，取消刚才的付款要求，你不必付任何钱。'
  const hypothetical = '租客：如果有人让我先交 300 元才能看房，我可以拒绝吗？\n房东：我们不用交任何订金。'
  const english = 'Please send a $200 deposit to reserve the room. We withdraw the earlier payment request.'
  for (const text of [cancelled, hypothetical, english]) assert.deepEqual(reviewChat(text), [])
  for (const text of [cancelled + '\n中介：现在必须先转300才能看房。', english + ' Please send a $300 deposit tonight.']) {
    const [row] = reviewChat(text)
    assert.equal(row.id, 'payment')
    assert.match(row.quote, /300/)
  }
})

test('local review identifies third-party payments, metered fees and specific viewing needs', () => {
  assert.equal(reviewChat('押金请转给我表弟，合同收款人是我。')[0].id, 'payee')
  assert.equal(reviewChat('Air-con is billed separately using the meter.')[0].id, 'fees')
  const cases = [
    ['我要用轮椅，门宽没量过。', ['access', 'door-width']],
    ['客厅有房东自己的猫，我也想带一只猫。', ['pets']],
    ['卧室视频会议总是断线。', ['internet']],
  ]
  for (const [text, ids] of cases) {
    const rows = reviewViewing(text)
    assert.deepEqual(rows.map(r => r.id).sort(), [...ids].sort())
    assert(rows.every(r => text.includes(r.quote)))
  }
})
