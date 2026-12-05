import { useArchive } from '../assistant/archive'
import { go, useStored } from '../assistant/library'
import { planSteps, ProfilePanel } from './ProfilePanel'
import { ZhihuAccount } from './ZhihuAccount'
import { type ReactNode } from 'react'
import {
  PROFILE_ARCHIVE,
  PROFILE_ACTIVITIES,
  PROFILE_SETTINGS,
  type ProfileRow,
} from '../data'

// 素材：头像取自设计稿头像；计划卡底图、狐狸贴纸与「租房必看」横幅来自官方 Lulu 资产包
const AVATAR = new URL('../assets/profile-avatar.png', import.meta.url).href
const PLAN_BG = new URL('../assets/profile-plan-bg.png', import.meta.url).href
const PLAN_FOX = new URL('../assets/profile-plan-fox.png', import.meta.url).href
const GUIDE_BANNER = new URL('../assets/profile-guide-banner.png', import.meta.url).href
const SETTINGS_ICON = new URL('../assets/icon-settings.png', import.meta.url).href
const PLAN_CHEVRON = new URL('../assets/plan-chevron.png', import.meta.url).href
const ASSISTANT_LULU = new URL('../assets/icon-assistant-lulu.png', import.meta.url).href

// 共享 Icons.tsx 的 wrap() 会把 path 字符串当文本渲染；本页统一用本地 inline SVG，
// 保证所有图标与贴纸的深蓝线条、灰蓝底色保持同一套视觉语言。
function LineIcon({ children, size = 22 }: { children: ReactNode; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
      aria-hidden="true">
      {children}
    </svg>
  )
}

const PencilIcon = () => <LineIcon size={19}><path d="m14.5 5.5 4 4M4 20l4.3-1 11-11a2.1 2.1 0 0 0-3-3l-11 11L4 20Z" /></LineIcon>
const ChevronRight = ({ size = 16 }: { size?: number }) => <LineIcon size={size}><path d="m9 5 7 7-7 7" /></LineIcon>

const GraduationIcon = () => <LineIcon size={21}><path d="m2 8 10-4 10 4-10 4L2 8Z" /><path d="m6 10.5 0 4.5c0 1.7 2.7 3 6 3s6-1.3 6-3v-4.5M22 8v6" /></LineIcon>
const WalletIcon = () => <LineIcon size={21}><rect x="3" y="6" width="18" height="13" rx="2.5" /><path d="M3 9h18M16 13.5h2" /><path d="M6 6V4.5A1.5 1.5 0 0 1 7.5 3H17" /></LineIcon>
const HomeIcon = () => <LineIcon size={21}><path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-9Z" /><path d="M9 21v-7h6v7M10.5 10.5h3" /></LineIcon>
const ShieldIcon = () => <LineIcon size={21}><path d="M12 3 4.5 6v6c0 5 3.2 8 7.5 9 4.3-1 7.5-4 7.5-9V6L12 3Z" /><path d="m9 12 2 2 4-4" /></LineIcon>
const DatabaseIcon = () => <LineIcon size={21}><ellipse cx="12" cy="6" rx="8" ry="3" /><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" /></LineIcon>
const HelpIcon = () => <LineIcon size={21}><circle cx="12" cy="12" r="9" /><path d="M9.6 9.2a2.6 2.6 0 1 1 4.3 2c-.9.7-1.9 1.2-1.9 2.5" /><path d="M12 17.2v.01" /></LineIcon>
const DocPlusIcon = () => <LineIcon size={24}><path d="M13 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9l-6-6Z" /><path d="M13 3v6h6M12 12v5M9.5 14.5h5" /></LineIcon>
const HandshakeIcon = () => <LineIcon size={24}><path d="m3 12 4.5-4 3 2 4-3 6 5.5-4.5 4.5-2.5-2-2 2-2.5-2-2 2L3 12Z" /><path d="m7.5 8 2 2M14.5 7l1.8 2" /></LineIcon>
const ChatPairIcon = () => <LineIcon size={24}><path d="M4 5h11a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H9l-4 3v-3a2 2 0 0 1-1-1.7V7a2 2 0 0 1 1-2Z" /><path d="M9 10h5M9 12.5h3" /><path d="M18 10h1a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-1v2l-3-2" /></LineIcon>

const ROW_HINTS: Record<string, string> = {
  p1: '学校、就读阶段、开学日期',
  p2: '预算、租期、房型偏好等',
  p3: '作息、生活习惯、室友偏好等',
  s1: 'Lulu 偏好、提醒与个性化',
  s2: '账号安全、隐私管理',
  s3: '下载与管理我的数据',
  s4: '常见问题、意见反馈',
}

function RowIcon({ kind }: { kind: ProfileRow['kind'] }) {
  switch (kind) {
    case 'school': return <GraduationIcon />
    case 'budget': return <WalletIcon />
    case 'preference': return <HomeIcon />
    case 'assistant': return <img className="profile-row-scan" src={ASSISTANT_LULU} alt="" />
    case 'privacy': return <ShieldIcon />
    case 'data': return <DatabaseIcon />
    case 'help': return <HelpIcon />
  }
}

