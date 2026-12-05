import { useEffect, useState } from 'react'
import { PhoneFrame } from './PhoneKit'
import type { NavId } from './PhoneKit'
import { SearchHome } from './SearchHome'
import { Assistant } from './Assistant'
import { LifeHub } from './LifeHub'
import { Favorites } from './Favorites'
import { Profile } from './Profile'
import { ViewingPage } from './ViewingPage'
import { ToolPage } from './ToolPage'
import { backTo } from '../navigation'
import { SubHeader } from './PhoneKit'
import { go, useSaved } from '../assistant/library'
import type { Tool } from '../assistant/review'

export function InteractiveApp({ initial = 'search' }: { initial?: NavId }) {
  const [route, setRoute] = useState(() => window.location.hash.slice(1))
  const saved = useSaved()
  useEffect(() => {
    const change = () => setRoute(window.location.hash.slice(1))
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  const [root, page = '', key = ''] = route.split('/')
  const known = ['search', 'scan', 'bookmark', 'profile']
  const tab: NavId = root === 'hub' ? 'people' : known.includes(root) ? (root as NavId) : initial
  const listing = tab === 'scan' && page === 'listing'
  const tool = tab === 'scan' && ['chat', 'contract', 'viewing'].includes(page) ? (page as Tool) : null
  const resultStep = tab === 'scan' && route.endsWith('/result')
  const editorRoute = resultStep ? route.slice(0, -'/result'.length) : route
  const listingKey = editorRoute.split('/')[2]
  const fromListing = tool === 'viewing' && listingKey ? saved.find((s) => encodeURIComponent(s.id) === listingKey) : null
  const detail = !!page && (tab === 'scan' || tab === 'bookmark' || tab === 'profile')
  const back = () => backTo(resultStep ? editorRoute : 'scan')
  return (
    <PhoneFrame
      title="完整交互 App"
      nav={detail ? null : tab}
      onNavigate={(id) => go(id === 'people' ? 'hub' : id)}
    >
      {listing && <SubHeader title="房源搜索" onBack={back} />}
      <div className="app-search-pane" hidden={tab !== 'search' && !listing}>
        <SearchHome listingStep={listing ? (resultStep ? 'result' : 'editor') : undefined} mapPlace={new URLSearchParams(window.location.search).get('map') || undefined} />
      </div>
      {tool === 'viewing' ? (
        <ViewingPage key={editorRoute} scope={editorRoute} initialText={fromListing ? fromListing.title + ' · ' + fromListing.detail : ''} resultStep={resultStep}
          onBack={() => backTo(fromListing ? 'bookmark/listing/' + listingKey : 'scan', editorRoute)} />
      ) : tool ? (
        <ToolPage
          key={editorRoute}
          editorRoute={editorRoute}
          resultStep={resultStep}
          tool={tool}
          onBack={back}
        />
      ) : tab === 'scan' && !listing ? (
        <Assistant />
      ) : tab === 'people' ? (
        <LifeHub route={route} />
      ) : tab === 'bookmark' ? (
        <Favorites page={page} itemKey={key} />
      ) : tab === 'profile' ? (
        <Profile page={page} />
      ) : null}
    </PhoneFrame>
  )
}
