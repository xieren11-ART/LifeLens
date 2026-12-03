import { useState } from 'react'
import { ASSISTANT_TOOLS, RECENT_ALERTS } from '../data'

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

// 数据来源：data.ts（ASSISTANT_TOOLS / RECENT_ALERTS），与后端接口无关。
// 排版严格参照 Frame 8 设计稿：Logo 图、浅蓝伴随卡、图片工具卡、最近提醒。
// onOpenContract / onOpenChatAnalysis 保持原有回调，功能不变。
export function Assistant({
  onOpenContract,
  onOpenChatAnalysis,
  onOpenSearch,
}: {
  onOpenContract?: () => void
  onOpenChatAnalysis?: () => void
  onOpenSearch?: () => void
}) {
  const [enabled, setEnabled] = useState(true)
  const [notice, setNotice] = useState('')
  const [expanded, setExpanded] = useState<string | null>(null)

  return (
    <div className="assistant-page">
      <div className="assistant-scroll">
        <header className="assistant-header">
          <img className="assistant-logo" src={LOGO} alt="LifeLens 助手" />
          <button className="icon-btn" aria-label="助手设置" onClick={() => setNotice('演示版：助手设置待 B3 开放')}>
            <img className="assistant-settings" src={SETTINGS} alt="" aria-hidden="true" />
          </button>
        </header>

        <section className={`companion-card ${enabled ? '' : 'off'}`}>
          <div className="companion-copy">
            <h2>伴随式助手</h2>
            <p>在界面右侧，帮你发现容易被忽略的细节</p>
            <button className="companion-detail" onClick={() => setNotice('演示版：功能详解待 B3 开放')}>
              功能详解 <img className="companion-chevron" src={CHEVRON} alt="" aria-hidden="true" />
            </button>
          </div>
          <button
            className={`companion-toggle ${enabled ? 'on' : ''}`}
            onClick={() => setEnabled((v) => !v)}
            aria-pressed={enabled}
          >
            <span className="companion-status-dot" aria-hidden="true" />{enabled ? '已开启' : '已关闭'}
          </button>
          <img className="companion-mascot" src={MASCOT} alt="" aria-hidden="true" />
        </section>

        <h2 className="assistant-section-title">AI 辅助工具</h2>
        <div className="tool-grid">
          {ASSISTANT_TOOLS.map((tool) => (
            <button
              className="tool-card"
              key={tool.id}
              onClick={() => {
                if (tool.id === 'listing' && onOpenSearch) {
                  onOpenSearch()
                } else if (tool.id === 'contract' && onOpenContract) {
                  onOpenContract()
                } else if (tool.id === 'chat' && onOpenChatAnalysis) {
                  onOpenChatAnalysis()
                } else {
                  setNotice(`${tool.title}：演示版，B3 再展开`)
                }
              }}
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
          <button onClick={() => setNotice('演示版：全部记录待 B3 开放')}>全部记录</button>
        </div>
        <div className="recent-list">
          {RECENT_ALERTS.slice(0, 2).map((alert) => (
            <button
              className={`recent-card ${alert.category === '决策压力' ? 'tone-amber' : 'tone-blue'}`}
              key={alert.id}
              onClick={() => setExpanded((v) => (v === alert.id ? null : alert.id))}
            >
              <span className="recent-category">{alert.category}</span>
              <strong>{alert.title}</strong>
              <span className="recent-detail">{alert.detail}</span>
              <span className="recent-action">{expanded === alert.id ? '收起' : '查看建议'} ›</span>
              {expanded === alert.id && (
                <span className="recent-extra">提醒来源：LifeLens 伴随式助手 · 仅作参考，请自行核实。</span>
              )}
            </button>
          ))}
        </div>
        {notice && <p className="assistant-notice">{notice}</p>}
      </div>
    </div>
  )
}
