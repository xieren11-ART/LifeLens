import { useState } from 'react'
import { followAppLink } from './navigation'
import { PhoneFrame } from './components/PhoneKit'
import { SearchHome } from './components/SearchHome'
import { SearchResults } from './components/SearchResults'
import { SourceDetail } from './components/SourceDetail'
import { Assistant } from './components/Assistant'
import { WhatsAppScene } from './components/WhatsAppScene'
import { FilterConditions } from './components/FilterConditions'
import { LifeHub } from './components/LifeHub'
import { Favorites } from './components/Favorites'
import { Profile } from './components/Profile'
import { InteractiveApp } from './components/InteractiveApp'
import { ContractReview } from './components/ContractReview'
import { ChatAnalysis } from './components/ChatAnalysis'

export default function App() {
  const [selectedId, setSelectedId] = useState('pg-1')

  const view = new URLSearchParams(window.location.search).get('view')
  if (view === 'search') {
    return <main className="live-search"><SearchHome mapPlace={new URLSearchParams(window.location.search).get('map') || undefined} /></main>
  }
  // 完整可交互 App：一个手机，点底部 tab 在五个主界面之间跳转
  if (view === 'app') {
    return <main className="live-app" onClick={followAppLink}><InteractiveApp /></main>
  }

  return (
    <div className="app">
      <header className="app-header">
        <div className="app-title">
          <span className="app-brand">LifeLens</span>
          <h1>手机界面预览</h1>
          <a href="?view=app">打开完整 App（底部 tab 可跳转）</a>
          <a href="?view=search">打开房源搜索</a>
        </div>
        <p>React + TypeScript · 依据 Page 3、Frame 8/9/10 设计稿还原。顶部「打开完整 App」是一个可操作的手机：点底部 tab 在搜索 / 互助 / 助手 / 收藏 / 我的五个主界面间跳转；助手页的四张工具卡可进入房源检索、沟通分析、合同核对和看房清单。</p>
      </header>

      <main className="gallery">
        <PhoneFrame title="01 · SearchHome / 待输入">
          <SearchHome initial="empty" previewEmptyFollowUp />
        </PhoneFrame>

        <PhoneFrame title="02 · SearchHome / 已输入待识别">
          <SearchHome initial="typed" previewEmptyFollowUp />
        </PhoneFrame>

        <PhoneFrame title="03 · SearchHome / 已识别">
          <SearchHome initial="recognized" previewEmptyFollowUp />
        </PhoneFrame>

        <PhoneFrame title="04 · 设计示例 / 房源检索结果">
          <SearchResults selectedId={selectedId} onOpen={setSelectedId} />
        </PhoneFrame>

        <PhoneFrame title="05 · 设计示例 / 来源缩略图">
          <SourceDetail selectedId={selectedId} onSelect={setSelectedId} />
        </PhoneFrame>

        <PhoneFrame title="06 · Frame 8 · LifeLens 助手" nav="scan">
          <Assistant />
        </PhoneFrame>

        <PhoneFrame title="07 · Frame 9 · 合同鉴别（助手子界面，可走完整流程）" nav={null}>
          <ContractReview />
        </PhoneFrame>

        <PhoneFrame title="08 · WhatsApp 场景 · 助手静息" nav={null}>
          <WhatsAppScene initial="rest" />
        </PhoneFrame>

        <PhoneFrame title="09 · WhatsApp 场景 · 轻提醒" nav={null}>
          <WhatsAppScene initial="light" />
        </PhoneFrame>

        <PhoneFrame title="10 · WhatsApp 场景 · 次具体信息提醒" nav={null}>
          <WhatsAppScene initial="medium" />
        </PhoneFrame>

        <PhoneFrame title="11 · WhatsApp 场景 · 具体信息提醒" nav={null}>
          <WhatsAppScene initial="detailed" />
        </PhoneFrame>

        <PhoneFrame title="12 · 筛选条件（可键入数值 / 切换 Must·Prefer·Any）">
          <FilterConditions />
        </PhoneFrame>

        <PhoneFrame title="13 · 生活互助（底部 tab · 互助）" nav="people">
          <LifeHub />
        </PhoneFrame>

        <PhoneFrame title="14 · 我的收藏（底部 tab · 收藏）" nav="bookmark">
          <Favorites />
        </PhoneFrame>

        <PhoneFrame title="15 · 我的（底部 tab · 我的）" nav="profile">
          <Profile />
        </PhoneFrame>

        <PhoneFrame title="16 · 沟通分析（助手子界面 · 上传截图 → WhatsApp 轻提醒结果）" nav={null}>
          <ChatAnalysis />
        </PhoneFrame>
      </main>
    </div>
  )
}
