import { useEffect, useId, useRef, useState } from 'react'
import type { PointerEvent } from 'react'

export type Advice = {
  status: 'generated' | 'extracts' | 'insufficient' | 'comparison' | 'guide' | 'listings'
  notice: string
  points: { text: string; sources: { title: string; url: string; kind: string; excerpt?: string }[] }[]
}

export function AdviceBody({ advice }: { advice: Advice }) {
  return <>
    {advice.notice && <p>{advice.notice}</p>}
    {advice.points.map((point, index) => {
      const compare = advice.status === 'comparison'
      const previewCount = compare && point.text.includes('待确认') ? 0 : 2
      const visibleCount = compare && point.sources.length > previewCount ? previewCount : point.sources.length
      const references = (sources: typeof point.sources) => <div className="ai-links">{sources.map(source =>
        <div key={source.url || source.title}>
          {source.url ? <a href={source.url} target="_blank" rel="noreferrer">{compare ? source.title : `${source.kind} · ${source.title}`}</a>
            : <span>{source.kind} · {source.title}</span>}
          {source.excerpt && <small>{source.excerpt}</small>}
        </div>
      )}</div>
      return <div className="advice-point" key={index}>
        <p>{point.text}</p>
        {visibleCount > 0 && references(point.sources.slice(0, visibleCount))}
        {visibleCount < point.sources.length && <details>
          <summary>查看{visibleCount ? '其余' : '待确认的'} {point.sources.length - visibleCount} 条挂牌</summary>
          {references(point.sources.slice(visibleCount))}
        </details>}
      </div>
    })}
  </>
}

function historyText(advice: Advice) {
  return advice.points.map(p => p.text + '（' + p.sources.map(s => s.title).join('、') + '）').join('\n').slice(0, 1600)
}

const luluRound = new URL('../assets/lulu-circle.png', import.meta.url).href
const luluSquare = new URL('../assets/lulu-square.png', import.meta.url).href
const suggestions = ['有空调吗？', '哪些能做饭？', '哪些包水电？']

function KanshanLauncher({ panelId, open, launch }: { panelId: string; open: boolean; launch: () => void }) {
  const track = useRef<HTMLDivElement>(null)
  const gesture = useRef<{ id: number; startX: number; startY: number; offsetX: number; offsetY: number } | null>(null)
  const dragged = useRef(false)

  function place(left: number, top: number) {
    const area = track.current
    if (!area?.parentElement) return
    const rect = area.getBoundingClientRect()
    const percent = (distance: number, span: number) =>
      (span ? 100 * Math.max(0, Math.min(1, distance / span)) : 0) + '%'
    // Store the position on the dock so it survives new search batches and scales with the screen.
    area.parentElement.style.setProperty('--kanshan-x', percent(left - rect.left, rect.width))
    area.parentElement.style.setProperty('--kanshan-y', percent(top - rect.top, rect.height))
  }

  function pointerDown(e: PointerEvent<HTMLButtonElement>) {
    if (!e.isPrimary || e.button !== 0) return
    const rect = e.currentTarget.getBoundingClientRect()
    dragged.current = false
    gesture.current = { id: e.pointerId, startX: e.clientX, startY: e.clientY, offsetX: e.clientX - rect.left, offsetY: e.clientY - rect.top }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  function pointerMove(e: PointerEvent<HTMLButtonElement>) {
    const g = gesture.current
    if (!g || g.id !== e.pointerId) return
    if (!dragged.current && Math.hypot(e.clientX - g.startX, e.clientY - g.startY) < 5) return
    dragged.current = true
    place(e.clientX - g.offsetX, e.clientY - g.offsetY)
  }

  function endGesture(e: PointerEvent<HTMLButtonElement>) {
    if (gesture.current?.id === e.pointerId) gesture.current = null
  }

  return <div ref={track} className="kanshan-travel">
    <button type="button" className="kanshan-launcher"
      onPointerDown={pointerDown} onPointerMove={pointerMove}
      onPointerUp={e => { pointerMove(e); endGesture(e) }} onPointerCancel={endGesture} onLostPointerCapture={endGesture}
      onClick={e => { if (e.detail === 0 || !dragged.current) launch() }}
      onKeyDown={e => {
        const steps: Record<string, [number, number]> = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] }
        const step = steps[e.key]
        if (!step) return
        e.preventDefault()
        const rect = e.currentTarget.getBoundingClientRect()
        place(rect.left + step[0], rect.top + step[1])
      }}
      title="拖动或用方向键移动，点击打开" aria-controls={panelId}
      aria-haspopup="dialog" aria-expanded={open} aria-label="打开 Lulu 房源助手">
      <img src={luluRound} alt="" draggable={false} />
    </button>
  </div>
}

type FollowUpProps = {
  batchId?: string
  hasListings: boolean
  knowledgeEnabled: boolean
  initial?: Advice
  searchPending: boolean
  searchFinished: boolean
  onGoToSearch: () => void
}

