import type { ReactNode } from 'react'
import { IconShield } from './Icons'
import { SOURCE_LOGOS } from '../data'

type ReadingKind = 'zhihu' | 'xhs' | 'risk'

export function ReadingCard({ kind, title, source, children, className = '', label }: {
  kind: ReadingKind
  title: string
  source: string
  children: ReactNode
  className?: string
  label?: string
}) {
  return <section className={`reading-card reading-${kind} ${className}`} aria-label={label || title}>
    <header className="reading-heading">
      <span className="reading-icon" aria-hidden="true">
        {kind === 'risk' ? <IconShield size={20} />
          : <img src={kind === 'zhihu' ? SOURCE_LOGOS.zhihu : SOURCE_LOGOS.xhs} alt="" />}
      </span>
      <h2>{title}</h2>
      <span className="reading-source">{source}</span>
    </header>
    {children}
  </section>
}

export function ReadingRows({ items, unit = '篇' }: { items: ReactNode[]; unit?: string }) {
  if (!items.length) return null
  return <>
    <ul className="reading-rows">{items.slice(0, 2)}</ul>
    {items.length > 2 && <details className="reading-more">
      <summary><span className="when-closed">展开其余 {items.length - 2} {unit}</span><span className="when-open">收起</span></summary>
      <ul className="reading-rows">{items.slice(2)}</ul>
    </details>}
  </>
}
