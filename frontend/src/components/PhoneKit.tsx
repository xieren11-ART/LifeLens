import type { ReactNode } from 'react'
import { COLORS } from '../data'
import {
  IconSearch,
  IconScan,
  IconPeople,
  IconBookmark,
  IconProfile,
  IconChevronLeft,
} from './Icons'

export type NavId = 'search' | 'scan' | 'people' | 'bookmark' | 'profile'

const NAV_ITEMS: { id: NavId; label: string; Icon: typeof IconSearch }[] = [
  { id: 'search', label: '搜索', Icon: IconSearch },
  { id: 'people', label: '互助', Icon: IconPeople },
  { id: 'scan', label: '助手', Icon: IconScan },
  { id: 'bookmark', label: '收藏', Icon: IconBookmark },
  { id: 'profile', label: '我的', Icon: IconProfile },
]

// 手机画板：402 × 909，来自 Page 3 设计稿
export function PhoneFrame({
  children,
  nav = 'search',
  title,
  onNavigate,
}: {
  children: ReactNode
  nav?: NavId | null
  title: string
  onNavigate?: (id: NavId) => void
}) {
  return (
    <div className="phone-shell">
      <div className="phone-screen">
        <div className="phone-statusbar">
          <span>9:41</span>
          <span className="status-icons">
            <span className="signal-bars" aria-hidden="true">
              <i /><i /><i /><i />
            </span>
            <span className="wifi" aria-hidden="true" />
            <span className="battery" aria-hidden="true" />
          </span>
        </div>
        <div className="phone-body">{children}</div>
        {nav && <BottomNav active={nav} onNavigate={onNavigate} />}
        <div className="home-indicator" />
      </div>
      <div className="phone-caption">{title}</div>
    </div>
  )
}

export function BottomNav({ active, onNavigate }: { active: NavId; onNavigate?: (id: NavId) => void }) {
  return (
    <nav className="bottom-nav" aria-label="底部导航">
      <div className="nav-rule" />
      <div className="nav-row">
        {NAV_ITEMS.map(({ id, label, Icon }) => (
          <button
            type="button"
            className={`nav-item ${id === active ? 'active' : ''}`}
            key={id}
            onClick={() => onNavigate?.(id)}
            aria-current={id === active ? 'page' : undefined}
          >
            <Icon size={24} color={id === active ? COLORS.blue : COLORS.quiet} />
            <span>{label}</span>
          </button>
        ))}
      </div>
    </nav>
  )
}

// 二级 / 三级界面通用顶部栏
export function SubHeader({
  title,
  subtitle,
  onBack,
  action,
}: {
  title: string
  subtitle?: string
  onBack?: () => void
  action?: ReactNode
}) {
  return (
    <header className="sub-header">
      <div className="sub-header-top">
        <button className="icon-btn" onClick={onBack} aria-label="返回">
          <IconChevronLeft size={22} color={COLORS.ink} />
        </button>
        <span className="sub-header-title">{title}</span>
        <span className="sub-header-action">{action}</span>
      </div>
      {subtitle && <p className="sub-header-subtitle">{subtitle}</p>}
    </header>
  )
}
