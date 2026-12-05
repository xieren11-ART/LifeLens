import type { ResultAlert } from '../components/CandidateReviews'
import type { Citation, Finding } from './review'

export function mergeRecent(previous: Finding[], findings: Finding[], replacePrefix?: string) {
  if (!findings.length && !replacePrefix) return previous
  const ids = new Set(findings.map(f => f.id))
  const keep = previous.filter(f => !ids.has(f.id) && !(replacePrefix && f.id.startsWith(replacePrefix)))
  if (!findings.length && keep.length === previous.length) return previous
  return [...findings, ...keep].slice(0, 20)
}

export function listingReminders(listings: ResultAlert[], area: string, searchStatus?: ResultAlert): Finding[] {
  const candidates = new Map<string, ResultAlert>()
  for (const listing of listings) {
    const url = listing.sources[0]?.url
    if (url && /^https?:\/\//i.test(url)) candidates.set(url, listing)
  }
  if (!candidates.size) {
    const source = searchStatus?.sources.find(s => s.type === 'listing_search' && /^https?:\/\//i.test(s.url || ''))
    if (!source || !searchStatus?.message) return []
    return [{
      id: 'search:' + area + ':retry', title: area + ' · 本次未取得可核对的房源', status: '房源搜索',
      tip: searchStatus.message, sources: [{ type: 'listing_search', title: source.title || '去原站查看', url: source.url! }],
    }]
  }

  const findings: Finding[] = []
  const add = (topic: string, title: string, tip: string, rows: ResultAlert[]) => {
    if (!rows.length) return
    const sources: Citation[] = rows.slice(0, 3).map(({ sources: [source] }) => ({
      type: 'listing', title: source.title || '查看房源', url: source.url!,
    }))
    findings.push({ id: 'search:' + area + ':' + topic, title: area + ' · ' + title, status: '房源搜索', tip, sources })
  }
  const all = [...candidates.values()]
  const overBudget = all.filter(row => row.reading?.over_budget)
  add('budget', '核对每月总支出', '这些房源的已知月支出超过了本次预算，联系前先核对月租和附加费用。', overBudget)
  const eligible = all.filter(row => !row.reading?.over_budget)
  const known = (row: ResultAlert) => [row.message, ...Object.values(row.reading?.facts || {})].join(' ')
  if (area !== '新加坡') {
    const unverified = eligible.filter(row => {
      const commute = row.reading?.facts?.commute || ''
      return !commute.toLowerCase().includes(area.toLowerCase()) || !/\d+\s*(?:分钟|分[鐘钟]|mins?|minutes?)/i.test(commute)
    })
    add('commute', '看房前核对通勤', '从房源门牌到你要去的具体地点查一次路线，确认上课时段需要多久。', unverified)
  }
  const utilities = eligible.filter(row => !row.reading?.facts?.utilities &&
    !/包水电|水电.{0,3}(?:全包|包含|自付|另付|分摊)|utilities (?:are )?(?:included|excluded)|all[- ]inclusive/i.test(known(row)))
  add('utilities', '问清水电怎么算', '这批房源中有挂牌摘要未写明水电计费方式。约看前问清月租包含哪些费用。', utilities)
  if (!findings.length) {
    add('availability', '约看前确认在租', '联系出租方确认这间房仍可看房，并核对最早可以入住的日期。', eligible)
  }
  return findings
}

export function toolReminders(findings: Finding[]): Finding[] {
  const actionable = ['待确认', '建议核实', '信息缺失', '建议补充', '重点风险', '签前待填']
  return findings.filter(f => actionable.includes(f.status)).map(({ quote: _quote, experience: _experience, evidence: _evidence, page: _page, ...finding }) => finding)
}
