import { useEffect, useId, useRef, useState, type FormEvent } from 'react'

export type Advice = {
  status: 'generated' | 'extracts' | 'insufficient' | 'comparison'
  notice: string
  points: { text: string; sources: { title: string; url: string; kind: string; excerpt?: string }[] }[]
}

export function AdviceBody({ advice }: { advice: Advice }) {
  return <>
    {advice.notice && <p>{advice.notice}</p>}
    {advice.points.map((point, index) => {
      const references = <div className="ai-links">{point.sources.map(source =>
        <div key={source.url}>
          <a href={source.url} target="_blank" rel="noreferrer">{source.kind} · {source.title}</a>
          {source.excerpt && <small>{source.excerpt}</small>}
        </div>
      )}</div>
      return <div className="advice-point" key={index}>
        <p>{point.text}</p>
        {advice.status === 'comparison' && point.sources.length > 3
          ? <details><summary>查看这组挂牌</summary>{references}</details> : references}
      </div>
    })}
  </>
}

function historyText(advice: Advice) {
  return advice.points.map(p => p.text + '（' + p.sources.map(s => s.title).join('、') + '）').join('\n').slice(0, 1600)
}

export function RentalFollowUp({ batchId, initial }: { batchId: string; initial: Advice }) {
  const [draft, setDraft] = useState('')
  const [turns, setTurns] = useState<{ question: string; answer: Advice }[]>([])
  const [busy, setBusy] = useState(false)
  const [expired, setExpired] = useState(false)
  const [error, setError] = useState('')
  const active = useRef<AbortController | null>(null)
  const field = useId()
  useEffect(() => () => active.current?.abort(), [])

  async function submit(event: FormEvent) {
    event.preventDefault()
    const question = draft.trim()
    if (!question || active.current || expired) return
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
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
        setError('这批房源的追问已过期，请点上方「开始检索」获取新结果。')
        return
      }
      if (!response.ok) throw new Error()
      const answer: Advice = await response.json()
      setTurns(previous => [...previous, { question, answer }])
      setDraft('')
    } catch {
      if (!controller.signal.aborted) setError('追问暂时未完成，请重试。')
    } finally {
      active.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return <section className="ai-summary rental-advice rental-follow-up" aria-label="继续问这批房源">
    <h2>继续问这批房源</h2>
    {turns.map((turn, index) => <article key={index} className="follow-up-turn" aria-label={turn.question}>
      <h3>{turn.question}</h3>
      <AdviceBody advice={turn.answer} />
    </article>)}
    <form onSubmit={submit}>
      <label htmlFor={field}>你的追问</label>
      <input id={field} name="question" type="text" value={draft} onChange={e => setDraft(e.target.value)}
        required maxLength={800} readOnly={busy || expired} placeholder="例如：刚才那几间，哪些允许做饭？" />
      <button className="cta primary" type="submit" disabled={busy || expired || !draft.trim()}>
        {busy ? '正在核对…' : '发送追问'}
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  </section>
}
