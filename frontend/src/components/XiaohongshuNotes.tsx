export type SourceAlert = {
  message: string
  sources: { type?: string; title?: string; url?: string }[]
}

export function isXiaohongshuAlert(alert: SourceAlert) {
  return alert.sources.some(source =>
    source.type === 'xiaohongshu_search' || source.type === 'xiaohongshu_note')
}

export function XiaohongshuNotes({ alerts }: { alerts: SourceAlert[] }) {
  const header = alerts.find(a => a.sources[0]?.type === 'xiaohongshu_search')
  if (!header) return null

  const search = header.sources[0]
  const notes = alerts.filter(a => a.sources[0]?.type === 'xiaohongshu_note')
  const noteRow = ({ message, sources: [note] }: SourceAlert) => (
    <li key={note.url}>
      <a href={note.url} target="_blank" rel="noreferrer">{note.title}</a>
      <small>
        {message}
        {' · '}
        <a href={`https://www.xiaohongshu.com/search_result?${new URLSearchParams({ keyword: note.title || '' })}`}
          target="_blank" rel="noreferrer">按标题搜索</a>
      </small>
    </li>
  )
  return (
    <section className="ai-summary xhs-notes" aria-label="小红书生活经验">
      <h2>小红书生活经验</h2>
      <p>{header.message}</p>
      {notes.length > 0 && <>
        <p>原文可能需要登录。链接失效时，可按标题搜索。</p>
        <ul>{notes.slice(0, 10).map(noteRow)}</ul>
      </>}
      {notes.length > 10 && <details>
        <summary>查看其余 {notes.length - 10} 篇笔记</summary>
        <ul>{notes.slice(10).map(noteRow)}</ul>
      </details>}
      <a href={search.url} target="_blank" rel="noreferrer">{search.title}</a>
    </section>
  )
}
