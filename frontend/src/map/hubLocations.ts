import areas from './areas.json'
import facilities from './places.json'
import type { Place } from './locations'

export type HubLocation = { name: string; detail: string; lat: number; lng: number }
type Coordinates = Pick<HubLocation, 'lat' | 'lng'>
export type LocationRequest = { id: number } & ({ query: string } | { nearby: Coordinates })
export type LocationReply = { id: number; results: HubLocation[]; error?: boolean }

const kinds: Record<string, string> = { university: '大学', area: '街区', transit: '地铁站', mall: '商场', food: '餐饮' }
const catalog: Place[] = [...areas, ...facilities]
function landmark(place: Place): HubLocation {
  return { name: place.name, detail: [place.zh, kinds[place.kind]].filter(Boolean).join(' · '), lat: place.lat, lng: place.lng }
}

export const defaultHubLocation = { ...landmark(areas[0]), name: 'NUS 周边' }
export function localPlaces(query: string): HubLocation[] {
  const term = query.trim().toLowerCase()
  if (!term) return areas.filter(p => ['NUS', 'NTU', 'Clementi', 'Jurong West'].includes(p.name)).map(landmark)
  const results = catalog.filter(p => [p.name, p.zh, ...(p.aliases || [])].some(s => s?.toLowerCase().includes(term)))
  return results.slice(0, 6).map(landmark)
}

export function readHubLocation(): HubLocation {
  try {
    const place = JSON.parse(sessionStorage.getItem('lifelens.hub.location') || 'null')
    if (place && typeof place.name === 'string' && typeof place.detail === 'string'
      && Number.isFinite(place.lat) && Math.abs(place.lat) <= 90
      && Number.isFinite(place.lng) && Math.abs(place.lng) <= 180) return place
  } catch { /* The picker also works when browser storage is unavailable. */ }
  return defaultHubLocation
}
