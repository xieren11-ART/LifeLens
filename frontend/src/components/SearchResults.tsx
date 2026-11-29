import { useState } from 'react'
import { COLORS, LISTINGS } from '../data'
import type { Listing } from '../data'
import { IconChevron, IconHeart, IconImage } from './Icons'

// 二级界面：房源检索 · 检索结果
// 以图片占位卡片分组展示跨网站 / App 的检索结果
export function SearchResults({
  selectedId,
  onOpen,
}: {
  selectedId: string
  onOpen: (id: string) => void
}) {
  const [showAll, setShowAll] = useState(false)
  const [saved, setSaved] = useState<Record<string, boolean>>({})

  const exactAll = LISTINGS.filter((item) => item.group === 'exact')
  const partial = LISTINGS.filter((item) => item.group === 'partial')
  const exact = showAll ? exactAll : exactAll.slice(0, 2)

  const toggleSave = (id: string) => setSaved((prev) => ({ ...prev, [id]: !prev[id] }))

  const card = (item: Listing) => (
    <div
      key={item.id}
      className={`photo-card ${selectedId === item.detailId ? 'selected' : ''}`}
      onClick={() => onOpen(item.detailId)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onOpen(item.detailId) }}
    >
      <div className="photo-thumb"><IconImage size={30} color="#8795A8" /></div>
      <div className="photo-copy">
        <strong className="photo-title">{item.title}</strong>
        <strong className="photo-price">{item.price}</strong>
        <div className="photo-foot">
          <span>{item.location}</span>
          <span>{item.size}</span>
        </div>
      </div>
      <span
        className="photo-heart"
        role="button"
        tabIndex={0}
        aria-label={saved[item.id] ? '取消收藏' : '收藏房源'}
        aria-pressed={!!saved[item.id]}
        onClick={(e) => { e.stopPropagation(); toggleSave(item.id) }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.stopPropagation()
            toggleSave(item.id)
          }
        }}
      >
        <IconHeart size={22} color={saved[item.id] ? COLORS.blue : '#8795A8'} filled={!!saved[item.id]} />
      </span>
    </div>
  )

  return (
    <div className="results-page">
      <div className="results-scroll">
        <h1 className="results-title">检索结果</h1>
        <p className="results-group-label">共检索到18条房源在公开信息中明确符合需求</p>
        <div className="photo-list">{exact.map(card)}</div>
        <button className="more-link" onClick={() => setShowAll((v) => !v)}>
          {showAll ? '收起' : '查看更多'} <IconChevron size={14} color={COLORS.blue} />
        </button>

        <p className="results-group-label results-group-label--second">另有23条房源符合部分信息</p>
        <div className="photo-list">{partial.map(card)}</div>
      </div>
    </div>
  )
}
