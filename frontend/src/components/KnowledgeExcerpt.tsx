import type { ResultAlert } from './CandidateReviews'

function emphasize(text: string, focus: string) {
  const start = focus ? text.indexOf(focus) : -1
  if (start < 0) return text
  return <>{text.slice(0, start)}<mark>{focus}</mark>{text.slice(start + focus.length)}</>
}

export function KnowledgeExcerpt({ alert }: { alert: ResultAlert }) {
  const { message, sources: [doc], highlights } = alert
  const points = (highlights ?? []).filter(point => point.text && message.includes(point.text))
  const wholePreview = points.length
    ? points.map(point => point.text).join('').replace(/\s/g, '') === message.replace(/\s/g, '')
    : message.length <= 100
  return <article className="knowledge-excerpt">
    <h3>{doc.url ? <a href={doc.url} target="_blank" rel="noreferrer">{doc.title} ↗</a> : doc.title}</h3>
    {points.length ? <div className="knowledge-points">
      <strong>原文重点</strong>
      {points.map(point => <p key={point.text}>{emphasize(point.text, point.focus)}</p>)}
    </div> : <p>{wholePreview ? message : message.slice(0, 100).trimEnd() + '…'}</p>}
    {!wholePreview && <details>
      <summary>查看完整摘录</summary>
      <p className="knowledge-original">{message}</p>
    </details>}
  </article>
}
