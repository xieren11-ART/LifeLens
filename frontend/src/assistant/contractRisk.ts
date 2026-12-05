import type { Finding } from './review'

export type RiskCoverage = { template: boolean; partial?: boolean; pages: number; unread: number[] }

export async function inspectLease(text: string, signal: AbortSignal) {
  if (text.length > 100_000) throw new Error('一次可核对 10 万字，请按章节分开提交。')
  const response = await fetch('/api/contract/review', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }), signal,
  })
  if (!response.ok) {
    if (response.status === 422) throw new Error('请上传含具体条款的租约正文，或粘贴要检查的段落。')
    throw new Error('审阅没有完成，原文已保留。请再检查一次。')
  }
  const { findings, template, partial, pages, unread } = await response.json() as RiskCoverage & { findings: Finding[] }
  if (!findings?.length || !findings.every(f => f.evidence?.length && f.tip && f.title)) {
    throw new Error('未取得有原文依据的结果，请再检查一次。')
  }
  return { findings, coverage: { template, partial, pages, unread } }
}
