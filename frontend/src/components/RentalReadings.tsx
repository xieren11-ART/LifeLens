import { SaveButton } from '../assistant/library'
import { isListing, type ResultAlert } from './CandidateReviews'
import { KnowledgeExcerpt } from './KnowledgeExcerpt'
import { ReadingCard, ReadingRows } from './ReadingCard'
import { collectXiaohongshu, XiaohongshuNotes } from './XiaohongshuNotes'

type Source = ResultAlert['sources'][number]

function readingLinks(alerts: ResultAlert[], kinds: string[]) {
  const seen = new Set<string>()
  return alerts.flatMap(alert => alert.sources.flatMap(source => {
    if (!source.url || !/^https?:\/\//i.test(source.url) || !kinds.includes(source.type || '') || seen.has(source.url)) return []
    seen.add(source.url)
    return [{ source: { ...source, url: source.url }, message: alert.message, tip: alert.reading?.facts.tip }]
  }))
}

export function collectReadings(alerts: ResultAlert[], withZhihu: boolean, withXhs: boolean, housingFirst: boolean) {
  const zhihu = withZhihu ? readingLinks(alerts.filter(a => !isListing(a) || !!a.reading?.facts.tip), ['experience', 'experience_reading']) : []
  const search = withZhihu ? alerts.find(a => a.sources[0]?.type === 'experience_search') : undefined
  const knowledge = withZhihu ? alerts.filter(a => a.sources[0]?.type === 'zhihu_knowledge') : []
  const zhihuUrls = new Set(zhihu.map(link => link.source.url.split('?')[0]))
  const official = readingLinks(alerts, ['rental_guide'])
  const usedUrls = new Set([...zhihuUrls, ...official.map(link => link.source.url.split('?')[0])])
  const risks = [...official, ...readingLinks(alerts, ['web_rental_guide']).filter(link => !usedUrls.has(link.source.url.split('?')[0]))]
  const xhs = withXhs ? collectXiaohongshu(alerts) : null
  const count = zhihu.length + knowledge.length + risks.length + (xhs?.rentalCount ?? 0) + (housingFirst ? 0 : xhs?.lifestyle.length ?? 0)
  return { zhihu, search, knowledge, risks, xhs, housingFirst, count }
}

type LinkRow = ReturnType<typeof readingLinks>[number]

function readingRow({ source, message, tip }: LinkRow, risk = false) {
  const host = source.url.split('/')[2]
  const fullTitle = source.title || host
  const parts = /^(.*?)\s+·\s+(.+)$/.exec(fullTitle)
  const publisher = parts?.[1] || host
  const title = risk && parts ? parts[2] : fullTitle.replace(/\s*[-–—]\s*知乎\s*$/, '')
  const caption = risk ? (source.type === 'rental_guide' ? '官方资料' : '租房指南') + ' · ' + publisher
    : message === '新加坡通用租房参考' ? '新加坡通用经验'
    : source.type === 'experience_reading' ? '已收录的回答' : ''
  const excerpt = source.type === 'rental_guide' ? message : tip
  return <li key={source.url}>
    <div className="saveable-heading">
      <a href={source.url} target="_blank" rel="noreferrer">{title}</a>
      <SaveButton item={{ id: 'knowledge:' + source.url, category: 'knowledge', title: fullTitle, detail: '租房阅读资料', href: source.url }} />
    </div>
    {excerpt && <p className="reading-excerpt">{excerpt}</p>}
    {caption && <small>{caption}</small>}
  </li>
}

export function SourceLinks({ sources }: { sources: Source[] }) {
  const unique = new Map(sources.filter(s => s.url && /^https?:\/\//i.test(s.url)).map(s => [s.url, s]))
  return <div className="source-text-links">{[...unique.values()].map(s =>
    <a key={s.url} href={s.url} target="_blank" rel="noreferrer">{s.title || s.url} ↗</a>)}</div>
}

export function RentalReadings({ readings }: { readings: ReturnType<typeof collectReadings> }) {
  const { zhihu, search, knowledge, risks, xhs, housingFirst } = readings
  return <>
    {(zhihu.length > 0 || search || knowledge.length > 0) && <ReadingCard kind="zhihu" title="租客选房经验" source="知乎" label="知乎租房攻略" className="zhihu-guides">
      <ReadingRows items={zhihu.map(link => readingRow(link))} />
      {search && <>{!zhihu.length && <p>{search.message}</p>}<SourceLinks sources={search.sources} /></>}
      {knowledge.length > 0 && <div className="reading-knowledge-group">
        <h3>知乎知识库摘录</h3>
        <ReadingRows items={knowledge.map((alert, i) => <li key={alert.sources[0]?.url || i}><KnowledgeExcerpt alert={alert} /></li>)} />
      </div>}
    </ReadingCard>}
    {xhs && <XiaohongshuNotes group={xhs} housingFirst={housingFirst} />}
    {risks.length > 0 && <ReadingCard kind="risk" title="签约避坑指南" source={risks.every(r => r.source.type === 'rental_guide') ? '官方资料'
        : risks.some(r => r.source.type === 'rental_guide') ? '官方与公开资料' : '公开资料'} label="避坑指南" className="rental-risk-guides">
      <ReadingRows items={risks.map(link => readingRow(link, true))} unit="条" />
    </ReadingCard>}
  </>
}
