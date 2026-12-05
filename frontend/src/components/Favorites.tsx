import { openViewing, toggleViewingTask, useViewingChecklist } from '../assistant/viewing'
import { backTo } from '../navigation'
import { go, SaveButton, toggleId, editSaved, useSaved, type Saved } from '../assistant/library'
import { SubHeader } from './PhoneKit'
import { ContractRiskResults } from './ContractRiskResults'
import { ContractResults } from './ContractResults'
import { contractHighlights } from '../assistant/contractSummary'
import { ReviewResults } from './ReviewResults'
import { useState, type ReactNode } from 'react'
import { FAVORITE_COUNTS, type CountCard } from '../data'

// 素材来自设计稿图集：三只吉祥物、两条波浪与房源实拍图
const HERO_MASCOT = new URL('../assets/fav-mascot-hero.png', import.meta.url).href
const CANDIDATE_MASCOT = new URL('../assets/fav-mascot-candidate.png', import.meta.url).href
const SCAN_LULU = new URL('../assets/companion-icon.png', import.meta.url).href

// 共享 Icons.tsx 的 wrap() 会把 path 字符串当文本渲染；本页图标统一用 inline SVG，
// 与素材图集保持同一套深蓝线稿 + 浅蓝填充的视觉语言。
function LineIcon({ children, size = 22 }: { children: ReactNode; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
      aria-hidden="true">
      {children}
    </svg>
  )
}

const SearchIcon = () => <LineIcon size={22}><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 4.5 4.5" /></LineIcon>
const ChevronRight = ({ size = 14 }: { size?: number }) => <LineIcon size={size}><path d="m9 5 7 7-7 7" /></LineIcon>

const BookIcon = () => <LineIcon size={26}>
  <path d="M12 6.4C9.7 4.9 6.8 4.6 3.8 5.1v13c3-.5 5.9-.2 8.2 1.3 2.3-1.5 5.2-1.8 8.2-1.3v-13c-3-.5-5.9-.2-8.2 1.3Z" fill="#E7EFFC" />
  <path d="M12 6.4v13" />
</LineIcon>
const PeopleIcon = () => <LineIcon size={26}>
  <circle cx="9.2" cy="8.8" r="3.2" />
  <path d="M3.4 19.2c.4-3.7 2.7-5.7 5.8-5.7s5.4 2 5.8 5.7" />
  <path d="M16.4 6.2a3 3 0 0 1 .2 5.9M17.8 13.9c2 .6 3.3 2.3 3.6 5.3" />
</LineIcon>
const BoxIcon = () => <LineIcon size={26}>
  <path d="m12 3 8 4.3v9.4L12 21l-8-4.3V7.3L12 3Z" fill="#E7EFFC" />
  <path d="m4 7.3 8 4.3 8-4.3M12 11.6V21" />
</LineIcon>
const ClipboardIcon = () => <LineIcon size={26}>
  <rect x="4.5" y="5" width="15" height="15.5" rx="2.6" fill="#E7EFFC" />
  <path d="M9.2 5V3.8h5.6V5" />
  <circle cx="9.2" cy="11.2" r="1" fill="#1958BD" stroke="none" />
  <path d="M12.4 11.2h3.6M9.2 15.6h3.6M15 15.6h1" />
</LineIcon>

function CountGlyph({ icon }: { icon: CountCard['icon'] }) {
  switch (icon) {
    case 'book': return <BookIcon />
    case 'bell': return <img className="fav-count-scan" src={SCAN_LULU} alt="" />
    case 'people': return <PeopleIcon />
    case 'box': return <BoxIcon />
    case 'clipboard': return <ClipboardIcon />
    default: return <BookIcon />
  }
}

