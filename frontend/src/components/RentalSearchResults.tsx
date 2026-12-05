import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { formatSgd, isListing, listingCard, ListingResults, type ResultAlert, type ReviewCounts } from './CandidateReviews'
import { AdviceBody, type Advice } from './RentalFollowUp'
import { collectReadings, RentalReadings, SourceLinks } from './RentalReadings'
import { isXiaohongshuAlert } from './XiaohongshuNotes'
import { IconBook, IconHome, IconPin, IconSparkle } from './Icons'
import { nearby, type Place } from '../map/locations'
import './search-results.css'

const lulu = new URL('../assets/profile-plan-fox.png', import.meta.url).href
export const AreaMap = lazy(() => import('../map/AreaMap'))

export type SearchReply = {
  currency_note?: string
  reply: string
  alerts: ResultAlert[]
  summary?: Advice
  batch_id?: string
  review_counts?: ReviewCounts
}
export type SearchMap = { center: Place | null; reveal?: boolean; focus?: Place }

const REPLY_MARK = /(\*\*([^*]+)\*\*)|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)|(https?:\/\/[^\s<]+)/g

function renderReply(text: string): ReactNode[] {
  const nodes: ReactNode[] = []
  let last = 0
  for (const match of text.matchAll(REPLY_MARK)) {
    const start = match.index ?? 0
    if (start > last) nodes.push(text.slice(last, start))
    nodes.push(match[2] ? <strong key={start}>{match[2]}</strong>
      : <a key={start} href={match[4] || match[5]} target="_blank" rel="noreferrer">{match[3] || match[5]}</a>)
    last = start + match[0].length
  }
  if (last < text.length) nodes.push(text.slice(last))
  return nodes
}

type ResultView = 'list' | 'map' | 'experience'

function scrollToResult(element: HTMLElement, offset = 0, smooth = false, onlyIfAbove = false) {
  const pane = element.closest<HTMLElement>('.home-scroll')
  const nested = pane && getComputedStyle(pane).overflowY !== 'visible' ? pane : null
  const distance = element.getBoundingClientRect().top - (nested?.getBoundingClientRect().top ?? 0) - offset
  if (onlyIfAbove && distance >= 0) return
  const behavior = smooth && !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'instant'
  if (nested) nested.scrollTo({ top: nested.scrollTop + distance, behavior })
  else window.scrollTo({ top: window.scrollY + distance, behavior })
}

