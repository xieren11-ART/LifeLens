import { useState } from 'react'
import { COLORS, FILTER_GROUPS } from '../data'
import type { FilterGroup, FilterItem, FilterPriority } from '../data'
import { IconChevronLeft } from './Icons'

const PRIORITIES: { id: FilterPriority; label: string }[] = [
  { id: 'must', label: 'Must' },
  { id: 'prefer', label: 'Prefer' },
  { id: 'any', label: 'Any' },
]

// 筛选条件页：value 可键入、priority 可点选；初始值均由后端 AI 从需求中识别
export function FilterConditions({ onBack }: { onBack?: () => void }) {
  const [groups, setGroups] = useState<FilterGroup[]>(() =>
    FILTER_GROUPS.map((g) => ({ ...g, items: g.items.map((i) => ({ ...i })) })),
  )

  const update = (gi: number, ii: number, patch: Partial<FilterItem>) => {
    setGroups((prev) =>
      prev.map((g, i) =>
        i === gi
          ? { ...g, items: g.items.map((item, j) => (j === ii ? { ...item, ...patch } : item)) }
          : g,
      ),
    )
  }

  return (
    <div className="filter-page">
      <div className="filter-scroll">
        <header className="filter-header">
          <button className="icon-btn" onClick={onBack} aria-label="返回">
            <IconChevronLeft size={23} color={COLORS.ink} />
          </button>
          <h1>筛选条件</h1>
          <span className="filter-header-spacer" />
        </header>

        <p className="filter-hint">Must 为必要条件，Prefer 为优先，Any 表示不限。</p>

        {groups.map((group, gi) => (
          <section className="filter-group" key={group.id}>
            <h2>{group.title}</h2>
            {group.items.map((item, ii) => (
              <div className="filter-field" key={item.id}>
                <div className="filter-field-head">
                  <span>{item.label}</span>
                  <input
                    className="filter-value"
                    value={item.value}
                    onChange={(e) => update(gi, ii, { value: e.target.value })}
                    aria-label={`${item.label}的取值`}
                  />
                </div>
                <div className="filter-priorities">
                  {PRIORITIES.map((p) => (
                    <button
                      className={`filter-priority ${item.priority === p.id ? 'active' : ''}`}
                      key={p.id}
                      onClick={() => update(gi, ii, { priority: p.id })}
                      aria-pressed={item.priority === p.id}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </section>
        ))}
      </div>
    </div>
  )
}
