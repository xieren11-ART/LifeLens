import { contractReadings, sources, viewingClauses, type Citation, type Finding } from './review'

const studentGuide: Citation = {
  title: '新加坡管理大学 · 校外住宿指引', type: 'university',
  url: 'https://matriculation.smu.edu.sg/masters/2025/january/resources/accommodation-matters',
}
const viewingGuide: Citation = {
  title: '拉夫堡大学 · 实地看房清单', type: 'university',
  url: 'https://www.lboro.ac.uk/media/media/services/studentservices/sass/82721%20Viewing%20a%20property%20Checklist.pdf',
}
const hdbGuide: Citation = {
  title: 'HDB · 如何核实授权租客登记', type: 'official',
  url: 'https://ask.gov.sg/hdb/questions/cmttq9jnq02964a01p8tgqa07',
}
const hdbMention = /组屋|\bHDB\b/i
const womenMention = /全女|纯女|女租[客户]|女房客|[只仅限].{0,6}(?:女生|女性|女士)|(?:女生|女性|女士).{0,4}(?:合租|优先|限定)|\b(?:female|women|ladies|girls?)\b/i
const privateTemplate: Citation = {
  title: 'CEA · 私宅租约模板（附表第 6、10 项及第 4.2 条）', type: 'official',
  url: 'https://isomer-user-content.by.gov.sg/71/60052678-1592-4904-b443-3269a655e0de/Tenancy%20Agreement%20Template%20for%20Private%20Residential%20Property.pdf',
}
const notHdb = /不(?:是|考虑|租)组屋|不是\s*HDB|not (?:an? )?HDB/i
const hdbSubletting: Citation = {
  title: 'HDB · 屋主出租组屋卧室的规定', type: 'official',
  url: 'https://www.hdb.gov.sg/managing-my-home/home-ownership/renting-out-a-flat-or-bedrooms/renting-out-bedrooms/regulations',
}

