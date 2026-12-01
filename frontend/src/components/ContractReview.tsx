import { useEffect, useState } from 'react'
import { COLORS, CONTRACT_CLAUSES, type ContractClause } from '../data'
import { SubHeader } from './PhoneKit'
import {
  IconFile,
  IconDoc,
  IconHome,
  IconClose,
  IconLink,
  IconChevron,
  IconClipboardCheck,
} from './Icons'

type Stage = 'upload' | 'analyzing' | 'result' | 'detail'

// Frame 9 · 合同鉴别：助手页「合同鉴别」入口的跳转子界面。
// 用本地 state 串起「上传 → 分析中 → 结果 → 条款详情」的完整流程，
// 分析结果与条款内容全部来自 CONTRACT_CLAUSES（后端分析后传入的字段）。
export function ContractReview({ onBack }: { onBack?: () => void }) {
  const [stage, setStage] = useState<Stage>('upload')
  const [fileName, setFileName] = useState('')
  const [linked, setLinked] = useState(true)
  const [activeClause, setActiveClause] = useState<ContractClause | null>(null)
  // 复制按钮的状态：复制成功后只把按钮本身变成「已复制」，不再在下方重复话术
  const [copied, setCopied] = useState(false)
  // 用户点了「已协商完成」的条款 id：这些条款从「待确认」移到「已确认」
  const [confirmedIds, setConfirmedIds] = useState<string[]>([])

  // 分析过程约 1.4 秒后进入结果页
  useEffect(() => {
    if (stage !== 'analyzing') return
    const timer = window.setTimeout(() => setStage('result'), 1400)
    return () => window.clearTimeout(timer)
  }, [stage])

  const chooseFile = () => {
    setFileName('示例合同.pdf')
  }

  const startAnalysis = () => {
    if (!fileName) return
    setStage('analyzing')
  }

  const openClause = (clause: ContractClause) => {
    setActiveClause(clause)
    setCopied(false)
    setStage('detail')
  }

  const copyNegotiate = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      // 无剪贴板权限时仍给出一致的界面反馈（演示环境）
    }
    setCopied(true)
  }

  const confirmClause = () => {
    if (activeClause && !confirmedIds.includes(activeClause.id)) {
      setConfirmedIds((ids) => [...ids, activeClause.id])
    }
    setStage('result')
  }

  // ---------- 上传 / 已选文件 ----------
  if (stage === 'upload') {
    return (
      <div className="contract-page">
        <SubHeader
          title="合同鉴别"
          onBack={onBack ?? (() => setStage('upload'))}
        />
        <div className="contract-scroll">
          <h2 className="contract-h2">上传租房合同</h2>
          <p className="contract-sub">支持 PDF 或图片，分析后可逐条核对。</p>

          {!fileName ? (
            <button className="contract-dropzone" onClick={chooseFile}>
              <span className="dropzone-icon"><IconFile size={30} color={COLORS.blue} /></span>
              <strong>选择合同</strong>
              <span>PDF / 图片</span>
            </button>
          ) : (
            <div className="contract-file-card">
              <span className="file-row">
                <span className="file-icon"><IconDoc size={20} color={COLORS.blue} /></span>
                <span className="file-copy">
                  <strong>{fileName}</strong>
                  <small>PDF · 已选择</small>
                </span>
                <button className="file-remove" onClick={() => setFileName('')} aria-label="移除文件">
                  <IconClose size={16} color={COLORS.quiet} />
                </button>
              </span>
              <p className="file-ready">已添加合同，可开始分析。</p>
            </div>
          )}

          <div className="contract-link-row">
            <span className="link-row-icon"><IconHome size={20} color={COLORS.blue} /></span>
            <span className="link-row-copy">
              <strong>关联候选房源</strong>
              <small>Clementi · S$950 / 月</small>
            </span>
            <button className="link-select" onClick={() => setLinked((v) => !v)}>
              {linked ? '已选' : '选择'}
            </button>
          </div>

        </div>
        <div className="contract-foot">
          <button className="contract-primary" onClick={startAnalysis} disabled={!fileName}>
            开始分析
          </button>
        </div>
      </div>
    )
  }

  // ---------- 正在分析 ----------
  if (stage === 'analyzing') {
    return (
      <div className="contract-page">
        <SubHeader title="正在分析合同" onBack={() => setStage('upload')} />
        <div className="contract-scroll">
          <div className="analyzing-card">
            <span className="spinner" aria-hidden="true" />
            <h2>正在分析合同</h2>
            <p>正在读取文档，整理待确认的条款。</p>
            <span className="analyzing-dots">•••</span>
          </div>
          {fileName && (
            <div className="analyzing-file">
              <IconDoc size={18} color={COLORS.blue} />
              <span><strong>{fileName}</strong><small>{linked ? 'Clementi · S$950 / 月' : 'PDF · 已选择'}</small></span>
            </div>
          )}
        </div>
      </div>
    )
  }

  // ---------- 条款详情 ----------
  if (stage === 'detail' && activeClause) {
    return (
      <div className="contract-page">
        <SubHeader title="条款详情" onBack={() => setStage('result')} />
        <div className="contract-scroll">
          <div className="clause-detail-head">
            <h2>{activeClause.title}</h2>
            <span className="clause-tags">
              <i className={`risk-tag ${activeClause.risk}`}>{activeClause.riskLabel}</i>
              <i className="status-tag">{activeClause.status}</i>
            </span>
          </div>

          <section className="clause-block">
            <div className="clause-block-head">
              <h3>{activeClause.originalTitle}</h3>
              <span>{activeClause.originalQuote}</span>
            </div>
            {activeClause.hasOriginal ? (
              <>
                <p className="original-quote">The tenant shall be responsible for…</p>
                <span className="original-caption">原稿示例节选</span>
              </>
            ) : (
              <>
                <p className="original-empty">此示例未附对应的合同原文。</p>
                <span className="original-caption">实际分析后显示对应条款与页码</span>
              </>
            )}
          </section>

          <section className="why-box">
            <h3>为什么值得确认？</h3>
            <p>{activeClause.why}</p>
          </section>

          <section className="clause-block official-block">
            <h3>相关官方资料</h3>
            <a className="official-link" href={activeClause.officialUrl} target="_blank" rel="noreferrer">
              <span><strong>{activeClause.officialTitle}</strong><small>{activeClause.officialSource}</small></span>
              <span className="official-cta">查看原文 <IconLink size={14} color={COLORS.blue} /></span>
            </a>
          </section>

          <section className="clause-block negotiate-block">
            <div className="negotiate-head">
              <h3>协商话术</h3>
              <button
                className={`copy-negotiate ${copied ? 'copied' : ''}`}
                onClick={() => copyNegotiate(activeClause.negotiate)}
              >
                {copied ? '已复制' : '复制协商话术'}
              </button>
            </div>
            <p className="negotiate-text">{activeClause.negotiate}</p>
          </section>
        </div>
        <div className="contract-foot">
          <button className="contract-primary" onClick={confirmClause}>已协商完成</button>
        </div>
      </div>
    )
  }

  // ---------- 分析结果 ----------
  return (
    <div className="contract-page">
      <SubHeader title="合同分析结果" onBack={() => setStage('upload')} />
      <div className="contract-scroll">
        <div className="result-file">
          <span className="file-icon"><IconDoc size={18} color={COLORS.blue} /></span>
          <span className="file-copy">
            <strong>{fileName || '示例合同.pdf'}</strong>
            <small>{linked ? 'Clementi · S$950 / 月' : 'PDF · 已选择'}</small>
          </span>
        </div>

        <div className="result-banner">
          <strong>{CONTRACT_CLAUSES.length} 项</strong> 值得进一步确认
          <p>逐项对照合同原文，记录要向对方确认的问题。</p>
        </div>

        {(() => {
          const pending = CONTRACT_CLAUSES.filter((c) => !confirmedIds.includes(c.id))
          const confirmed = CONTRACT_CLAUSES.filter((c) => confirmedIds.includes(c.id))
          const card = (clause: ContractClause, isConfirmed: boolean) => (
            <button className="clause-card" key={clause.id} onClick={() => openClause(clause)}>
              <span className="clause-card-top">
                <strong>{clause.title}</strong>
                <span className="clause-tags">
                  <i className={`risk-tag ${clause.risk}`}>{clause.riskLabel}</i>
                  <i className={`status-tag ${isConfirmed ? 'confirmed' : ''}`}>
                    {isConfirmed ? '已确认' : clause.status}
                  </i>
                </span>
              </span>
              <span className="clause-card-summary">{clause.summary}</span>
              <span className="clause-card-link">查看详细解释 <IconChevron size={14} color={COLORS.blue} /></span>
            </button>
          )
          return (
            <>
              {pending.length > 0 && (
                <>
                  <h3 className="section-title result-title">待确认条款</h3>
                  <div className="clause-list">{pending.map((c) => card(c, false))}</div>
                </>
              )}
              {confirmed.length > 0 && (
                <>
                  <h3 className="section-title result-title">已确认条款</h3>
                  <div className="clause-list">{confirmed.map((c) => card(c, true))}</div>
                </>
              )}
            </>
          )
        })()}
      </div>
      <div className="contract-foot">
        <button className="contract-secondary" onClick={() => setStage('upload')}>
          <IconClipboardCheck size={16} color={COLORS.blue} /> 更换合同
        </button>
      </div>
    </div>
  )
}
