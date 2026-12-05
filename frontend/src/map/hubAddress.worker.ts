import { gunzipSync, strFromU8 } from 'fflate'
import { km } from './locations'
import type { HubLocation, LocationRequest, LocationReply } from './hubLocations'

type Address = HubLocation & { terms: string }
let loading: Promise<Address[]> | undefined
function loadAddresses() {
  if (!loading) {
    loading = fetch(new URL('./sg-addresses.tsv.gz', import.meta.url)).then(async response => {
      if (!response.ok) throw new Error('Address file unavailable')
      const bytes = new Uint8Array(await response.arrayBuffer())
      // Some static hosts already decompress .gz assets during transfer.
      const source = strFromU8(bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes)
      return source.trimEnd().split('\n').map(line => {
        const [postal, street, building, lat, lng] = line.split('\t')
        return {
          name: street, detail: [building, 'Singapore ' + postal].filter(Boolean).join(' · '),
          lat: Number(lat), lng: Number(lng), terms: ' ' + [postal, street, building].join(' ') + ' ',
        }
      })
    }).catch(error => { loading = undefined; throw error })
  }
  return loading
}

function findAddresses(addresses: Address[], request: LocationRequest) {
  if ('nearby' in request) {
    const point = request.nearby
    return addresses.filter(a => Math.abs(a.lat - point.lat) < .012 && Math.abs(a.lng - point.lng) < .012)
      .map(address => ({ address, distance: km(point, address) }))
      .filter(hit => hit.distance <= 1).sort((a, b) => a.distance - b.distance)
      .slice(0, 6).map(hit => hit.address)
  }
  const words = request.query.toUpperCase().replace(/\b(SINGAPORE|BLK|BLOCK)\b|新加坡/g, ' ')
    .replace(/\bAVE\b/g, 'AVENUE').replace(/\bRD\b/g, 'ROAD').replace(/\bST\b/g, 'STREET')
    .split(/[\s,，]+/).filter(Boolean)
  const results: Address[] = []
  if (words.length) {
    for (const address of addresses) {
      if (words.every(w => address.terms.includes(' ' + w + (/^\d+$/.test(w) ? ' ' : '')))) results.push(address)
      if (results.length === 8) break
    }
  }
  return results
}

self.onmessage = async ({ data }: MessageEvent<LocationRequest>) => {
  let reply: LocationReply
  try {
    const matches = findAddresses(await loadAddresses(), data)
    reply = { id: data.id, results: matches.map(({ name, detail, lat, lng }) => ({ name, detail, lat, lng })) }
  } catch {
    reply = { id: data.id, results: [], error: true }
  }
  self.postMessage(reply)
}
