import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { isListing, ListingResults, type ResultAlert, type ReviewCounts } from './CandidateReviews'
import { XiaohongshuNotes, isXiaohongshuAlert } from './XiaohongshuNotes'
import { AdviceBody, RentalFollowUp, type Advice } from './RentalFollowUp'
import { COLORS, PLATFORMS, SAMPLE_QUERY } from '../data'
import type { PlatformId } from '../data'
import {
  IconFilter,
  IconChevron,
  IconHistory,
  IconFile,
  IconPlus,
  IconPin,
  IconCheckBold,
  PlatformMark,
} from './Icons'

import { findCenter, type Place } from '../map/locations'

const AreaMap = lazy(() => import('../map/AreaMap'))

type HomeState = 'empty' | 'typed' | 'recognized'

const stateLabel: Record<HomeState, string> = {
  empty: '待输入',
  typed: '已输入待识别',
  recognized: '已识别',
}

function selectedSources(checked: Record<PlatformId, boolean>): string[] {
  const sources: string[] = []
  if (checked.xhs) sources.push('xiaohongshu')
  if (checked.zhihu) sources.push('experience', 'zhihu_knowledge')
  if (checked.propertyguru) sources.push('propertyguru')
  return sources
}

type ChatSource = { title?: string; url?: string; type?: string }

const REPLY_MARK = /(\*\*([^*]+)\*\*)|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)|(https?:\/\/[^\s<]+)/g

function renderReply(text: string): ReactNode[] {
  const nodes: ReactNode[] = []
  let last = 0
  let index = 0
  for (const match of text.matchAll(REPLY_MARK)) {
    const start = match.index ?? 0
    if (start > last) nodes.push(text.slice(last, start))
    if (match[2]) {
      nodes.push(<strong key={index}>{match[2]}</strong>)
    } else {
      const href = match[4] || match[5]
      const label = match[3] || href
      nodes.push(
        <a key={index} href={href} target="_blank" rel="noreferrer">
          {label}
        </a>,
      )
    }
    last = start + match[0].length
    index += 1
  }
  if (last < text.length) nodes.push(text.slice(last))
  return nodes
}

type Alert = ResultAlert
type SearchReply = { reply: string; alerts: Alert[]; summary?: Advice; batch_id?: string; review_counts?: ReviewCounts }

type SearchStage = 'sources' | 'review' | 'reviewed' | 'done'

async function readSearch(response: Response, show: (data: SearchReply, stage: SearchStage) => void) {
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new Error(typeof body.detail === 'string' ? body.detail : '搜索失败，请重试')
  }
  if (!response.headers.get('content-type')?.includes('application/x-ndjson')) {
    show(await response.json(), 'done')
    return
  }
  const reader = response.body?.getReader()
  if (!reader) throw new Error('无法读取搜索结果，请重试')
  const decoder = new TextDecoder()
  let buffer = ''
  let finished = false
  try {
    while (!finished) {
      const { value, done } = await reader.read()
      buffer += decoder.decode(value, { stream: !done })
      const lines = buffer.split('\n')
      buffer = done ? '' : lines.pop() || ''
      for (const line of lines) {
        if (!line.trim()) continue
        const frame = JSON.parse(line)
        if (frame.stage === 'error' || !Array.isArray(frame.result?.alerts)) throw new Error('搜索中断，可重新检索')
        show(frame.result, frame.stage)
        if (frame.stage === 'done') { finished = true; break }
      }
      if (done && !finished) throw new Error('搜索中断，可重新检索')
    }
  } finally {
    reader.releaseLock()
  }
}

