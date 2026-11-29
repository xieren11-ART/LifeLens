import { useState } from 'react'
import { COLORS, SOURCE_DETAILS } from '../data'
import { IconChevron, IconHeart, PlatformMark } from './Icons'

// 三级界面：房源检索 · 来源缩略图
// 每个网站 / App 一张整图卡片：灰蓝区展示该来源资料，点整张卡片跳转原始来源
export function SourceDetail({
  selectedId,
  onSelect,
}: {
  selectedId: string
  onSelect: (id: string) => void
}) {
  const [saved, setSaved] = useState<Record<string, boolean>>({})
  const savedCurrent = !!saved[selectedId]

  const toggleSave = (id: string) => setSaved((prev) => ({ ...prev, [id]: !prev[id] }))

  return (
    <div className="detail-page">
      <div className="detail-scroll">
        <header className="detail-header">
          <h1>检索结果</h1>
          <button
            className="detail-heart"
            aria-label={savedCurrent ? '取消收藏' : '收藏筛选结果'}
            aria-pressed={savedCurrent}
            onClick={() => toggleSave(selectedId)}
          >
            <IconHeart size={23} color={savedCurrent ? COLORS.blue : '#8795A8'} filled={savedCurrent} />
          </button>
        </header>

        {SOURCE_DETAILS.map((d) => (
          <a
            className={`source-shot ${selectedId === d.id ? 'selected' : ''}`}
            key={d.id}
            href={`https://${d.sourceUrl}`}
            target="_blank"
            rel="noreferrer"
            onClick={() => onSelect(d.id)}
            aria-label={`打开 ${d.sourceName} 原始来源`}
          >
            <div className={`shot-photo shot-${d.platform}`}>
              {/* 灰蓝区：该网站 / App 的资料预览 */}
              <div className="shot-preview">
                <div className="preview-chrome">
                  <span className="preview-dot" /><span className="preview-dot" /><span className="preview-dot" />
                  <span className="preview-domain">{d.sourceUrl}</span>
                </div>
                <div className="preview-body">
                  <div className="preview-source">
                    <PlatformMark platform={d.platform} size={18} />
                    <strong>{d.sourceName}</strong>
                    <span className={`kind-tag ${d.kind}`}>
                      {d.kind === 'official' ? '官方资料' : '经验分享'}
                    </span>
                  </div>
                  <h2>{d.headline}</h2>
                  <p className="preview-price">{d.price}</p>
                  <dl className="preview-facts">
                    {d.facts.slice(0, 3).map((f) => (
                      <div className="preview-fact" key={f.label}>
                        <dt>{f.label}</dt>
                        <dd>{f.value}</dd>
                      </div>
                    ))}
                  </dl>
                  {d.notes[0] && <p className="preview-note">{d.notes[0]}</p>}
                </div>
              </div>
            </div>
            <div className="shot-foot">
              <span className="shot-source-btn">
                {d.buttonLabel}
                <IconChevron size={15} color={COLORS.blue} />
              </span>
            </div>
          </a>
        ))}
      </div>
    </div>
  )
}
