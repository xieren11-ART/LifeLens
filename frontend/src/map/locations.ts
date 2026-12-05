import areas from './areas.json'
import places from './places.json'

export type Place = {
  id: string
  name: string
  zh?: string
  lat: number
  lng: number
  kind: string
  aliases?: string[]
  stationArea?: boolean
}
export const centers: Place[] = areas
export const layers = { area: '租房区域', university: '大学', transit: '地铁', mall: '商场', food: '餐饮' } as const
export type Layer = keyof typeof layers
export const icons: Record<Layer, string> = { area: '🏠', university: '🎓', transit: '🚇', mall: '🛍️', food: '🍴' }

export function findCenter(query: string) {
  const text = query.toLowerCase()
  const matches = centers.flatMap(place => [place.name, place.zh || '', ...(place.aliases || [])]
    .filter(alias => alias && (/^[a-z\d -]+$/i.test(alias)
      ? new RegExp('\\b' + alias + '\\b', 'i').test(text)
      : text.includes(alias.toLowerCase())))
    .map(alias => ({ place, length: alias.length })))
  return matches.sort((a, b) => b.length - a.length)[0]?.place
}

// Short local distances, in kilometres, using an equirectangular projection.
type MapPoint = Pick<Place, 'lat' | 'lng'>

export function km(a: MapPoint, b: MapPoint) {
  const east = (a.lng - b.lng) * Math.cos((a.lat + b.lat) * Math.PI / 360)
  return 111.2 * Math.hypot(a.lat - b.lat, east)
}

const campusAreas: Record<string, string[]> = {
  NUS: ['Clementi', 'Dover', 'West Coast', 'Buona Vista', 'Haw Par Villa', 'Pasir Panjang'],
  NTU: ['Nanyang', 'Yunnan', 'Pioneer', 'Boon Lay', 'Jurong West', 'Lakeside'],
}

export function nearby(center: Place | null, layer: Layer): Place[] {
  if (!center) {
    const catalog: Place[] = layer === 'area' || layer === 'university' ? centers : places
    const spread: Place[] = []
    for (const place of catalog) {
      if (place.kind === layer && (layer === 'university' || !spread.some(p => km(p, place) < 2))) spread.push(place)
    }
    return spread
  }
  if (layer === 'area' && campusAreas[center.name]) {
    return campusAreas[center.name].map(name => centers.find(place => place.name === name)!)
  }
  const catalog: Place[] = layer === 'area' ? centers : places
  const candidates = catalog.filter(p => p.kind === layer && p.id !== center.id && km(center, p) <= 5)
    .sort((a, b) => km(center, a) - km(center, b))
  const names = new Set<string>()
  return candidates.filter(p => {
    if (names.has(p.name.toLowerCase())) return false
    names.add(p.name.toLowerCase())
    return true
  }).slice(0, 6)
}

export function googleLink(place: MapPoint & { id?: string }, destination?: Place) {
  const point = (p: MapPoint) => p.lat + ',' + p.lng
  if (destination && destination.id !== place.id) {
    return 'https://www.google.com/maps/dir/?' + new URLSearchParams({
      api: '1', origin: point(place), destination: point(destination), travelmode: 'transit',
    })
  }
  return 'https://www.google.com/maps/search/?' + new URLSearchParams({ api: '1', query: point(place) })
}
