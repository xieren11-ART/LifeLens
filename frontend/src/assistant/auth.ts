// 知乎 OAuth 登录：浏览器只处理「跳去授权」和「读登录态」，token 始终留在服务端。
import { useEffect, useState } from 'react'

export type ZhihuUser = {
  name?: string
  avatar?: string
  url?: string
  headline?: string
}

export type AuthStatus = {
  configured: boolean
  logged_in: boolean
  user: ZhihuUser | null
  expires_at: number | null
  pendingName?: string
}

export type ZhihuItem = {
  type: string
  title: string
  summary: string
  url: string
  author?: string
}

export const LOGIN_PATH = '/api/auth/zhihu/start'
export const LOGOUT_PATH = '/api/auth/zhihu/logout'

export const NOTICE_OK = '已用知乎账号登录。'

const REASONS: Record<string, string> = {
  denied: '你在知乎取消了授权，还没有登录。',
  missing_code: '知乎没有返回授权码，请重新点一次「用知乎登录」。',
  state_missing: '这次登录没能在当前浏览器里完成，请重新发起登录。',
  state_mismatch: '登录链接的来源对不上，为安全起见已中止，请重新登录。',
  token_rejected: '知乎拒绝了这次授权，请确认回调地址与申请应用时登记的一致。',
  token_request_failed: '暂时连不上知乎，请稍后重试。',
  profile_failed: '没能从知乎读取账号昵称，请重新授权。',
}

export function authNotice(search: string): { kind: 'ok' | 'error'; text: string } | null {
  const params = new URLSearchParams(search)
  const state = params.get('zhihu')
  if (state === 'ok') return { kind: 'ok', text: NOTICE_OK }
  if (state !== 'error') return null
  const reason = params.get('reason') || ''
  return { kind: 'error', text: REASONS[reason] || '知乎登录没有完成，请重试。' }
}

// 清掉地址栏里的登录结果，刷新时不再重复提示。
export function clearNotice(search: string): string {
  const params = new URLSearchParams(search)
  if (!params.has('zhihu')) return ''
  params.delete('zhihu')
  params.delete('reason')
  const rest = params.toString()
  return rest ? '?' + rest : ''
}

export function startLogin() {
  location.assign(LOGIN_PATH)
}

export async function readStatus(): Promise<AuthStatus> {
  try {
    const response = await fetch('/api/auth/status', { credentials: 'same-origin' })
    if (!response.ok) return { configured: false, logged_in: false, user: null, expires_at: null }
    const body = await response.json()
    return {
      configured: body.configured === true,
      logged_in: body.logged_in === true,
      user: body.user && typeof body.user === 'object' ? body.user : null,
      expires_at: typeof body.expires_at === 'number' ? body.expires_at : null,
      pendingName: typeof body.pending_name === 'string' ? body.pending_name : undefined,
    }
  } catch {
    return { configured: false, logged_in: false, user: null, expires_at: null }
  }
}

export async function endSession(): Promise<boolean> {
  try {
    const response = await fetch(LOGOUT_PATH, { method: 'POST', credentials: 'same-origin' })
    return response.ok
  } catch {
    return false
  }
}

export async function confirmAccount(accept: boolean): Promise<boolean> {
  try {
    const response = await fetch('/api/auth/zhihu/confirm?accept=' + accept, {
      method: 'POST', credentials: 'same-origin', headers: { 'X-LifeLens-Action': 'confirm' },
    })
    return response.ok
  } catch {
    return false
  }
}

function clean(value: unknown, size: number): string {
  return typeof value === 'string' ? value.trim().slice(0, size) : ''
}

function safeUrl(value: unknown): string {
  const text = clean(value, 300)
  return /^https?:\/\//.test(text) ? text : ''
}

export function parseItems(body: unknown): ZhihuItem[] {
  const rows = (body as { items?: unknown } | null)?.items
  if (!Array.isArray(rows)) return []
  return rows
    .filter((row): row is Record<string, unknown> => !!row && typeof row === 'object')
    .map((row) => ({
      type: clean(row.type, 20),
      title: clean(row.title, 160),
      summary: clean(row.summary, 300),
      url: safeUrl(row.url),
      author: clean(row.author, 60),
    }))
    .filter((item) => item.title)
}

export async function readFavorites(limit = 3): Promise<ZhihuItem[]> {
  try {
    const response = await fetch(`/api/zhihu/me/favorites?limit=${limit}`, { credentials: 'same-origin' })
    if (!response.ok) return []
    return parseItems(await response.json())
  } catch {
    return []
  }
}

export async function readContents(limit = 3): Promise<ZhihuItem[]> {
  try {
    const response = await fetch(`/api/zhihu/me/contents?limit=${limit}`, { credentials: 'same-origin' })
    if (!response.ok) return []
    return parseItems(await response.json())
  } catch {
    return []
  }
}

export function displayName(user: ZhihuUser | null): string {
  return clean(user?.name, 30) || '知乎用户'
}

export function useZhihuAuth() {
  const [status, setStatus] = useState<AuthStatus | null>(null)
  const [message] = useState(() => authNotice(location.search))
  useEffect(() => {
    if (new URLSearchParams(location.search).has('zhihu'))
      history.replaceState(history.state, '', location.pathname + clearNotice(location.search) + location.hash)
    let active = true
    readStatus().then(next => {
      if (!active) return
      setStatus(next)
    })
    return () => { active = false }
  }, [])
  return { status, notice: message?.kind === 'ok' && !status?.logged_in ? null : message }
}