function ActivityIcon({ id }: { id: string }) {
  if (id === 'a1') return <DocPlusIcon />
  if (id === 'a2') return <HandshakeIcon />
  return <ChatPairIcon />
}

export function Profile({ page = '' }: { page?: string }) {
  const info = useArchive()
  const done = useStored<string[]>('plan', [])
  const today = new Date()
  today.setHours(0,0,0,0)
  const start = info.start ? new Date(info.start+'T00:00:00').getTime() : NaN
  const days = Number.isFinite(start) ? Math.max(0, Math.round((start-today.getTime())/86400000)) : null
  const next = planSteps.find(step => !done.includes(step))
  const completeness = Math.round(Object.values(info).filter(Boolean).length / Object.keys(info).length * 100)
  if (page) return <ProfilePanel key={page} page={page} />
  return (
    <div className="tab-page profile-page">
      <header className="tab-header profile-header">
        <div className="tab-header-row">
          <h2>我的</h2>
          <button className="icon-btn profile-gear" aria-label="设置" onClick={()=>go('profile/settings')}><img src={SETTINGS_ICON} alt="" /></button>
        </div>
      </header>

      <div className="tab-scroll profile-scroll">
        <div className="profile-identity">
          <img className="profile-avatar" src={AVATAR} alt="" />
          <div className="profile-identity-copy">
            <strong>我的留学档案</strong>
            <span>{['Singapore',info.school,info.degree].filter(Boolean).join(' · ')}</span>
          </div>
          <button
            className="icon-btn profile-edit"
            aria-label="编辑留学档案"
            onClick={()=>go('profile/p1')}
          >
            <PencilIcon />
          </button>
        </div>

        <button onClick={()=>go('profile/plan')} className="plan-card" style={{ backgroundImage: `url(${PLAN_BG})` }}>
          <div className="plan-card-top">
            <span>我的租房计划</span>
            <span className="plan-status">{next?'进行中':'已完成'}</span>
          </div>
          <div className="plan-days"><strong>{days ?? done.length}</strong><span>{days===null?'项已完成':days===0?'天 · 已到开学日':'天后开学'}</span></div>
          <div className="plan-progress-label">
            <span>当前进度</span>
            <strong>{done.length} / {planSteps.length}</strong>
          </div>
          <div className="plan-track">
            <span style={{ width: `${(done.length / planSteps.length) * 100}%` }} />
          </div>
          <p className="plan-next">
            <span>下一步：{next || '入住准备已完成'}</span>
            <img className="plan-next-chevron" src={PLAN_CHEVRON} alt="" />
          </p>
          <img className="plan-fox" src={PLAN_FOX} alt="" aria-hidden="true" />
        </button>

        <ZhihuAccount />

        <button onClick={()=>go('profile/guide')} className="profile-guide" style={{ backgroundImage: `url(${GUIDE_BANNER})` }}>
          <div className="profile-guide-copy">
            <strong>租房必看 官方资料!</strong>
            <span>中介名册、租约模板与组屋出租规定</span>
          </div>
          <span className="profile-guide-arrow" aria-hidden="true"><ChevronRight size={16} /></span>
        </button>

        <section className="hub-section profile-section">
          <div className="hub-section-head">
            <h3 className="section-title">个人档案</h3>
            <button className="more-link profile-complete" onClick={()=>go('profile/p1')}>完善度 {completeness}% <ChevronRight size={15} /></button>
          </div>
          <div className="profile-list">
            {PROFILE_ARCHIVE.map((row) => (
              <button className="profile-row" key={row.id} onClick={()=>go('profile/'+row.id)}>
                <span className="profile-row-icon"><RowIcon kind={row.kind} /></span>
                <span className="profile-row-copy"><strong>{row.label}</strong><small>{ROW_HINTS[row.id]}</small></span>
                <ChevronRight />
              </button>
            ))}
          </div>
        </section>

        <section className="hub-section profile-section">
          <h3 className="section-title">我的社区活动</h3>
          <div className="activity-grid">
            {PROFILE_ACTIVITIES.map((item) => (
              <button className="activity-tile" key={item.id} onClick={()=>go('profile/'+item.id)}>
                <span className={`activity-icon-wrap ${''}`}>
                  <ActivityIcon id={item.id} />
                </span>
                <strong>{item.label}</strong>
                <small>{item.id === 'a1' ? '管理我的帖子' : item.id === 'a2' ? '查看互助进展' : '互动与系统通知'}</small>
              </button>
            ))}
          </div>
        </section>

        <div className="profile-list settings-list">
          {PROFILE_SETTINGS.map((row) => (
            <button className="profile-row" key={row.id} onClick={()=>go('profile/'+row.id)}>
              <span className="profile-row-icon"><RowIcon kind={row.kind} /></span>
              <span className="profile-row-copy"><strong>{row.label}</strong><small>{ROW_HINTS[row.id]}</small></span>
              <ChevronRight />
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
