import { useState } from 'react'
import { listingChinese } from './listingChinese'

type Reading = {
  category: 'listing' | 'guide' | 'mixed' | 'unknown'
  category_quote: string
  facts: Record<string, string>
  translations?: Record<string, string>
  assessment: string
  monthly_rent_sgd?: number
  known_monthly_sgd?: number
  over_budget?: boolean
}

export type ResultAlert = {
  message: string
  sources: { type?: string; title?: string; url?: string }[]
  reading?: Reading
}

export type ReviewCounts = { total: number; reviewed: number; rate_limited?: number }

const fieldNames: Record<string, string> = {
  location: '地点', rent: '月租', fees: '附加费用', utilities: '水电', cooking: '做饭', author: '作者自述', tip: '经验摘录',
  room_type: '房型', tenant_terms: '入住条件', availability: '挂牌或入住时间', commute: '交通',
}
const sourceNames: Record<string, string> = {
  listing: '房源挂牌', xiaohongshu_note: '小红书', xiaohongshu_guide: '小红书', xiaohongshu_listing: '小红书', experience: '知乎',
}

function Evidence({ reading, originalTitle }: { reading?: Reading; originalTitle?: string }) {
  return <details>
    <summary>查看摘录依据</summary>
    {originalTitle && <p>原始标题 · {originalTitle}</p>}
    {reading?.category_quote && <p>分类依据 · {reading.category_quote}</p>}
    {Object.entries(reading?.facts || {}).map(([field, value]) =>
      <p key={field}>{fieldNames[field] || field} · {value}</p>)}
  </details>
}

export function isListing(alert: ResultAlert) {
  return ['listing', 'xiaohongshu_listing'].includes(alert.sources[0]?.type || '')
    || alert.reading?.category === 'listing' || alert.reading?.category === 'mixed'
}

const formatSgd = new Intl.NumberFormat('en-SG', { maximumFractionDigits: 2 })

function listingCard(item: ResultAlert) {
  const { sources: [source], reading, message } = item
  const facts = reading?.facts || {}
  const propertyGuru = /^https:\/\/(?:www\.)?propertyguru\.com\.sg\//i.test(source.url || '')
  const labels = propertyGuru ? message.split(' · ') : []
  let rent = reading?.monthly_rent_sgd ?? null
  if (rent === null && facts.rent && reading?.known_monthly_sgd != null) {
    // Older replies expose the verified rent quote and a total that can include fees.
    const amount = /(?:S\$|SGD)\s*([\d,]+(?:\.\d+)?)|([\d,]+(?:\.\d+)?)\s*(?:新币|新元|坡币|SGD)/i.exec(facts.rent)
    if (amount) rent = Number((amount[1] || amount[2]).replace(/,/g, ''))
  }
  if (rent === null && !facts.rent) {
    const priceLabels = source.type === 'xiaohongshu_listing' ? message.split(' · ') : labels
    const price = priceLabels.find(part => /^S\$[\d,]+(?:\.\d+)?\/月$/.test(part))
    if (price) rent = Number(price.slice(2, -2).replace(/,/g, ''))
  }
  const indexedLabels = labels.filter(part => part && !part.startsWith('S$') && !part.includes('摘要') && !part.startsWith('挂牌未注明'))
  const display = (field: string) => listingChinese(facts[field], reading?.translations?.[field])
  const title = listingChinese(source.title, reading?.translations?.title)
  const meta = [display('room_type') || indexedLabels.find(v => v === '单间' || v === '整套'),
    display('location') || listingChinese(indexedLabels.find(v => v !== '单间' && v !== '整套')), display('tenant_terms')]
  const conditions = ['availability', 'commute', 'utilities', 'cooking', 'fees'].map(display)
  if (rent === null && facts.rent) conditions.unshift(display('rent'))
  if (!propertyGuru && !reading && message) conditions.push(message)
  if (reading?.known_monthly_sgd != null && reading.known_monthly_sgd !== rent) {
    conditions.push('已知每月支出 S$' + formatSgd.format(reading.known_monthly_sgd))
  }
  if (reading?.assessment) conditions.push(reading.assessment)
  const details = [...new Set(conditions.filter(Boolean))].filter(v => !meta.includes(v))
  return { source, title, reading, rent, meta: [...new Set(meta.filter(Boolean))].join(' · '), details,
    platform: propertyGuru ? 'PropertyGuru' : sourceNames[source.type || ''] }
}

function ListingGroup({ title, items, highlightLowest = false }: { title: string; items: ResultAlert[]; highlightLowest?: boolean }) {
  const [limit, setLimit] = useState(10)
  if (!items.length) return null
  const cards = items.map(listingCard).sort((a, b) => (a.rent ?? Infinity) - (b.rent ?? Infinity))
  const lowest = cards[0].rent
  const comparePrices = lowest !== null && cards.some(card => card.rent !== null && card.rent > lowest)
  return <section className="listing-results" aria-label={title}>
    <h2>{title}<span className="listing-count">{items.length} 套</span></h2>
    {comparePrices && <p className="listing-order">按月租从低到高排列</p>}
    <ul>{cards.slice(0, limit).map(({ source, title: displayTitle, reading, rent, meta, details, platform }) =>
      <li key={source.url || source.title}>
        <h3>{displayTitle || '出租房源'}</h3>
        {rent === null ? <p className="listing-unpriced">月租待确认</p> :
          <p className={'listing-price' + (highlightLowest && comparePrices && rent === lowest ? ' lowest' : '')}>
            S${formatSgd.format(rent)}<span>/月</span>
          </p>}
        {meta && <p className="listing-meta">{meta}</p>}
        {details.length > 0 && <p className="listing-terms">{details.join(' · ')}</p>}
        {source.url && <a className="listing-source" href={source.url} target="_blank" rel="noreferrer"
          aria-label={`查看原房源：${source.title}`}>查看原房源 <span aria-hidden="true">↗</span></a>}
        {platform && <span className="listing-platform">{platform}</span>}
        {source.type?.startsWith('xiaohongshu_') && <a className="listing-secondary" target="_blank" rel="noreferrer"
          href={'https://www.xiaohongshu.com/search_result?' + new URLSearchParams({ keyword: source.title || '' })}>按标题搜索</a>}
        {(reading || displayTitle !== source.title) && <Evidence reading={reading} originalTitle={source.title} />}
      </li>)}</ul>
    {limit < cards.length && <button type="button" className="more-link" onClick={() => setLimit(n => n + 10)}>
      查看更多房源（{limit}/{cards.length}）</button>}
  </section>
}

export function ListingResults({ items }: { items: ResultAlert[] }) {
  return <>
    <ListingGroup title="本次查到的出租房源" items={items.filter(a => !a.reading?.over_budget)} highlightLowest />
    <ListingGroup title="已超预算的房源" items={items.filter(a => a.reading?.over_budget)} />
  </>
}
