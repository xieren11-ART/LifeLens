import { useState, type ReactNode } from 'react'
import { COLORS, PLATFORMS, SAMPLE_QUERY } from '../data'
import type { PlatformId } from '../data'
import { FilterConditions } from './FilterConditions'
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

function sourceLinks(alerts: unknown): ChatSource[] {
  if (!Array.isArray(alerts)) return []
  const seen = new Set<string>()
  const links: ChatSource[] = []
  for (const alert of alerts) {
    const sources = alert && typeof alert === 'object' ? (alert as { sources?: unknown }).sources : undefined
    if (!Array.isArray(sources)) continue
    for (const source of sources) {
      if (!source || typeof source !== 'object') continue
      const item = source as ChatSource
      const url = item.url || ''
      if (!/^https?:\/\//.test(url) || seen.has(url)) continue
      seen.add(url)
      links.push(item)
    }
  }
  return links
}

// Page 3 SearchHome 三态：待输入 / 已输入待识别 / 已识别
export function SearchHome({ initial = 'empty' }: { initial?: HomeState }) {
  const [state, setState] = useState<HomeState>(initial)
  const [query, setQuery] = useState(initial === 'empty' ? '' : SAMPLE_QUERY)
  const [summary, setSummary] = useState('')
  const [links, setLinks] = useState<ChatSource[]>([])
  const [pending, setPending] = useState(false)
  const [filterOpen, setFilterOpen] = useState(false)
  const [notice, setNotice] = useState('')
  const [checked, setChecked] = useState<Record<PlatformId, boolean>>(
    Object.fromEntries(PLATFORMS.map((p) => [p.id, p.checked])) as Record<PlatformId, boolean>,
  )

  const recognized = state === 'recognized'
  const canAnalyze = query.trim().length > 0

  const toggle = (id: PlatformId) => setChecked((prev) => ({ ...prev, [id]: !prev[id] }))

  const handleInput = (value: string) => {
    setQuery(value)
    setNotice('')
    if (!value.trim()) setState('empty')
    else if (state !== 'recognized') setState('typed')
  }

  const handleAction = async () => {
    const content = query.trim()
    if (!content || pending) return
    setPending(true)
    setNotice('')
    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [{ role: 'user', content }],
          sources: selectedSources(checked),
        }),
      })
      const body = (await response.json().catch(() => ({}))) as {
        detail?: unknown
        reply?: unknown
        alerts?: unknown
      }
      if (!response.ok) {
        const detail = typeof body.detail === 'string' ? body.detail : '识别失败，请重试'
        setNotice(detail)
        return
      }
      setSummary(typeof body.reply === 'string' ? body.reply : '')
      setLinks(sourceLinks(body.alerts))
      setState('recognized')
    } catch {
      setNotice('识别失败，请重试')
    } finally {
      setPending(false)
    }
  }

  if (filterOpen) return <FilterConditions onBack={() => setFilterOpen(false)} />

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
                value={query}
                onChange={(e) => handleInput(e.target.value)}
                placeholder="你正在寻找什么？"
                aria-label="描述你的租房需求"
                rows={2}
              />
              {(summary || links.length > 0) && (
                <div className="ai-summary">
                  <span className="ai-summary-label">AI 提炼的需求</span>
                  {links.length > 0 && (
                    <div className="ai-links">
                      {links.map((link) => (
                        <a key={link.url} href={link.url} target="_blank" rel="noreferrer">
                          {link.title || link.url}
                        </a>
                      ))}
                    </div>
                  )}
                  {summary && <p>{renderReply(summary)}</p>}
                </div>
              )}
              <div className="composer-actions">
                {recognized && (
                  <button className="filter-btn" onClick={() => setFilterOpen(true)}>
                    <IconFilter size={18} color={COLORS.muted} />
                    <span>筛选条件</span>
                  </button>
                )}
                <button
                  className={`cta ${state === 'empty' || pending ? 'neutral' : 'primary'}`}
                  onClick={handleAction}
                  disabled={pending || !canAnalyze}
                >
                  <span>{pending ? '识别中' : '开始识别'}</span>
                  <IconChevron size={15} color={state === 'empty' || pending ? COLORS.body : '#FFFFFF'} />
                </button>
              </div>
              {notice && <p className="composer-notice">{notice}</p>}
            </div>
          </section>

          <section className="sources-block">
            <h2 className="section-title">检索来源</h2>
            <div className="source-list">
              {PLATFORMS.map((p) => (
                <div className="source-row" key={p.id}>
                  <span className="source-mark"><PlatformMark platform={p.id} size={32} /></span>
                  <div className="source-copy">
                    <strong>{p.name}</strong>
                    <span>{p.purpose}</span>
                  </div>
                  <div className="source-actions">
                    <button
                      className={`checkbox ${checked[p.id] ? 'on' : ''}`}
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
