import { SaveButton } from '../assistant/library'
import { isListing, type ResultAlert } from './CandidateReviews'
import { ReadingCard, ReadingRows } from './ReadingCard'

export function isXiaohongshuAlert(alert: ResultAlert) {
  return alert.sources.some(source => source.type?.startsWith('xiaohongshu_'))
}

function noteKey(url: string) {
  // The same public note can have both a RedNote link and a Xiaohongshu link.
  return url.match(/^https?:\/\/(?:www\.)?(?:rednote\.com|xiaohongshu\.com)\/(?:explore|(?:(?:en|zh)\/)?discovery\/item|user\/profile\/[a-f0-9]{24})\/([a-f0-9]{24})(?:[/?#]|$)/i)?.[1].toLowerCase() || url
}

export function collectXiaohongshu(alerts: ResultAlert[]) {
  const header = alerts.find(a => a.sources[0]?.type === 'xiaohongshu_search')
  const xhsListings = alerts.filter(a => isXiaohongshuAlert(a) && isListing(a))
  const seen = new Set(xhsListings.flatMap(a => a.sources[0]?.url ? [noteKey(a.sources[0].url)] : []))
  function uniqueNote({ sources: [source] }: ResultAlert) {
    if (!source.url) return false
    const key = source.type === 'xiaohongshu_profile_life' ? source.url + source.title : noteKey(source.url)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  }
  const notes = alerts.filter(a => ['xiaohongshu_note', 'xiaohongshu_guide', 'xiaohongshu_reading'].includes(a.sources[0]?.type || '')).filter(uniqueNote)
  const lifestyle = alerts.filter(a => a.sources[0]?.type?.startsWith('xiaohongshu_life') || a.sources[0]?.type === 'xiaohongshu_profile_life').filter(uniqueNote)
  const rentalCase = alerts.find(a => a.sources[0]?.type === 'xiaohongshu_case')
  const titles = alerts.filter(a => a.sources[0]?.type === 'xiaohongshu_title')
  const rentalCount = notes.length + titles.length + Number(!!rentalCase)
  if (!rentalCount && !lifestyle.length && (!header || xhsListings.length > 0)) return null
  return { notes, lifestyle, rentalCase, titles, header, rentalCount }
}

export function XiaohongshuNotes({ group, housingFirst }: { group: NonNullable<ReturnType<typeof collectXiaohongshu>>; housingFirst: boolean }) {
  const { notes, lifestyle, rentalCase, titles, header, rentalCount } = group
  const noteRow = ({ message, sources: [note] }: ResultAlert) => (
    <li key={[note.url, note.title].join("|")}>
      <span className="saveable-heading">
        {note.type === 'xiaohongshu_life_search' || note.type === 'xiaohongshu_profile_life'
          ? <strong>{note.title}</strong>
          : <a href={note.url} target="_blank" rel="noreferrer">{note.title}</a>}
        {note.url && <SaveButton item={{id:'knowledge:'+note.url+':'+(note.title||''),category:'knowledge',title:note.title||'小红书经验',detail:message,href:note.url}}/>}
      </span>
      <small>
        {message}
        {note.type === 'xiaohongshu_profile_life' && <> · <a href={note.url} target="_blank" rel="noreferrer">作者主页</a></>}
        {' · '}<a
          href={note.type === 'xiaohongshu_life_search' ? note.url :
            `https://www.xiaohongshu.com/search_result?${new URLSearchParams({ keyword: note.title || '' })}`}
          target="_blank" rel="noreferrer">{note.type === 'xiaohongshu_profile_life' ? '按关键词搜索' : '按标题搜索'}</a>
      </small>
    </li>
  )
  return (
    <ReadingCard kind="xhs" className="xhs-notes xhs-life" title={rentalCount ? '租客实地经验' : lifestyle.length ? '周边生活' : '租客经验'} source="小红书" label="小红书 · 新加坡生活经验">
      <ReadingRows items={[...notes.map(noteRow),
        ...titles.map(({ message: author, sources: [source] }) => <li key={source.title}>
          <strong>{source.title}</strong>
          <small><a href={source.url} target="_blank" rel="noreferrer">{author} 的主页</a>
            {' · '}<a href={`https://www.xiaohongshu.com/search_result?${new URLSearchParams({ keyword: source.title || '' })}`}
              target="_blank" rel="noreferrer">按完整标题搜索</a></small>
        </li>),
        ...(rentalCase ? [<li key="rental-case">
        <h3>看房避坑帖 · 照片里的卧室有窗户和空调吗？</h3>
        <p>{rentalCase.message}</p>
        <div className="ai-links">{rentalCase.sources.map(source =>
          <a key={source.url} href={source.url} target="_blank" rel="noreferrer">{source.title}</a>)}</div>
        </li>] : []), ...(!housingFirst ? lifestyle.map(noteRow) : [])]} />
      {housingFirst && lifestyle.length > 0 && <details className="reading-more">
        <summary><span className="when-closed">查看周边生活笔记（{lifestyle.length} 篇）</span><span className="when-open">收起周边生活笔记</span></summary>
        <ul className="reading-rows">{lifestyle.map(noteRow)}</ul>
      </details>}
      {!rentalCount && !lifestyle.length && header && <p>{header.message}</p>}
      {header?.sources[0]?.url && <a className="resource-search" href={header.sources[0].url} target="_blank" rel="noreferrer"
        title={header.sources[0].title}>去小红书继续搜索 ↗</a>}
    </ReadingCard>
  )
}
