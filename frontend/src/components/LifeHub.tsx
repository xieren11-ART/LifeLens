import { useState } from 'react'
import { COLORS, IDLE_ITEMS, ROOMMATE_CANDIDATE } from '../data'
import {
  IconBell,
  IconPin,
  IconChevronDown,
  IconChevron,
  IconPeople,
  IconHome,
  IconSwap,
  IconProfile,
  IconImage,
} from './Icons'

// 闲置物品的图形占位：设计稿里是真实照片，这里用扁平图形替代，避免编造图片内容。
function ItemArt({ kind }: { kind: 'desk' | 'cooker' }) {
  if (kind === 'desk') {
    return (
      <svg viewBox="0 0 120 96" className="idle-art" aria-hidden="true">
        <rect width="120" height="96" fill="#EAF0F7" />
        <rect x="16" y="38" width="88" height="7" rx="2" fill="#B9A58C" />
        <rect x="22" y="45" width="6" height="34" rx="2" fill="#9D8870" />
        <rect x="92" y="45" width="6" height="34" rx="2" fill="#9D8870" />
        <rect x="30" y="24" width="26" height="14" rx="2" fill="#F5F7FB" stroke="#C7D2E0" strokeWidth="1.5" />
        <path d="M43 24v14M30 31h26" stroke="#C7D2E0" strokeWidth="1.5" />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 120 96" className="idle-art" aria-hidden="true">
      <rect width="120" height="96" fill="#F4EEE9" />
      <rect x="30" y="34" width="60" height="46" rx="10" fill="#FFFFFF" stroke="#DCD2C8" strokeWidth="1.5" />
      <rect x="26" y="29" width="68" height="10" rx="5" fill="#E8DED3" />
      <rect x="52" y="24" width="16" height="6" rx="3" fill="#D3C5B7" />
      <circle cx="60" cy="58" r="11" fill="#F5F1ED" stroke="#E4D9CE" strokeWidth="1.5" />
      <path d="M60 58v-6M60 58l5 3" stroke="#B9A794" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

export function LifeHub() {
  const [expanded, setExpanded] = useState<string | null>(null)
  const roommate = ROOMMATE_CANDIDATE

  return (
    <div className="tab-page">
      <header className="tab-header">
        <div className="tab-header-row">
          <h2>生活互助</h2>
          <button className="icon-btn" aria-label="通知">
            <IconBell size={22} color={COLORS.ink} />
          </button>
        </div>
        <button className="location-line">
          <IconPin size={15} color={COLORS.blue} />
          <span>Singapore · NUS 周边</span>
          <IconChevronDown size={14} color={COLORS.blue} />
        </button>
      </header>

      <div className="tab-scroll">
        <section className="hero-card">
          <h3>在陌生的城市，不必独自面对。</h3>
          <p>连接与你有相似经历和需求的人。</p>
        </section>

        <div className="entry-grid">
          <button className="entry-tile" onClick={() => setExpanded(expanded === 'roommate' ? null : 'roommate')}>
            <span className="entry-icon"><IconPeople size={24} color={COLORS.blue} /></span>
            <span>找室友</span>
          </button>
          <button className="entry-tile" onClick={() => setExpanded(expanded === 'viewing' ? null : 'viewing')}>
            <span className="entry-icon"><IconHome size={24} color={COLORS.blue} /></span>
            <span>互助看房</span>
          </button>
          <button className="entry-tile" onClick={() => setExpanded(expanded === 'idle' ? null : 'idle')}>
            <span className="entry-icon"><IconSwap size={24} color={COLORS.blue} /></span>
            <span>闲置置换</span>
          </button>
        </div>

        <section className="hub-section">
          <div className="hub-section-head">
            <h3>可能适合你的室友</h3>
            <button className="more-link">更多 <IconChevron size={13} color={COLORS.blue} /></button>
          </div>
          <div className="roommate-card">
            <div className="roommate-top">
              <span className="roommate-avatar"><IconProfile size={24} color={COLORS.blue} /></span>
              <div className="roommate-copy">
                <div className="roommate-name-row">
                  <strong>{roommate.name}</strong>
                  <span className="match-tag">{roommate.match}</span>
                </div>
                <p>{roommate.profile}</p>
              </div>
            </div>
            <div className="roommate-tags">
              {roommate.tags.map((tag) => <span key={tag}>{tag}</span>)}
            </div>
            {expanded === 'roommate' && (
              <p className="hub-expanded">按预算、作息与烹饪偏好匹配，可在「我的」中完善个人档案以提高准确度。</p>
            )}
          </div>
        </section>

        <section className="hub-section">
          <div className="hub-section-head">
            <h3>互助看房</h3>
            <button className="more-link">更多 <IconChevron size={13} color={COLORS.blue} /></button>
          </div>
          <div className="request-card">
            <div className="request-line">
              <IconPin size={14} color={COLORS.blue} />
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
            <button className="more-link">更多 <IconChevron size={13} color={COLORS.blue} /></button>
          </div>
          <div className="idle-grid">
            {IDLE_ITEMS.map((item) => (
              <button
                className="idle-card"
                key={item.id}
                onClick={() => setExpanded(expanded === item.id ? null : item.id)}
              >
                <div className="idle-photo">
                  <ItemArt kind={item.kind} />
                  <span className="idle-image-mark"><IconImage size={14} color={COLORS.quiet} /></span>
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
