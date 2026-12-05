import { useEffect, useId, useRef, useState } from 'react'
import { readStored, useStored, writeStored } from '../assistant/library'
import { PLATFORMS, SOURCE_LOGOS, type PlatformId } from '../data'
import { IconArrowUpRight, IconChevronLeft, IconClose, IconHistory } from './Icons'

type SourceId = Exclude<PlatformId, 'maps'>
export type SearchPanel = 'history' | SourceId
export type HistoryEntry = { query: string; sources: PlatformId[] }

const historyKey = 'searchHistory'
const emptyHistory: HistoryEntry[] = []
const sourceNames = Object.fromEntries(PLATFORMS.map(p => [p.id, p.id === 'maps' ? '区域地图' : p.name]))
const sourceDetails: Record<SourceId, { description: string; note: string; link: string; url: string }> = {
  propertyguru: {
    description: '按区域、房型和月租查找新加坡出租房源，在结果列表里比较挂牌价格。',
    note: '点房源上的 PropertyGuru 链接，可以核对照片、租金和当前出租状态。',
    link: '浏览 PropertyGuru 出租房源', url: 'https://www.propertyguru.com.sg/property-for-rent',
  },
  xhs: {
    description: '查看小红书上的新加坡租房笔记，了解租客的看房经历、通勤感受和周边生活。',
    note: '在结果的「经验」页可以查看笔记来源。有原文链接的笔记可直接打开，也可以按标题查找。',
    link: '去小红书看租房笔记', url: 'https://www.xiaohongshu.com/search_result?' + new URLSearchParams({ keyword: '新加坡租房' }),
  },
  zhihu: {
    description: '查找新加坡租房问答、留学生经验和知识库摘录，了解选区、看房和签约时值得问的问题。',
    note: '在结果的「经验」页可以阅读相关摘录，点文章标题查看作者的完整说法。',
    link: '去知乎看租房经验', url: 'https://www.zhihu.com/search?' + new URLSearchParams({ type: 'content', q: '新加坡租房' }),
  },
}

function validEntries(value: unknown): HistoryEntry[] {
  if (!Array.isArray(value)) return emptyHistory
  return value.filter(entry => typeof entry?.query === 'string' && entry.query.trim() &&
    Array.isArray(entry.sources) && entry.sources.length && entry.sources.every((id: unknown) =>
      PLATFORMS.some(platform => platform.id === id)))
}

export function useSearchHistory() {
  const stored = useStored<unknown>(historyKey, emptyHistory)
  const [temporary, setTemporary] = useState<HistoryEntry[] | null>(null)
  function update(query: string, entry?: HistoryEntry) {
    const previous = temporary ?? validEntries(readStored(historyKey, emptyHistory))
    const others = previous.filter(item => item.query !== query)
    const next = entry ? [entry, ...others].slice(0, 20) : others
    try {
      writeStored(historyKey, next)
      setTemporary(null)
    } catch {
      setTemporary(next)
    }
  }
  return {
    entries: temporary ?? validEntries(stored),
    record: (entry: HistoryEntry) => update(entry.query, entry),
    remove: (query: string) => update(query),
  }
}

export function SearchPanelDialog({ panel, entries, onDismiss, onReplay, onRemove }: {
  panel: SearchPanel
  entries: HistoryEntry[]
  onDismiss: () => void
  onReplay: (entry: HistoryEntry) => void
  onRemove: (query: string) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const el = dialog.current
    el?.showModal()
    const close = () => el?.close()
    window.addEventListener('hashchange', close)
    return () => window.removeEventListener('hashchange', close)
  }, [])
  return <dialog ref={dialog} className="search-panel" aria-labelledby={titleId} onClose={onDismiss}>
    <header>
      <form method="dialog"><button type="submit" aria-label="返回搜索"><IconChevronLeft size={21} /></button></form>
      <h2 id={titleId}>{panel === 'history' ? '搜索历史' : sourceNames[panel] + ' 详情'}</h2>
    </header>
    {panel === 'history' ? (entries.length ? <ul className="search-history-list">
      {entries.map(entry => <li key={entry.query}>
        <button type="button" className="history-replay" aria-label={'重新搜索 ' + entry.query}
          onClick={() => { dialog.current?.close(); onReplay(entry) }}>
          <IconHistory size={17} />
          <span><strong>{entry.query}</strong><small>{entry.sources.map(id => sourceNames[id]).join(' · ')}</small></span>
        </button>
        <button type="button" className="history-remove" aria-label={'删除记录 ' + entry.query}
          onClick={() => onRemove(entry.query)}><IconClose size={16} /></button>
      </li>)}
    </ul> : <p className="history-empty">还没有搜索记录。开始检索后，可以在这里找到之前的需求。</p>)
      : <div className="source-explanation">
        <img src={SOURCE_LOGOS[panel]} alt="" />
        <p>{sourceDetails[panel].description}</p>
        <p>{sourceDetails[panel].note}</p>
        <a href={sourceDetails[panel].url} target="_blank" rel="noopener noreferrer">
          {sourceDetails[panel].link}<IconArrowUpRight size={15} />
        </a>
      </div>}
  </dialog>
}
