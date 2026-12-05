import { useEffect, useState } from 'react'
import {
  displayName,
  confirmAccount,
  endSession,
  readContents,
  readFavorites,
  readStatus,
  startLogin,
  useZhihuAuth,
  type AuthStatus,
  type ZhihuItem,
} from '../assistant/auth'
import { go } from '../assistant/library'

// 知乎账号卡：未登录只给一个入口，登录后显示昵称和最近创作，不展示任何 token。
export function ZhihuAccount() {
  const { status, notice } = useZhihuAuth()
  const [items, setItems] = useState<ZhihuItem[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const loggedIn = status?.logged_in === true

  useEffect(() => {
    if (!loggedIn) {
      setItems([])
      return
    }
    let live = true
    readContents(3).then((rows) => live && setItems(rows))
    return () => {
      live = false
    }
  }, [loggedIn])

  async function logout() {
    setBusy(true)
    setError('')
    const ok = await endSession()
    setBusy(false)
    if (!ok) {
      setError('退出没有成功，请稍后再试。')
      return
    }
    setItems([])
    location.reload()
  }

  if (!status) return null
  const configured = status.configured
  if (status.pendingName) {
    async function confirm(accept: boolean) {
      setBusy(true)
      if (await confirmAccount(accept)) { location.reload(); return }
      setBusy(false)
      setError('账号确认未完成，请重新发起登录。')
    }
    return <section className="zhihu-account" aria-label="知乎账号">
      <strong>用「{status.pendingName}」登录 LifeLens？</strong>
      <p>请确认这是你刚刚授权的知乎账号。</p>
      <button className="zhihu-action zhihu-action-primary" disabled={busy} onClick={() => confirm(true)}>确认登录</button>{' '}
      <button className="zhihu-action" disabled={busy} onClick={() => confirm(false)}>取消</button>
      {error && <p role="status">{error} <button className="zhihu-action" onClick={startLogin}>重新登录</button></p>}
    </section>
  }
  return (
    <section className="zhihu-account" aria-label="知乎账号">
      <div className="zhihu-account-head">
        {loggedIn && status.user?.avatar
          ? <img className="zhihu-avatar" src={status.user.avatar} alt="" referrerPolicy="no-referrer" />
          : <span className="zhihu-mark" aria-hidden="true">知</span>}
        <div className="zhihu-account-copy">
          <strong>{loggedIn ? displayName(status.user) : '用知乎账号登录'}</strong>
          <small>
            {loggedIn
              ? status.user?.headline || '已连接，可查看你的知乎创作'
              : configured
                ? '授权后可以在 LifeLens 里看到自己的知乎内容'
                : '服务端还未配置知乎应用'}
          </small>
        </div>
        {loggedIn ? (
          <button className="zhihu-action" onClick={logout} disabled={busy}>
            {busy ? '正在退出' : '退出'}
          </button>
        ) : (
          <button className="zhihu-action zhihu-action-primary" onClick={startLogin} disabled={!configured}>
            {configured ? '去登录' : '未配置'}
          </button>
        )}
      </div>
      {(notice || error) && (
        <p className={`zhihu-notice ${(notice?.kind === 'error' || error) ? 'is-error' : ''}`} role="status">
          {error || notice?.text}
        </p>
      )}
      {loggedIn && items.length > 0 && (
        <ul className="zhihu-items">
          {items.map((item) => (
            <li key={item.url || item.title}>
              {item.url
                ? <a href={item.url} target="_blank" rel="noreferrer">{item.title} ↗</a>
                : <span>{item.title}</span>}
              {item.summary && <small>{item.summary}</small>}
            </li>
          ))}
        </ul>
      )}
      {loggedIn && (
        <button className="zhihu-more" onClick={() => go('profile/a1')}>
          查看我的发布与收藏 ›
        </button>
      )}
    </section>
  )
}

// 「授权与隐私」里说明这项授权能读到什么、撤销到哪里。
export function ZhihuAuthorization() {
  const [status, setStatus] = useState<AuthStatus | null>(null)
  useEffect(() => {
    readStatus().then(setStatus)
  }, [])
  return (
    <>
      <h3>知乎账号</h3>
      <p>
        {status?.logged_in
          ? `当前已用「${displayName(status.user)}」登录，只读取你自己的公开创作和收藏。`
          : '登录后由知乎授权，只用于读取你自己账号的公开创作和收藏。'}
      </p>
      <p>登录凭证保存在服务端，过期或你退出后即停止访问，不会回退到其他人或其他账号。</p>
      <ZhihuAccount />
    </>
  )
}

// 「我的发布」：已登录时直接用知乎的创作与近期收藏替换本机草稿的说明。
export function ZhihuActivity() {
  const { status } = useZhihuAuth()
  const [posts, setPosts] = useState<ZhihuItem[]>([])
  const [favorites, setFavorites] = useState<ZhihuItem[]>([])
  useEffect(() => {
    if (status?.logged_in !== true) return
    let live = true
    Promise.all([readContents(5), readFavorites(5)]).then(([a, b]) => {
      if (!live) return
      setPosts(a)
      setFavorites(b)
    })
    return () => {
      live = false
    }
  }, [status?.logged_in])
  if (status?.logged_in !== true) return null
  return (
    <>
      <h3>我的知乎创作</h3>
      {posts.length ? (
        <ul className="zhihu-items">
          {posts.map((item) => (
            <li key={item.url || item.title}>
              {item.url ? <a href={item.url} target="_blank" rel="noreferrer">{item.title} ↗</a> : <span>{item.title}</span>}
              {item.summary && <small>{item.summary}</small>}
            </li>
          ))}
        </ul>
      ) : (
        <p>暂时没有读到公开创作。</p>
      )}
      {favorites.length > 0 && (
        <>
          <h3>知乎近期收藏</h3>
          <ul className="zhihu-items">
            {favorites.map((item) => (
              <li key={item.url || item.title}>
                {item.url ? <a href={item.url} target="_blank" rel="noreferrer">{item.title} ↗</a> : <span>{item.title}</span>}
                {item.author && <small>{item.author}</small>}
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  )
}
