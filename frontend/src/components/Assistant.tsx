import { useState } from 'react'
import { ASSISTANT_TOOLS, RECENT_ALERTS, COLORS } from '../data'
import {
  IconSettings,
  IconHome,
  IconChatBubble,
  IconFile,
  IconClipboardCheck,
  IconChevron,
  IconScan,
} from './Icons'

const TOOL_ICONS = {
  home: IconHome,
  chat: IconChatBubble,
  file: IconFile,
  checklist: IconClipboardCheck,
}

// Frame 8 · LifeLens 助手（产品内页面）
// onOpenContract：点击「合同鉴别」工具卡进入 Frame 9 子界面
// onOpenChatAnalysis：点击「沟通分析」工具卡进入上传聊天截图 → 分析结果的子界面
export function Assistant({
  onOpenContract,
  onOpenChatAnalysis,
}: {
  onOpenContract?: () => void
  onOpenChatAnalysis?: () => void
}) {
  const [enabled, setEnabled] = useState(true)
  const [notice, setNotice] = useState('')
  const [expanded, setExpanded] = useState<string | null>(null)

  return (
    <div className="assistant-page">
      <div className="assistant-scroll">
        <header className="assistant-header">
          <h1>LifeLens 助手</h1>
          <button className="icon-btn" aria-label="助手设置" onClick={() => setNotice('演示版：助手设置待 B3 开放')}>
            <IconSettings size={22} color={COLORS.ink} />
          </button>
        </header>

        <section className="companion-card">
          <div className="companion-top">
            <span className="companion-mark"><IconScan size={25} color="#FFFFFF" /></span>
            <button
              className={`companion-toggle ${enabled ? 'on' : ''}`}
              onClick={() => setEnabled((v) => !v)}
              aria-pressed={enabled}
            >
              {enabled ? '已开启' : '已关闭'}
            </button>
          </div>
          <h2>伴随式助手</h2>
          <p>在你浏览信息时，发现容易被忽略的细节。</p>
          <div className="companion-divider" />
          <div className="companion-foot">
            <span>伴随模式</span>
            <button onClick={() => setNotice('演示版：助手设置待 B3 开放')}>
              管理助手 <IconChevron size={14} color="#FFFFFF" />
            </button>
          </div>
        </section>

        <h2 className="assistant-section-title">AI 辅助工具</h2>
        <div className="tool-grid">
          {ASSISTANT_TOOLS.map((tool) => {
            const Icon = TOOL_ICONS[tool.icon]
            return (
              <button
                className="tool-card"
                key={tool.id}
                onClick={() => {
                  if (tool.id === 'contract' && onOpenContract) {
                    onOpenContract()
                  } else if (tool.id === 'chat' && onOpenChatAnalysis) {
                    onOpenChatAnalysis()
                  } else {
                    setNotice(`${tool.title}：演示版，B3 再展开`)
                  }
                }}
              >
                <span className="tool-icon"><Icon size={24} color={COLORS.blue} /></span>
                <strong>{tool.title}</strong>
                <span>{tool.subtitle}</span>
              </button>
            )
          })}
        </div>

        <div className="recent-head">
          <h2>最近提醒</h2>
          <button onClick={() => setNotice('演示版：全部记录待 B3 开放')}>全部记录</button>
        </div>
        <div className="recent-list">
          {RECENT_ALERTS.map((alert) => (
            <button
              className="recent-card"
              key={alert.id}
              onClick={() => setExpanded((v) => (v === alert.id ? null : alert.id))}
            >
              <span className="recent-category">{alert.category}</span>
              <strong>{alert.title}</strong>
              <span className="recent-detail">{alert.detail}</span>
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
