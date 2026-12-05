import { backTo, go } from '../navigation'
import { useArchive } from '../assistant/archive'
import { rememberFindings, useStored } from '../assistant/library'
import { listingReminders } from '../assistant/reminders'
import { Suspense, useEffect, useRef, useState } from 'react'
import { isListing } from './CandidateReviews'
import { AreaMap, RentalSearchResults, type SearchMap, type SearchReply } from './RentalSearchResults'
import { RentalFollowUp } from './RentalFollowUp'
import { SearchLoading } from './SearchLoading'
import { SearchPanelDialog, useSearchHistory, type HistoryEntry, type SearchPanel } from './SearchPanels'
import { drawLifeTips, type LifeTip } from '../searchLifeTips'
import { estimateSearchSeconds, rememberSearchDuration } from '../searchTiming'
import { COLORS, PLATFORMS, SAMPLE_QUERY, SOURCE_LOGOS } from '../data'
import type { PlatformId } from '../data'
import {
  IconFilter,
  IconHistory,
  IconCheckBold,
} from './Icons'

import { findCenter } from '../map/locations'

type HomeState = 'empty' | 'typed' | 'recognized'

// 顶部复用助手页同一套 LifeLens 字标与「拿放大镜看房」的 Lulu，不重新生成素材
const BRAND_WORDMARK = new URL('../assets/logo-assistant.png', import.meta.url).href
const BRAND_MASCOT = new URL('../assets/fav-mascot-candidate.png', import.meta.url).href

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

type SearchStage = 'sources' | 'review' | 'reviewed' | 'done'

