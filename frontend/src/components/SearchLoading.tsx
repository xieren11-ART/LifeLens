import { useEffect, useRef, useState } from 'react'
import { SOURCE_LOGOS } from '../data'
import type { LifeTip } from '../searchLifeTips'
import { IconArrowUpRight, IconPin, IconSwap } from './Icons'

export function SearchLoading({ query, stage, estimate, tips, onNextTips }: {
  query: string
  stage: string
  estimate: number
  tips: LifeTip[]
  onNextTips: () => void
}) {
  const title = useRef<HTMLHeadingElement>(null)
  const [overEstimate, setOverEstimate] = useState(false)
  useEffect(() => {
    const timeout = window.setTimeout(() => setOverEstimate(true), estimate * 1000)
    return () => window.clearTimeout(timeout)
  }, [estimate])
  useEffect(() => { title.current?.focus({ preventScroll: true }) }, [])
  return <>
    <section className="search-loading" aria-label="正在检索">
      <div className="search-scene" aria-hidden="true">
        <div className="search-trail"><i /><i /><i /></div>
        <span className="search-scene-pin"><IconPin size={19} /></span>
        <span className="lulu-pose lulu-detective" />
      </div>
      <h1 ref={title} tabIndex={-1}>Lulu 正在搜索</h1>
      <p className="search-estimate">{overEstimate ? '比预计稍久，仍在搜索中' : `预计${estimate}秒搜索完成`}</p>
      <p className="search-loading-query">{query}</p>
      <div className="search-stage" role="status" aria-atomic="true">
        <span className="stage-dots" aria-hidden="true"><i /><i /><i /></span>{stage}
      </div>
    </section>
    <section className="search-life-tips" aria-label="知乎新加坡生活经验">
      <header>
        <h2><img src={SOURCE_LOGOS.zhihu} alt="知乎" />新加坡生活经验</h2>
        <button type="button" onClick={onNextTips}><IconSwap size={15} />换两条</button>
      </header>
      <ul>
        {tips.map(tip => <li key={tip.url}>
          <a href={tip.url} target="_blank" rel="noopener noreferrer" title="在新窗口阅读知乎原文">
            <div><h3>{tip.title}</h3><p>{tip.text}</p></div>
            <IconArrowUpRight size={16} />
          </a>
        </li>)}
      </ul>
    </section>
  </>
}
