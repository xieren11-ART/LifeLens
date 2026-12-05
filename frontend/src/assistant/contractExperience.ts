import type { Finding } from './review'

export async function addContractExperience(findings: Finding[], signal: AbortSignal) {
  const clauses = findings.filter(f => f.quote).map(f => ({id: f.id, quote: f.quote}))
  try {
    const response = await fetch('/api/contract/experience', {
      method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({clauses}), signal,
    })
    if (!response.ok) throw new Error()
    const data = await response.json() as {summaries?: Record<string, string>; suggestions: Record<string, NonNullable<Finding['experience']>>}
    return findings.map(f => {
      const experience = data.suggestions[f.id]
      return { ...f, summary: data.summaries?.[f.id], experience }
    })
  } catch {
    signal.throwIfAborted()
    return findings
  }
}
