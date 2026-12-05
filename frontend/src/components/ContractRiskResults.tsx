import type { RiskCoverage } from '../assistant/contractRisk'
import { templateSource, type Finding } from '../assistant/review'

function RiskItem({ item }: { item: Finding }) {
  return <article className="lease-risk-item">
    <div className="lease-risk-heading"><span data-status={item.status}>{item.status}</span><h4>{item.title}</h4></div>
    <p>{item.tip}</p>
    <details className="contract-evidence">
      <summary>{item.ask ? '怎么问房东 · 查看原文' : '查看合同原文'}</summary>
      {item.ask && <p className="lease-question">{item.ask}</p>}
      {item.evidence?.map(e => <div key={e.id} className="lease-evidence">
        {e.page && <small>合同第 {e.page} 页</small>}
        <blockquote>{e.text}</blockquote>
      </div>)}
      {item.sources.map(source => <a key={source.url} href={source.url} target="_blank" rel="noreferrer">知乎经验 · {source.title} ↗</a>)}
    </details>
  </article>
}

export function ContractRiskResults({ items, coverage }: {items: Finding[]; coverage: RiskCoverage}) {
  const risks = items.filter(f => f.status === '重点风险').length
  const uncertain = items.some(f => f.status === '建议核实' || f.status === '签前待填')
  const verdict = coverage.template && risks ? `模板里有 ${risks} 项约定值得核对`
    : risks ? `签前优先核对 ${risks} 项风险` : uncertain ? '签前还有细节需要确认'
    : coverage.partial || coverage.unread.length ? '以下条款已核对' : '已读条款中未发现明确的不利约定'
  const scope = [coverage.template ? '租约模板' : '', coverage.pages ? `已读 ${coverage.pages - coverage.unread.length} 页` : '根据提交的原文'].filter(Boolean).join(' · ')
  return <section className="mvp-card contract-brief lease-risk" aria-label="lifelens 风险审阅">
    <small>lifelens 风险审阅 · {scope}</small>
    <h3>{verdict}</h3>
    {coverage.partial && <p>仅列出能核对原文依据的项目。</p>}
    {!!coverage.unread.length && <p>第 {coverage.unread.join('、')} 页未读到文字，可重新上传清晰的完整合同。</p>}
    {items.slice(0, 3).map(item => <RiskItem key={item.id} item={item}/>)}
    {items.length > 3 && <details className="lease-more">
      <summary>查看其余 {items.length - 3} 项</summary>
      {items.slice(3).map(item => <RiskItem key={item.id} item={item}/>)}
    </details>}
    <a className="lease-template" href={templateSource.url} target="_blank" rel="noreferrer">对照 CEA 租约模板与清单 ↗</a>
  </section>
}
