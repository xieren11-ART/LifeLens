import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { isListing, ListingResults, type ResultAlert, type ReviewCounts } from './CandidateReviews'
import { XiaohongshuNotes, isXiaohongshuAlert } from './XiaohongshuNotes'
import { AdviceBody, RentalFollowUp, type Advice } from './RentalFollowUp'
import { COLORS, PLATFORMS, SAMPLE_QUERY, PROFILE_PLAN } from '../data'
import type { PlatformId } from '../data'
import {
  IconFilter,
  IconHistory,
  IconFile,
  IconPlus,
  IconCheckBold,
} from './Icons'

import { findCenter, type Place } from '../map/locations'

const AreaMap = lazy(() => import('../map/AreaMap'))

// 检索来源 logo：四个真实品牌图标，按平台 ID 对应来源区四行
const SOURCE_LOGOS: Record<PlatformId, string> = {
  propertyguru: new URL('../assets/source-propertyguru.png', import.meta.url).href,
  maps: new URL('../assets/source-onemap.png', import.meta.url).href,
  xhs: new URL('../assets/source-xhs.png', import.meta.url).href,
  zhihu: new URL('../assets/source-zhihu.png', import.meta.url).href,
}

type HomeState = 'empty' | 'typed' | 'recognized'

// 顶部复用助手页同一套 LifeLens 字标与「拿放大镜看房」的 Lulu，不重新生成素材
const BRAND_WORDMARK = new URL('../assets/logo-assistant.png', import.meta.url).href
const BRAND_MASCOT = new URL('../assets/fav-mascot-candidate.png', import.meta.url).href

// 个人档案里目前只有学校字段（Singapore · NUS · 硕士），没有预算/通勤偏好，
// 因此快捷示例只按学校动态生成，其余保持通用表述，避免出现 NTU / NUS 不一致。
const SCHOOL = (PROFILE_PLAN.profile.split('·')[1] || 'NUS').trim()
const QUICK_QUERIES = [
  `${SCHOOL} 附近的单间`,
  '月租 S$1200 以内',
  '通勤 30 分钟以内',
  '适合学生的合租房',
]

const SOURCE_DESC: Record<PlatformId, string> = {
  propertyguru: '房源与租金信息',
  maps: '学校、租房区域与周边设施',
  xhs: '当地生活体验与租房攻略',
  zhihu: '租房经验与知识库',
}

function SearchGlyph({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="7" /><path d="m20 20-3.6-3.6" />
    </svg>
  )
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
              <span className="home-wordmark-wrap">
                <img className="home-wordmark" src={BRAND_WORDMARK} alt="LifeLens" />
              </span>
              <button className="history-btn" aria-label="历史记录">
                <IconHistory size={21} color={COLORS.muted} />
              </button>
            </header>
            <div className="home-intro">
              <div className="home-intro-copy">
                <h1>发现你的新生活</h1>
                <p>从多个信息渠道，探索更多可能。</p>
              </div>
              <img className="home-intro-mascot" src={BRAND_MASCOT} alt="" aria-hidden="true" />
            </div>
          </div>

          <section className="search-block">
            <div className={`composer ${recognized ? 'recognized' : ''}`}>
              <div className="composer-head">
                <span className="composer-guide">告诉 Lulu 你的租房需求</span>
                {recognized && (
                  <button className="filter-btn" disabled={pending} onClick={() => { input.current?.focus(); input.current?.select() }}>
                    <IconFilter size={15} color={COLORS.muted} />
                    <span>修改需求</span>
                  </button>
                )}
              </div>
              <textarea
                className="query-textarea"
                ref={input}
                value={query}
                onChange={(e) => handleInput(e.target.value)}
                placeholder={`例如：帮我找 ${SCHOOL} 附近、月租 1200 新币以内的单间`}
                aria-label="描述你的租房需求"
                rows={2}
              />
              <div className="quick-queries" aria-label="快捷搜索示例">
                {QUICK_QUERIES.map((item) => (
                  <button type="button" key={item}
                    onClick={() => { handleInput(item); input.current?.focus() }}>{item}</button>
                ))}
              </div>
              <button
                className={`cta ${pending ? 'loading' : state === 'empty' ? 'neutral' : 'primary'}`}
                onClick={handleAction}
                disabled={pending || !canAnalyze || !anySource}
              >
                <SearchGlyph size={18} />
                <span>{pending ? busyLabel : '开始检索'}</span>
              </button>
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
            <div className="sources-head">
              <h2 className="section-title">检索来源</h2>
              <span className="source-count">已选择 {Object.values(checked).filter(Boolean).length}/{PLATFORMS.length}</span>
            </div>
            <div className="source-list">
              {PLATFORMS.map((p) => (
                <div className="source-row" key={p.id}>
                  <span className="source-mark"><img className="source-logo" src={SOURCE_LOGOS[p.id]} alt="" /></span>
                  <div className="source-copy">
                    <strong>{p.id === 'maps' ? '区域地图' : p.name}</strong>
                    <span>{SOURCE_DESC[p.id]}</span>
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
                <IconFile size={22} color={COLORS.blue} />
                <span>导入已有房源</span>
                <IconPlus size={18} color={COLORS.blue} />
              </button>
            </div>
            <p className="source-note">保留信息来源，支持查看原始内容</p>
          </section>
        </div>
      </div>
      <div className={`kanshan-dock${pending || result ? '' : ' dock-hidden'}`}>
        <RentalFollowUp key={result?.batch_id || 'no-listings'} batchId={result?.batch_id}
          hasListings={!!result?.alerts.some(a => !a.reading?.over_budget && (
            ['listing', 'xiaohongshu_listing'].includes(a.sources[0]?.type || '') ||
            a.reading?.category === 'listing' || a.reading?.category === 'mixed'))}
          knowledgeEnabled={!!result?.alerts.some(a => a.sources[0]?.type === 'zhihu_knowledge_status')}
          initial={result?.summary} searchPending={pending} searchFinished={!!result && !pending}
          onGoToSearch={() => { input.current?.focus(); input.current?.scrollIntoView({ block: 'center' }) }} />
      </div>
    </div>
  )
}
