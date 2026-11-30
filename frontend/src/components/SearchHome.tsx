import { useState } from 'react'
import { COLORS, PLATFORMS, SAMPLE_QUERY, MOCK_ANALYSIS } from '../data'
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

// Page 3 SearchHome 三态：待输入 / 已输入待识别 / 已识别
export function SearchHome({ initial = 'empty' }: { initial?: HomeState }) {
  const [state, setState] = useState<HomeState>(initial)
  const [query, setQuery] = useState(initial === 'empty' ? '' : SAMPLE_QUERY)
  // B2 接接口时：把 MOCK_ANALYSIS 换成 POST /api/analyze 返回的 summary / filters
  const [analysis] = useState(MOCK_ANALYSIS)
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
    if (!recognized) setState(value.trim() ? 'typed' : 'empty')
  }

  const handleAction = () => {
    if (recognized) {
      setNotice('演示版：检索结果见右侧 04 / 05 页面')
      return
    }
    if (!canAnalyze) return
    // 识别后的总结内容由后端提供，前端只展示 analysis.summary
    setState('recognized')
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
              {recognized ? (
                // 识别后：原位置显示后端返回的 AI 总结，用户不可编辑
                <div className="ai-summary">
                  <span className="ai-summary-label">AI 提炼的需求</span>
                  <p>{analysis.summary}</p>
                </div>
              ) : (
                <textarea
                  className="query-textarea"
                  value={query}
                  onChange={(e) => handleInput(e.target.value)}
                  placeholder="你正在寻找什么？"
                  aria-label="描述你的租房需求"
                  rows={2}
                />
              )}
              <div className="composer-actions">
                {recognized && (
                  <button className="filter-btn" onClick={() => setFilterOpen(true)}>
                    <IconFilter size={18} color={COLORS.muted} />
                    <span>筛选条件</span>
                  </button>
                )}
                <button
                  className={`cta ${state === 'empty' ? 'neutral' : 'primary'}`}
                  onClick={handleAction}
                  disabled={!recognized && !canAnalyze}
                >
                  <span>{recognized ? '开始检索' : '开始识别'}</span>
                  <IconChevron size={15} color={state === 'empty' ? COLORS.body : '#FFFFFF'} />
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