const destinations: Record<string,string> = {listing:'search',knowledge:'profile/guide',alert:'scan',roommate:'hub/roommate',idle:'hub/idle',viewing:'hub/viewing'}
function readingUrl(item:Saved) { return 'bookmark/'+item.category+'/'+encodeURIComponent(item.id) }
function contractFindings(item: Saved) {
  return item.id.startsWith('contract:') ? item.findings : undefined
}
function savedPreview(item: Saved) {
  if (item.coverage) return item.detail
  const findings = contractFindings(item)
  return findings ? contractHighlights(findings)[0]?.advice || '合同核对记录' : item.detail
}
export function Favorites({page='',itemKey=''}:{page?:string;itemKey?:string}) {
  const saved=useSaved()
  const [query,setQuery]=useState('')
  const [error,setError]=useState('')
  const [candidate,...restCards]=FAVORITE_COUNTS.map(c=>({...c,count:saved.filter(s=>s.category===c.id).length}))
  const listings=saved.filter(s=>s.category==='listing')
  const rows=saved.filter(s=>(page==='search' || page===s.category) && (page!=='search'||(s.title+' '+savedPreview(s)).toLowerCase().includes(query.toLowerCase())))
  const detail=useViewingChecklist(saved.find(s=>encodeURIComponent(s.id)===itemKey && s.category===page))
  if(page) return <div className="contract-page"><SubHeader title={itemKey?'收藏详情':page==='compare'?'比较候选房源':page==='search'?'搜索收藏':FAVORITE_COUNTS.find(c=>c.id===page)?.label || '收藏'} onBack={()=>backTo(itemKey?'bookmark/'+page:'bookmark')}/>
    <div className="contract-scroll mvp-flow">
    {itemKey ? detail ? <>
      <div className="mvp-card">
        <div className="saveable-heading"><h2>{detail.title}</h2><SaveButton item={detail}/></div>
        {!contractFindings(detail) && <p>{detail.detail}</p>}
        {detail.href && <a href={detail.href} target={detail.href.startsWith('#')?undefined:'_blank'} rel="noreferrer">查看原内容 ↗</a>}
      </div>
      {detail.coverage && detail.findings ? <ContractRiskResults items={detail.findings} coverage={detail.coverage}/> : contractFindings(detail) ? <ContractResults items={detail.findings!}/> : detail.findings && <ReviewResults items={detail.findings} checked={detail.checked} onCheck={detail.checklist ? id=>{
        try {if (detail.viewingScope) {toggleViewingTask(detail,id); return} editSaved(list=>list.map(s=>s.id===detail.id?{...s,checked:toggleId(s.checked||[],id)}:s))}
        catch {setError('未能保存勾选进度。')}
      }:undefined}/>}
      {detail.category==='listing' && <button className="contract-primary" onClick={()=>openViewing('scan/viewing/'+encodeURIComponent(detail.id))}>用这套房生成看房清单</button>}
    </> : <p>这条内容已取消收藏。</p> : page==='compare' ? <>
      <h2>候选房源对照</h2>{listings.map(s=><article className="mvp-card" key={s.id}><h3>{s.title}</h3><p>{s.detail}</p><button className="mvp-quiet" onClick={()=>go(readingUrl(s))}>查看详情</button></article>)}
    </> : <>
      {page==='search' && <label>搜索已收藏内容<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="房源名、攻略或提醒"/></label>}
      {rows.map(s=><article className="mvp-card" key={s.id}>
        <div className="saveable-heading">
          <button className="mvp-row" onClick={()=>go(readingUrl(s))}>{s.title} ›</button>
          <SaveButton item={s}/>
        </div>
        <p>{savedPreview(s)}</p>
      </article>)}
      {!rows.length && <p>{query && page==='search'?'没有匹配的收藏。':'这里还没有收藏。'}</p>}
      {destinations[page] && <button className="mvp-quiet" onClick={()=>go(destinations[page])}>去浏览相关内容 ›</button>}
    </>}{error && <p role="alert">{error}</p>}</div></div>
  return (
    <div className="tab-page favorites-page">
      <header className="fav-header">
        <div className="tab-header-row">
          <h2>我的收藏</h2>
          <button className="icon-btn" aria-label="搜索收藏" onClick={()=>go('bookmark/search')}><SearchIcon /></button>
        </div>
        <p className="fav-subtitle">整理心仪的房源与重要信息，<br />辅助你的租房决策。</p>
        <img className="fav-hero-mascot" src={HERO_MASCOT} alt="" />
      </header>

      <div className="tab-scroll fav-scroll">
        <button className="fav-candidate" onClick={()=>go('bookmark/listing')}>
          <img className="fav-candidate-mascot" src={CANDIDATE_MASCOT} alt="" />
          <span className="fav-candidate-divider" />
          <span className="fav-candidate-copy">
            <strong>{candidate.label}</strong>
            <small>已收藏的房源与待确认信息</small>
          </span>
          <strong className="fav-candidate-count">{candidate.count}</strong>
          <span className="fav-glyph"><ChevronRight size={20} /></span>
        </button>

        <div className="fav-count-grid">
          {restCards.map((card) => (
            <button className="fav-count-card" key={card.id} onClick={()=>go('bookmark/'+card.id)}>
              <span className="fav-glyph"><CountGlyph icon={card.icon} /></span>
              <span className="fav-count-label">{card.label}</span>
              <strong className="fav-count-num">{card.count}</strong>
              <span className="fav-glyph"><ChevronRight size={14} /></span>
            </button>
          ))}
        </div>

        <section className="fav-section">
          <div className="hub-section-head">
            <h3>正在考虑的房源</h3>
            <button className="more-link" onClick={()=>go('bookmark/listing')}>全部 <ChevronRight size={13}/></button>
          </div>
          {listings.length ? <div className="fav-listing">
            <button className="mvp-row" onClick={()=>go(readingUrl(listings[0]))}>{listings[0].title} ›</button><p>{listings[0].detail}</p>
            <button className="fav-compare" onClick={()=>go('bookmark/compare')}>比较候选房源（{listings.length}）</button>
          </div> : <div className="mvp-card"><p>点房源旁的书签图标，就可以在这里比较收藏的房源。</p><button className="mvp-quiet" onClick={()=>go('search')}>去找房源 ›</button></div>}
        </section>
      </div>
    </div>
  )
}