function sourceLinks(sources: ChatSource[]) {
  const seen = new Set<string>()
  return sources.flatMap(({ url, title }) => {
    if (!url || !/^https?:\/\//i.test(url) || seen.has(url)) return []
    seen.add(url)
    return [<a key={url} href={url} target="_blank" rel="noreferrer">{title || url}</a>]
  })
}

function isZhihuExperience(source: ChatSource) {
  return source.type === 'experience' || source.type === 'experience_reading'
}

function zhihuGuideSection(alerts: Alert[]) {
  const links = sourceLinks(alerts.flatMap(a => a.sources.filter(isZhihuExperience)))
  const search = alerts.find(a => a.sources.some(s => s.type === 'experience_search'))
  if (!links.length && !search) return null
  return <section className="ai-summary zhihu-guides" aria-label="知乎租房攻略">
    <h2>知乎租房攻略</h2>
    {links.length > 0 && <div className="ai-links">{links}</div>}
    {search && <><p>{search.message}</p><div className="ai-links">{sourceLinks(search.sources)}</div></>}
  </section>
}

function Results({ result, zhihuGuides }: { result: SearchReply; zhihuGuides: ReactNode }) {
  const housing = result.alerts.filter(a => a.sources.some(s => s.type === 'listing_search'))
  const listings = result.alerts.filter(isListing)
  const knowledge = result.alerts.filter(a => a.sources[0]?.type === 'zhihu_knowledge')
  const guide = result.alerts.filter(a => a.sources.some(s => s.type === 'rental_guide'))
  const webGuides = result.alerts.filter(a => a.sources[0]?.type === 'web_rental_guide')
  const summary = result.summary
  const compact = summary && summary.status !== 'comparison' &&
    (housing.length > 0 || listings.length > 0 || summary.status === 'guide' || summary.status === 'listings')
  const summaryTitle = summary?.status === 'guide' || summary?.status === 'listings' ? '房源筛选结果'
    : summary?.status === 'extracts' ? '本次资料摘录' : 'LifeLens 租房建议'
  const guideLinks = sourceLinks([...webGuides, ...guide].flatMap(a => a.sources))
  const other = result.alerts.filter(a => !housing.includes(a) && !listings.includes(a)
    && !a.sources.some(s => isZhihuExperience(s) || s.type === 'experience_search') && a.sources[0]?.type !== 'zhihu_knowledge_status' && !knowledge.includes(a) && !guide.includes(a) && !webGuides.includes(a) && !isXiaohongshuAlert(a))
  const fallback = !result.summary && result.alerts.length === 0 ? result.reply : ''
  return (
    <div className="search-feedback" aria-live="polite">
      {summary && (!compact || summary.notice) && <article className="ai-summary rental-advice" aria-label={summaryTitle}>
        <h2>{summaryTitle}</h2>
        {compact ? <p>{summary.notice}</p> : <AdviceBody advice={summary} />}
      </article>}
      {zhihuGuides}
      <ListingResults items={listings} />
      {!listings.length && housing.map(a => <section key={a.message} className="ai-summary">
        <h2>房源检索结果</h2>
        <p>{a.message.replace(/^PropertyGuru · /, '')}</p>
        <div className="ai-links">{sourceLinks(a.sources)}</div>
      </section>)}
      <XiaohongshuNotes alerts={result.alerts} />
      {guideLinks.length > 0 && <section className="ai-summary">
        <h2>避坑指南</h2>
        <div className="ai-links">{guideLinks}</div>
      </section>}
      {knowledge.length > 0 && <section className="ai-summary" aria-label="知乎知识库">
        <h2>知乎知识库</h2>
        {knowledge.map(({ sources: [doc], message }, index) => <article key={index}>
          {doc.url ? <a href={doc.url} target="_blank" rel="noreferrer">{doc.title}</a> : <strong>{doc.title}</strong>}
          <p style={{ whiteSpace: 'pre-line' }}>{message}</p>
        </article>)}
      </section>}
      {(other.length > 0 || fallback) && <section className="ai-summary">
        <h2>分析与提醒</h2>
        {other.map((a, i) => <div key={i}><p>{renderReply(a.message)}</p><div className="ai-links">{sourceLinks(a.sources)}</div></div>)}
        {fallback && <p>{renderReply(fallback)}</p>}
      </section>}
    </div>
  )
}

// Page 3 SearchHome 三态：待输入 / 已输入待识别 / 已识别
export function SearchHome({ initial = 'empty', mapPlace }: { initial?: HomeState; mapPlace?: string }) {
  const [state, setState] = useState<HomeState>(initial)
  const [query, setQuery] = useState(initial === 'empty' ? '' : SAMPLE_QUERY)
  const [result, setResult] = useState<SearchReply | null>(null)
  const [mapSearch, setMapSearch] = useState<{ center: Place | null; reveal?: boolean } | null>(
    () => mapPlace ? { center: findCenter(mapPlace) ?? null, reveal: true } : null,
  )
  const input = useRef<HTMLTextAreaElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  const [pending, setPending] = useState(false)
  const [busyLabel, setBusyLabel] = useState('检索中…')
  const [notice, setNotice] = useState('')
  const [checked, setChecked] = useState<Record<PlatformId, boolean>>(
    Object.fromEntries(PLATFORMS.map((p) => [p.id, p.checked])) as Record<PlatformId, boolean>,
  )

  const recognized = state === 'recognized'
  const canAnalyze = query.trim().length > 0

  const anySource = Object.values(checked).some(Boolean)
  const zhihuGuides = result && checked.zhihu ? zhihuGuideSection(result.alerts) : null
  const sections = result ? [
    { label: '知乎经验', selector: '.zhihu-guides', visible: !!zhihuGuides },
    { label: '房源与月租', selector: '.listing-results', visible: result.alerts.some(isListing) },
    { label: '区域地图', selector: '.area-map-section', visible: checked.maps && !!mapSearch },
    { label: '小红书经验', selector: '.xhs-life', visible: result.alerts.some(a => a.sources[0]?.type === 'xiaohongshu_life') },
  ].filter(section => section.visible) : []

  const toggle = (id: PlatformId) => {
    setMapSearch(null)
    setChecked(prev => ({ ...prev, [id]: !prev[id] }))
    setState(query.trim() ? 'typed' : 'empty')
    setResult(null)
    setNotice('')
  }

  const handleInput = (value: string) => {
    request.current?.abort()
    setPending(false)
    setMapSearch(null)
    setQuery(value)
    setNotice('')
    setResult(null)
    setState(value.trim() ? 'typed' : 'empty')
  }

  const handleAction = async () => {
    const content = query.trim()
    if (!content || pending) return
    const sources = selectedSources(checked)
    const center = findCenter(content)
    setMapSearch(checked.maps ? { center: center ?? null } : null)
    setResult(null)
    if (!sources.length) {
      setState('recognized')
      return
    }
    const controller = new AbortController()
    request.current = controller
    setPending(true)
    setBusyLabel('检索中…')
    setNotice('')
    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' },
        signal: controller.signal,
        body: JSON.stringify({
          messages: [{ role: 'user', content }],
          summarize: true,
          sources,
        }),
      })
      await readSearch(response, (body, stage) => {
        if (controller.signal.aborted) return
        setResult(body)
        setState('recognized')
        if (stage === 'sources') setBusyLabel('正在搜索其他来源…')
        if (stage === 'review') setBusyLabel('正在核对资料…')
        if (stage === 'reviewed') setBusyLabel('正在整理建议…')
      })
    } catch (err) {
      if (!controller.signal.aborted) setNotice(err instanceof Error && !(err instanceof TypeError) ? err.message : '搜索连接中断，请重试')
    } finally {
      if (!controller.signal.aborted) setPending(false)
    }
  }


  return (
    <div className="home-page">
      <div className="home-scroll">
        <div className="home-content" ref={contentRef}>
          <div className="home-heading">
            <header className="home-header">
              <span className="brand">LifeLens</span>
              <button className="history-btn" aria-label="历史记录">
                <IconHistory size={23} color={COLORS.muted} />
              </button>
            </header>
            <div className="home-intro">
              <h1>发现你的新生活</h1>
              <p>从多个信息渠道，探索更多可能。</p>
            </div>
          </div>

          <section className="search-block">
            <div className={`composer ${recognized ? 'recognized' : ''}`}>
              <textarea
                className="query-textarea"
                ref={input}
                value={query}
                onChange={(e) => handleInput(e.target.value)}
                placeholder="例如：帮我找 NTU 附近、月租不超过 1200 新币的单间"
                aria-label="描述你的租房需求"
                rows={2}
              />
              <div className="composer-actions">
                {recognized && (
                  <button className="filter-btn" disabled={pending} onClick={() => { input.current?.focus(); input.current?.select() }}>
                    <IconFilter size={18} color={COLORS.muted} />
                    <span>修改需求</span>
                  </button>
                )}
                <button
                  className={`cta ${state === 'empty' || pending ? 'neutral' : 'primary'}`}
                  onClick={handleAction}
                  disabled={pending || !canAnalyze || !anySource}
                >
                  <span>{pending ? busyLabel : '开始检索'}</span>
                  <IconChevron size={15} color={state === 'empty' || pending ? COLORS.body : '#FFFFFF'} />
                </button>
              </div>
              {!anySource && <p className="composer-notice">请勾选至少一个检索来源。</p>}
              {notice && <p className="composer-notice">{notice}</p>}
            </div>
          </section>

          {sections.length > 0 && <nav aria-label="跳到搜索结果" className="result-jumps">
            {sections.map(({ label, selector }) => <button key={selector} type="button"
              onClick={() => contentRef.current?.querySelector(selector)?.scrollIntoView({ block: 'start' })}>{label}</button>)}
          </nav>}
          {checked.maps && mapSearch && <Suspense fallback={<p role="status">正在打开地图…</p>}>
            <AreaMap key={mapSearch.center?.id || 'choose'} initialCenter={mapSearch.center} reveal={mapSearch.reveal} />
          </Suspense>}
          {result && <Results result={result} zhihuGuides={zhihuGuides} />}

          <section className="sources-block">
            <h2 className="section-title">检索来源</h2>
            <div className="source-list">
              {PLATFORMS.map((p) => (
                <div className="source-row" key={p.id}>
                  <span className="source-mark">{p.id === 'maps' ? <IconPin size={30} color={COLORS.blue} /> : <PlatformMark platform={p.id} size={32} />}</span>
                  <div className="source-copy">
                    <strong>{p.id === 'maps' ? '区域地图' : p.name}</strong>
                    <span>{p.id === 'maps' ? '学校、租房区域与周边设施' : p.purpose}</span>
                  </div>
                  <div className="source-actions">
                    <button
                      className={`checkbox ${checked[p.id] ? 'on' : ''}`}
                      disabled={pending}
                      onClick={() => toggle(p.id)}
                      aria-label={`切换 ${p.id === 'maps' ? '区域地图' : p.name}`}
                      aria-pressed={checked[p.id]}
                    >
                      {checked[p.id] && <IconCheckBold size={14} color="#FFFFFF" />}
                    </button>
                    {p.id === 'maps' ? <button className="detail-link area-map-open" onClick={() => {
                      setChecked(prev => ({ ...prev, maps: true }))
                      setMapSearch({ center: findCenter(query) ?? null, reveal: true })
                      input.current?.closest('.home-content')?.querySelector('.area-map-section')?.scrollIntoView({ block: 'start' })
                    }}>看地图</button> : <button className="detail-link">详情</button>}
                  </div>
                </div>
              ))}
              <button className="import-row">
                <IconFile size={24} color={COLORS.blue} />
                <span>导入已有房源</span>
                <IconPlus size={18} color={COLORS.blue} />
              </button>
            </div>
          </section>
        </div>
      </div>
      <div className="kanshan-dock">
        <RentalFollowUp key={result?.batch_id || 'no-listings'} batchId={result?.batch_id}
          hasListings={!!result?.alerts.some(a => !a.reading?.over_budget && (
            ['listing', 'xiaohongshu_listing'].includes(a.sources[0]?.type || '') ||
            a.reading?.category === 'listing' || a.reading?.category === 'mixed'))}
          knowledgeEnabled={!!result?.alerts.some(a => a.sources[0]?.type === 'zhihu_knowledge_status')}
          initial={result?.summary} searchPending={pending} searchFinished={!!result && !pending}
          onGoToSearch={() => { input.current?.focus(); input.current?.scrollIntoView({ block: 'center' }) }} />
      </div>
      <span className="state-badge">{stateLabel[state]}</span>
    </div>
  )
}
