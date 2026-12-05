import type { Citation, Finding } from '../assistant/review'
import { viewingExtraStatus } from '../assistant/viewingExtras'

export function ZhihuContractReading({ source }: { source: Citation }) {
  return <div className="contract-reading">
    <a href={source.url} target="_blank" rel="noreferrer">知乎 · {source.title} ↗</a>
    <p>{source.note}</p>
  </div>
}
export function ReviewResults({
  items,
  checked = [],
  onCheck,
}: {
  items: Finding[]
  checked?: string[]
  onCheck?: (id: string) => void
}) {
  return (
    <div className="review-results">
      {items.map((item) => (
        <article className="mvp-card" key={item.id}>
          <div className="mvp-card-head">
            {onCheck ? (
              <label>
                <input type="checkbox" checked={checked.includes(item.id)} onChange={() => onCheck(item.id)} />{' '}
                {item.title}
              </label>
            ) : (
              <h3>{item.title}</h3>
            )}
            <small className={item.status === viewingExtraStatus ? 'viewing-extra-state' : undefined}>{item.status}</small>
          </div>
          {item.page && <small>合同第 {item.page} 页</small>}
          {item.quote && item.status !== viewingExtraStatus && <blockquote>{item.quote}</blockquote>}
          <p>{item.tip}</p>
          {item.status === viewingExtraStatus && item.quote && (
            <details className="viewing-extra-clue">
              <summary>查看关联描述</summary>
              <blockquote>{item.quote}</blockquote>
            </details>
          )}
          {item.ask && (
            <details>
              <summary>怎么问对方</summary>
              <p lang={/[\u3400-\u9fff]/.test(item.ask) ? 'zh' : 'en'}>{item.ask}</p>
              {item.viewingCheck && <p>{item.viewingCheck.listingAction}</p>}
            </details>
          )}
          {item.status === '看房必问' ? <details className="viewing-extra-clue">
            <summary>提醒依据</summary>
            {item.sources.map(s => <a key={s.url} href={s.url} target="_blank" rel="noreferrer">
              {s.type === 'official' ? '官方指引' : s.type === 'university' ? '大学住宿指南' : '租客经验'} · {s.title} ↗
            </a>)}
          </details> : item.sources.map((s) => s.type === 'zhihu' ? (
            <ZhihuContractReading source={s} key={s.url} />
          ) : (
            <a key={s.url} href={s.url} target="_blank" rel="noreferrer">
              {s.type === 'official' ? '官方资料' : '网友经验'} · {s.title} ↗
            </a>
          ))}
        </article>
      ))}
    </div>
  )
}
