import { useState } from 'react'
import { COLORS, FAVORITE_COUNTS, FAVORITE_LISTING, type CountCard } from '../data'
import {
  IconSearch,
  IconChevron,
  IconHome,
  IconBook,
  IconBell,
  IconPeople,
  IconBox,
  IconClipboardCheck,
  IconBookmark,
} from './Icons'

function CountIcon({ icon }: { icon: CountCard['icon'] }) {
  const props = { size: 21, color: COLORS.blue }
  switch (icon) {
    case 'home': return <IconHome {...props} />
    case 'book': return <IconBook {...props} />
    case 'bell': return <IconBell {...props} />
    case 'people': return <IconPeople {...props} />
    case 'box': return <IconBox {...props} />
    case 'clipboard': return <IconClipboardCheck {...props} />
  }
}

export function Favorites() {
  const [saved, setSaved] = useState(true)
  const listing = FAVORITE_LISTING

  return (
    <div className="tab-page">
      <header className="tab-header">
        <div className="tab-header-row">
          <h2>我的收藏</h2>
          <button className="icon-btn" aria-label="搜索">
            <IconSearch size={22} color={COLORS.ink} />
          </button>
        </div>
      </header>

      <div className="tab-scroll">
        <div className="count-grid">
          {FAVORITE_COUNTS.map((card) => (
            <button className="count-card" key={card.id}>
              <div className="count-card-top">
                <CountIcon icon={card.icon} />
                <strong>{card.count}</strong>
              </div>
              <span>{card.label}</span>
            </button>
          ))}
        </div>

        <section className="hub-section">
          <div className="hub-section-head">
            <h3>正在考虑的房源</h3>
            <button className="more-link">全部 <IconChevron size={13} color={COLORS.blue} /></button>
          </div>

          <div className="favorite-listing">
            <div className="favorite-listing-head">
              <div className="listing-thumb" aria-hidden="true">
                <svg viewBox="0 0 64 64" width="64" height="64">
                  <rect width="64" height="64" fill="#E9EEF5" />
                  <rect x="8" y="24" width="48" height="30" rx="3" fill="#C9D3DF" />
                  <rect x="12" y="30" width="20" height="18" rx="2" fill="#F5F7FB" />
                  <rect x="36" y="30" width="16" height="11" rx="2" fill="#DCE4EE" />
                  <path d="M4 24 32 10l28 14" fill="none" stroke="#B4C1D1" strokeWidth="3" strokeLinejoin="round" />
                </svg>
              </div>
              <div className="favorite-listing-copy">
                <strong>{listing.price}</strong>
                <span>{listing.location}</span>
                <small>{listing.pending}</small>
              </div>
              <button
                className={`save-btn ${saved ? 'saved' : ''}`}
                aria-label={saved ? '取消收藏' : '收藏'}
                onClick={() => setSaved((v) => !v)}
              >
                <IconBookmark size={18} color={COLORS.blue} />
              </button>
            </div>
            <div className="favorite-listing-foot">
              <span>{listing.viewing}</span>
              <button className="more-link">{listing.action} <IconChevron size={13} color={COLORS.blue} /></button>
            </div>
          </div>

          <button className="primary-wide">比较候选房源</button>
        </section>
      </div>
    </div>
  )
}
