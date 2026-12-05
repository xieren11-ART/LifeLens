function timingKey(sources: string[]) {
  return 'lifelens.search.duration.' + [...sources].sort().join('.')
}

function samples(sources: string[]): number[] {
  try {
    const values = JSON.parse(localStorage.getItem(timingKey(sources)) || '[]')
    return Array.isArray(values) ? values.filter(n => Number.isFinite(n) && n > 0).slice(-9) : []
  } catch { return [] }
}

export function estimateSearchSeconds(sources: string[]) {
  const prior = samples(sources).sort((a, b) => a - b)
  if (prior.length >= 3) {
    const middle = Math.floor(prior.length / 2)
    const median = (prior[middle] + prior[Math.floor((prior.length - 1) / 2)]) / 2
    const spread = prior[Math.ceil((prior.length - 1) * .75)] - prior[Math.floor((prior.length - 1) * .25)]
    if (spread <= Math.max(5, median * .5)) return Math.max(1, Math.round(median))
  }
  return 20 + Math.floor(Math.random() * 11)
}

export function rememberSearchDuration(sources: string[], elapsedMs: number) {
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return
  const next = [...samples(sources).slice(-8), elapsedMs / 1000]
  try { localStorage.setItem(timingKey(sources), JSON.stringify(next)) } catch { /* Timing is optional. */ }
}
