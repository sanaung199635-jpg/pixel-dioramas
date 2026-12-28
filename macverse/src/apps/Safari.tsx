import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Atom, BookOpen, Box, ChevronLeft, ChevronRight, Clock, Code2, ExternalLink, GitBranch, House, Layers, Lock, MapPin, Maximize2, Plus, RotateCw, Search, Star, Trash2, X, Zap } from 'lucide-react'
import type { AppProps } from './registry'
import { MAX_DEPTH, useCtx, useLayers, useMachine, useOS } from '../machine/context'
import { useData, useMenus, useT, useWinKeys } from '../os/hooks'
import * as fs from '../os/vfs'
import { wallURL } from '../os/wallpapers'
import { uid } from '../core/util'
import { bundle } from './bundle'
import { AppleMark } from './icons'
import { Bar, IconBtn } from './ui'

const Machine = lazy(() => import('../machine/Machine').then((m) => ({ default: m.Machine })))
const HOME = 'start:', MV = 'macverse.local'
interface Tab { id: string; stack: string[]; i: number }
interface Mark { url: string; title: string }
interface Hist extends Mark { at: number }
const DEF: Mark[] = [{ url: MV, title: 'MacVerse' }, { url: 'https://zh.wikipedia.org/', title: '维基百科' }, { url: 'https://www.openstreetmap.org/export/embed.html?bbox=100.42%2C13.68%2C100.62%2C13.82&layer=mapnik', title: '曼谷地图' }, { url: 'https://threejs.org/examples/webgl_animation_keyframes.html', title: 'three.js 示例' }, { url: 'https://react.dev/', title: 'React' }, { url: 'https://vite.dev/', title: 'Vite' }, { url: 'https://github.com/', title: 'GitHub' }, { url: 'https://www.apple.com/', title: 'Apple' }]
/** 已知通过响应头禁止被嵌入的网站 */
const BLOCK = /(^|\.)(google\.[a-z.]+|bing\.com|github\.com|apple\.com|youtube\.com|facebook\.com|instagram\.com|x\.com|twitter\.com|linkedin\.com|reddit\.com|netflix\.com|amazon\.[a-z.]+|mozilla\.org|w3\.org|zhihu\.com|weibo\.com|taobao\.com|ycombinator\.com|claude\.ai|chatgpt\.com|openai\.com|microsoft\.com|stackoverflow\.com|medium\.com|tiktok\.com|douyin\.com|line\.me|play2048\.co|shadertoy\.com)$/i
const OK = /(^|\.)(wikipedia\.org|openstreetmap\.org|threejs\.org|react\.dev|vite\.dev|example\.com|hexgl\.bkcore\.com|excalidraw\.com)$/i
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return u } }

