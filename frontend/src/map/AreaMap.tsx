import { useEffect, useMemo, useRef, useState } from 'react'
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { centers, googleLink, icons, km, layers, nearby, type Layer, type Place } from './locations'
import './area-map.css'

const attribution = '<img src="https://www.onemap.gov.sg/web-assets/images/logo/om_logo.png" alt="" width="20" height="20"> <a href="https://www.onemap.gov.sg/" target="_blank" rel="noreferrer">OneMap</a> © ' + new Date().getFullYear() + ' contributors | <a href="https://www.sla.gov.sg/" target="_blank" rel="noreferrer">Singapore Land Authority</a>'
const pointsCredit = <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>

function nameOf(p: Place) {
  return p.zh && p.zh !== p.name ? p.name + ' · ' + p.zh : p.name
}

function MapCanvas({ points, center, selected, select }: {
  points: Place[]; center: Place | null; selected: Place | null; select: (p: Place) => void
}) {
  const element = useRef<HTMLDivElement>(null)
  const pins = useRef(new Map<string, L.Marker>())
  const [unavailable, setUnavailable] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const container = element.current
    if (!container) return
    const map = L.map(container, {
      scrollWheelZoom: false, zoomSnap: 0.25, minZoom: 10, maxZoom: 18, attributionControl: false,
      maxBounds: [[1.10, 103.48], [1.56, 104.19]], maxBoundsViscosity: 0.9,
    })
    map.zoomControl.setPosition('bottomleft')
    L.control.attribution({ prefix: false }).addTo(map)
    const tiles = L.tileLayer('https://www.onemap.gov.sg/maps/tiles/Default/{z}/{x}/{y}.png', {
      maxZoom: 18, minZoom: 10, attribution, noWrap: true,
    })
    setUnavailable(false)
    // Report failure only when the current view has no usable background tiles.
    tiles.on('load', () => {
      const loaded = container.querySelector('.leaflet-tile-loaded')
      setUnavailable(!loaded)
    })
    tiles.addTo(map)
    const all = center ? [center, ...points] : points
    const labels: L.Tooltip[] = []
    for (const p of all) {
      const isCenter = p.id === center?.id
      const icon = L.divIcon({
        className: 'area-map-pin' + (isCenter ? ' is-center' : ''),
        html: icons[p.kind as Layer], iconSize: [28, 28], iconAnchor: [14, 14],
      })
      const pin = L.marker([p.lat, p.lng], { icon, title: nameOf(p), alt: nameOf(p), zIndexOffset: isCenter ? 100 : 0 })
        .addTo(map).on('click', () => select(p))
      const label = document.createElement('span')
      label.textContent = p.zh ? nameOf(p).replace(' · ', ' ') : p.name
      pin.bindTooltip(label, { permanent: true, direction: 'bottom', offset: [0, 11], className: 'area-map-label' }).openTooltip()
      labels.push(pin.getTooltip()!)
      pins.current.set(p.id, pin)
    }
    const markers = [...pins.current.values()]
    function layoutLabels() {
      const boxes = markers.map(m => m.getElement()?.getBoundingClientRect()).filter((r): r is DOMRect => !!r)
      const frame = container!.getBoundingClientRect()
      for (const label of labels) {
        const el = label.getElement()
        if (!el) continue
        el.style.translate = ''
        const r = el.getBoundingClientRect()
        // Try below and above the pin before hiding labels on narrow phones.
        const shifts = [[0, 0], [0, -r.height - 34], [r.width / 2 + 16, -r.height / 2 - 17], [-r.width / 2 - 16, -r.height / 2 - 17]]
        el.style.visibility = 'hidden'
        for (const [dx, dy] of shifts) {
          const left = Math.min(frame.right - r.width - 3, Math.max(frame.left + 3, r.left + dx))
          const candidate = new DOMRect(left, r.top + dy, r.width, r.height)
          if (candidate.top < frame.top + 3 || candidate.bottom > frame.bottom - 18) continue
          if (boxes.some(b => b.left < candidate.right + 2 && b.right > left - 2 &&
            b.top < candidate.bottom && b.bottom > candidate.top)) continue
          el.style.translate = (left - r.left) + 'px ' + dy + 'px'
          el.style.visibility = 'visible'
          boxes.push(candidate)
          break
        }
      }
    }
    const bounds = center ? L.latLngBounds(all.map(p => [p.lat, p.lng] as L.LatLngTuple))
      : L.latLngBounds([1.25, 103.64], [1.46, 103.99])
    const fit = () => {
      if (!container.clientWidth || !container.clientHeight) return
      map.invalidateSize({ pan: false })
      map.fitBounds(bounds, { paddingTopLeft: [36, 30], paddingBottomRight: [36, 50], maxZoom: points.length ? 15 : 14, animate: false })
      layoutLabels()
    }
    map.on('moveend zoomend', layoutLabels)
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(container)
    return () => { observer.disconnect(); pins.current.clear(); map.remove() }
  }, [center, points, select, attempt])

  useEffect(() => {
    for (const [id, pin] of pins.current) pin.getElement()?.classList.toggle('is-selected', id === selected?.id)
  }, [selected, points, attempt])

  return <>
    <div ref={element} className="area-map-surface" aria-label={center ? center.name + ' 周边互动地图' : '新加坡全岛互动地图'} />
    {unavailable && <div className="area-map-offline" role="status">底图暂时无法加载，地点仍可查看。 <button type="button" onClick={() => setAttempt(a => a + 1)}>重试</button></div>}
  </>
}