export function RentalSearchResults({ result, query, withZhihu, withXhs, map, mapOnly, onFocusArea }: {
  result: SearchReply | null
  query: string
  withZhihu: boolean
  withXhs: boolean
  map: SearchMap | null
  mapOnly: boolean
  onFocusArea: (area: Place) => void
}) {
  const workspace = useRef<HTMLDivElement>(null)
  const controls = useRef<HTMLElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus({ preventScroll: true }) }, [])
  const [areaFilter, setAreaFilter] = useState<Place | null>(null)
  const alerts = result?.alerts ?? []
  const housing = alerts.filter(a => a.sources[0]?.type === 'listing_search')
  const cards = alerts.filter(isListing).map(listingCard)
  const candidates = cards.filter(c => !c.reading?.over_budget)
  const prices = candidates.flatMap(c => c.rent === null ? [] : [c.rent])
  const unclearTotal = candidates.filter(c => c.reading?.assessment === '每月总价待确认').length
  const extra = cards.length - candidates.length
  const hasHousing = cards.length > 0 || housing.length > 0
  const readings = collectReadings(alerts, withZhihu, withXhs, hasHousing)
  const summary = result?.summary
  const other = alerts.filter(a => !isListing(a) && !isXiaohongshuAlert(a) && !a.sources.some(s =>
    ['listing_search', 'experience', 'experience_reading', 'experience_search', 'zhihu_knowledge', 'zhihu_knowledge_status',
      'web_rental_guide', 'rental_guide'].includes(s.type || '')))
  const fallback = !summary && !alerts.length && result?.reply
  const analysis = summary && summary.status !== 'listings' && summary.points.length > 0
  const notices = [summary?.notice, result?.currency_note].filter(Boolean)
  const snapshot = candidates.length > 0 && candidates.every(c => c.source.snapshot_at)
  const areaCounts = new Map<string, number>()
  for (const { area } of cards) {
    if (area) areaCounts.set(area.id, (areaCounts.get(area.id) || 0) + 1)
  }
  const mapCenter = map?.focus && !nearby(map.center, 'area').some(p => p.id === map.focus?.id) ? map.focus : map?.center ?? null

  const jumps = [
    { title: '知乎经验', section: '.reading-zhihu', visible: !!(readings.zhihu.length || readings.search || readings.knowledge.length) },
    { title: '小红书经验', section: '.reading-xhs', visible: !!readings.xhs },
    { title: '避坑指南', section: '.reading-risk', visible: readings.risks.length > 0 },
  ].filter(item => item.visible)
  const hasExperience = jumps.length > 0 || !!(!hasHousing && analysis) || other.length > 0 || !!fallback
  const [view, setView] = useState<ResultView>(() => {
    if (mapOnly || map?.reveal) return 'map'
    return !hasHousing && hasExperience ? 'experience' : 'list'
  })
  const views = [
    { id: 'list', title: '列表', icon: IconHome, enabled: hasHousing || (!mapOnly && !hasExperience) },
    { id: 'map', title: '地图', icon: IconPin, enabled: !!map },
    { id: 'experience', title: '经验', icon: IconBook, enabled: hasExperience },
  ] as const

  function selectView(next: ResultView, fromCard = false) {
    setView(next)
    requestAnimationFrame(() => {
      if (fromCard) controls.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true })
      if (workspace.current) scrollToResult(workspace.current, 0, false, true)
    })
  }
  function jumpToReading(selector: string) {
    const card = workspace.current?.querySelector<HTMLElement>(selector)
    if (!card) return
    const title = card.querySelector('h2')
    if (title) {
      title.tabIndex = -1
      title.focus({ preventScroll: true })
    }
    scrollToResult(card, (controls.current?.offsetHeight ?? 0) + 8, true)
  }
  function showList(area: Place) {
    setAreaFilter(area)
    selectView('list', true)
  }
  function showMap(area: Place) {
    onFocusArea(area)
    selectView('map', true)
  }
  let headline: ReactNode
  if (hasHousing) headline = <><b>{candidates.length}</b> 套候选房源</>
  else if (readings.count) headline = <><b>{readings.count}</b> 条参考资料</>
  else if (mapOnly) headline = '查看租房区域'
  else headline = (analysis || fallback || other.length) ? '租房问题解读' : '本次未找到匹配资料'

  const method = result && (hasHousing && analysis || notices.length > 0) && <details className="report-method">
    <summary>{hasHousing && analysis ? 'Lulu 分析与检索说明' : '查看检索说明'}</summary>
    {hasHousing && analysis ? <AdviceBody advice={summary} /> : summary?.notice && <p>{summary.notice}</p>}
    {result.currency_note && <p>{result.currency_note}</p>}
  </details>

  return <div className="search-feedback search-report">
    <section className="result-overview" aria-label="本次搜索总览">
      <div className="overview-main">
        <div className="overview-copy">
          <div className="overview-top"><IconSparkle size={16} />Lulu 搜索结果</div>
          <h1 ref={heading} tabIndex={-1}>{headline}</h1>
          <p className="overview-query">{query}</p>
        </div>
        <img className="overview-lulu" src={lulu} alt="" draggable={false} />
      </div>
      {(prices.length > 0 || extra > 0 || hasHousing && readings.count > 0) && <dl className="overview-stats">
        {prices.length > 0 && <div><dt>最低挂牌月租</dt><dd>S${formatSgd.format(Math.min(...prices))}</dd></div>}
        {extra > 0 && <div><dt>超预算备选</dt><dd>{extra} 套</dd></div>}
        {hasHousing && readings.count > 0 && <div><dt>租房参考</dt><dd>{readings.count} 条</dd></div>}
      </dl>}
      {unclearTotal > 0 && <p className="overview-note">{unclearTotal} 套的每月总支出待确认，联系时可问清额外费用。</p>}
    </section>
    <div className="result-workspace" ref={workspace}>
      <nav className="result-nav" ref={controls} aria-label="搜索结果导航">
        <div className="results-view-switch" role="group" aria-label="结果视图">
          {views.map(({ id, title, icon: Icon, enabled }) => <button type="button" key={id}
            disabled={!enabled} aria-pressed={view === id} onClick={() => selectView(id)}><Icon size={17} />{title}</button>)}
        </div>
        {view === 'experience' && jumps.length > 0 && <div className="result-jumps" role="group" aria-label="跳到经验分类">
          {jumps.map(item => <button type="button" key={item.section} onClick={() => jumpToReading(item.section)}>{item.title}</button>)}
        </div>}
      </nav>
      {view === 'list' && <section className="result-panel" aria-label="房源列表">
        <h2>房源与月租</h2>
        {areaFilter && <p className="result-area-filter">{areaFilter.zh || areaFilter.name}区域 <button type="button" onClick={() => setAreaFilter(null)}>查看全部房源</button></p>}
        <ListingResults items={areaFilter ? cards.filter(c => c.area?.id === areaFilter.id) : cards} onShowArea={map ? showMap : undefined} />
        {!cards.length && housing.map(a => <section key={a.message} className="listing-search-status report-answer">
          <p>{a.message.replace(/^PropertyGuru · /, '')}</p><SourceLinks sources={a.sources} />
        </section>)}
        {!hasHousing && <p className="result-empty">还没有匹配的房源，可以调整预算或搜索区域再试。</p>}
        {cards.length > 0 && housing.some(a => a.sources[0]?.snapshot_at) && <SourceLinks sources={housing.flatMap(a => a.sources)} />}
        {snapshot && <p className="snapshot-note">以上为近期收录的挂牌，在租情况以原站为准。</p>}
        {method}
      </section>}
      {view === 'map' && map && <div className="result-panel">
        <Suspense fallback={<p role="status">正在打开地图…</p>}>
          <AreaMap key={map.focus?.id || mapCenter?.id || 'island'} initialCenter={mapCenter} initialSelection={map.focus}
            listingCounts={areaCounts} onShowListings={showList} />
        </Suspense>
      </div>}
      {view === 'experience' && <div className="result-panel result-readings">
        {!hasHousing && analysis && <section className="report-answer">
          <h2>Lulu 的解读</h2>
          <p className="answer-preview">{summary.points[0].text}</p>
          <details><summary>查看分析与来源</summary><AdviceBody advice={summary} /></details>
        </section>}
        <RentalReadings readings={readings} />
        {(other.length > 0 || fallback) && <section className="report-answer"><h2>分析与提醒</h2>
          {other.map((a, i) => <div key={i}><p>{renderReply(a.message)}</p><SourceLinks sources={a.sources} /></div>)}
          {fallback && <p>{renderReply(fallback)}</p>}
        </section>}
        {!hasHousing && method}
      </div>}
    </div>
  </div>
}
