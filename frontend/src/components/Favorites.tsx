import { useState, type ReactNode } from 'react'
import { FAVORITE_COUNTS, FAVORITE_LISTING, type CountCard } from '../data'

// 素材来自设计稿图集：三只吉祥物、两条波浪与房源实拍图
const HERO_MASCOT = new URL('../assets/fav-mascot-hero.png', import.meta.url).href
const CANDIDATE_MASCOT = new URL('../assets/fav-mascot-candidate.png', import.meta.url).href
const TIP_MASCOT = new URL('../assets/fav-mascot-tip.png', import.meta.url).href
const SCAN_LULU = new URL('../assets/companion-icon.png', import.meta.url).href
const ROOM_PHOTO = new URL('../assets/favorite-room.png', import.meta.url).href

// 共享 Icons.tsx 的 wrap() 会把 path 字符串当文本渲染；本页图标统一用 inline SVG，
// 与素材图集保持同一套深蓝线稿 + 浅蓝填充的视觉语言。
function LineIcon({ children, size = 22 }: { children: ReactNode; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
      aria-hidden="true">
      {children}
    </svg>
  )
}

const SearchIcon = () => <LineIcon size={22}><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 4.5 4.5" /></LineIcon>
const ChevronRight = ({ size = 14 }: { size?: number }) => <LineIcon size={size}><path d="m9 5 7 7-7 7" /></LineIcon>

const BookIcon = () => <LineIcon size={26}>
  <path d="M12 6.4C9.7 4.9 6.8 4.6 3.8 5.1v13c3-.5 5.9-.2 8.2 1.3 2.3-1.5 5.2-1.8 8.2-1.3v-13c-3-.5-5.9-.2-8.2 1.3Z" fill="#E7EFFC" />
  <path d="M12 6.4v13" />
</LineIcon>
const PeopleIcon = () => <LineIcon size={26}>
  <circle cx="9.2" cy="8.8" r="3.2" />
  <path d="M3.4 19.2c.4-3.7 2.7-5.7 5.8-5.7s5.4 2 5.8 5.7" />
  <path d="M16.4 6.2a3 3 0 0 1 .2 5.9M17.8 13.9c2 .6 3.3 2.3 3.6 5.3" />
</LineIcon>
const BoxIcon = () => <LineIcon size={26}>
  <path d="m12 3 8 4.3v9.4L12 21l-8-4.3V7.3L12 3Z" fill="#E7EFFC" />
  <path d="m4 7.3 8 4.3 8-4.3M12 11.6V21" />
</LineIcon>
const ClipboardIcon = () => <LineIcon size={26}>
  <rect x="4.5" y="5" width="15" height="15.5" rx="2.6" fill="#E7EFFC" />
  <path d="M9.2 5V3.8h5.6V5" />
  <circle cx="9.2" cy="11.2" r="1" fill="#1958BD" stroke="none" />
  <path d="M12.4 11.2h3.6M9.2 15.6h3.6M15 15.6h1" />
</LineIcon>

function CountGlyph({ icon }: { icon: CountCard['icon'] }) {
  switch (icon) {
    case 'book': return <BookIcon />
    case 'bell': return <img className="fav-count-scan" src={SCAN_LULU} alt="" />
    case 'people': return <PeopleIcon />
    case 'box': return <BoxIcon />
    case 'clipboard': return <ClipboardIcon />
    default: return <BookIcon />
  }
}

const PinIcon = () => <LineIcon size={16}>
  <path d="M12 21s6.5-5.6 6.5-10.8A6.5 6.5 0 0 0 5.5 10.2C5.5 15.4 12 21 12 21Z" />
  <circle cx="12" cy="10.2" r="2.2" />
</LineIcon>
const CalendarIcon = () => <LineIcon size={16}>
  <rect x="3.5" y="5.5" width="17" height="15" rx="2.4" />
  <path d="M7.5 3.3v4.2M16.5 3.3v4.2M3.5 10h17M8 14h3" />
