import { SaveButton } from '../assistant/library'
import { listingChinese } from './listingChinese'
import { findCenter, type Place } from '../map/locations'
import { IconPin } from './Icons'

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
  highlights?: { text: string; focus: string }[]
  sources: { type?: string; title?: string; url?: string; snapshot_at?: string }[]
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

function Evidence({ reading, originalTitle, conditions }: { reading?: Reading; originalTitle?: string; conditions: string[] }) {
  return <details>
    <summary>挂牌细节与原文</summary>
    {conditions.map(text => <p key={text}>{text}</p>)}
    {originalTitle && <p>原始标题 · {originalTitle}</p>}
    {reading?.category_quote && <p>分类依据 · {reading.category_quote}</p>}
    {Object.entries(reading?.facts || {}).map(([field, value]) =>
      <p key={field}>{fieldNames[field] || field} · {value}</p>)}
  </details>
}

export function isListing(alert: ResultAlert) {
  const source = alert.sources[0]
  if (!source) return false
  if (source.type === 'listing' || source.type === 'xiaohongshu_listing') return true
  const reading = alert.reading
  if (reading?.category !== 'listing' && reading?.category !== 'mixed') return false
  // Area guides often quote room prices while comparing neighbourhoods.
  const guide = source.type === 'experience' && /攻略|指南|行情|租房经验|rental guide/i.test(source.title || '')
  const priceExample = /^\s*(?:价格|月租|参考价|租金|(?:monthly )?rent|price)\s*[:：]/i.test(reading.category_quote)
  if (guide && priceExample && !reading.facts?.availability) {
    return /招租|转租|寻租客|可入住|可约看房|for rent|available (?:now|from)/i.test(reading.category_quote + ' ' + source.title)
  }
  return true
}

export const formatSgd = new Intl.NumberFormat('en-SG', { maximumFractionDigits: 2 })
const previewCount = 3

export function listingCard(item: ResultAlert) {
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
  const display = (field: string) => listingChinese(facts[field]?.replace(/^\s*\*+\s*/, ''), reading?.translations?.[field])
  const rawTitle = source.title || ''
  const cleanTitle = propertyGuru ? rawTitle.replace(/(?:^|\s*[-–—|]\s*)Discrimination has no place on PropertyGuru\b.*$/i, '').trim() : rawTitle
  const title = listingChinese(cleanTitle, rawTitle === cleanTitle ? reading?.translations?.title : undefined)
  const addressArea = [cleanTitle, facts.location || ''].map(findCenter).find(place => place?.kind === 'area')
  const transitPlace = facts.commute ? findCenter(facts.commute) : null
  const area = addressArea || (transitPlace?.kind === 'area' ? transitPlace : null)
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
  return { source, title, reading, rent, area, transitArea: !addressArea && !!area, meta: [...new Set(meta.filter(Boolean))].join(' · '), details,
    platform: propertyGuru ? 'PropertyGuru' : sourceNames[source.type || ''] }
}

export type ListingCard = ReturnType<typeof listingCard>

function ListingGroup({ title, items, onShowArea, alternate = false }: {
  title: string; items: ListingCard[]; onShowArea?: (area: Place) => void; alternate?: boolean
}) {
  if (!items.length) return null
  const cards = [...items].sort((a, b) => (a.rent ?? Infinity) - (b.rent ?? Infinity))
  const rows = cards.map(({ source, title: displayTitle, reading, rent, area, transitArea, meta, details, platform }) =>
      <li key={source.url || source.title}>
        <div className="saveable-heading">
          <h3>{displayTitle || '出租房源'}</h3>
          {source.url && <SaveButton item={{id:'listing:'+source.url, category:'listing', title:displayTitle || source.title || '出租房源', detail:[rent===null?'月租待确认':'S$'+formatSgd.format(rent)+'/月',meta,...details].filter(Boolean).join(' · '), href:source.url}}/>}
        </div>
        {rent === null ? <p className="listing-unpriced">月租待确认</p> :
          <p className="listing-price">
            S${formatSgd.format(rent)}<span>/月</span>
          </p>}
        {meta && <p className="listing-meta">{meta}</p>}
        {details.length > 0 && <p className="listing-terms">{details.slice(0, 2).join(' · ')}</p>}
        <div className="listing-actions">
          {source.url && <a className="listing-source" href={source.url} target="_blank" rel="noreferrer"
            aria-label={`查看原房源：${source.title}`}>{platform || '原房源'} <span aria-hidden="true">↗</span></a>}
          {!source.url && platform && <span>{platform}</span>}
          {area && onShowArea && <button type="button" onClick={() => onShowArea(area)}><IconPin size={13} />{area.zh || area.name}{transitArea ? '交通周边' : '区域'}</button>}
        </div>
        {source.snapshot_at && <small>{source.snapshot_at} 收录</small>}
        {source.type?.startsWith('xiaohongshu_') && <a className="listing-secondary" target="_blank" rel="noreferrer"
          href={'https://www.xiaohongshu.com/search_result?' + new URLSearchParams({ keyword: source.title || '' })}>按标题搜索</a>}
        {(reading || displayTitle !== source.title || details.length > 2) && <Evidence reading={reading} originalTitle={source.title} conditions={details.slice(2)} />}
      </li>)
  return <section className={'listing-results' + (alternate ? ' listing-alternates' : '')} aria-label={title}>
    {(alternate || cards.every(c => c.source.snapshot_at)) && <h3 className="listing-group-title">{title}<span className="listing-count">{items.length} 套</span></h3>}
    {cards.length > 1 && cards[0].rent !== null && <p className="listing-order">按挂牌月租从低到高排列</p>}
    <ul>{rows.slice(0, previewCount)}</ul>
    {rows.length > previewCount && <details className="listing-more">
      <summary>
        <span className="when-closed">展开其余 {rows.length - previewCount} 套房源</span>
        <span className="when-open">收起房源</span>
      </summary>
      <ul>{rows.slice(previewCount)}</ul>
    </details>}
  </section>
}

export function ListingResults({ items, onShowArea }: { items: ListingCard[]; onShowArea?: (area: Place) => void }) {
  const candidates = items.filter(card => !card.reading?.over_budget)
  return <>
    <ListingGroup title={candidates.length && candidates.every(card => card.source.snapshot_at) ? '近期收录的房源' : '候选房源'}
      items={candidates} onShowArea={onShowArea} />
    <ListingGroup title="超预算备选" items={items.filter(card => card.reading?.over_budget)} onShowArea={onShowArea} alternate />
  </>
}
