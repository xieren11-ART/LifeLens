import { useState } from 'react'
import {
  COLORS,
  WHATSAPP_MESSAGES,
  WHATSAPP_INSIGHTS,
  WHATSAPP_REMINDER_COPY,
} from '../data'
import type { ChatMessage } from '../data'
import {
  IconChevronLeft,
  IconVideo,
  IconScan,
  IconPlus,
  IconSend,
  IconClose,
  IconSparkle,
  IconChevron,
} from './Icons'

type Mode = 'rest' | 'light' | 'medium' | 'detailed'

const NEXT_MODE: Record<Mode, Mode> = {
  rest: 'light',
  light: 'medium',
  medium: 'detailed',
  detailed: 'rest',
}

// WhatsApp 场景：模拟在聊天 App 中 LifeLens 助手的四种表现。
// 这是演示场景，不属于 LifeLens 产品本身；点击蓝色浮动按钮可切换四种状态。
// 所有提醒文案均来自 WHATSAPP_REMINDER_COPY（后端分析后传入的字段）。
export function WhatsAppScene({ initial = 'rest' }: { initial?: Mode }) {
  const [mode, setMode] = useState<Mode>(initial)
  const [messages, setMessages] = useState<ChatMessage[]>(WHATSAPP_MESSAGES)
  const [draft, setDraft] = useState('')
  const [toast, setToast] = useState('')
  const copy = WHATSAPP_REMINDER_COPY

  const send = () => {
    if (!draft.trim()) return
    setMessages((prev) => [
      ...prev,
      { id: `me-${Date.now()}`, from: 'me', text: draft.trim(), time: '20:16' },
    ])
    setDraft('')
  }

  const copyEnglishQuestion = async () => {
    try {
      await navigator.clipboard.writeText(copy.englishQuestion)
      setToast('英文询问已复制')
    } catch {
      setToast(copy.englishQuestion)
    }
  }

  const open = mode === 'medium' || mode === 'detailed'

  return (
    <div className="wa-page">
      <header className="wa-header">
        <button className="wa-back" aria-label="返回"><IconChevronLeft size={23} color={COLORS.ink} /></button>
        <span className="wa-avatar">TS</span>
        <span className="wa-peer">
          <strong>TS Li</strong>
          <small>Clementi · 租房沟通</small>
        </span>
        <button className="wa-video" aria-label="视频通话"><IconVideo size={22} color={COLORS.ink} /></button>
      </header>

      <div className="wa-chat">
        <div className="wa-today">Today</div>
        <button
          className="wa-fab"
          onClick={() => setMode((m) => NEXT_MODE[m])}
          aria-label="切换助手提醒状态"
          title="点击切换：静息 → 轻提醒 → 次具体 → 具体"
        >
          <IconScan size={24} color="#FFFFFF" />
        </button>

        {/* 轻提醒：浮在悬浮按钮下方、覆盖在聊天内容之上 */}
        {mode === 'light' && (
          <div className="wa-light-toast">
            <span className="toast-headline"><IconSparkle size={15} color="#FFFFFF" />{copy.bubble.headline}</span>
            <span className="toast-detail">{copy.bubble.detail}</span>
          </div>
        )}

        <div className="wa-messages">
          {messages.map((m) => (
            <div className={`wa-bubble ${m.from === 'me' ? 'mine' : 'theirs'}`} key={m.id}>
              <p>{m.text}</p>
              <time>{m.time}</time>
            </div>
          ))}
        </div>
      </div>

      <footer className="wa-composer">
        <button className="wa-plus" aria-label="更多"><IconPlus size={22} color={COLORS.blue} /></button>
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') send() }}
          placeholder="输入消息"
          aria-label="输入消息"
        />
        <button className="wa-send" onClick={send} aria-label="发送"><IconSend size={21} color={COLORS.blue} /></button>
      </footer>

      {open && (
        <div className="wa-overlay" onClick={() => setMode('rest')}>
          <div className={`wa-card ${mode}`} onClick={(e) => e.stopPropagation()}>
            <div className="wa-card-head">
              <span className="wa-brand"><span className="wa-brand-mark" /> LifeLens</span>
              <button className="wa-close" onClick={() => setMode('rest')} aria-label="关闭弹窗">
                <IconClose size={18} color={COLORS.ink} />
              </button>
            </div>

            {mode === 'medium' ? (
              <>
                <h2 className="wa-card-title">{copy.summaryTitle}</h2>
                <ul className="insight-list">
                  {WHATSAPP_INSIGHTS.map((item) => (
                    <li key={item.id}><i />{item.short}</li>
                  ))}
                </ul>
                <button className="wa-primary" onClick={() => setMode('detailed')}>查看完整分析</button>
              </>
            ) : (
              <>
                <p className="wa-card-sub">{copy.detailKicker}</p>
                <h2 className="wa-card-title">{copy.detailTitle}</h2>
                <p className="wa-card-sub">{copy.detailSubtitle}</p>
                <div className="insight-expanded">
                  <span className="insight-flag">{copy.insightFlag}</span>
                  <h3>{WHATSAPP_INSIGHTS[0].title}</h3>
                  <div className="ghost-lines"><i /><i /><i /></div>
                  <button className="insight-advice" onClick={() => setToast('建议：先确认房东是否同住，再决定是否付款')}>
                    {copy.advice} <IconChevron size={13} color={COLORS.blue} />
                  </button>
                  <button className="insight-copy" onClick={copyEnglishQuestion}>复制英文询问</button>
                </div>
                {WHATSAPP_INSIGHTS.slice(1).map((item) => (
                  <button className="insight-collapsed" key={item.id}>{item.title}</button>
                ))}
                <button className="wa-primary" onClick={() => setToast('已保存至房源档案')}>{copy.saveLabel}</button>
              </>
            )}
            {toast && <p className="wa-toast">{toast}</p>}
          </div>
        </div>
      )}
    </div>
  )
}
