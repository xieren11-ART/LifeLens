import { useState } from 'react'
import {
  COLORS,
  PROFILE_PLAN,
  PROFILE_ARCHIVE,
  PROFILE_ACTIVITIES,
  PROFILE_SETTINGS,
  type ProfileRow,
} from '../data'
import {
  IconSettings,
  IconChevron,
  IconPencil,
  IconProfile,
  IconGraduation,
  IconWallet,
  IconHome,
  IconDoc,
  IconHandshake,
  IconChatBubble,
  IconAssistant,
  IconShield,
  IconDatabase,
  IconHelp,
} from './Icons'

function RowIcon({ kind }: { kind: ProfileRow['kind'] }) {
  const props = { size: 20, color: COLORS.blue }
  switch (kind) {
    case 'school': return <IconGraduation {...props} />
    case 'budget': return <IconWallet {...props} />
    case 'preference': return <IconHome {...props} />
    case 'assistant': return <IconAssistant {...props} />
    case 'privacy': return <IconShield {...props} />
    case 'data': return <IconDatabase {...props} />
    case 'help': return <IconHelp {...props} />
  }
}

function ActivityIcon({ id }: { id: string }) {
  const props = { size: 22, color: COLORS.blue }
  if (id === 'a1') return <IconDoc {...props} />
  if (id === 'a2') return <IconHandshake {...props} />
  return <IconChatBubble {...props} />
}

export function Profile() {
  const [progress, setProgress] = useState(PROFILE_PLAN)
  const plan = progress

  return (
    <div className="tab-page">
      <header className="tab-header">
        <div className="tab-header-row">
          <h2>我的</h2>
          <button className="icon-btn" aria-label="设置">
            <IconSettings size={22} color={COLORS.ink} />
          </button>
        </div>
      </header>

      <div className="tab-scroll">
        <div className="profile-identity">
          <span className="profile-avatar"><IconProfile size={30} color={COLORS.blue} /></span>
          <div className="profile-identity-copy">
            <strong>{plan.greeting}</strong>
            <span>{plan.profile}</span>
          </div>
          <button
            className="icon-btn"
            aria-label="编辑留学档案"
            onClick={() => setProgress((p) => ({ ...p, greeting: p.greeting === '我的留学档案' ? '我的留学档案 · 已编辑' : '我的留学档案' }))}
          >
            <IconPencil size={18} color={COLORS.blue} />
          </button>
        </div>

        <section className="plan-card">
          <div className="plan-card-top">
            <span>我的租房计划</span>
            <span className="plan-status">{plan.statusLabel}</span>
          </div>
          <div className="plan-days"><strong>{plan.daysLeft}</strong><span>天后开学</span></div>
          <div className="plan-progress-label">
            <span>当前进度</span>
            <strong>{plan.current} / {plan.total}</strong>
          </div>
          <div className="plan-track">
            <span style={{ width: `${(plan.current / plan.total) * 100}%` }} />
          </div>
          <p className="plan-next">下一步：{plan.nextStep}</p>
        </section>

        <section className="hub-section">
          <h3 className="section-title">个人档案</h3>
          <div className="profile-list">
            {PROFILE_ARCHIVE.map((row) => (
              <button className="profile-row" key={row.id}>
                <RowIcon kind={row.kind} />
                <span>{row.label}</span>
                <IconChevron size={15} color={COLORS.quiet} />
              </button>
            ))}
          </div>
        </section>

        <section className="hub-section">
          <h3 className="section-title">我的社区活动</h3>
          <div className="activity-grid">
            {PROFILE_ACTIVITIES.map((item) => (
              <button className="activity-tile" key={item.id}>
                <ActivityIcon id={item.id} />
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        </section>

        <div className="profile-list settings-list">
          {PROFILE_SETTINGS.map((row) => (
            <button className="profile-row" key={row.id}>
              <RowIcon kind={row.kind} />
              <span>{row.label}</span>
              <IconChevron size={15} color={COLORS.quiet} />
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
