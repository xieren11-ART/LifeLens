import { useRef, useState, type ReactNode } from 'react'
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
  IconCheckBold,
  PlatformMark,
} from './Icons'

type HomeState = 'empty' | 'typed' | 'recognized'

const stateLabel: Record<HomeState, string> = {
  empty: '待输入',
  typed: '已输入待识别',
  recognized: '已识别',
}

function selectedSources(checked: Record<PlatformId, boolean>): string[] {
  const sources: string[] = []
  if (checked.xhs) sources.push('xiaohongshu')
  if (checked.zhihu) sources.push('experience')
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

type Alert = { message: string; sources: ChatSource[] }
type SearchReply = { reply: string; alerts: Alert[]; summary?: Advice; batch_id?: string }
const LISTINGS_PER_PAGE = 10

function Results({ result, experience }: { result: SearchReply; experience: boolean }) {
  const [visibleCount, setVisibleCount] = useState(LISTINGS_PER_PAGE)
  const housing = result.alerts.filter(a => a.sources.some(s => s.type === 'listing_search'))
  const listings = result.alerts.filter(a => a.sources.some(s => s.type === 'listing'))
  const advice = result.alerts.filter(a => a.sources.some(s => s.type === 'experience'))
  const other = result.alerts.filter(a => !housing.includes(a) && !listings.includes(a) && !advice.includes(a) && !isXiaohongshuAlert(a))
  const links = (sources: ChatSource[]) => sources.filter(s => /^https?:\/\//i.test(s.url || '')).map(s => (
    <a key={s.url} href={s.url} target="_blank" rel="noreferrer">{s.title || s.url}</a>
  ))
  const fallback = !result.summary && result.alerts.length === 0 ? result.reply : ''
  return (
    <div className="search-feedback" aria-live="polite">
      {result.summary && <article className="ai-summary rental-advice" aria-label="LifeLens 租房建议">
        <h2>{result.summary.status === 'extracts' ? '本次资料摘录' : 'LifeLens 租房建议'}</h2>
        <AdviceBody advice={result.summary} />
      </article>}
      {result.batch_id && result.summary && <RentalFollowUp key={result.batch_id} batchId={result.batch_id} initial={result.summary} />}
      {housing.map(a => <section key={a.message} className="ai-summary">
        <h2>PropertyGuru 房源</h2>
        <p>{a.message.replace(/^PropertyGuru · /, '')}</p>
        <ul>{listings.slice(0, visibleCount).map(item => <li key={item.sources[0]?.url}>
          {links(item.sources)}<small>{item.message}</small>
        </li>)}</ul>
        {visibleCount < listings.length && <button type="button" className="more-link"
          onClick={() => setVisibleCount(count => count + LISTINGS_PER_PAGE)}>
          查看更多房源（已显示 {visibleCount} / {listings.length}）
        </button>}
        <div className="ai-links">{links(a.sources)}</div>
      </section>)}
      {experience && (advice.length > 0 || housing.length > 0) && <section className="ai-summary">
        <h2>知乎租房经验</h2>
        {advice.length ? advice.map(a => <div className="ai-links" key={a.sources[0]?.url}>{links(a.sources)}{a.message && <small>{a.message}</small>}</div>)
          : <p>本次没有返回可展示的经验链接。</p>}
      </section>}
      <XiaohongshuNotes alerts={result.alerts} />
      {(other.length > 0 || fallback) && <section className="ai-summary">
        <h2>分析与提醒</h2>
        {other.map((a, i) => <div key={i}><p>{renderReply(a.message)}</p><div className="ai-links">{links(a.sources)}</div></div>)}
        {fallback && <p>{renderReply(fallback)}</p>}
      </section>}
    </div>
  )
}

// Page 3 SearchHome 三态：待输入 / 已输入待识别 / 已识别
export function SearchHome({ initial = 'empty' }: { initial?: HomeState }) {
  const [state, setState] = useState<HomeState>(initial)
  const [query, setQuery] = useState(initial === 'empty' ? '' : SAMPLE_QUERY)
  const [result, setResult] = useState<SearchReply | null>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState('')
  const [checked, setChecked] = useState<Record<PlatformId, boolean>>(
    Object.fromEntries(PLATFORMS.map((p) => [p.id, p.checked])) as Record<PlatformId, boolean>,
  )

  const recognized = state === 'recognized'
  const canAnalyze = query.trim().length > 0

  const toggle = (id: PlatformId) => {
    setChecked(prev => ({ ...prev, [id]: !prev[id] }))
    setState(query.trim() ? 'typed' : 'empty')
    setResult(null)
    setNotice('')
  }

  const handleInput = (value: string) => {
    setQuery(value)
    setNotice('')
    setResult(null)
    setState(value.trim() ? 'typed' : 'empty')
  }

  const handleAction = async () => {
    const content = query.trim()
    if (!content || pending) return
    setResult(null)
    setPending(true)
    setNotice('')
    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [{ role: 'user', content }],
          summarize: true,
          sources: selectedSources(checked),
        }),
      })
      const body = (await response.json().catch(() => ({}))) as {
        detail?: unknown
        reply?: unknown
        alerts?: unknown
        summary?: Advice
        batch_id?: string
      }
      if (!response.ok) {
        const detail = typeof body.detail === 'string' ? body.detail : '识别失败，请重试'
        setNotice(detail)
        return
      }
      setResult({ reply: typeof body.reply === 'string' ? body.reply : '',
        alerts: Array.isArray(body.alerts) ? body.alerts : [], summary: body.summary, batch_id: body.batch_id })
      setState('recognized')
    } catch {
      setNotice('识别失败，请重试')
    } finally {
      setPending(false)
    }
  }


  return (
    <div className="home-page">
      <div className="home-scroll">
        <div className="home-content">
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
                readOnly={pending}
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
                  disabled={pending || !canAnalyze || !(checked.zhihu || checked.propertyguru || checked.xhs)}
                >
                  <span>{pending ? '检索中…' : '开始检索'}</span>
                  <IconChevron size={15} color={state === 'empty' || pending ? COLORS.body : '#FFFFFF'} />
                </button>
              </div>
              {!(checked.zhihu || checked.propertyguru || checked.xhs) && <p className="composer-notice">请勾选至少一个检索来源。</p>}
              {notice && <p className="composer-notice">{notice}</p>}
            </div>
          </section>

          {result && <Results result={result} experience={checked.zhihu} />}

          <section className="sources-block">
            <h2 className="section-title">检索来源</h2>
            <div className="source-list">
              {PLATFORMS.map((p) => (
                <div className="source-row" key={p.id}>
                  <span className="source-mark"><PlatformMark platform={p.id} size={32} /></span>
                  <div className="source-copy">
                    <strong>{p.name}</strong>
                    <span>{p.purpose}{(p.id === 'maps') && ' · 尚未接入'}</span>
                  </div>
                  <div className="source-actions">
                    <button
                      className={`checkbox ${checked[p.id] ? 'on' : ''}`}
                      disabled={pending || p.id === 'maps'}
                      onClick={() => toggle(p.id)}
                      aria-label={`切换 ${p.name}`}
                      aria-pressed={checked[p.id]}
                    >
                      {checked[p.id] && <IconCheckBold size={14} color="#FFFFFF" />}
                    </button>
                    <button className="detail-link">详情</button>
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
      <span className="state-badge">{stateLabel[state]}</span>
    </div>
  )
}