type Check = {
  id: string; title: string; action: string; references: Citation[]
  covered: RegExp[]; applies?: RegExp; exclude?: RegExp; priority?: boolean; ask?: string; relatedTitle?: RegExp
}
const checks: Check[] = [
  {
    id: 'payment', title: '付款前，核对房源和收款人',
    action: '看房前先别转留房费。实地核对房间、出租人身份和收款账户。若通过新加坡中介租房，用联系你的电话号码查 CEA 名册。',
    references: sources('cea-rental-scams'), covered: [/收款人|收款账户|payee/i, /核实身份|核对身份|名册|verify.{0,15}identity/i],
    priority: true,
  },
  {
    id: 'repairs', title: '设备坏了，谁付钱、最晚何时来修？',
    action: '把每次自付上限、超出部分谁付写进租约。再约定报修后多久回复和派人；超时找谁、谁能书面批准急修。',
    ask: '如果热水器坏了，报价超过上限，我和您各付多少？如果到了约定时间还没人来，我联系谁？能否先书面授权我找师傅，并约好凭发票多久报销？',
    relatedTitle: /报修|维修.{0,12}(?:费|流程|责任|时限|响应|超额|承担|派人)|(?:分摊|承担|约定).{0,5}维修/,
    covered: [/维修|报修|repairs?/i, /上限|超额|超出|threshold/i, /多久|时限|期限|响应时间|deadline/i, /逾期|超时|拖延|超期|过期|仍未|无人回应/i, /书面授权|书面同意|备用联系人|written consent/i],
    references: [privateTemplate], priority: true,
  },
  {
    id: 'sharing', title: '入住那天，这套房实际谁住？',
    action: '看房时逐间确认哪些空间归你用。若有人同住，问清房东、家人和其他租客谁常住、谁共用卫浴；把入住安排和换人前如何通知写进租约。',
    ask: '我搬来时，除了我还有谁住？有人固定留宿吗？哪些空间由我独用？如果以后有人搬进来，能约好提前书面通知我吗？',
    relatedTitle: /(?:同住|居住|入住)(?:人[员数]|成员|情况|的是谁)|谁.{0,3}(?:常住|同住)|全女|女租客|女性住户|室友.{0,5}(?:人数|构成|性别)/,
    covered: [/常住|实际居住|实际同住|实际住|住在这里|lives here/i, /家人|亲属|family/i, /卫浴|卫生间|浴室|bathroom/i, /书面通知|提前通知|事先通知|written notice/i],
    references: [privateTemplate, ...sources('occupants-visitors-rules')], priority: true,
  },
  {
    id: 'remote', title: '人在海外，先确认视频里就是要租的房',
    action: '约实时连线，让对方从楼号、门牌一路带到卧室。请当地可信的人代看，对照地址和房间照片再决定。',
    applies: /还在国内|尚未到达|人在海外|远程看房|视频看房|线上看房|virtual (?:tour|viewing)|video (?:tour|viewing)/i,
    covered: [/门牌|楼号|entrance|address/i, /视频|连线|连续|video/i],
    references: [{ title: '布里斯托大学 · 异地看房', type: 'university', url: 'https://www.bristol.ac.uk/accommodation/privately-rented/finding-private-accommodation/finding-properties-to-view/' }], priority: true,
  },
  {
    id: 'sublet', title: '接手别人租的房，先看转租授权',
    action: '请转租人出示原租约和业主书面同意，核对房间、剩余租期，以及押金交给谁、最后由谁退。',
    applies: /二房东|转租|接手.{0,8}(?:房|租约)|找人接盘|sublet(?:ting)?|sublease/i,
    exclude: /不(?:是|接受|允许|得|可|可以)转租|禁止转租|不是二房东|no sublet/i,
    covered: [/授权|书面同意|书面许可|written (?:permission|consent)/i, /转租|sublet/i],
    references: sources('cea-tenancy-agreement-template'), priority: true,
  },
  {
    id: 'hdb', title: '租组屋，确认本人会登记为租客',
    action: '请屋主说明这间房的 HDB 出租批准及你的登记安排。入住前核对批准资料，确认对应地址和租客。',
    applies: hdbMention, exclude: notHdb,
    covered: [/HDB|组屋/i, /批准|登记|授权租客|registered tenant/i], references: [hdbGuide], priority: true,
  },
  {
    id: 'cost', title: '把首月和以后每月的实付金额分开写',
    action: '请对方列一张报价单，把月租、账单包含范围、一次性管理费和中介费分开，写明哪些由你付。',
    covered: [/一次性|首月|one.off|upfront/i, /中介费|管理费|agent fee|admin fee/i], references: [studentGuide],
  },
  {
    id: 'deposit', title: '押金怎么退，先约好用什么作凭据',
    action: '问清退还时间、哪些损坏会扣钱。交钥匙时逐项拍下已有损坏，把照片和交接清单交双方书面确认。',
    covered: [/退还|退押金|refund/i, /交接清单|验房记录|inventory/i], references: [contractReadings.handover],
  },
  {
    id: 'dates', title: '用开学和离校日期对一次租期',
    action: '把入住和离校日期放到租约旁对照。若交换提前结束或要搬走，提前多久通知、剩余房租和押金怎么算？请对方写明。',
    covered: [/提前退租|提前解约|提前终止|early termination/i, /通知|notice/i], references: [studentGuide],
  },
  {
    id: 'escape', title: '从卧室走一次紧急离开的路线',
    action: '从房门走到楼梯或室外，看看出口是否被杂物堵住、从里面能否开门，再找一找烟雾报警器。',
    covered: [/疏散|逃生|紧急出口|消防通道|fire exit|escape route/i], references: [viewingGuide],
  },
  {
    id: 'joint', title: '合签一份租约，问清有人搬走时谁补租',
    action: '请对方在租约里指出每个人承担哪部分租金。如果室友欠租或中途离开，换人要谁同意、空档期谁付？',
    applies: /合签|联名(?:签|租)|共同签|一起签.{0,6}(?:约|合同)|joint tenancy|joint lease/i,
    exclude: /不是联名|不合签|not a joint/i,
    covered: [/欠租|空档期|rent arrears/i, /室友|合租人|housemate/i],
    references: [{ title: '布里斯托大学 · 合租合同', type: 'university', url: 'https://www.bristol.ac.uk/accommodation/privately-rented/finding-private-accommodation/tenancies-and-terms/' }],
  },
  {
    id: 'aircon', title: '空调保养和维修的钱由谁出？',
    action: '问清保养由谁预约、谁付钱，小额维修每次自付多少。把说好的金额和分工写下来。',
    applies: /空调|冷气|air[ -]?(?:con|conditioning)/i, exclude: /(?:没有|无|不装)空调|no air[ -]?con/i,
    covered: [/保养|servic(?:e|ing)/i, /谁付|费用|自付|承担|pay/i], references: [contractReadings.repairs],
  },
]