async function readSearch(response: Response, show: (data: SearchReply, stage: SearchStage) => void) {
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new Error(typeof body.detail === 'string' ? body.detail : '搜索失败，请重试')
  }
  if (!response.headers.get('content-type')?.includes('application/x-ndjson')) {
    const data = await response.json()
    if (!Array.isArray(data?.alerts)) throw new Error('未收到完整搜索结果，请重新检索')
    show(data, 'done')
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

// Page 3 SearchHome 三态：待输入 / 已输入待识别 / 已识别
export function SearchHome({ initial = 'empty', mapPlace, listingStep, previewEmptyFollowUp = false }: {
  initial?: HomeState
  mapPlace?: string
  listingStep?: 'editor' | 'result'
  previewEmptyFollowUp?: boolean
}) {
  const archive = useArchive()
  const school = archive.school.trim() || 'NUS'
  const quickQueries = [school + ' 附近的单间', '月租 S$' + (archive.budget || '1200') + ' 以内', '通勤 30 分钟以内', '适合学生的合租房']
  const companion = useStored('companion', true)
  const [state, setState] = useState<HomeState>(initial)
  const [query, setQuery] = useState(initial === 'empty' ? '' : SAMPLE_QUERY)
  const [storedResult, setResult] = useState<SearchReply | null>(null)
  const [mapSearch, setMapSearch] = useState<SearchMap | null>(
    () => mapPlace ? { center: findCenter(mapPlace) ?? null, reveal: true } : null,
  )
  const [searchNumber, setSearchNumber] = useState(0)
  const lastBatch = useRef<string | undefined>(undefined)
  const input = useRef<HTMLTextAreaElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  const [pending, setPending] = useState(false)
  const [busyLabel, setBusyLabel] = useState('正在检索所选来源')
  const [estimate, setEstimate] = useState(0)
  const [lifeTips, setLifeTips] = useState<LifeTip[]>([])
  const searchHistory = useSearchHistory()
  const [panel, setPanel] = useState<SearchPanel | null>(null)
  const [notice, setNotice] = useState('')
  const [checked, setChecked] = useState<Record<PlatformId, boolean>>(
    Object.fromEntries(PLATFORMS.map((p) => [p.id, p.checked])) as Record<PlatformId, boolean>,
  )

  const showingEditor = listingStep === 'editor'
  const result = showingEditor ? null : storedResult
  const recognized = !showingEditor && state === 'recognized'
  const hasQuery = !!query.trim()
  useEffect(() => {
    if (listingStep === 'result' && !hasQuery) backTo('scan/listing')
  }, [listingStep, hasQuery])
  useEffect(() => {
    if (!listingStep) return
    contentRef.current?.parentElement?.scrollTo(0, 0)
    if (listingStep === 'result') return () => {
      request.current?.abort()
      setPending(false)
    }
  }, [listingStep])
  const canAnalyze = query.trim().length > 0

  const anySource = Object.values(checked).some(Boolean)
  const mapOnly = checked.maps && !checked.xhs && !checked.zhihu && !checked.propertyguru
  const showReport = !showingEditor && (pending || !!result || (recognized && mapOnly && !!mapSearch))

  const toggle = (id: PlatformId) => {
    lastBatch.current = undefined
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

  const editSearch = () => {
    handleInput(query)
    if (listingStep === 'result') backTo('scan/listing')
    requestAnimationFrame(() => {
      input.current?.focus()
      input.current?.select()
    })
  }

  const handleAction = async (content = query.trim(), selection = checked) => {
    if (!content || pending) return
    const sourceIds = PLATFORMS.filter(p => selection[p.id]).map(p => p.id)
    if (!sourceIds.length) return
    searchHistory.record({ query: content, sources: sourceIds })
    setSearchNumber(n => n + 1)
    if (contentRef.current?.closest('.live-search')) window.scrollTo(0, 0)
    else contentRef.current?.parentElement?.scrollTo(0, 0)
    if (showingEditor) go('scan/listing/result')
    const sources = selectedSources(selection)
    const center = findCenter(content)
    setMapSearch(selection.maps ? { center: center ?? null } : null)
    setResult(null)
    setNotice('')
    if (!sources.length) {
      setState('recognized')
      return
    }
    const controller = new AbortController()
    const startedAt = performance.now()
    setEstimate(estimateSearchSeconds(sources))
    request.current = controller
    setLifeTips(drawLifeTips())
    setPending(true)
    setBusyLabel('正在检索所选来源')
    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' },
        signal: controller.signal,
        body: JSON.stringify({
          previous_batch_id: lastBatch.current,
          messages: [{ role: 'user', content }],
          summarize: true,
          sources,
        }),
      })
      await readSearch(response, (body, stage) => {
        if (controller.signal.aborted) return
        if (stage !== 'done') {
          if (stage === 'sources') setBusyLabel('正在查找其他来源')
          if (stage === 'review') setBusyLabel('正在核对搜索资料')
          if (stage === 'reviewed') setBusyLabel('正在整理结果')
          return
        }
        lastBatch.current = body.batch_id
        rememberSearchDuration(sources, performance.now() - startedAt)
        const area = center?.name || '新加坡'
        try {
          const status = body.alerts.find(a => a.sources.some(s => s.type === 'listing_search'))
          const reminders = listingReminders(body.alerts.filter(isListing), area, status)
          if (reminders.length) rememberFindings(reminders, 'search:' + area + ':')
        } catch {
          setNotice('本次房源已显示，浏览器未能保存最近提醒。')
        }
        setResult(body)
        setState('recognized')
      })
    } catch (err) {
      if (!controller.signal.aborted) {
        setState('typed')
        setMapSearch(null)
        setNotice(err instanceof Error && !(err instanceof TypeError) ? err.message : '搜索连接中断，请重试')
      }
    } finally {
      if (!controller.signal.aborted) setPending(false)
    }
  }


  const replay = (entry: HistoryEntry) => {
    const selection = { ...checked }
    for (const platform of PLATFORMS) selection[platform.id] = entry.sources.includes(platform.id)
    setQuery(entry.query)
    setChecked(selection)
    lastBatch.current = undefined
    void handleAction(entry.query, selection)
  }
  const historyButton = <button type="button" className="history-btn" aria-label="搜索历史" title="搜索历史"
    aria-haspopup="dialog" onClick={() => setPanel('history')}><IconHistory size={21} color={COLORS.muted} /></button>

  return (
    <div className="home-page">
      <div className="home-scroll">
        <div className={'home-content' + (showReport ? ' showing-search-results' : '')} ref={contentRef}>
          {showReport ? <header className="report-toolbar">
            <span className="home-wordmark-wrap"><img className="home-wordmark" src={BRAND_WORDMARK} alt="LifeLens" /></span>
            <div>
              {!pending && historyButton}
              {!pending && <button type="button" onClick={() => handleAction()}>重新检索</button>}
              <button className="report-edit" type="button" onClick={editSearch}><IconFilter size={14} />修改需求</button>
            </div>
          </header> : <><div className="home-heading">
            <header className="home-header">
              <span className="home-wordmark-wrap">
                <img className="home-wordmark" src={BRAND_WORDMARK} alt="LifeLens" />
              </span>
              {historyButton}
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
                placeholder={`例如：帮我找 ${school} 附近、月租 ${archive.budget || 1200} 新币以内的单间`}
                aria-label="描述你的租房需求"
                rows={2}
              />
              <div className="quick-queries" aria-label="快捷搜索示例">
                {quickQueries.map((item) => (
                  <button type="button" key={item}
                    onClick={() => { handleInput(item); input.current?.focus() }}>{item}</button>
                ))}
              </div>
              <button
                className={`cta ${pending ? 'loading' : state === 'empty' ? 'neutral' : 'primary'}`}
                onClick={() => handleAction()}
                disabled={pending || !canAnalyze || !anySource}
              >
                <SearchGlyph size={18} />
                <span>{pending ? busyLabel : '开始检索'}</span>
              </button>
              {!anySource && <p className="composer-notice">请勾选至少一个检索来源。</p>}
              {notice && <p className="composer-notice" role="status">{notice}</p>}
            </div>
          </section></>}

          {showReport && pending ? <SearchLoading key={searchNumber} query={query} stage={busyLabel} estimate={estimate}
            tips={lifeTips} onNextTips={() => setLifeTips(drawLifeTips())} /> : showReport ? <>
            {notice && <p className="composer-notice" role="status">{notice}</p>}
            <RentalSearchResults key={searchNumber} result={result} query={query}
              withZhihu={checked.zhihu} withXhs={checked.xhs} map={mapSearch} mapOnly={mapOnly}
              onFocusArea={focus => setMapSearch(prev => prev && { ...prev, focus })} />
          </> : checked.maps && mapSearch && (!showingEditor || mapSearch.reveal) && <Suspense fallback={<p role="status">正在打开地图…</p>}>
            <AreaMap key={mapSearch.center?.id || 'choose'} initialCenter={mapSearch.center} reveal={mapSearch.reveal} />
          </Suspense>}

          {!showReport && <section className="sources-block">
            <div className="sources-head">
              <h2 className="section-title">检索来源</h2>
              <span className="source-count">已选择 {Object.values(checked).filter(Boolean).length}/{PLATFORMS.length}</span>
            </div>
            <div className="source-list">
              {PLATFORMS.map(({ id, name }) => (
                <div className="source-row" key={id}>
                  <span className="source-mark"><img className="source-logo" src={SOURCE_LOGOS[id]} alt="" /></span>
                  <div className="source-copy">
                    <strong>{id === 'maps' ? '区域地图' : name}</strong>
                    <span>{SOURCE_DESC[id]}</span>
                  </div>
                  <div className="source-actions">
                    <button
                      className={`checkbox ${checked[id] ? 'on' : ''}`}
                      disabled={pending}
                      onClick={() => toggle(id)}
                      aria-label={`切换 ${id === 'maps' ? '区域地图' : name}`}
                      aria-pressed={checked[id]}
                    >
                      {checked[id] && <IconCheckBold size={14} color="#FFFFFF" />}
                    </button>
                    {id === 'maps' ? <button className="detail-link area-map-open" onClick={() => {
                      setChecked(prev => ({ ...prev, maps: true }))
                      setMapSearch({ center: findCenter(query) ?? null, reveal: true })
                      requestAnimationFrame(() => contentRef.current?.querySelector('.result-workspace, .area-map-section')?.scrollIntoView({ block: 'start' }))
                    }}>看地图</button> : <button type="button" className="detail-link" aria-haspopup="dialog"
                      aria-label={name + ' 详情'} onClick={() => setPanel(id)}>详情</button>}
                  </div>
                </div>
              ))}
            </div>
            <p className="source-note">保留信息来源，支持查看原始内容</p>
          </section>}
        </div>
      </div>
      {panel && <SearchPanelDialog panel={panel} entries={searchHistory.entries}
        onDismiss={() => setPanel(null)} onReplay={replay} onRemove={searchHistory.remove} />}
      <div className="kanshan-dock">
        {result && !pending && companion && (previewEmptyFollowUp || (result.batch_id && result.summary)) && <RentalFollowUp key={result.batch_id || 'no-listings'} batchId={result.batch_id}
          hasListings={result.alerts.some(a => isListing(a) && !a.reading?.over_budget)}
          knowledgeEnabled={result.alerts.some(a => a.sources[0]?.type === 'zhihu_knowledge_status')}
          initial={result.summary}
          onGoToSearch={editSearch} />}
      </div>
    </div>
  )
}
