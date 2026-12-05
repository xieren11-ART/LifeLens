import { useEffect, useRef, useState } from 'react'
import { replaceStep } from '../navigation'
import { SaveButton, rememberFindings, useStored, writeStored, type Saved } from '../assistant/library'
import { toolReminders } from '../assistant/reminders'
import { currentChecklist, draftKey, makeViewingPlan, readDraft, toggleViewingTask, useViewingChecklist, type ViewingDraft } from '../assistant/viewing'
import { SubHeader } from './PhoneKit'
import { ReviewResults } from './ReviewResults'
import { studentCheckVersion } from '../assistant/studentViewingChecks'

const sample = '金文泰单间，每月 S$1,200。可以做饭，包水电。房东说靠近学校，照片里没看到窗户。'
const mascot = new URL('../assets/fav-mascot-candidate.png', import.meta.url).href

export function ViewingPage({ scope, initialText, resultStep, onBack }: {
  scope: string; initialText: string; resultStep: boolean; onBack: () => void
}) {
  const persisted = useStored<ViewingDraft | null>(draftKey(scope), null)
  const [unsaved, setUnsaved] = useState<ViewingDraft | null>(null)
  const draft = unsaved ?? persisted ?? {text: initialText}
  const report = useViewingChecklist(currentChecklist(draft), draft.generatedFrom)
  const examplesOn = useStored('examples', true)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const request = useRef<AbortController | null>(null)
  const checked = report?.checked || []

  useEffect(() => () => { request.current?.abort() }, [])
  useEffect(() => {
    if (resultStep && !report) replaceStep(scope)
  }, [resultStep, scope, report])

  function store(next: ViewingDraft) {
    try {
      writeStored(draftKey(scope), next)
      setUnsaved(null)
      return true
    } catch {
      setUnsaved(next)
      setNotice('浏览器存储空间不足或不可用，当前内容仅在本页保留。')
      return false
    }
  }
  function edit(value: string) {
    if (value === draft.text) return
    setNotice('')
    store({...draft, text: value})
  }
  async function generate() {
    if (request.current) return
    if (report) { replaceStep(scope + '/result'); return }
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setNotice('')
    const original = draft.text
    try {
      const result = await makeViewingPlan(original, controller.signal)
      if (controller.signal.aborted) return
      const latest = unsaved || readDraft(scope)
      if (latest && latest.text !== original) {
        setNotice('房源描述已更新，请按新原文生成清单。')
        return
      }
      if (!currentChecklist(latest)) {
        const id = 'viewing:' + Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, '0')).join('')
        const plan: Saved = {
          id, category: 'alert', title: '看房清单 · ' + (original.trim().slice(0, 28) || '出发前必查'),
          ...result, checklist: true, checked: [], viewingScope: scope, viewingExtrasReviewed: true, viewingChecksVersion: studentCheckVersion,
        }
        store({text: original, generatedFrom: original, report: plan})
        try {
          rememberFindings(toolReminders(result.findings).map(f => ({...f, id: id + ':' + f.id})))
        } catch { setNotice('已生成清单，最近提醒暂未同步。') }
      }
      replaceStep(scope + '/result')
    } catch (error) {
      if (!controller.signal.aborted) setNotice(error instanceof Error ? error.message : '生成失败，请重试。')
    } finally {
      if (!controller.signal.aborted) setBusy(false)
      request.current = null
    }
  }
  function check(id: string) {
    if (!report) return
    try {
      const next = toggleViewingTask(report, id)
      if (unsaved) store({...draft, report: {...report, checked: next}})
    } catch { setNotice('未能保存勾选进度，请检查浏览器存储。') }
  }

  return <div className="contract-page review-tool review-tool--viewing">
    <SubHeader title="看房辅助" onBack={onBack}/>
    <div key={resultStep ? 'result' : 'editor'} className="contract-scroll mvp-flow">
      {resultStep && report ? <>
        <div className="saveable-heading">
          <h2>现场检查清单</h2>
          <div className="review-heading-actions">
            <button className="mvp-quiet" onClick={() => replaceStep(scope)}>修改原文</button>
            <SaveButton item={report}/>
          </div>
        </div>
        <section className="mvp-card viewing-summary"><h3>这套房的看房重点</h3><p>{report.detail}</p></section>
        <div className="viewing-progress">
          <label htmlFor="viewing-progress">已勾选 {checked.length} / {report.findings!.length} 项</label>
          <progress id="viewing-progress" value={checked.length} max={report.findings!.length}/>
        </div>
        <ReviewResults items={report.findings!} checked={checked} onCheck={check}/>
        {!unsaved && <small className="viewing-save-state">清单和进度已保存在此浏览器</small>}
      </> : <form onSubmit={event => {event.preventDefault(); void generate()}}>
        <header className="viewing-intro"><div><h2>出发前，准备看房</h2><p>先领一份留学生看房清单。加上房源描述，还能查这套房容易漏问的细节。</p></div><img src={mascot} alt=""/></header>
        <div className="review-input-group"><div className="review-input-heading">
          <label htmlFor="viewing-description">房源描述</label>
          {examplesOn && <button type="button" className="mvp-quiet" disabled={busy} onClick={() => edit(sample)}>试用示例</button>}
        </div><textarea id="viewing-description" rows={4} maxLength={30000} placeholder="例如：金文泰单间，水电费待确认。" value={draft.text}
          aria-describedby={notice ? 'viewing-input-feedback' : undefined} readOnly={busy} onChange={event => edit(event.target.value)}/></div>
        <button className="contract-primary" disabled={busy}>{busy ? '正在整理看房重点…' : report ? '查看已生成的清单' : draft.text.trim() ? '生成看房清单' : '生成基础看房清单'}</button>
      </form>}
      {notice && <p id="viewing-input-feedback" role="status">{notice}</p>}
    </div>
  </div>
}
