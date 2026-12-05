import type { RiskCoverage } from './contractRisk'
import { useMemo, useSyncExternalStore, useState } from 'react'
import { knowledge, type Finding } from './review'
import { mergeRecent } from './reminders'
import { IconBookmark } from '../components/Icons'

export type Category = 'listing' | 'knowledge' | 'alert' | 'roommate' | 'idle' | 'viewing'
export type Saved = {
  id: string
  category: Category
  title: string
  detail: string
  href?: string
  coverage?: RiskCoverage
  findings?: Finding[]
  checked?: string[]
  viewingScope?: string
  viewingExtrasReviewed?: boolean
  viewingChecksVersion?: number
  checklist?: boolean
}
export const officialGuides: Saved[] = knowledge.filter(record => record.type === 'official').map(record => {
  const privateLease = record.id === 'sg-cea-tenancy-agreement-template'
  const link = privateLease ? record.next_step : record
  return {
    id: 'knowledge:' + record.url,
    category: 'knowledge',
    title: privateLease ? '私人住宅租房合同与签约清单' : record.topic,
    detail: link.title,
    href: link.url,
  }
})
const prefix = 'lifelens.mvp.'
const listeners = new Set<() => void>()
const cache = new Map<string, string>()
function notify() {
  listeners.forEach((fn) => fn())
}
window.addEventListener('storage', (event) => {
  if (!event.key || event.key.startsWith(prefix)) notify()
})
const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
function raw(key: string) {
  try {
    return localStorage.getItem(prefix + key)
  } catch {
    return cache.get(key) ?? null
  }
}
export function readStored<T>(key: string, fallback: T): T {
  try { return JSON.parse(raw(key) || 'null') ?? fallback } catch { return fallback }
}
export function useStored<T>(key: string, fallback: T): T {
  const value = useSyncExternalStore(subscribe, () => raw(key))
  return useMemo(() => {
    try {
      return value ? (JSON.parse(value) as T) : fallback
    } catch {
      return fallback
    }
  }, [value, fallback])
}
export function writeStored<T>(key: string, value: T) {
  const json = JSON.stringify(value)
  try {
    localStorage.setItem(prefix + key, json)
  } catch {
    throw new Error('浏览器未能保存，请检查可用空间或存储权限。')
  }
  cache.set(key, json)
  notify()
}
const empty: Saved[] = []
export function useSaved() {
  const saved = useStored('saved', empty)
  return useMemo(() => saved.map(item =>
    item.category === 'knowledge' ? officialGuides.find(guide => guide.id === item.id) ?? item : item
  ), [saved])
}
export function editSaved(update: (items: Saved[]) => Saved[]) {
  const items: Saved[] = JSON.parse(raw('saved') || '[]')
  writeStored('saved', update(items))
}
export function rememberFindings(findings: Finding[], replacePrefix?: string) {
  const previous: Finding[] = JSON.parse(raw('recent') || '[]')
  const next = mergeRecent(previous, findings, replacePrefix)
  if (next !== previous) writeStored('recent', next)
}
export function SaveButton({ item }: { item: Saved }) {
  const saved = useSaved().some((s) => s.id === item.id)
  const [error, setError] = useState('')
  return (
    <span className="save-control">
      <button
        type="button"
        aria-pressed={saved}
        aria-label={(saved ? '取消收藏' : '收藏') + ' ' + item.title}
        title={saved ? '取消收藏' : '收藏'}
        onClick={() => {
          try {
            editSaved((list) =>
              list.some((s) => s.id === item.id) ? list.filter((s) => s.id !== item.id) : [item, ...list],
            )
            setError('')
          } catch {
            setError('未能保存，请检查浏览器存储。')
          }
        }}
      >
        <IconBookmark size={22} filled={saved} />
      </button>
      {error && <small role="alert">{error}</small>}
    </span>
  )
}
export { go } from '../navigation'
export function toggleId(ids: string[], id: string) {
  return ids.includes(id) ? ids.filter((v) => v !== id) : [...ids, id]
}