</LineIcon>
function BookmarkIcon({ filled }: { filled: boolean }) {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M6 3.5h12a1.2 1.2 0 0 1 1.2 1.2v16.3L12 16.5l-7.2 4.5V4.7A1.2 1.2 0 0 1 6 3.5Z"
      fill={filled ? '#1958BD' : 'none'} stroke="#1958BD" strokeWidth="1.8" strokeLinejoin="round" />
  </svg>
}
function AlertIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#A97428"
    strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" /><path d="M12 7.3v5.4M12 16.2v.1" />
  </svg>
}
function CompareIcon() {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="2.5" y="6" width="12" height="13.5" rx="2.5" />
    <path d="M7 6V4.5A2.5 2.5 0 0 1 9.5 2h8A2.5 2.5 0 0 1 20 4.5v11a2.5 2.5 0 0 1-2.5 2.5H16" />
  </svg>
}

export function Favorites() {
  const [saved, setSaved] = useState(true)
  const listing = FAVORITE_LISTING
  const [candidate, ...restCards] = FAVORITE_COUNTS

  return (
    <div className="tab-page favorites-page">
      <header className="fav-header">
        <div className="tab-header-row">
          <h2>我的收藏</h2>
          <button className="icon-btn" aria-label="搜索"><SearchIcon /></button>
        </div>
        <p className="fav-subtitle">整理心仪的房源与重要信息，<br />辅助你的租房决策。</p>
        <img className="fav-hero-mascot" src={HERO_MASCOT} alt="" />
      </header>

      <div className="tab-scroll fav-scroll">
        <button className="fav-candidate">
          <img className="fav-candidate-mascot" src={CANDIDATE_MASCOT} alt="" />
          <span className="fav-candidate-divider" />
          <span className="fav-candidate-copy">
            <strong>{candidate.label}</strong>
            <small>已收藏的房源与待确认信息</small>
          </span>
          <strong className="fav-candidate-count">{candidate.count}</strong>
          <span className="fav-glyph"><ChevronRight size={20} /></span>
        </button>

        <div className="fav-count-grid">
          {restCards.map((card) => (
            <button className="fav-count-card" key={card.id}>
              <span className="fav-glyph"><CountGlyph icon={card.icon} /></span>
              <span className="fav-count-label">{card.label}</span>
              <strong className="fav-count-num">{card.count}</strong>
              <span className="fav-glyph"><ChevronRight size={14} /></span>
            </button>
          ))}
        </div>

        <section className="fav-section">
          <div className="hub-section-head">
            <h3>正在考虑的房源</h3>
            <button className="more-link">全部 <ChevronRight size={13} /></button>
          </div>

          <div className="fav-listing">
            <div className="fav-listing-top">
              <div className="fav-listing-photo"><img src={ROOM_PHOTO} alt="" /></div>
              <div className="fav-listing-main">
                <strong className="fav-listing-price">{listing.price}</strong>
                <span className="fav-listing-loc"><PinIcon /> {listing.location}</span>
                <div className="fav-tags">
                  <span>独立房间</span><span>近地铁</span>
                </div>
              </div>
              <button
                className="fav-save"
                aria-label={saved ? '取消收藏' : '收藏'}
                onClick={() => setSaved((v) => !v)}
              >
                <BookmarkIcon filled={saved} />
              </button>
            </div>

            <div className="fav-tip">
              <img src={TIP_MASCOT} alt="" />
              <div>
                <strong>Lulu 的核实建议</strong>
                <p>建议先确认房东是否同住、水电费及烹饪限制。</p>
              </div>
            </div>

            <div className="fav-listing-info">
              <span className="fav-pending"><AlertIcon /> {listing.pending}</span>
              <span className="fav-viewing"><CalendarIcon /> {listing.viewing}</span>
              <button className="more-link fav-continue">{listing.action} <ChevronRight size={13} /></button>
            </div>

            <button className="fav-compare">
              <CompareIcon />
              <span>比较候选房源（3）</span>
              <span className="fav-compare-arrow"><ChevronRight size={18} /></span>
            </button>
          </div>
        </section>
      </div>
    </div>
  )
}