export function RentalFollowUp({ batchId, hasListings, knowledgeEnabled, initial, searchPending, searchFinished, onGoToSearch }: FollowUpProps) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [turns, setTurns] = useState<{ question: string; answer: Advice }[]>([])
  const [pendingQuestion, setPendingQuestion] = useState('')
  const [expired, setExpired] = useState(false)
  const [error, setError] = useState('')
  const active = useRef<AbortController | null>(null)
  const panel = useRef<HTMLDialogElement>(null)
  const log = useRef<HTMLDivElement>(null)
  const panelId = useId()
  const ready = !!batchId && !!initial
  const prompts = hasListings ? [...suggestions] : []
  prompts.push('去哪查中介身份？')
  if (knowledgeEnabled) prompts.push('签约前要核实哪些押金条款？')
  useEffect(() => () => active.current?.abort(), [])

  useEffect(() => {
    if (!open || !log.current) return
    const message = log.current.querySelector<HTMLElement>('.chat-turn:last-child')
    if (message) log.current.scrollTop = message.offsetTop
  }, [turns.length, pendingQuestion, open])

  // Mobile browsers may shrink only the visual viewport when the keyboard opens.
  useEffect(() => {
    const viewport = window.visualViewport
    const dock = panel.current?.parentElement
    if (!open || !viewport || !dock?.closest('.live-search')) return
    const adjust = () => {
      dock.style.setProperty('--chat-viewport', viewport.height + 'px')
      dock.style.setProperty('--chat-inset', Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) + 'px')
    }
    adjust()
    viewport.addEventListener('resize', adjust)
    viewport.addEventListener('scroll', adjust)
    return () => {
      viewport.removeEventListener('resize', adjust)
      viewport.removeEventListener('scroll', adjust)
      dock.style.removeProperty('--chat-viewport')
      dock.style.removeProperty('--chat-inset')
    }
  }, [open])

  function launch() {
    panel.current?.show()
    setOpen(true)
  }

  function goToSearch() {
    panel.current?.close()
    onGoToSearch()
  }

  async function ask(text: string) {
    const question = text.trim()
    if (!question || !batchId || !initial || active.current || expired) return
    const controller = new AbortController()
    active.current = controller
    setPendingQuestion(question)
    setDraft('')
    setError('')
    try {
      const history = [{ role: 'assistant', content: historyText(initial) }, ...turns.flatMap(t => [
        { role: 'user', content: t.question }, { role: 'assistant', content: historyText(t.answer) },
      ])].slice(-6)
      const response = await fetch('/api/chat/follow-up', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal,
        body: JSON.stringify({ batch_id: batchId, question, history }),
      })
      if (response.status === 410) {
        setExpired(true)
        setError('这批房源已过期，请重新检索后再问。')
        return
      }
      if (!response.ok) throw new Error()
      const answer: Advice = await response.json()
      setTurns(previous => [...previous, { question, answer }])
    } catch {
      if (!controller.signal.aborted) {
        setDraft(question)
        setError('追问暂时未完成，请重新发送。')
      }
    } finally {
      active.current = null
      if (!controller.signal.aborted) setPendingQuestion('')
    }
  }

  return <>
    <KanshanLauncher panelId={panelId} open={open} launch={launch} />
    <dialog ref={panel} id={panelId} className={ready ? 'kanshan-panel with-listings' : 'kanshan-panel'}
      aria-labelledby={panelId + '-title'} onClose={() => setOpen(false)}
      onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); panel.current?.close() } }}>
      <header className="kanshan-header">
        <img src={luluSquare} alt="" />
        <div><p>LifeLens 房源助手</p><h2 id={panelId + '-title'}>Lulu</h2></div>
        <button type="button" className="kanshan-minimize" aria-label="收起 Lulu 助手"
          onClick={() => panel.current?.close()}><span aria-hidden="true">−</span></button>
      </header>
      <div className="kanshan-log" ref={log}>
        {ready ? <>
          {!turns.length && !pendingQuestion && <div className="kanshan-welcome">
            <h3>{knowledgeEnabled || !hasListings ? '想了解什么租房问题？' : '想了解这批房源的什么条件？'}</h3>
            <div className="kanshan-suggestions">{prompts.map(q =>
              <button key={q} type="button" disabled={expired} onClick={() => ask(q)}>{q}</button>)}</div>
          </div>}
          {turns.map((turn, i) => <article key={i} className="chat-turn" aria-label={turn.question}>
            <h3>{turn.question}</h3>
            <div className="chat-answer"><AdviceBody advice={turn.answer} /></div>
          </article>)}
          {pendingQuestion && <article className="chat-turn"><h3>{pendingQuestion}</h3>
            <p role="status">正在查找依据…</p></article>}
        </> : <div className="kanshan-welcome">
          <h3>{searchPending ? '正在查找房源…' : searchFinished ? '这次还没有可追问的房源' : '先找房，再问 Lulu'}</h3>
          <p>搜到房源后，可以在这里核对每间房的空调、做饭和水电条件。</p>
          {!searchPending && <button type="button" className="kanshan-search" onClick={goToSearch}>
            {searchFinished ? '调整搜索条件' : '去搜索房源'} <span aria-hidden="true">→</span></button>}
        </div>}
      </div>
      {error && <p className="kanshan-error" role="alert">{error}</p>}
      {ready && (expired ? <button type="button" className="kanshan-search" onClick={goToSearch}>回到搜索</button>
        : <form className="kanshan-form" onSubmit={e => { e.preventDefault(); ask(draft) }}>
          <input aria-label="你的追问" placeholder={knowledgeEnabled ? "问房源或租房指南…" : "问问这批房源…"} value={draft}
            maxLength={800} readOnly={!!pendingQuestion} onChange={e => setDraft(e.target.value)} />
          <button type="submit" disabled={!!pendingQuestion || !draft.trim()} aria-label="发送追问">发送</button>
        </form>)}
      <span className="chat-sr-only" role="status">{turns[turns.length - 1]?.answer.notice}</span>
    </dialog>
  </>
}
