import type { ReactNode } from 'react'

export type NavId = 'search' | 'scan' | 'people' | 'bookmark' | 'profile'

// 底部栏五个图标均取自 Frame 8 设计稿提供的素材，保持一致的灰蓝色与线宽。
const NAV_ICONS: Record<Exclude<NavId, 'scan'>, string> = {
  search: new URL('../assets/nav-search.png', import.meta.url).href,
  people: new URL('../assets/nav-people.png', import.meta.url).href,
  bookmark: new URL('../assets/nav-bookmark.png', import.meta.url).href,
  profile: new URL('../assets/nav-profile.png', import.meta.url).href,
}
const NAV_ASSISTANT = new URL('../assets/nav-assistant.png', import.meta.url).href

const NAV_ITEMS: { id: NavId; label: string }[] = [
  { id: 'search', label: '搜索' },
  { id: 'people', label: '互助' },
  { id: 'scan', label: '助手' },
  { id: 'bookmark', label: '收藏' },
  { id: 'profile', label: '我的' },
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
        {NAV_ITEMS.map(({ id, label }) => (
          <button
            type="button"
            className={`nav-item ${id === active ? 'active' : ''} ${id === 'scan' ? 'nav-item--assistant' : ''}`}
            key={id}
            onClick={() => onNavigate?.(id)}
            aria-current={id === active ? 'page' : undefined}
          >
            {id === 'scan' ? (
              <span className="nav-assistant-fab" aria-hidden="true">
                <img src={NAV_ASSISTANT} alt="" />
              </span>
            ) : (
              <img className="nav-icon" src={NAV_ICONS[id]} alt="" aria-hidden="true" />
            )}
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
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg>
        </button>
        <span className="sub-header-title">{title}</span>
        <span className="sub-header-action">{action}</span>
      </div>
      {subtitle && <p className="sub-header-subtitle">{subtitle}</p>}
    </header>
  )
}
