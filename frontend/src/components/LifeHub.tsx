import { backTo } from '../navigation'
import { SaveButton } from '../assistant/library'
import { useLayoutEffect, useRef, useState } from 'react'
import { HUB_CASES, type HubCase, type HubCategory } from '../data'
import { readHubLocation, type HubLocation } from '../map/hubLocations'
import { HubLocationPicker } from './HubLocationPicker'

const HUB_BANNER = new URL('../assets/hub-banner.jpg', import.meta.url).href
const HUB_LOCATION = new URL('../assets/hub-location.png', import.meta.url).href

const SECTIONS = [
  { id: 'roommate', label: '找室友', heading: '可能适合你的室友', detail: '室友资料', image: new URL('../assets/hub-roommates.png', import.meta.url).href },
  { id: 'viewing', label: '互助看房', heading: '互助看房', detail: '看房请求', image: new URL('../assets/hub-viewing.png', import.meta.url).href },
  { id: 'idle', label: '闲置置换', heading: '附近闲置', detail: '闲置详情', image: new URL('../assets/hub-swap.png', import.meta.url).href },
] as const

function hubUrl(section?: HubCategory | 'location', id?: string) {
  const base = new URLSearchParams(window.location.search).get('view') === 'app' ? '' : '?view=app'
  return base + ['#hub', section, id].filter(Boolean).join('/')
}

function BellIcon() {
  return (
    <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
      <path d="M10 21h4" />
    </svg>
  )
}
function ChevronDown() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m4 6 4 4 4-4" />
    </svg>
  )
}
function ChevronRight() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m6 3 5 5-5 5" />
    </svg>
  )
}

function Avatar({ item }: { item: Extract<HubCase, { category: 'roommate' }> }) {
  return item.avatar
    ? <img className="hub-avatar" src={item.avatar} alt="" />
    : <span aria-hidden="true" className={'hub-avatar hub-initial hub-initial-' + item.id}>{item.name.slice(-1)}</span>
}

function CaseCard({ item }: { item: HubCase }) {
  const href = hubUrl(item.category, item.id)
  if (item.category === 'roommate') {
    return <a className="hub-card-link hub-roommate-card" href={href}>
      <div className="roommate-top">
        <Avatar item={item} />
        <div className="roommate-copy">
          <div className="roommate-name-row"><strong>{item.name}</strong>{item.match && <span className="match-tag">{item.match}</span>}</div>
          <p>{item.profile}</p>
          <div className="roommate-tags">{item.tags.map(tag => <span key={tag}>{tag}</span>)}</div>
        </div>
      </div>
    </a>
  }
  if (item.category === 'viewing') {
    return <a className="hub-card-link hub-request-card" href={href}>
      <div className="request-line">
        <img className="hub-pin" src={HUB_LOCATION} alt="" />
        <strong>{item.name}</strong><span className="request-kind">互助请求</span>
      </div>
      <p>{item.request}</p>
    </a>
  }
  return <a className="hub-card-link hub-idle-card" href={href}>
    <div className="idle-photo"><img src={item.photo} alt="" loading="lazy" /></div>
    <strong>{item.name}</strong><span>{item.price}</span>
  </a>
}

function CaseList({ category }: { category: HubCategory }) {
  return <ul className={category === 'idle' ? 'hub-case-list hub-idle-grid' : 'hub-case-list'}>
    {HUB_CASES.filter(item => item.category === category).map(item => <li key={item.id}><CaseCard item={item} /></li>)}
  </ul>
}

