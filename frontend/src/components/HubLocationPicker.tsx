import { useEffect, useMemo, useRef, useState } from 'react'
import { googleLink, km } from '../map/locations'
import { localPlaces, type HubLocation, type LocationReply, type LocationRequest } from '../map/hubLocations'

export function HubLocationPicker({ current, onSelect }: { current: HubLocation; onSelect: (place: HubLocation) => void }) {
  const [query, setQuery] = useState('')
  const [device, setDevice] = useState<HubLocation | null>(null)
  const [locating, setLocating] = useState(false)
  const [message, setMessage] = useState('')
  const [addresses, setAddresses] = useState<HubLocation[]>([])
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const worker = useRef<Worker | null>(null)
  const requestId = useRef(0)
  const geoRequest = useRef(0)
  const term = query.trim()
  const landmarks = useMemo(() => device || locating ? [] : localPlaces(term), [term, device, locating])

  useEffect(() => () => {
    geoRequest.current++
    worker.current?.terminate()
    worker.current = null
  }, [])

  useEffect(() => {
    const id = ++requestId.current
    const needed = !!device || term.length >= 2
    setLoading(needed)
    setFailed(false)
    setAddresses([])
    if (!needed) return
    const timeout = window.setTimeout(() => {
      const unavailable = () => {
        if (id === requestId.current) { setFailed(true); setLoading(false) }
      }
      try {
        worker.current ??= new Worker(new URL('../map/hubAddress.worker.ts', import.meta.url), { type: 'module' })
        worker.current.onmessage = ({ data }: MessageEvent<LocationReply>) => {
          if (data.id !== requestId.current) return
          setAddresses(data.results)
          setLoading(false)
          setFailed(!!data.error)
        }
        worker.current.onerror = unavailable
        const request: LocationRequest = device ? { id, nearby: device } : { id, query: term }
        worker.current.postMessage(request)
      } catch { unavailable() }
    }, device ? 0 : 150)
    return () => window.clearTimeout(timeout)
  }, [term, device])

  function locate() {
    if (!window.isSecureContext || !navigator.geolocation) {
      setMessage('当前页面无法定位，请改用 HTTPS 打开，或输入地址。')
      return
    }
    const id = ++geoRequest.current
    requestId.current++
    setQuery('')
    setDevice(null)
    setAddresses([])
    setLocating(true)
    setMessage('')
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (geoRequest.current !== id) return
      setLocating(false)
      setQuery('')
      setDevice({ name: '当前位置', detail: '设备定位，精度约 ' + Math.round(coords.accuracy) + ' 米',
        lat: Number(coords.latitude.toFixed(5)), lng: Number(coords.longitude.toFixed(5)) })
    }, error => {
      if (geoRequest.current !== id) return
      setLocating(false)
      setMessage(error.code === 1 ? '定位权限未开启，可以输入地址，或在浏览器设置中允许定位。'
        : '暂时无法取得位置，可以重新定位或输入地址。')
    }, { timeout: 10000, maximumAge: 60000, enableHighAccuracy: true })
  }

  const results = [...landmarks, ...addresses]
  const closest = device && addresses[0] && km(device, addresses[0]) <= .15 ? addresses[0] : null
  return <div className="tab-scroll hub-scroll hub-location-picker">
    <input type="search" aria-label="搜索新加坡地址" placeholder="输入学校、街道或 6 位邮编"
      autoComplete="off" maxLength={120} value={query} onChange={event => {
        geoRequest.current++
        requestId.current++
        setLocating(false)
        setDevice(null)
        setMessage('')
        setAddresses([])
        setQuery(event.target.value)
      }} />
    <button className="hub-locate" disabled={locating} onClick={locate}>{locating ? '正在定位…' : '定位到我附近'}</button>
    {message && <p role="status">{message}</p>}
    {device && <button className="hub-address-choice" onClick={() => onSelect(closest ? { ...device, name: closest.name + ' 附近' } : device)}>
      <strong>使用当前位置</strong><span>{closest && closest.name + ' 附近 · '}{device.detail}</span>
    </button>}
    <h3>{device || locating ? '附近地址' : term ? '匹配地点' : '常用地点'}</h3>
    <ul>{results.map((p, i) => <li key={p.lat + ',' + p.lng + ':' + i}>
      <button className="hub-address-choice" onClick={() => onSelect(p)}>
        <strong>{p.name}</strong><span>{device && '约 ' + Math.round(km(device, p) * 1000) + ' 米 · '}{p.detail}</span>
      </button>
    </li>)}</ul>
    <p role="status">{locating ? '正在获取设备位置…' : loading ? '正在查找地址…' : failed ? '地址库暂时无法读取，请重新搜索。'
      : !results.length ? (device ? '附近 1 公里内暂无已收录的地址。' : '未找到，试试英文街道名或 6 位邮编。') : ''}</p>
    <div className="hub-selected-place"><span>已选位置</span><strong>{current.name}</strong>
      <a href={googleLink(current)} target="_blank" rel="noreferrer">在 Google 地图中查看 ↗</a>
    </div>
    <small>地址来自 <a href="https://www.onemap.gov.sg/" target="_blank" rel="noreferrer">OneMap · SLA</a>，地点来自 <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>。</small>
  </div>
}
