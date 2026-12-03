import { useState } from 'react'
import { PhoneFrame } from './PhoneKit'
import type { NavId } from './PhoneKit'
import { SearchHome } from './SearchHome'
import { Assistant } from './Assistant'
import { LifeHub } from './LifeHub'
import { Favorites } from './Favorites'
import { Profile } from './Profile'
import { ContractReview } from './ContractReview'
import { ChatAnalysis } from './ChatAnalysis'

// 底部 tab 对应的五个主界面：
// 搜索 → SearchHome；助手 → LifeLens 助手；互助 → 生活互助；收藏 → 我的收藏；我的 → 我的
type SubPage = 'contract' | 'chat' | null
type PageProps = {
  onOpenContract?: () => void
  onOpenChatAnalysis?: () => void
  onOpenSearch?: () => void
}
const PAGE_OF: Record<Exclude<NavId, 'search'>, (props: PageProps) => JSX.Element> = {
  scan: ({ onOpenContract, onOpenChatAnalysis, onOpenSearch }) => (
    <Assistant
      onOpenContract={onOpenContract}
      onOpenChatAnalysis={onOpenChatAnalysis}
      onOpenSearch={onOpenSearch}
    />
  ),
  people: () => <LifeHub />,
  bookmark: () => <Favorites />,
  profile: () => <Profile />,
}

// 一个真正可操作的 App：点击底部 tab 在五个主界面之间跳转。
export function InteractiveApp({ initial = 'search' }: { initial?: NavId }) {
  const [tab, setTab] = useState<NavId>(initial)
  const [subPage, setSubPage] = useState<SubPage>(null)
  const Page = tab === 'search' ? null : PAGE_OF[tab]

  // 合同鉴别 / 沟通分析都是助手页的子界面：进入时隐藏底部 tab，返回后回到助手页
  const navigate = (id: NavId) => {
    setSubPage(null)
    setTab(id)
  }

  const title =
    subPage === 'contract'
      ? '合同鉴别（助手子界面）'
      : subPage === 'chat'
        ? '沟通分析（助手子界面 · 上传聊天截图 → WhatsApp 轻提醒结果）'
        : '完整交互 App（点击底部 tab 跳转）'

  return (
    <PhoneFrame title={title} nav={subPage ? null : tab} onNavigate={navigate}>
      <div className="app-search-pane" hidden={tab !== 'search' || !!subPage}>
        <SearchHome mapPlace={new URLSearchParams(window.location.search).get('map') || undefined} />
      </div>
      {subPage === 'contract' ? (
        <ContractReview onBack={() => setSubPage(null)} />
      ) : subPage === 'chat' ? (
        <ChatAnalysis onBack={() => setSubPage(null)} />
      ) : Page ? (
        <Page
          key={tab}
          onOpenContract={() => setSubPage('contract')}
          onOpenChatAnalysis={() => setSubPage('chat')}
          onOpenSearch={() => navigate('search')}
        />
      ) : null}
    </PhoneFrame>
  )
}