export const studentCheckVersion = 3
export function withStudentChecks(description: string, findings: Finding[]): Finding[] {
  const priority: Finding[] = []
  const remaining: Finding[] = []
  const existing = new Map(findings.map(row => [row.viewingCheck?.id ?? row.id, row]))
  const original = findings.filter(row => !row.viewingCheck && !checks.some(check => row.id === 'student-' + check.id))
  const clauses = viewingClauses(description)
  const isHdb = clauses.some(clause => hdbMention.test(clause) && !notHdb.test(clause))
  for (const check of checks) {
    const id = 'student-' + check.id
    const previous = existing.get(id)
    if (!previous && check.applies && !clauses.some(clause => check.applies!.test(clause) && !check.exclude?.test(clause))) continue
    const hdbSublet = isHdb && check.id === 'sublet'
    const women = check.id === 'sharing' && womenMention.test(description)
    if (!previous && !hdbSublet && !women && original.some(row => check.covered.every(pattern => pattern.test(row.title + ' ' + row.tip)))) continue
    let row: Finding = { id, title: check.title, tip: check.action, status: '看房必问', sources: check.references, ask: check.ask }
    if (women) {
      row.title = '「只招女生」和「全屋女性」要问清'
      row.tip = '看房时确认房东、家人、其他租客中谁常住，谁会固定留宿、共用卫浴。如果全女同住是你签约的条件，请把范围和换人前的通知约定写进租约。'
      row.ask = '您说的范围包括房东和家人吗？我入住时有没有男性常住或固定留宿、和我共用卫生间？如果住户安排有变，能提前书面告诉我吗？'
    }
    if (hdbSublet) {
      row.title = '先核实是不是组屋租客在转租'
      row.tip = 'HDB 不允许租客把组屋再租给别人。先问清是原租客代找下一位租客，还是由原租客收钱签约。直接与屋主核对出租批准和新租约后再决定。'
      row.sources = [hdbSubletting, hdbGuide]
    } else if (previous && check.id !== 'sharing' && check.id !== 'repairs') {
      // Older saved reports may have only their quotes, without the full listing context.
      row = previous
    }
    // Put the pre-sign question on the matching listing task. Keep its ID for saved ticks.
    const match = !previous && check.relatedTitle
      ? original.find(item => item.quote && check.relatedTitle!.test(item.title)) : undefined
    const linked = previous?.viewingCheck ? previous : match
    if (linked) {
      row.id = linked.id
      row.quote = linked.quote
      row.viewingCheck = linked.viewingCheck ?? { id, listingAction: linked.tip }
      if (match) original.splice(original.indexOf(match), 1)
    }
    if (check.priority) priority.push(row)
    else remaining.push(row)
  }
  return [...priority, ...original, ...remaining]
}
