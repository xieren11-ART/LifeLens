import { openViewing } from '../assistant/viewing'
import { backTo } from '../navigation'
import { useArchive } from '../assistant/archive'
import { useState } from 'react'
import { go, officialGuides, SaveButton, toggleId, useSaved, useStored, writeStored } from '../assistant/library'
import { SubHeader } from './PhoneKit'
import { ZhihuActivity, ZhihuAuthorization } from './ZhihuAccount'
export const planSteps = [
  '填写租房需求',
  '确定预算和校区',
  '核实候选房源及费用',
  '现场看房',
  '核对合同',
  '完成入住交接',
]
export const titles: Record<string, string> = {
  p1: '留学与学校信息',
  p2: '租房预算与需求',
  p3: '生活及合租偏好',
  plan: '我的租房计划',
  guide: '租房官方资料',
  settings: '设置',
  s1: '助手偏好',
  s2: '隐私设置',
  s3: '数据管理',
  s4: '使用帮助',
  a1: '我的发布',
  a2: '我的互助',
  a3: '我的消息',
}
const fields = {
  school: '学校',
  degree: '就读阶段',
  start: '开学日期',
  budget: '每月预算（新币）',
  room: '房型与租期',
  habits: '作息与室友偏好',
}
const groups: Record<string, (keyof typeof fields)[]> = {
  p1: ['school', 'degree', 'start'],
  p2: ['budget', 'room'],
  p3: ['habits'],
}
export function ProfilePanel({ page }: { page: string }) {
  const info = useArchive()
  const [draft, setDraft] = useState(info)
  const steps = useStored<string[]>('plan', [])
  const examples = useStored('examples', true)
  const companion = useStored('companion', true)
  const saved = useSaved()
  const posts = useStored<string[]>('myPosts', [])
  const [post, setPost] = useState('')
  const [message, setMessage] = useState('')
  function persist(key: string, value: unknown) {
    try {
      writeStored(key, value)
      setMessage('已保存')
      return true
    } catch {
      setMessage('未能保存，请检查浏览器存储。')
      return false
    }
  }
  const help = saved.filter((s) => s.category === 'viewing')
  return (
    <div className="contract-page">
      <SubHeader title={titles[page] || '我的'} onBack={() => backTo(/^s[1-4]$/.test(page) ? 'profile/settings' : 'profile')} />
      <div className="contract-scroll mvp-flow">
        {groups[page] && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (persist('archive', draft)) backTo('profile')
            }}
          >
            {groups[page].map((k) => (
              <label key={k}>
                {fields[k]}
                <input
                  type={k === 'start' ? 'date' : k === 'budget' ? 'number' : 'text'}
                  min={k === 'budget' ? 0 : undefined}
                  step={k === 'budget' ? '0.01' : undefined}
                  maxLength={120}
                  value={draft[k]}
                  onChange={(e) => setDraft({ ...draft, [k]: e.target.value })}
                />
              </label>
            ))}
            <button className="contract-primary">保存档案</button>
          </form>
        )}
        {page === 'plan' && (
          <>
            <h2>
              已完成 {steps.length} / {planSteps.length} 步
            </h2>
            <div className="mvp-card">
              {planSteps.map((s) => (
                <label className="mvp-check" key={s}>
                  <input
                    type="checkbox"
                    checked={steps.includes(s)}
                    onChange={() => persist('plan', toggleId(steps, s))}
                  />
                  {s}
                </label>
              ))}
            </div>
          </>
        )}
        {page === 'guide' &&
          officialGuides.map(guide => (
              <article key={guide.id} className="mvp-card">
                <div className="saveable-heading"><h3>{guide.title}</h3><SaveButton item={guide} /></div>
                <a href={guide.href} target="_blank" rel="noreferrer">
                  {guide.detail} ↗
                </a>
              </article>
            ))}
        {page === 'settings' &&
          ['s1', 's2', 's3', 's4'].map((id) => (
            <button className="mvp-row" key={id} onClick={() => go('profile/' + id)}>
              {titles[id]} ›
            </button>
          ))}
        {page === 's1' && (
          <div className="mvp-card">
            <label className="mvp-check">
              <input type="checkbox" checked={companion} onChange={() => persist('companion', !companion)} />
              搜索页显示悬浮助手
            </label>
            <label className="mvp-check">
              <input type="checkbox" checked={examples} onChange={() => persist('examples', !examples)} />
              显示助手工具的试用示例
            </label>
          </div>
        )}
        {page === 's2' && (
          <div className="mvp-card">
            <ZhihuAuthorization />
            <h3>此设备上的资料</h3>
            <p>
              档案、收藏和租房计划保存在当前浏览器。浏览器在你选择「定位到我附近」时请求位置。聊天截图在设备上识别，收藏核对结果后才保存相应摘录。
            </p>
          </div>
        )}
        {page === 's3' && (
          <div className="mvp-card">
            <p>
              已保存 {saved.length} 条收藏、{steps.length} 项计划进度。
            </p>
            <button
              className="mvp-quiet"
              onClick={() => {
                const url = URL.createObjectURL(
                  new Blob([JSON.stringify({ archive: info, plan: steps, favorites: saved, posts }, null, 2)], {
                    type: 'application/json',
                  }),
                )
                const a = document.createElement('a')
                a.href = url
                a.download = 'lifelens-data.json'
                a.click()
                setTimeout(() => URL.revokeObjectURL(url), 1000)
              }}
            >
              导出我的数据
            </button>
          </div>
        )}
        {page === 's4' && (
          <div className="mvp-card">
            <h3>怎样开始看房？</h3>
            <p>在「助手」打开「看房辅助」，输入房源描述，带着生成的清单去现场。收藏后可以继续勾选。</p>
            <button className="mvp-quiet" onClick={() => openViewing()}>
              去生成清单
            </button>
          </div>
        )}
        {page === 'a1' && (
          <>
            <ZhihuActivity />
            <h3>本机草稿</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (post.trim() && persist('myPosts', [post.trim(), ...posts])) setPost('')
              }}
            >
              <label>
                互助内容
                <textarea
                  rows={3}
                  maxLength={500}
                  value={post}
                  onChange={(e) => setPost(e.target.value)}
                  placeholder="例如：想请同学帮忙看看金文泰的一间房"
                />
              </label>
              <button className="contract-primary" disabled={!post.trim()}>
                保存草稿
              </button>
            </form>
            {posts.map((s, i) => (
              <p className="mvp-card" key={i}>
                {s}
              </p>
            ))}
          </>
        )}
        {page === 'a2' && (
          <>
            <h3>我关注的看房互助</h3>
            {help.length ? (
              help.map((s) => (
                <button className="mvp-row" key={s.id} onClick={() => go(s.href!.slice(1))}>
                  {s.title} ›
                </button>
              ))
            ) : (
              <p>还没有关注的看房请求。</p>
            )}
            <button className="mvp-quiet" onClick={() => go('hub/viewing')}>
              浏览看房互助
            </button>
          </>
        )}
        {page === 'a3' && (
          <>
            <h3>本机动态</h3>
            {saved.length || posts.length ? (
              <>
                {saved.slice(0, 5).map((s) => (
                  <p className="mvp-card" key={s.id}>
                    已收藏「{s.title}」
                  </p>
                ))}
                {posts.slice(0, 2).map((s, i) => (
                  <p className="mvp-card" key={i}>
                    已保存互助草稿「{s}」
                  </p>
                ))}
              </>
            ) : (
              <p>暂时没有消息。收藏内容或保存互助草稿后，可以在这里查看。</p>
            )}
          </>
        )}
        {message && <p role="status">{message}</p>}
      </div>
    </div>
  )
}
