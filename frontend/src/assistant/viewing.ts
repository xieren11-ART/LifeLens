import { useEffect, useMemo } from 'react'
import { editSaved, go, readStored, toggleId, writeStored, type Saved } from './library'
import { reviewViewing, type Finding } from './review'
import { completeViewingFindings, viewingExtraStatus } from './viewingExtras'
import { studentCheckVersion, withStudentChecks } from './studentViewingChecks'

export type ViewingDraft = { text: string; generatedFrom?: string; report?: Saved }
export const draftKey = (scope: string) => 'viewing-draft:' + scope
export const readDraft = (scope: string) => readStored<ViewingDraft | null>(draftKey(scope), null)

export function currentChecklist(draft: ViewingDraft | null) {
  return draft && draft.text === draft.generatedFrom ? draft.report : undefined
}

export function openViewing(scope = 'scan/viewing') {
  go(currentChecklist(readDraft(scope)) ? scope + '/result' : scope)
}

// Upgrade an existing checklist in place. A saved older version of a listing owns its own findings.
export function useViewingChecklist(report?: Saved, description?: string) {
  const completed = useMemo(() => {
    if (!report?.checklist || !report.findings?.length || (report.viewingChecksVersion ?? 0) >= studentCheckVersion) return report
    const draft = report.viewingScope ? readDraft(report.viewingScope) : null
    const linked = draft?.report?.id === report.id ? draft : null
    const original = description ?? linked?.generatedFrom ?? report.findings.map(row => row.quote || '').join('\n')
    const originalRows = report.findings
    const additions = report.viewingExtrasReviewed ? [] : completeViewingFindings(original, originalRows)
      .filter(row => !originalRows.some(existing => existing.id === row.id))
    const previous = [...originalRows, ...additions]
    const findings = linked?.report?.viewingChecksVersion === studentCheckVersion && linked.report.findings
      ? linked.report.findings : withStudentChecks(original, previous)
    return { ...report, findings, viewingExtrasReviewed: true, viewingChecksVersion: studentCheckVersion }
  }, [report, description])

  useEffect(() => {
    if (!completed || completed === report) return
    const patch = { findings: completed.findings, viewingExtrasReviewed: true, viewingChecksVersion: studentCheckVersion }
    try {
      const scope = completed.viewingScope
      const active = scope ? readDraft(scope) : null
      if (scope && active?.report?.id === completed.id && (active.report.viewingChecksVersion ?? 0) < studentCheckVersion)
        writeStored(draftKey(scope), { ...active, report: { ...active.report, ...patch } })
      if (readStored<Saved[]>('saved', []).some(item => item.id === completed.id && (item.viewingChecksVersion ?? 0) < studentCheckVersion))
        editSaved(items => items.map(item => item.id === completed.id ? { ...item, ...patch } : item))
    } catch { /* The original and the augmented checklist stay readable if storage is full. */ }
  }, [completed, report])
  return completed
}

export function toggleViewingTask(report: Saved, taskId: string) {
  const scope = report.viewingScope
  const draft = scope ? readDraft(scope) : null
  const active = draft?.report?.id === report.id ? draft.report : null
  const next = toggleId((active || report).checked || [], taskId)
  if (scope && draft && active) writeStored(draftKey(scope), {...draft, report: {...active, checked: next}})
  if (readStored<Saved[]>('saved', []).some(s => s.id === report.id))
    editSaved(items => items.map(s => s.id === report.id ? {...s, checked: next} : s))
  return next
}

type PlanResponse = {summary: string; items: {title: string; action: string; quote: string; status: string}[]}

class ViewingInputError extends Error {}

export async function makeViewingPlan(text: string, signal: AbortSignal): Promise<{ detail: string; findings: Finding[] }> {
  if (text.length > 30000) throw new ViewingInputError('房源描述最多 30000 字，请保留想在现场核实的部分。')
  if (!text.trim()) return { detail: '签前先核对收款人，问清设备坏了最晚何时来修，以及入住时谁实际住在屋里。看房时可以直接展开问题问房东。', findings: withStudentChecks('', []) }
  try {
    const response = await fetch('/api/viewing/plan', {
      method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({text}), signal,
    })
    if (response.status === 422) throw new ViewingInputError('请写下一项房源情况或看房需求，例如「卧室网速够上网课吗？」')
    if (!response.ok) throw new Error()
    const plan: PlanResponse = await response.json()
    if (!plan.summary?.trim() || !Array.isArray(plan.items) || !plan.items.length) throw new Error()
    const findings = plan.items.flatMap((task, index) => {
      if (!task.quote?.trim() || !text.includes(task.quote) || !task.action?.trim() || !task.title?.trim()) {
        if (task.status === viewingExtraStatus) return []
        throw new Error()
      }
      return [{id: 'task-' + index, title: task.title, tip: task.action, status: task.status, quote: task.quote, sources: []}]
    })
    if (!findings.some(row => row.status !== viewingExtraStatus)) throw new Error()
    return {detail: plan.summary, findings: withStudentChecks(text, completeViewingFindings(text, findings))}
  } catch (error) {
    signal.throwIfAborted()
    if (error instanceof ViewingInputError) throw error
    const findings = reviewViewing(text)
    if (!findings.length) {
      if (/租房|看房|房东|租客|转租|组屋|押金|女租户|全女合租|只招女生|\bHDB\b|rental|viewing|landlord|female tenants?|women.only (?:flat|room)/i.test(text))
        return {detail: '看房前先核实出租资格和收款人，再逐项问清费用和租期。', findings: withStudentChecks(text, [])}
      throw new Error('原文已保留。可以补充想现场核实的具体问题，也可以重新生成。')
    }
    const confirmed = findings.filter(f => f.status === '现场复核').map(f => f.quote)
    const known = [...new Set(confirmed)].slice(0, 4).join('；')
    const priorities = findings.slice(0, 2).map(f => f.title).join('、')
    const detail = '本次按原文整理。' + (known ? '已提到「' + known + '」。' : '') + '看房时优先' + priorities + '。'
    return {detail, findings: withStudentChecks(text, completeViewingFindings(text, findings))}
  }
}
