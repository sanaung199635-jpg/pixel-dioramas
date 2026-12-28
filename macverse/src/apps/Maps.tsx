import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Bookmark, ExternalLink, House, Layers, MapPin, Minus, Plus, Search, X } from 'lucide-react'
import type { AppProps } from './registry'
import { useCtx, useOS } from '../machine/context'
import { useData, useMenus, useT, useWinKeys } from '../os/hooks'
import { isDark } from '../os/store'
import { Bar, IconBtn } from './ui'

interface Place { name: string; addr: string; lat: number; lng: number; type?: string }
const BKK: [number, number] = [13.7525, 100.4942]
const OSM = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
const BASE: Record<string, { zh: string; en: string; url: string; att: string; max: number }> = {
  std: { zh: '标准', en: 'Standard', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', att: OSM, max: 19 },
  sat: { zh: '卫星', en: 'Satellite', url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', att: '© Esri, Maxar, Earthstar Geographics', max: 18 },
  topo: { zh: '地形', en: 'Terrain', url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', att: OSM + ' · OpenTopoMap', max: 17 },
}
const SPOTS: Place[] = [{ name: '大皇宫', addr: 'Grand Palace, Bangkok', lat: 13.75, lng: 100.4913 }, { name: '郑王庙', addr: 'Wat Arun, Bangkok', lat: 13.7437, lng: 100.4889 }, { name: '恰图恰周末市场', addr: 'Chatuchak Market, Bangkok', lat: 13.7999, lng: 100.5503 }, { name: '伦披尼公园', addr: 'Lumphini Park, Bangkok', lat: 13.7307, lng: 100.5418 }, { name: '素万那普机场', addr: 'Suvarnabhumi Airport', lat: 13.69, lng: 100.7501 }]
const icon = (c = '') => L.divIcon({ className: `pin ${c}`, html: '<i></i>', iconSize: [26, 34], iconAnchor: [13, 33] })

export function Maps({ win }: AppProps) {
  const { os } = useCtx(), t = useT(), en = useOS((s) => s.settings.lang === 'en'), dark = useOS(isDark), wifi = useOS((s) => s.settings.wifi)
  const [view, setView] = useData<{ c: [number, number]; z: number }>('map-view', { c: BKK, z: 12 })
  const [saved, setSaved] = useData<Place[]>('map-saved', [])
  const [base, setBase] = useData('map-base', 'std')
  const [q, setQ] = useState(''), [res, setRes] = useState<Place[] | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const [sel, setSel] = useState<Place | null>(null), [fail, setFail] = useState(false), [pick, setPick] = useState(false)
  const el = useRef<HTMLDivElement>(null), map = useRef<L.Map | null>(null), tile = useRef<L.TileLayer | null>(null), pin = useRef<L.Marker | null>(null), marks = useRef<L.LayerGroup | null>(null), last = useRef(0)
  const lang = en ? 'en' : 'zh-CN'
  useEffect(() => {
    const m = L.map(el.current!, { zoomControl: false, attributionControl: true, center: view.c, zoom: view.z, worldCopyJump: true })
    map.current = m; marks.current = L.layerGroup().addTo(m); L.control.scale({ imperial: false }).addTo(m)
    m.attributionControl.setPrefix(false)
    m.on('moveend', () => { const c = m.getCenter(); setView({ c: [c.lat, c.lng], z: m.getZoom() }) })
    m.on('contextmenu', (e) => reverse(e.latlng.lat, e.latlng.lng))
    m.on('click', () => { setSel(null); setPick(false) })
    const ro = new ResizeObserver(() => m.invalidateSize({ animate: false })); ro.observe(el.current!)
    return () => { ro.disconnect(); m.remove(); map.current = null }
  }, [])
  useEffect(() => { const m = map.current!, b = BASE[base] ?? BASE.std; tile.current?.remove(); setFail(false); if (!wifi) return; tile.current = L.tileLayer(b.url, { attribution: b.att, maxZoom: b.max, detectRetina: false }).on('tileerror', () => setFail(true)).on('tileload', () => setFail(false)).addTo(m) }, [base, wifi])
  useEffect(() => { pin.current?.remove(); pin.current = sel ? L.marker([sel.lat, sel.lng], { icon: icon(), alt: sel.name }).addTo(map.current!) : null }, [sel])
  useEffect(() => { marks.current!.clearLayers(); saved.forEach((p) => L.marker([p.lat, p.lng], { icon: icon('sv'), alt: p.name, title: p.name }).on('click', (e) => { L.DomEvent.stop(e as any); setSel(p) }).addTo(marks.current!)) }, [saved])
  const show = (p: Place, z = 16) => { setSel(p); map.current!.flyTo([p.lat, p.lng], Math.max(z, 5), { duration: 1.1 }) }
  // Nominatim 要求每秒最多一次请求
  const gate = async () => { const w = last.current + 1100 - Date.now(); if (w > 0) await new Promise((r) => setTimeout(r, w)); last.current = Date.now() }
  const search = async () => {
    const k = q.trim(); if (!k) return
    if (!wifi) { setErr(t('Wi-Fi 已关闭', 'Wi-Fi is off')); return }
    setBusy(true); setErr('')
    const m = k.match(/^(-?\d+(?:\.\d+)?)[,，\s]+(-?\d+(?:\.\d+)?)$/)
    if (m && Math.abs(+m[1]) <= 90 && Math.abs(+m[2]) <= 180) { setBusy(false); show({ name: t('坐标', 'Coordinates'), addr: k, lat: +m[1], lng: +m[2] }); return }
    try {
      let l: Place[]
      try { await gate(); const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&accept-language=${lang}&q=${encodeURIComponent(k)}`); if (!r.ok) throw 0; l = (await r.json()).map((x: any) => ({ name: x.name || x.display_name.split(/[,，]/)[0], addr: x.display_name, lat: +x.lat, lng: +x.lon, type: x.type })) }
      catch { const c = map.current!.getCenter(), r = await fetch(`https://photon.komoot.io/api/?limit=8&lat=${c.lat.toFixed(2)}&lon=${c.lng.toFixed(2)}&q=${encodeURIComponent(k)}`); if (!r.ok) throw 0; l = (await r.json()).features.map((f: any) => ({ name: f.properties.name ?? k, addr: [f.properties.street, f.properties.city, f.properties.state, f.properties.country].filter(Boolean).join(', '), lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0], type: f.properties.osm_value })) }
      setRes(l); if (l[0]) show(l[0], 14)
    } catch { setErr(t('搜索服务暂时无法访问，请稍后再试。', 'Search is unavailable. Try again later.')) }
    setBusy(false)
  }
  const reverse = async (lat: number, lng: number) => {
    const p: Place = { name: t('放置的大头针', 'Dropped Pin'), addr: `${lat.toFixed(5)}, ${lng.toFixed(5)}`, lat, lng }; setSel(p)
    try { await gate(); const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&accept-language=${lang}&lat=${lat}&lon=${lng}`); const x = await r.json(); if (x.display_name) setSel((s) => (s?.lat === lat ? { ...p, name: x.name || p.name, addr: x.display_name } : s)) } catch { /* 保留坐标 */ }
  }
  const isSv = (p: Place) => saved.some((x) => x.lat === p.lat && x.lng === p.lng)
  const toggle = (p: Place) => setSaved((l) => (isSv(p) ? l.filter((x) => !(x.lat === p.lat && x.lng === p.lng)) : [...l, p]))
  useWinKeys(win, (e) => { if ((e.target as HTMLElement).closest('input')) return; if (e.key === '+' || e.key === '=') map.current?.zoomIn(); if (e.key === '-') map.current?.zoomOut() })
  useMenus(win, [{ label: t('显示', 'View'), items: () => [...Object.entries(BASE).map(([k, b]) => ({ label: t(b.zh, b.en), checked: base === k, on: () => setBase(k) })), { sep: true }, { label: t('回到曼谷', 'Go to Bangkok'), on: () => { map.current?.flyTo(BKK, 12) } }] }])
  const row = (p: Place, i: number, sv = false) => <button key={i} className={sel?.lat === p.lat && sel.lng === p.lng ? 'on' : ''} onClick={() => show(p, 15)}><MapPin size={16} className={sv ? 'sv' : ''} /><span><b>{p.name}</b><em>{p.addr}</em></span></button>
  return (
    <div className={`maps ${dark && base === 'std' ? 'inv' : ''}`}>
      <div className="map" ref={el} />
      <Bar className="inset map-bar"><form className="addr" data-nodrag onSubmit={(e) => { e.preventDefault(); search() }}><Search size={13} /><input type="text" value={q} aria-label={t('搜索地点', 'Search places')} placeholder={t('搜索地点、地址或坐标', 'Search places, addresses, coordinates')} onChange={(e) => setQ(e.target.value)} />{busy ? <i className="spinner" /> : (q || res) && <button type="button" aria-label={t('清除', 'Clear')} onClick={() => { setQ(''); setRes(null); setErr('') }}><X size={13} /></button>}</form></Bar>
      <aside className="map-s glass scroll">{err && <p className="none">{err}</p>}{res ? <><h6>{t('搜索结果', 'Results')}</h6>{res.map((p, i) => row(p, i))}{!res.length && <p className="none">{t('没有找到地点', 'No places found')}</p>}</> : <>{saved.length > 0 && <><h6>{t('已收藏', 'Saved')}</h6>{saved.map((p, i) => row(p, i, true))}</>}<h6>{t('曼谷精选', 'Around Bangkok')}</h6>{SPOTS.map((p, i) => row({ ...p, name: en ? p.addr.split(',')[0] : p.name }, i))}<p className="tip">{t('在地图上点按右键可以查看该处的地址。', 'Right-click the map to look up an address.')}</p></>}</aside>
      <div className="map-b"><div className="glass"><button aria-label={t('放大', 'Zoom in')} onClick={() => map.current?.zoomIn()}><Plus size={16} /></button><button aria-label={t('缩小', 'Zoom out')} onClick={() => map.current?.zoomOut()}><Minus size={16} /></button></div><div className="glass"><button aria-label={t('地图类型', 'Map type')} onClick={() => setPick(!pick)}><Layers size={16} /></button><button aria-label={t('回到曼谷', 'Go to Bangkok')} onClick={() => map.current?.flyTo(BKK, 12)}><House size={15} /></button></div>{pick && <div className="glass types">{Object.entries(BASE).map(([k, b]) => <button key={k} className={base === k ? 'on' : ''} onClick={() => { setBase(k); setPick(false) }}>{t(b.zh, b.en)}</button>)}</div>}</div>
      {sel && <div className="map-c glass"><IconBtn label={t('关闭', 'Close')} onClick={() => setSel(null)}><X size={14} /></IconBtn><h3>{sel.name}</h3><p>{sel.addr}</p><small className="num">{sel.lat.toFixed(5)}, {sel.lng.toFixed(5)}</small><div className="row"><button className="btn pri" onClick={() => toggle(sel)}><Bookmark size={13} fill={isSv(sel) ? 'currentColor' : 'none'} /> {isSv(sel) ? t('取消收藏', 'Unsave') : t('收藏', 'Save')}</button><button className="btn" onClick={() => map.current!.flyTo([sel.lat, sel.lng], 18)}>{t('放大查看', 'Zoom in')}</button><button className="btn" onClick={() => window.open(`https://www.openstreetmap.org/?mlat=${sel.lat}&mlon=${sel.lng}#map=17/${sel.lat}/${sel.lng}`, '_blank', 'noopener')}><ExternalLink size={12} /> {t('网页地图', 'Web map')}</button></div></div>}
      {(!wifi || fail) && <div className="map-off glass">{!wifi ? <>{t('Wi-Fi 已关闭，无法载入地图。', 'Wi-Fi is off.')} <button className="btn" onClick={() => os.getState().open('settings', { tab: 'network' })}>{t('网络设置', 'Settings')}</button></> : t('部分地图图块载入失败，请检查网络连接。', 'Some map tiles failed to load.')}</div>}
    </div>
  )
}