export function parseAddr(s: string, origin = ''): string {
  const v = s.trim()
  if (!v) return HOME
  if (/^(https?:\/\/)?macverse\.local\/?$/i.test(v) || /^macverse$/i.test(v)) return MV
  if (/^(file:\/\/|start:|history:|search:)/.test(v)) return v
  if (/^https?:\/\//i.test(v)) { try { const u = new URL(v); return origin && u.origin === origin ? MV : u.href } catch { return 'search:' + v } }
  if (/^(localhost|[\w-]+(\.[\w-]+)+)(:\d+)?(\/\S*)?$/i.test(v) && !/^\d+\.\d+$/.test(v)) return parseAddr((/^localhost/.test(v) ? 'http://' : 'https://') + v, origin)
  return 'search:' + v
}

export function Safari({ win, props }: AppProps) {
  const c = useCtx(), { os, depth } = c, t = useT(), S = () => os.getState()
  const immersive = useOS((s) => !!s.wins.find((w) => w.id === win)?.immersive), min = useOS((s) => !!s.wins.find((w) => w.id === win)?.min), mission = useOS((s) => s.panel === 'mission')
  const active = useMachine((s) => s.mode === 'operate' && s.power === 'desktop'), flat = useMachine((s) => s.flat)
  const wifi = useOS((s) => s.settings.wifi), nodes = useOS((s) => s.nodes)
  const [marks, setMarks] = useData<Mark[]>('sf-marks', DEF)
  const [hist, setHist] = useData<Hist[]>('sf-hist', [])
  const first = props.node ? 'file://' + fs.pathOf(nodes, props.node) : props.url ? parseAddr(props.url, location.origin) : HOME
  const [tabs, setTabs] = useState<Tab[]>(() => [{ id: uid(), stack: [first], i: 0 }])
  const [cur, setCur] = useState(tabs[0].id)
  const [addr, setAddr] = useState<string | null>(null)
  const [load, setLoad] = useState<Record<string, boolean>>({}), [rel, setRel] = useState<Record<string, number>>({})
  const [hint, setHint] = useState(true)
  const inp = useRef<HTMLInputElement>(null)
  const tab = tabs.find((x) => x.id === cur) ?? tabs[0], url = tab.stack[tab.i]
  const title = (u: string): string => (u === HOME ? t('起始页', 'Start Page') : u === MV ? 'MacVerse' : u === 'history:' ? t('历史记录', 'History') : u.startsWith('search:') ? u.slice(7) : u.startsWith('file://') ? u.split('/').pop()! : marks.find((m) => m.url === u)?.title ?? (/wikipedia\.org\/wiki\//.test(u) ? decodeURIComponent(u.split('/wiki/')[1]).replace(/_/g, ' ') : host(u)))
  const mvTab = tabs.find((x) => x.stack[x.i] === MV)

  const go = useCallback((raw: string, nt = false) => {
    let u = parseAddr(raw, location.origin)
    if (u === MV && mvTab && (nt || mvTab.id !== cur)) { setCur(mvTab.id); setAddr(null); return }
    if (nt) { const n = { id: uid(), stack: [u], i: 0 }; setTabs((l) => [...l, n]); setCur(n.id) }
    else setTabs((l) => l.map((x) => (x.id === cur ? { ...x, stack: x.stack[x.i] === u ? x.stack : [...x.stack.slice(0, x.i + 1), u], i: x.stack[x.i] === u ? x.i : x.i + 1 } : x)))
    setAddr(null); setHint(true); inp.current?.blur()
  }, [cur, mvTab?.id])
  useEffect(() => { if (props.nonce) { const u = props.node ? 'file://' + fs.pathOf(S().nodes, props.node) : props.url; if (u) go(u, url !== HOME) } }, [props.nonce])
  useEffect(() => { S().patch(win, { title: title(url) }); if (url !== HOME && url !== 'history:') setHist((h) => [{ url, title: title(url), at: Date.now() }, ...(h[0]?.url === url ? h.slice(1) : h)].slice(0, 300)); if (/^https?:/.test(url)) setLoad((l) => ({ ...l, [cur]: true })) }, [url, cur])
  const nav = (d: number) => setTabs((l) => l.map((x) => (x.id === cur ? { ...x, i: Math.max(0, Math.min(x.stack.length - 1, x.i + d)) } : x)))
  const close = (id: string) => { if (tabs.length === 1) { S().close(win); return } const i = tabs.findIndex((x) => x.id === id), n = tabs.filter((x) => x.id !== id); setTabs(n); if (id === cur) setCur(n[Math.min(i, n.length - 1)].id) }
  const add = () => { const n = { id: uid(), stack: [HOME], i: 0 }; setTabs((l) => [...l, n]); setCur(n.id); setTimeout(() => inp.current?.focus(), 60) }
  const marked = marks.some((m) => m.url === url), canMark = url !== HOME && url !== 'history:'
  const mark = () => setMarks((l) => (marked ? l.filter((m) => m.url !== url) : [...l, { url, title: title(url) }]))
  const reload = () => { setRel((r) => ({ ...r, [cur]: (r[cur] ?? 0) + 1 })); setHint(true); if (/^https?:/.test(url)) setLoad((l) => ({ ...l, [cur]: true })) }
  const ext = (u: string) => window.open(u, '_blank', 'noopener')
  useWinKeys(win, (e) => { const m = e.ctrlKey || e.metaKey; if (m && e.code === 'KeyL') { e.preventDefault(); inp.current?.focus() } if (m && e.code === 'KeyR') { e.preventDefault(); reload() } if (m && e.code === 'KeyD') { e.preventDefault(); if (canMark) mark() } if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); nav(-1) } if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); nav(1) } if (e.altKey && e.code === 'KeyT') { e.preventDefault(); add() } })
  useMenus(win, [
    { label: 'file', items: () => [{ label: t('新建标签页', 'New Tab'), key: 'Alt T', on: add }, { label: t('关闭标签页', 'Close Tab'), on: () => close(cur) }, { label: t('在真实浏览器中打开', 'Open in Real Browser'), disabled: !/^https?:/.test(url), on: () => ext(url) }, { sep: true }] },
    { label: t('历史记录', 'History'), items: () => [{ label: t('后退', 'Back'), disabled: !tab.i, on: () => nav(-1) }, { label: t('前进', 'Forward'), disabled: tab.i >= tab.stack.length - 1, on: () => nav(1) }, { label: t('显示全部历史记录', 'Show All History'), on: () => go('history:') }, { sep: true }, ...hist.slice(0, 8).map((h) => ({ label: h.title, on: () => go(h.url) })), { sep: true }, { label: t('清除历史记录', 'Clear History'), disabled: !hist.length, on: () => setHist([]) }] },
    { label: t('书签', 'Bookmarks'), items: () => [{ label: marked ? t('移除书签', 'Remove Bookmark') : t('添加书签', 'Add Bookmark'), key: 'Ctrl D', disabled: !canMark, on: mark }, { sep: true }, ...marks.map((m) => ({ label: m.title, on: () => go(m.url) }))] },
  ])
  // 嵌套电脑
  const onImm = useCallback((v: boolean) => { S().patch(win, { immersive: v }); if (v) S().focusWin(win) }, [win])
  const nested = !!mvTab && depth < MAX_DEPTH, showNest = nested && mvTab!.id === cur
  const shown = addr ?? (url === HOME ? '' : url === 'history:' ? '' : url.startsWith('search:') ? url.slice(7) : url)
  const sugg = useMemo(() => { const k = (addr ?? '').trim().toLowerCase(); if (!k) return []; const seen = new Set<string>(); return [...marks, ...hist].filter((h) => !seen.has(h.url) && (h.title + h.url).toLowerCase().includes(k) && seen.add(h.url)).slice(0, 5) }, [addr])
  return (
    <div className="sf">
      <Bar className="inset"><IconBtn label={t('后退', 'Back')} disabled={!tab.i} onClick={() => nav(-1)}><ChevronLeft size={18} /></IconBtn><IconBtn label={t('前进', 'Forward')} disabled={tab.i >= tab.stack.length - 1} onClick={() => nav(1)}><ChevronRight size={18} /></IconBtn><IconBtn label={t('起始页', 'Start page')} onClick={() => go(HOME)}><House size={15} /></IconBtn>
        <form className="addr" data-nodrag onSubmit={(e) => { e.preventDefault(); go(addr ?? shown) }}>{/^https:|^macverse/.test(url) ? <Lock size={11} /> : <Search size={12} />}<input ref={inp} type="text" aria-label={t('地址与搜索', 'Address and search')} value={shown} placeholder={t('搜索或输入网站名称', 'Search or enter website name')} spellCheck={false} autoComplete="off" onFocus={(e) => { setAddr(shown); const el = e.target; setTimeout(() => el.select()) }} onBlur={() => setTimeout(() => setAddr(null), 160)} onChange={(e) => setAddr(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setAddr(null); e.currentTarget.blur() } }} />{load[cur] && /^https?:/.test(url) ? <i className="spinner" /> : <button type="button" aria-label={t('重新载入', 'Reload')} onClick={reload}><RotateCw size={13} /></button>}
          {sugg.length > 0 && <div className="sugg glass">{sugg.map((s) => <button type="button" key={s.url} onMouseDown={(e) => { e.preventDefault(); go(s.url) }}><Clock size={12} /><b>{s.title}</b><em>{s.url}</em></button>)}</div>}</form>
        <IconBtn label={marked ? t('移除书签', 'Remove bookmark') : t('添加书签', 'Add bookmark')} on={marked} disabled={!canMark} onClick={mark}><Star size={15} fill={marked ? 'currentColor' : 'none'} /></IconBtn><IconBtn label={t('历史记录', 'History')} on={url === 'history:'} onClick={() => go('history:')}><Clock size={15} /></IconBtn>{/^https?:/.test(url) && <IconBtn label={t('在新标签页打开（真实浏览器）', 'Open in real browser')} onClick={() => ext(url)}><ExternalLink size={15} /></IconBtn>}{showNest && <IconBtn label={t('铺满整个屏幕', 'Fill the screen')} onClick={() => onImm(true)}><Maximize2 size={15} /></IconBtn>}<IconBtn label={t('新建标签页', 'New tab')} onClick={add}><Plus size={17} /></IconBtn></Bar>
      {tabs.length > 1 && <div className="stabs" role="tablist">{tabs.map((x) => <div key={x.id} role="tab" aria-selected={x.id === cur} className={x.id === cur ? 'on' : ''} onClick={() => setCur(x.id)} onAuxClick={(e) => e.button === 1 && close(x.id)}><button aria-label={t('关闭标签页', 'Close tab')} onClick={(e) => { e.stopPropagation(); close(x.id) }}><X size={11} /></button><span>{title(x.stack[x.i])}</span></div>)}</div>}
      <div className="sf-v">
        {tabs.map((x) => { const u = x.stack[x.i], on = x.id === cur; return /^https?:/.test(u) ? (
          <div key={x.id} className="sf-p" hidden={!on}>{!wifi ? <Offline t={t} open={() => S().open('settings', { tab: 'network' })} /> : BLOCK.test(new URL(u).hostname) ? <div className="sf-b"><ExternalLink size={40} strokeWidth={1.200} /><h2>{host(u)}</h2><p>{t('这个网站禁止被嵌入到其他页面，需要在真实浏览器的新标签页中打开。', 'This site doesn’t allow embedding. Open it in a new tab of your real browser.')}</p><button className="btn pri" onClick={() => ext(u)}>{t('在新标签页打开', 'Open in New Tab')}</button></div>
            : <><iframe key={(rel[x.id] ?? 0) + u} src={u} title={host(u)} sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox" referrerPolicy="strict-origin-when-cross-origin" allow="fullscreen" onLoad={() => setLoad((l) => ({ ...l, [x.id]: false }))} />{!OK.test(new URL(u).hostname) && hint && <div className="sf-h glass"><span>{t('如果页面空白，说明该网站不允许嵌入。', 'If the page is blank, the site doesn’t allow embedding.')}</span><button className="btn pri" onClick={() => ext(u)}>{t('在新标签页打开', 'Open in New Tab')}</button><IconBtn label={t('关闭提示', 'Dismiss')} onClick={() => setHint(false)}><X size={13} /></IconBtn></div>}</>}</div>
        ) : null })}
        {url === HOME && <Start {...{ marks, hist, go, setMarks, depth }} />}
        {url === 'history:' && <div className="sf-s scroll"><div className="row-h"><h2>{t('历史记录', 'History')}</h2><button className="btn" disabled={!hist.length} onClick={() => setHist([])}><Trash2 size={13} /> {t('清除', 'Clear')}</button></div>{hist.map((h, i) => <button className="hrow" key={i} onClick={() => go(h.url)}><time>{new Date(h.at).toLocaleString(undefined, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</time><b>{h.title}</b><em>{h.url}</em></button>)}{!hist.length && <p className="none">{t('没有历史记录', 'No history')}</p>}</div>}
        {url.startsWith('search:') && (wifi ? <Results key={url} q={url.slice(7)} go={go} ext={ext} /> : <Offline t={t} open={() => S().open('settings', { tab: 'network' })} />)}
        {url.startsWith('file://') && <Local key={url + (rel[cur] ?? 0)} path={decodeURI(url.slice(7))} />}
        {url === MV && depth >= MAX_DEPTH && <Limit />}
      </div>
      {nested && <div className={`sf-nest ${immersive ? 'imm' : ''}`} hidden={!showNest} style={tabs.length > 1 && !immersive ? { top: 80 } : undefined}><Suspense fallback={<div className="spin-wrap"><i className="spinner big" /></div>}><Machine depth={depth + 1} visible={showNest && !min && !mission && active && flat} onImmersive={onImm} /></Suspense></div>}
    </div>
  )
}
type T = (z: string, e: string) => string
const Offline = ({ t, open }: { t: T; open: () => void }) => <div className="sf-b"><h2>{t('没有接入互联网', 'You’re offline')}</h2><p>{t('虚拟电脑的 Wi-Fi 已关闭。', 'Wi-Fi is turned off on this virtual computer.')}</p><button className="btn pri" onClick={open}>{t('打开网络设置', 'Network Settings')}</button></div>
/** 收藏图标：统一的单色线条，不使用随机色块 */
const GLYPH: [RegExp, ReactNode][] = [[/openstreetmap/, <MapPin key="m" />], [/threejs/, <Box key="b" />], [/react\.dev/, <Atom key="a" />], [/vite/, <Zap key="z" />], [/github/, <GitBranch key="g" />], [/apple\.com/, <AppleMark key="p" size={25} />]]
const glyph = (m: Mark) => (m.url === MV ? <AppleMark size={27} /> : GLYPH.find(([r]) => r.test(host(m.url)))?.[1] ?? <span>{/wikipedia/.test(m.url) ? 'W' : m.title.slice(0, 1)}</span>)
function Start({ marks, hist, go, setMarks, depth }: { marks: Mark[]; hist: Hist[]; go: (u: string) => void; setMarks: (f: (l: Mark[]) => Mark[]) => void; depth: number }) {
  const t = useT(), seen = new Set<string>(), wall = useOS((s) => s.settings.wallpaper), nodes = useOS((s) => s.nodes)
  const [img, setImg] = useState('')
  useEffect(() => { let on = true; wallURL(wall).then((u) => on && setImg(u)).catch(() => {}); return () => { on = false } }, [wall])
  const pages = useMemo(() => Object.values(nodes).filter((n) => n.type === 'file' && /\.html?$/i.test(n.name) && !fs.inTrash(nodes, n.id)).sort((a, b) => b.mtime - a.mtime).slice(0, 3), [nodes])
  // 层层嵌套的屏幕：屏幕里还是同一块屏幕
  const nest = (k: number): ReactNode => <i className="scrn" style={{ backgroundImage: img ? `url(${img})` : undefined }}>{k > 1 && nest(k - 1)}</i>
  return (
    <div className="sf-s scroll"><button className="sf-hero" onClick={() => go(MV)}><div><h2>{t('电脑里，还有一台电脑。', 'A computer within a computer.')}</h2><p>{t(`你在第 ${depth} 层，再往里走一步`, `You’re on layer ${depth}. Go one deeper.`)}</p><em>macverse.local <ChevronRight size={14} /></em></div>{nest(4)}</button>
      <h3>{t('个人收藏', 'Favourites')}</h3><div className="sf-f">{marks.map((m) => <div key={m.url}><button onClick={() => go(m.url)}><i className={m.url === MV ? 'mv' : ''}>{glyph(m)}</i>{m.title}</button><button className="x" aria-label={t(`移除${m.title}`, `Remove ${m.title}`)} onClick={() => setMarks((l) => l.filter((x) => x.url !== m.url))}><X size={10} /></button></div>)}</div>
      {pages.length > 0 && <><h3>{t('这台电脑上的网页', 'Pages on This Computer')}</h3><div className="sf-pg">{pages.map((n) => <button key={n.id} onClick={() => go('file://' + fs.pathOf(nodes, n.id))}><Code2 size={18} strokeWidth={1.600} /><span><b>{nodes[n.parent!]?.name}</b><em>{n.name}</em></span></button>)}</div></>}
      {hist.length > 0 && <><h3>{t('最近浏览', 'Recent')}</h3>{hist.filter((h) => !seen.has(h.url) && seen.add(h.url)).slice(0, 6).map((h) => <button className="hrow" key={h.url} onClick={() => go(h.url)}><b>{h.title}</b><em>{h.url}</em></button>)}</>}</div>
  )
}
function Results({ q, go, ext }: { q: string; go: (u: string) => void; ext: (u: string) => void }) {
  const t = useT(), zh = useOS((s) => s.settings.lang === 'zh')
  const [r, set] = useState<{ title: string; text: string; url: string }[] | null>(null), [err, setErr] = useState(false)
  useEffect(() => {
    const a = new AbortController(), L = zh ? 'zh' : 'en'
    fetch(`https://${L}.wikipedia.org/w/api.php?action=query&list=search&format=json&origin=*&srlimit=12&srsearch=${encodeURIComponent(q)}`, { signal: a.signal }).then((x) => { if (!x.ok) throw 0; return x.json() }).then((j) => set((j.query?.search ?? []).map((s: any) => ({ title: s.title, text: new DOMParser().parseFromString(s.snippet, 'text/html').body.textContent ?? '', url: `https://${L}.wikipedia.org/wiki/${encodeURIComponent(s.title.replace(/ /g, '_'))}` })))).catch((e) => e.name !== 'AbortError' && setErr(true))
    return () => a.abort()
  }, [q])
  const E: [string, string][] = [['Google', 'https://www.google.com/search?q='], [t('必应', 'Bing'), 'https://www.bing.com/search?q='], [t('百度', 'Baidu'), 'https://www.baidu.com/s?wd='], ['DuckDuckGo', 'https://duckduckgo.com/?q=']]
  return (
    <div className="sf-s scroll"><h2>{q}</h2><div className="eng"><span>{t('在新标签页中搜索整个网络：', 'Search the whole web in a new tab:')}</span>{E.map(([n, u]) => <button key={n} className="btn" onClick={() => ext(u + encodeURIComponent(q))}>{n} <ExternalLink size={11} /></button>)}</div>
      <h3><BookOpen size={14} /> {t('维基百科结果', 'Wikipedia results')}</h3>{err ? <p className="none">{t('搜索服务暂时无法访问，可以使用上面的搜索引擎。', 'Search is unavailable right now. Try an engine above.')}</p> : !r ? <i className="spinner" /> : r.length ? r.map((x) => <button key={x.url} className="res" onClick={() => go(x.url)}><b>{x.title}</b><em>{decodeURI(x.url)}</em><p>{x.text}…</p></button>) : <p className="none">{t('没有找到相关条目', 'No articles found')}</p>}</div>
  )
}
function Local({ path }: { path: string }) {
  const t = useT(), { os } = useCtx(), [d, set] = useState<string | null>(null)
  const n = useOS((s) => fs.resolve(s.nodes, 'root', path))
  useEffect(() => { if (n?.type === 'file') bundle(os.getState().nodes, n.id, {}, false).then(set) }, [n])
  if (!n || n.type !== 'file') return <div className="sf-b"><h2>{t('找不到文件', 'File not found')}</h2><p>{path}</p></div>
  return <div className="sf-p">{d !== null && <iframe title={n.name} sandbox="allow-scripts allow-modals allow-popups allow-forms" srcDoc={d} />}</div>
}
function Limit() {
  const t = useT(), open = useLayers((s) => s.open)
  return <div className="sf-b lim"><Layers size={44} strokeWidth={1.200} /><h2>{t(`已到达第 ${MAX_DEPTH} 层`, `You’ve reached layer ${MAX_DEPTH}`)}</h2><p>{t('为了保护真实电脑的内存与显卡，MacVerse 在这里停止继续嵌套。使用菜单栏左上角的层级按钮可以返回上一层。', 'To protect your real computer’s memory and GPU, nesting stops here. Use the layer button in the menu bar to go back up.')}</p><ol>{Array.from({ length: MAX_DEPTH }, (_, i) => <li key={i} className={open.includes(i + 1) ? 'on' : ''}>{t(`第 ${i + 1} 层`, `Layer ${i + 1}`)}{i + 1 === MAX_DEPTH && t(' · 当前', ' · here')}</li>)}</ol></div>
}