function CaseDetail({ item }: { item: HubCase }) {
  return <article className="hub-detail">
    {item.category === 'idle' && <img className="hub-detail-photo" src={item.photo} alt={item.name} />}
    <div className="hub-detail-content">
      <div className="hub-detail-title">
        {item.category === 'roommate' && <Avatar item={item} />}
        {item.category === 'viewing' && <img className="hub-pin" src={HUB_LOCATION} alt="" />}
        <div className="hub-detail-identity">
          <div className="saveable-heading">
            <h3>{item.name}</h3>
            <SaveButton item={{id:item.category+':'+item.id, category:item.category,title:item.name,detail:item.description,href:'#hub/'+item.category+'/'+item.id}}/>
          </div>
          {item.category === 'roommate' && <p>{item.profile}</p>}
          {item.category === 'idle' && <strong className="hub-detail-price">{item.price}</strong>}
        </div>
      </div>
      {item.category === 'roommate' && <div className="roommate-tags">{item.tags.map(tag => <span key={tag}>{tag}</span>)}</div>}
      <p className="hub-description">{item.description}</p>
      <dl className="hub-facts">{item.facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    </div>
  </article>
}

export function LifeHub({ route = 'hub' }: { route?: string }) {
  const [, category, caseId] = route.split('/')
  const section = SECTIONS.find(s => s.id === category)
  const pickingLocation = category === 'location'
  const [location, setLocation] = useState(readHubLocation)
  function selectLocation(place: HubLocation) {
    setLocation(place)
    try { sessionStorage.setItem('lifelens.hub.location', JSON.stringify(place)) } catch { /* Keep the in-memory selection. */ }
    backTo('hub')
  }
  const item = section && HUB_CASES.find(c => c.category === section.id && c.id === caseId)
  const pageTitle = pickingLocation ? '选择位置' : section ? (item ? section.detail : section.label) : '生活互助'
  const [expanded, setExpanded] = useState<string | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const lastTrigger = useRef<HTMLAnchorElement | null>(null)
  useLayoutEffect(() => {
    if (new URLSearchParams(window.location.search).get('view') !== 'app') return
    const previousTitle = document.title
    document.title = pageTitle + ' · LifeLens'
    if (section || pickingLocation) heading.current?.focus({ preventScroll: true })
    else lastTrigger.current?.focus({ preventScroll: true })
    return () => { document.title = previousTitle }
  }, [route, pageTitle, section, pickingLocation])

  return <>
    <div className="tab-page hub-page" hidden={!!section || pickingLocation} onClick={e => {
      const link = e.target instanceof Element ? e.target.closest('a') : null
      if (link) lastTrigger.current = link
    }}>
      <header className="tab-header hub-header">
        <div className="tab-header-row"><h2>生活互助</h2>
          <button className="icon-btn hub-bell" aria-label="通知" onClick={() => setExpanded(expanded === 'bell' ? null : 'bell')}><BellIcon /></button>
        </div>
        <a className="location-line" href={hubUrl('location')} aria-label={'选择位置，当前为' + location.name}>
          <img className="hub-pin" src={HUB_LOCATION} alt="" /><span>{location.name === 'NUS 周边' ? 'Singapore · NUS 周边' : location.name}</span><ChevronDown />
        </a>
      </header>
      <div className="tab-scroll hub-scroll">
        <section className="hero-card hub-hero">
          <img className="hub-hero-art" src={HUB_BANNER} alt="" />
          <div className="hub-hero-copy"><h3>在陌生的城市，<br />不必独自面对。</h3><p>连接与你有相似经历和需求的人</p></div>
        </section>
        <div className="entry-grid hub-entries">
          {SECTIONS.map(s => <a className="entry-tile hub-entry" key={s.id} href={hubUrl(s.id)}>
            <img className="hub-entry-art" src={s.image} alt="" /><span>{s.label}</span>
          </a>)}
        </div>
        {SECTIONS.map(s => <section key={s.id} className="hub-section">
          <div className="hub-section-head"><h3>{s.heading}</h3>
            <a className="more-link" href={hubUrl(s.id)} aria-label={'更多' + s.label}>更多 <ChevronRight /></a>
          </div>
          <CaseList category={s.id} />
        </section>)}
      </div>
    </div>
    {(section || pickingLocation) && <div className="tab-page hub-page hub-subpage" key={route}>
      <header className="hub-subheader">
        <button type="button" className="hub-back" onClick={() => backTo(item && section ? 'hub/' + section.id : 'hub')} aria-label="返回"><ChevronRight /></button>
        <h2 ref={heading} tabIndex={-1}>{pageTitle}</h2>
      </header>
      {pickingLocation ? <HubLocationPicker current={location} onSelect={selectLocation} />
        : section && <div className="tab-scroll hub-scroll">
          {item ? <CaseDetail item={item} /> : <CaseList category={section.id} />}
        </div>}
    </div>}
  </>
}
