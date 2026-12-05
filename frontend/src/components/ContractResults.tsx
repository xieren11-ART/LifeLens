import type { Finding } from '../assistant/review'
import { templateSource } from '../assistant/review'
import { contractHighlights } from '../assistant/contractSummary'

export function ContractResults({ items }: { items: Finding[] }) {
  const highlights = contractHighlights(items)
  const shown = highlights.slice(0, 3)
  return <section className="mvp-card contract-brief" aria-label="lifelens 总结">
    <h3>lifelens 总结</h3>
    {shown.length ? <ul>{shown.map(({ item, title, advice }) =>
      <li key={item.id}><strong>{title}</strong><span>{advice}</span></li>
    )}</ul> : <p>请补充含具体租约条款的正文。</p>}
    <details className="contract-evidence">
      <summary>查看条款与来源（{highlights.length}）</summary>
      {highlights.map(({ item, title, advice }, index) => <article key={item.id}>
        <h4>{title}{item.page && <small>第 {item.page} 页</small>}</h4>
        {index >= shown.length && <p>{advice}</p>}
        <blockquote>{item.quote}</blockquote>
        {item.ask && <p>{item.ask}</p>}
        {item.experience && (item.experience.url
          ? <a href={item.experience.url} target="_blank" rel="noreferrer">知乎经验 · {item.experience.title} ↗</a>
          : <small>经验来源 · {item.experience.title}</small>)}
        {item.sources.filter(s => s.url !== item.experience?.url && s.url !== templateSource.url).map(s =>
          <a key={s.url} href={s.url} target="_blank" rel="noreferrer">{s.type === 'official' ? '官方资料' : s.type === 'zhihu' ? '知乎经验' : '租客经验'} · {s.title} ↗</a>)}
      </article>)}
      <a href={templateSource.url} target="_blank" rel="noreferrer">对照 CEA 租约模板与清单 ↗</a>
    </details>
  </section>
}
