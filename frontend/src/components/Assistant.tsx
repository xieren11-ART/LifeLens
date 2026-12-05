import { openViewing } from '../assistant/viewing'
import { go, useStored, writeStored } from '../assistant/library'
import type { Finding } from '../assistant/review'
import { useState } from 'react'
import { ASSISTANT_TOOLS } from '../data'

// 工具卡标题前的图标、功能详解箭头，均使用设计稿提供的原始素材。
const TOOL_ICONS: Record<string, string> = {
  listing: new URL('../assets/icon-tool-home.png', import.meta.url).href,
  chat: new URL('../assets/icon-tool-chat.png', import.meta.url).href,
  contract: new URL('../assets/icon-tool-contract.png', import.meta.url).href,
  viewing: new URL('../assets/icon-tool-viewing.png', import.meta.url).href,
}
const TOOL_IMAGES: Record<string, string> = {
  listing: new URL('../assets/tool-listing.png', import.meta.url).href,
  chat: new URL('../assets/tool-chat.png', import.meta.url).href,
  contract: new URL('../assets/tool-contract.png', import.meta.url).href,
  viewing: new URL('../assets/tool-viewing.png', import.meta.url).href,
}
const LOGO = new URL('../assets/logo-assistant.png', import.meta.url).href
const MASCOT = new URL('../assets/mascot.png', import.meta.url).href
const CHEVRON = new URL('../assets/chevron.png', import.meta.url).href
const SETTINGS = new URL('../assets/icon-settings.png', import.meta.url).href

export function Assistant() {
  const enabled=useStored('companion',true)
  const recent=useStored<Finding[]>('recent',[])
  const [notice,setNotice]=useState('')
  const [all,setAll]=useState(false)
  return (
    <div className="assistant-page">
      <div className="assistant-scroll">
        <header className="assistant-header">
          <img className="assistant-logo" src={LOGO} alt="LifeLens 助手" />
          <button className="icon-btn" aria-label="助手设置" onClick={() => go('profile/s1')}>
            <img className="assistant-settings" src={SETTINGS} alt="" aria-hidden="true" />
          </button>
        </header>

        <section className={`companion-card ${enabled ? '' : 'off'}`}>
          <div className="companion-copy">
            <h2>伴随式助手</h2>
            <p>在界面右侧，帮你发现容易被忽略的细节</p>
            <button className="companion-detail" onClick={() => setNotice(notice ? '' : '开启后，可以在搜索结果页点悬浮助手追问这批房源。在下方选择工具，核对聊天、合同或准备看房。')}>
              功能详解 <img className="companion-chevron" src={CHEVRON} alt="" aria-hidden="true" />
            </button>
          </div>
          <button
            className={`companion-toggle ${enabled ? 'on' : ''}`}
            onClick={() => writeStored('companion',!enabled)}
            aria-pressed={enabled}
          >
            <span className="companion-status-dot" aria-hidden="true" />{enabled ? '已开启' : '已关闭'}
          </button>
          <img className="companion-mascot" src={MASCOT} alt="" aria-hidden="true" />
        </section>

        {notice && <p className="assistant-notice">{notice}</p>}
        <h2 className="assistant-section-title">AI 辅助工具</h2>
        <div className="tool-grid">
          {ASSISTANT_TOOLS.map((tool) => (
            <button
              className="tool-card"
              key={tool.id}
              onClick={()=>tool.id === 'viewing' ? openViewing() : go('scan/'+tool.id)}
            >
              <span className="tool-visual"><img src={TOOL_IMAGES[tool.id]} alt="" aria-hidden="true" /></span>
              <span className="tool-body">
                <span className="tool-title-row">
                  <img className="tool-icon" src={TOOL_ICONS[tool.id]} alt="" aria-hidden="true" />
                  <strong>{tool.title}</strong>
                </span>
                <span className="tool-subtitle">{tool.subtitle}</span>
              </span>
            </button>
          ))}
        </div>

        <div className="recent-head">
          <h2>最近提醒</h2>
          {recent.length>2 && <button onClick={()=>setAll(!all)}>{all?'收起':'全部记录'}</button>}
        </div>
        <div className="recent-list">
          {(all ? recent : recent.slice(0, 2)).map(f => (
            <article className="recent-card tone-blue" key={f.id}>
              <span className="recent-category">{/^chat:[^:]+$/.test(f.id) ? '过往沟通提醒' : f.status}</span>
              <strong>{f.title}</strong>
              <p>{f.tip}</p>
              {(f.sources.length > 0 || f.ask) && <details>
                <summary>{f.sources[0]?.type === 'listing' ? '查看相关房源' : f.sources[0]?.type === 'listing_search' ? '查看检索来源' : '查看依据与建议'}</summary>
                {f.ask && <p lang="en">{f.ask}</p>}
                {f.sources.map(s => <a href={s.url} key={s.url} target="_blank" rel="noreferrer">{s.title} ↗</a>)}
              </details>}
            </article>
          ))}
          {!recent.length && <p>搜到房源，或在工具中发现待核实事项后，提醒会出现在这里。</p>}
        </div>
      </div>
    </div>
  )
}
