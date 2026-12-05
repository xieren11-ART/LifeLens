import type { MouseEvent } from 'react'

// Only go back through entries created inside this app. A direct link has no in-app predecessor.
function changeRoute(route: string, method: 'pushState' | 'replaceState', state: unknown) {
  const oldURL = location.href
  const url = new URL(oldURL)
  url.hash = route
  if (url.href === oldURL) return
  history[method](state, '', url)
  window.dispatchEvent(new HashChangeEvent('hashchange', { oldURL, newURL: url.href }))
}

export function go(route: string) {
  if (new URLSearchParams(location.search).get('view') === 'app') changeRoute(route, 'pushState', { lifelensFrom: location.hash.slice(1) })
  else location.assign('?view=app#' + route)
}

// Editor and result can share one history entry while keeping the page that opened them.
export function replaceStep(route: string) {
  changeRoute(route, 'replaceState', history.state)
}

export function backTo(fallback: string, exitingScope?: string) {
  const from = history.state?.lifelensFrom
  const previousIsInternal = exitingScope && (from === exitingScope || from === exitingScope + '/result')
  if (typeof from === 'string' && !previousIsInternal) history.back()
  else changeRoute(fallback, 'replaceState', null)
}

// Anchors keep their native open-in-new-tab and copy-link behavior.
export function followAppLink(event: MouseEvent<HTMLElement>) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href^="#"]') : null
  if (!link || (link.target && link.target !== '_self') || !/^#(hub|bookmark|scan|search|profile)(\/|$)/.test(link.hash)) return
  event.preventDefault()
  go(link.hash.slice(1))
}
