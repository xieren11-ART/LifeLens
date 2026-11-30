import { useState } from 'react'
import { PhoneFrame } from './components/PhoneKit'
import { SearchHome } from './components/SearchHome'
import { SearchResults } from './components/SearchResults'
import { SourceDetail } from './components/SourceDetail'
import { Assistant } from './components/Assistant'
import { WhatsAppScene } from './components/WhatsAppScene'
import { FilterConditions } from './components/FilterConditions'

export default function App() {
  const [selectedId, setSelectedId] = useState('pg-1')

  if (new URLSearchParams(window.location.search).get('view') === 'search') {
    return <main className="live-search"><SearchHome /></main>
  }

  return (
    <div className="app">
      <header className="app-header">
        <div className="app-title">
          <span className="app-brand">LifeLens</span>
          <h1>手机界面预览</h1>
          <a href="?view=search">打开房源搜索</a>
        </div>
        <p>React + TypeScript · 依据 Page 3 设计稿还原，共 11 个界面。点击页面内的按钮可以切换状态与来源。WhatsApp 场景仅演示助手在聊天中的表现，不属于产品本身。</p>
      </header>

      <main className="gallery">
        <PhoneFrame title="01 · SearchHome / 待输入">
          <SearchHome initial="empty" />
        </PhoneFrame>

        <PhoneFrame title="02 · SearchHome / 已输入待识别">
          <SearchHome initial="typed" />
        </PhoneFrame>

        <PhoneFrame title="03 · SearchHome / 已识别">
          <SearchHome initial="recognized" />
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

        <PhoneFrame title="07 · WhatsApp 场景 · 助手静息" nav={null}>
          <WhatsAppScene initial="rest" />
        </PhoneFrame>

        <PhoneFrame title="08 · WhatsApp 场景 · 轻提醒" nav={null}>
          <WhatsAppScene initial="light" />
        </PhoneFrame>

        <PhoneFrame title="09 · WhatsApp 场景 · 次具体信息提醒" nav={null}>
          <WhatsAppScene initial="medium" />
        </PhoneFrame>

        <PhoneFrame title="10 · WhatsApp 场景 · 具体信息提醒" nav={null}>
          <WhatsAppScene initial="detailed" />
        </PhoneFrame>

        <PhoneFrame title="11 · 筛选条件（可键入数值 / 切换 Must·Prefer·Any）">
          <FilterConditions />
        </PhoneFrame>
      </main>
    </div>
  )
}