export default function AreaMap({ initialCenter, initialSelection, reveal = false, listingCounts, onShowListings }: {
  initialCenter: Place | null
  initialSelection?: Place | null
  reveal?: boolean
  listingCounts?: ReadonlyMap<string, number>
  onShowListings?: (area: Place) => void
}) {
  const section = useRef<HTMLElement>(null)
  useEffect(() => {
    if (reveal) section.current?.scrollIntoView({ block: 'start' })
  }, [initialCenter, reveal])
  const [center, setCenter] = useState(initialCenter)
  const [layer, setLayer] = useState<Layer>('area')
  const [selected, setSelected] = useState(initialSelection ?? initialCenter)
  const [expanded, setExpanded] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const expandButton = useRef<HTMLButtonElement>(null)
  const points = useMemo(() => nearby(center, layer), [center, layer])

  const markers = center ? [center, ...points] : points
  const chooseCenter = (p: Place | null) => { setCenter(p); setSelected(p) }
  const chooseLayer = (next: Layer) => { setLayer(next); setSelected(center) }
  const picker = <select aria-label="地图中心地点" value={center?.name ?? ''} onChange={e => {
    const p = centers.find(item => item.name === e.target.value)
    chooseCenter(p ?? null)
  }}>
    <option value="">新加坡全岛</option>
    {centers.map(p => <option key={p.id} value={p.name}>{nameOf(p)}</option>)}
  </select>

  useEffect(() => {
    if (expanded) dialog.current?.showModal()
  }, [expanded])

  const content = <div className="area-map-card">
    <div className="area-map-heading"><h2>租房区域地图</h2>{picker}</div>
    <div className="area-map-filters" role="group" aria-label="地图地点类型">
      {(Object.keys(layers) as Layer[]).map(key => <button key={key} type="button" aria-pressed={layer === key}
        onClick={() => chooseLayer(key)}>{layers[key]}</button>)}
    </div>
    <div className="area-map-frame">
      <MapCanvas center={center} points={points} selected={selected} select={setSelected} />
      <button type="button" className="area-map-expand" ref={expanded ? undefined : expandButton}
        aria-label={expanded ? '收起地图' : '放大地图'} title={expanded ? '收起地图' : '放大地图'}
        onClick={() => expanded ? dialog.current?.close() : setExpanded(true)}>{expanded ? '✕' : '⛶'}</button>
    </div>
    <div className="area-map-detail">
      <label>查看地点 <select aria-label="查看地图标记" value={selected?.id ?? ''} onChange={e => {
        const found = markers.find(p => p.id === e.target.value)
        if (found) setSelected(found)
      }}>{!selected && <option value="">选择地点</option>}{markers.map(p => <option key={p.id} value={p.id}>{nameOf(p)}</option>)}</select></label>
      <p>{selected && center && (selected.id === center.id ? '地图中心' : '距 ' + center.name + ' 直线约 ' + km(center, selected).toFixed(1) + ' 公里')}
        {selected?.kind === 'area' && <>{center && ' · '}{selected.stationArea ? '以同名地铁站为区域参考点' : '区域参考位置'}</>}</p>
      {selected && <a href={googleLink(selected, center ?? undefined)} target="_blank" rel="noreferrer">
        {!center || selected.id === center.id ? '在 Google 地图查看地点' : '在 Google 地图查看到 ' + center.name + ' 的公交路线'} ↗
      </a>}
      {selected && onShowListings && !!listingCounts?.get(selected.id) && <button className="area-listings-link"
        type="button" onClick={() => onShowListings(selected)}>
        查看提到{selected.zh || selected.name}的 {listingCounts.get(selected.id)} 套房源 ›
      </button>}
      {!points.length && <p>当前地点附近的选录中暂无此类标记。</p>}
    </div>
    <small className="area-map-credit">地点选录 {pointsCredit}</small>
  </div>

  return <section ref={section} className="area-map-section" aria-label="租房区域地图">
    {expanded ? <dialog className="area-map-dialog" ref={dialog} aria-label="放大的租房区域地图"
      onClose={() => { setExpanded(false); requestAnimationFrame(() => expandButton.current?.focus({ preventScroll: true })) }}>
      {content}
    </dialog> : content}
  </section>
}
