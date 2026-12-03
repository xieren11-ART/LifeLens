import { isListing, type ResultAlert } from './CandidateReviews'

export function isXiaohongshuAlert(alert: ResultAlert) {
  return alert.sources.some(source => source.type?.startsWith('xiaohongshu_'))
}

function noteKey(url: string) {
  // The same public note can have both a RedNote link and a Xiaohongshu link.
  return url.match(/^https?:\/\/(?:www\.)?(?:rednote\.com|xiaohongshu\.com)\/(?:explore|(?:en\/)?discovery\/item)\/([a-f0-9]{24})(?:[/?#]|$)/i)?.[1].toLowerCase() || url
}

export function XiaohongshuNotes({ alerts }: { alerts: ResultAlert[] }) {
  const header = alerts.find(a => a.sources[0]?.type === 'xiaohongshu_search')
  const xhsListings = alerts.filter(a => isXiaohongshuAlert(a) && isListing(a))
  const seen = new Set(xhsListings.flatMap(a => a.sources[0]?.url ? [noteKey(a.sources[0].url)] : []))
  const candidates = [
    ...alerts.filter(a => a.sources[0]?.type === 'xiaohongshu_life'),
    ...alerts.filter(a => ['xiaohongshu_note', 'xiaohongshu_guide'].includes(a.sources[0]?.type || '')),
  ]
  const notes = candidates.filter(({ sources: [source] }) => {
    if (!source.url) return false
    const key = noteKey(source.url)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  const rentalCase = alerts.find(a => a.sources[0]?.type === 'xiaohongshu_case')
  const titles = alerts.filter(a => a.sources[0]?.type === 'xiaohongshu_title')
  const hasContent = notes.length > 0 || !!rentalCase || titles.length > 0
  if (!hasContent && (!header || xhsListings.length > 0)) return null

  const noteRow = ({ message, sources: [note] }: ResultAlert) => (
    <li key={note.url}>
      <a href={note.url} target="_blank" rel="noreferrer">{note.title}</a>
      <small>
        {message}
        {note.type !== 'xiaohongshu_life' && <> · <a
          href={`https://www.xiaohongshu.com/search_result?${new URLSearchParams({ keyword: note.title || '' })}`}
          target="_blank" rel="noreferrer">按标题搜索</a></>}
      </small>
    </li>
  )
  return (
    <section className="ai-summary xhs-notes xhs-life" aria-label="小红书 · 新加坡生活经验">
      <h2>小红书 · 新加坡生活经验</h2>
      {notes.length > 0 && <ul>{notes.slice(0, 10).map(noteRow)}</ul>}
      {notes.length > 10 && <details>
        <summary>查看其余 {notes.length - 10} 篇笔记</summary>
        <ul>{notes.slice(10).map(noteRow)}</ul>
      </details>}
      {rentalCase && <>
        <h3>看房避坑帖 · 照片里的卧室有窗户和空调吗？</h3>
        <p>{rentalCase.message}</p>
        <div className="ai-links">{rentalCase.sources.map(source =>
          <a key={source.url} href={source.url} target="_blank" rel="noreferrer">{source.title}</a>)}</div>
      </>}
      {titles.length > 0 && <>
        <h3>新加坡租房攻略</h3>
        <p>以下攻略已从作者主页收录，可按完整标题在小红书查找。</p>
        <ul>{titles.map(({ message: author, sources: [source] }) => <li key={source.title}>
          <strong>{source.title}</strong>
          <small><a href={source.url} target="_blank" rel="noreferrer">{author} 的主页</a>
            {' · '}<a href={`https://www.xiaohongshu.com/search_result?${new URLSearchParams({ keyword: source.title || '' })}`}
              target="_blank" rel="noreferrer">按完整标题搜索</a></small>
        </li>)}</ul>
      </>}
      {!hasContent && header && <p>{header.message}</p>}
      {header?.sources[0]?.url && <a href={header.sources[0].url} target="_blank" rel="noreferrer">{header.sources[0].title}</a>}
    </section>
  )
}
