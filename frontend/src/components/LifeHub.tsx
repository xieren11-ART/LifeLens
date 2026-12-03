import { useState } from 'react'
import { IDLE_ITEMS, ROOMMATE_CANDIDATE } from '../data'

// 生活互助页素材：全部来自设计稿提供的原始图片，仅用于视觉还原。
const HUB_BANNER = new URL('../assets/hub-banner.jpg', import.meta.url).href
const HUB_ROOMMATES = new URL('../assets/hub-roommates.png', import.meta.url).href
const HUB_VIEWING = new URL('../assets/hub-viewing.png', import.meta.url).href
const HUB_SWAP = new URL('../assets/hub-swap.png', import.meta.url).href
const HUB_AVATAR = new URL('../assets/hub-avatar.png', import.meta.url).href
const HUB_DESK = new URL('../assets/hub-desk.png', import.meta.url).href
const HUB_COOKER = new URL('../assets/hub-cooker.png', import.meta.url).href
const HUB_LOCATION = new URL('../assets/hub-location.png', import.meta.url).href

const ENTRIES = [
  { id: 'roommate', label: '找室友', image: HUB_ROOMMATES },
  { id: 'viewing', label: '互助看房', image: HUB_VIEWING },
  { id: 'idle', label: '闲置置换', image: HUB_SWAP },
]
const IDLE_IMAGES: Record<string, string> = { desk: HUB_DESK, cooker: HUB_COOKER }

// 共享 Icons.tsx 里的 SVG 图标无法渲染，这里直接写本地 SVG，不影响其他页面。
function BellIcon() {
  return (
    <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
      <path d="M10 21h4" />
    </svg>
  )
}
function ChevronDown() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m4 6 4 4 4-4" />
    </svg>
  )
}
function ChevronRight() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m6 3 5 5-5 5" />
    </svg>
  )
}

export function LifeHub() {
  const [expanded, setExpanded] = useState<string | null>(null)
  const roommate = ROOMMATE_CANDIDATE
  const profile = roommate.profile.split(' · ').slice(0, 2).join(' · ')

  return (
    <div className="tab-page hub-page">
      <header className="tab-header hub-header">
        <div className="tab-header-row">
          <h2>生活互助</h2>
          <button className="icon-btn hub-bell" aria-label="通知" onClick={() => setExpanded(expanded === 'bell' ? null : 'bell')}>
            <BellIcon />
          </button>
        </div>
        <button className="location-line" onClick={() => setExpanded(expanded === 'location' ? null : 'location')}>
          <img className="hub-pin" src={HUB_LOCATION} alt="" aria-hidden="true" />
          <span>Singapore · NUS 周边</span>
          <ChevronDown />
        </button>
      </header>

      <div className="tab-scroll hub-scroll">
        <section className="hero-card hub-hero">
          <img className="hub-hero-art" src={HUB_BANNER} alt="" aria-hidden="true" />
          <div className="hub-hero-copy">
            <h3>在陌生的城市，<br />不必独自面对。</h3>
            <p>连接与你有相似经历和需求的人</p>
          </div>
        </section>

        <div className="entry-grid hub-entries">
          {ENTRIES.map((entry) => (
            <button
              className="entry-tile hub-entry"
              key={entry.id}
              onClick={() => setExpanded(expanded === entry.id ? null : entry.id)}
            >
              <img className="hub-entry-art" src={entry.image} alt="" aria-hidden="true" />
              <span>{entry.label}</span>
            </button>
          ))}
        </div>

        <section className="hub-section">
          <div className="hub-section-head">
            <h3>可能适合你的室友</h3>
            <button className="more-link" onClick={() => setExpanded(expanded === 'roommate' ? null : 'roommate')}>
              更多 <ChevronRight />
            </button>
          </div>
          <div className="roommate-card hub-roommate-card">
            <div className="roommate-top">
              <img className="roommate-avatar hub-avatar" src={HUB_AVATAR} alt="" aria-hidden="true" />
              <div className="roommate-copy">
                <div className="roommate-name-row">
                  <strong>{roommate.name}</strong>
                  <span className="match-tag">{roommate.match}</span>
                </div>
                <p>{profile}</p>
                <div className="roommate-tags">
                  {roommate.tags.map((tag) => <span key={tag}>{tag}</span>)}
                </div>
              </div>
            </div>
            {expanded === 'roommate' && (
              <p className="hub-expanded">按预算、作息与烹饪偏好匹配，可在「我的」中完善个人档案以提高准确度。</p>
            )}
          </div>
        </section>

        <section className="hub-section">
          <div className="hub-section-head">
            <h3>互助看房</h3>
            <button className="more-link" onClick={() => setExpanded(expanded === 'viewing' ? null : 'viewing')}>
              更多 <ChevronRight />
            </button>
          </div>
          <div className="request-card hub-request-card">
            <div className="request-line">
              <img className="hub-pin" src={HUB_LOCATION} alt="" aria-hidden="true" />
              <strong>Clementi 周边</strong>
              <span className="request-kind">互助请求</span>
            </div>
            <p>还在国内，希望有人帮忙确认房间实际情况。</p>
            {expanded === 'viewing' && (
              <p className="hub-expanded">看房互助仅交换公开可见的房间信息，建议双方核实身份与房源真实性。</p>
            )}
          </div>
        </section>

        <section className="hub-section">
          <div className="hub-section-head">
            <h3>附近闲置</h3>
            <button className="more-link" onClick={() => setExpanded(expanded === 'idle' ? null : 'idle')}>
              更多 <ChevronRight />
            </button>
          </div>
          <div className="idle-grid hub-idle-grid">
            {IDLE_ITEMS.map((item) => (
              <button
                className="idle-card hub-idle-card"
                key={item.id}
                onClick={() => setExpanded(expanded === item.id ? null : item.id)}
              >
                <div className="idle-photo">
                  <img src={IDLE_IMAGES[item.kind]} alt="" aria-hidden="true" />
                </div>
                <strong>{item.name}</strong>
                <span>{item.price}</span>
              </button>
            ))}
          </div>
          {expanded && IDLE_ITEMS.some((i) => i.id === expanded) && (
            <p className="hub-expanded">闲置物品信息由社区成员提供，交易前请自行核实物品状况与交接方式。</p>
          )}
        </section>
      </div>
    </div>
  )
}
