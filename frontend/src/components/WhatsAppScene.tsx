import { useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import {
  COLORS,
  WHATSAPP_MESSAGES,
  WHATSAPP_INSIGHTS,
  WHATSAPP_REMINDER_COPY,
} from '../data'
import type { ChatMessage, ScreenshotImage } from '../data'
import {
  IconChevronLeft,
  IconVideo,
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

const luluRound = new URL('../assets/lulu-circle.png', import.meta.url).href

// WhatsApp 场景：展示「沟通分析」对用户上传聊天截图的分析结果。
// 不再是助手在聊天中主动提醒；resultMode 下分析完成后直接从轻提醒开始展示，
// 用户点蓝色轻提醒可继续展开次具体 / 具体信息。画板中的四个状态仍可对照设计稿。
// 所有提醒文案均来自 WHATSAPP_REMINDER_COPY（后端分析后传入的字段）。
export function WhatsAppScene({
  initial = 'rest',
  onBack,
  resultMode = false,
  screenshots = [],
}: {
  initial?: Mode
  onBack?: () => void
  resultMode?: boolean
  screenshots?: ScreenshotImage[]
}) {
  const [mode, setMode] = useState<Mode>(initial)
  const [messages, setMessages] = useState<ChatMessage[]>(WHATSAPP_MESSAGES)
  const [draft, setDraft] = useState('')
  const [toast, setToast] = useState('')
  const copy = WHATSAPP_REMINDER_COPY

  // 蓝色圆点可拖动：位置用 .wa-chat 内容坐标保存，null 表示沿用设计稿默认位置
  const pageRef = useRef<HTMLDivElement>(null)
  const chatRef = useRef<HTMLDivElement>(null)
  const fabRef = useRef<HTMLButtonElement>(null)
  const [fabPos, setFabPos] = useState<{ x: number; y: number } | null>(null)
  const [fabPagePos, setFabPagePos] = useState<{ x: number; y: number } | null>(null)
  const [dragging, setDragging] = useState(false)
  const drag = useRef({ active: false, moved: false, startX: 0, startY: 0, originX: 0, originY: 0 })

  const startDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return
    const chat = chatRef.current
    const fab = fabRef.current
    if (!chat || !fab) return
    const chatRect = chat.getBoundingClientRect()
    const fabRect = fab.getBoundingClientRect()
    const pageRect = pageRef.current?.getBoundingClientRect()
    // 横向固定：始终距离右侧 16px，拖动只改变纵向位置
    const x = chat.clientWidth - 16 - fab.offsetWidth
    const pageX = (pageRef.current?.clientWidth ?? 402) - 16 - fab.offsetWidth
    const y = fabRect.top - chatRect.top + chat.scrollTop
    setFabPos({ x, y })
    setFabPagePos({
      x: pageX,
      y: fabRect.top - (pageRect?.top ?? 0),
    })
    drag.current = {
      active: true,
      moved: false,
      startX: event.clientX,
      startY: event.clientY,
      originX: x,
      originY: y,
    }
    setDragging(true)
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const moveDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const current = drag.current
    if (!current.active) return
    const chat = chatRef.current
    const fab = fabRef.current
    if (!chat || !fab) return
    const dx = event.clientX - current.startX
    const dy = event.clientY - current.startY
    if (Math.abs(dx) + Math.abs(dy) > 4) current.moved = true
    const maxY = Math.max(0, chat.scrollHeight - fab.offsetHeight)
    // 忽略横向位移，圆点始终贴着右侧
    const next = {
      x: current.originX,
      y: Math.min(maxY, Math.max(0, current.originY + dy)),
    }
    setFabPos(next)
    const pageRect = pageRef.current?.getBoundingClientRect()
    const chatRect = chat.getBoundingClientRect()
    setFabPagePos({
      x: (pageRef.current?.clientWidth ?? 402) - 16 - fab.offsetWidth,
      y: chatRect.top - (pageRect?.top ?? 0) + (next.y - chat.scrollTop),
    })
  }

  const endDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!drag.current.active) return
    drag.current.active = false
    setDragging(false)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  const clickFab = () => {
    // 拖动结束时不触发点击展开
    if (drag.current.moved) {
      drag.current.moved = false
      return
    }
    setMode((m) => (resultMode ? (m === 'light' ? 'medium' : 'light') : NEXT_MODE[m]))
  }

  // 关闭具体信息后回到轻提醒，而不是退出整个分析结果
  const closeOverlay = () => setMode(resultMode ? 'light' : 'rest')
  const leave = () => (onBack ? onBack() : closeOverlay())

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

  const clamp = (value: number, min: number, max: number) =>
    Math.max(min, Math.min(Math.max(min, max), value))
  const chatWidth = chatRef.current?.clientWidth ?? 376
  const chatHeight = chatRef.current?.clientHeight ?? 700
  const pageWidth = pageRef.current?.clientWidth ?? 402
  const pageHeight = pageRef.current?.clientHeight ?? 909

  // 轻提醒蓝框跟随圆点：右边缘与圆点对齐，默认在下方，靠近底部时翻到上方
  const toastStyle = fabPos
    ? {
        top: fabPos.y + 74 + 92 > chatHeight ? Math.max(8, fabPos.y - 102) : fabPos.y + 74,
        left: clamp(fabPos.x + 50 - 288, 8, chatWidth - 296),
        right: 'auto' as const,
      }
    : undefined

  // 次具体 / 具体弹卡同样锚定在圆点附近，并限制在手机画板内
  const cardStyle = fabPagePos
    ? {
        position: 'absolute' as const,
        left: clamp(fabPagePos.x + 50 - 356, 8, pageWidth - 364),
        top: clamp(fabPagePos.y + 70, 8, pageHeight - 60),
        margin: 0,
        transform: 'none' as const,
        maxHeight: 'calc(100% - 24px)',
        overflowY: 'auto' as const,
      }
    : undefined

  return (
    <div className="wa-page" ref={pageRef}>
      <header className="wa-header">
        <button className="wa-back" aria-label="返回" onClick={leave}>
          <IconChevronLeft size={23} color={COLORS.ink} />
        </button>
        <span className="wa-avatar">TS</span>
        <span className="wa-peer">
          <strong>TS Li</strong>
          <small>{resultMode ? 'Clementi · 沟通分析结果' : 'Clementi · 租房沟通'}</small>
        </span>
        <button className="wa-video" aria-label="视频通话"><IconVideo size={22} color={COLORS.ink} /></button>
      </header>

      <div className={`wa-chat ${resultMode && screenshots.length ? 'with-shots' : ''}`} ref={chatRef}>
        {resultMode && <p className="wa-result-source">基于上传的聊天截图分析 · 仅供参考</p>}
        {!(resultMode && screenshots.length) && <div className="wa-today">Today</div>}
        <button
          ref={fabRef}
          className={`wa-fab ${dragging ? 'dragging' : ''}`}
          style={fabPos ? { top: fabPos.y } : undefined}
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onClick={clickFab}
          aria-label={resultMode ? '上下拖动改变位置，点击查看分析结果' : '上下拖动改变位置，点击切换助手提醒状态'}
          title={resultMode ? '上下拖动可改变位置 · 点击查看分析结果' : '上下拖动可改变位置 · 点击切换状态'}
        >
          <img src={luluRound} alt="" draggable={false} />
        </button>

        {/* 轻提醒：跟随蓝色圆点浮动，覆盖在聊天内容之上；点蓝框任意处展开次具体信息 */}
        {mode === 'light' && (
          <button
            className="wa-light-toast"
            style={toastStyle}
            onClick={() => setMode('medium')}
            aria-label="展开完整提醒"
            title="点击查看完整提醒"
          >
            <span className="toast-headline"><IconSparkle size={15} color="#FFFFFF" />{copy.bubble.headline}</span>
            <span className="toast-detail">{copy.bubble.detail}</span>
          </button>
        )}

        {resultMode && screenshots.length > 0 ? (
          // 结果页背景 = 用户上传的截图，按上传页排好的顺序上下连续显示
          <div className="wa-shot-stack">
            {screenshots.map((shot, index) => (
              <figure className="wa-shot" key={shot.id}>
                <img src={shot.url} alt={shot.name} />
                <figcaption>聊天截图 {index + 1} / {screenshots.length} · {shot.name}</figcaption>
              </figure>
            ))}
          </div>
        ) : (
          <div className="wa-messages">
            {messages.map((m) => (
              <div className={`wa-bubble ${m.from === 'me' ? 'mine' : 'theirs'}`} key={m.id}>
                <p>{m.text}</p>
                <time>{m.time}</time>
              </div>
            ))}
          </div>
        )}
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
        <div className="wa-overlay" onClick={closeOverlay}>
          <div className={`wa-card ${mode}`} style={cardStyle} onClick={(e) => e.stopPropagation()}>
            <div className="wa-card-head">
              <span className="wa-brand"><span className="wa-brand-mark" /> LifeLens</span>
              <button className="wa-close" onClick={closeOverlay} aria-label="关闭弹窗">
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
