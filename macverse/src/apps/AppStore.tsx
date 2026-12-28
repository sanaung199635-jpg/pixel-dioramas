import { useEffect, useRef, useState } from 'react'
import { Briefcase, ChevronLeft, Gamepad2, HeartPulse, Music, Sparkles, SquareCheckBig, Star, Download } from 'lucide-react'
import { APPS, appOf, type AppDef, type AppId, type AppProps } from './registry'
import { useCtx, useOS } from '../machine/context'
import { useT } from '../os/hooks'
import { AppIcon } from './icons'
import { Bar, Empty, IconBtn, SearchBox, Side, SideItem } from './ui'

const EXT = APPS.filter((a) => a.ext)
const CATS: [string, string, string, any][] = [['today', '精选', 'Discover', Sparkles], ['productivity', '效率', 'Productivity', Briefcase], ['games', '游戏', 'Games', Gamepad2], ['lifestyle', '生活', 'Lifestyle', HeartPulse], ['music', '音乐', 'Music', Music], ['mine', '已安装', 'Installed', SquareCheckBig]]
/** 安装进度放在组件外，切换页面或关闭商店都不会中断 */
const jobs = new Map<string, number>(), subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())

export function AppStore({ props }: AppProps) {
  const { os, depth } = useCtx(), t = useT(), S = () => os.getState()
  const inst = useOS((s) => s.installed)
  const [cat, setCat] = useState('today'), [q, setQ] = useState(''), [det, setDet] = useState<AppId | null>(props.focusApp ?? null), [, re] = useState(0)
  useEffect(() => { const f = () => re((x) => x + 1); subs.add(f); return () => { subs.delete(f) } }, [])
  useEffect(() => { if (props.focusApp) { setDet(props.focusApp); setQ('') } }, [props.nonce])
  const key = (id: string) => `${depth}:${id}`
  const install = (a: AppDef) => {
    const k = key(a.id); if (jobs.has(k)) return
    jobs.set(k, 0); emit()
    const T = 900 + a.info!.size * 260, t0 = Date.now()
    const i = setInterval(() => { const p = Math.min(1, (Date.now() - t0) / T); if (p < 1) { jobs.set(k, 1 - (1 - p) ** 1.6); emit(); return } clearInterval(i); jobs.delete(k); os.setState((s) => ({ installed: [...new Set([...s.installed, a.id])], dock: s.dock.includes(a.id) ? s.dock : [...s.dock, a.id] })); S().notify('appstore', t('安装完成', 'Installed'), t(`“${a.zh}”已可以使用。`, `${a.en} is ready to use.`)); emit() }, 60)
  }
  const remove = async (a: AppDef) => { if (await S().ask({ title: t(`要卸载“${a.zh}”吗？`, `Uninstall “${a.en}”?`), body: t('软件会从启动台与程序坞移除，它的数据会保留。', 'The app leaves Launchpad and the Dock. Its data is kept.'), ok: t('卸载', 'Uninstall'), danger: true, icon: a.id })) { S().quit(a.id); os.setState((s) => ({ installed: s.installed.filter((x) => x !== a.id), dock: s.dock.filter((x) => x !== a.id) })) } }
  const Btn = ({ a }: { a: AppDef }) => { const p = jobs.get(key(a.id)); if (p != null) return <span className="as-p" role="progressbar" aria-valuenow={Math.round(p * 100)}><svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="13" /><circle cx="16" cy="16" r="13" strokeDasharray={81.7} strokeDashoffset={81.7 * (1 - p)} transform="rotate(-90 16 16)" /></svg></span>; const on = !a.ext || inst.includes(a.id); return <button className={`as-b ${on ? 'on' : ''}`} onClick={(e) => { e.stopPropagation(); on ? S().open(a.id) : install(a) }}>{on ? t('打开', 'Open') : t('获取', 'Get')}</button> }
  const Row = ({ a }: { a: AppDef }) => <div className="as-i" data-app-row={a.id} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && a.info && setDet(a.id)} onClick={() => a.info && setDet(a.id)}><AppIcon id={a.id} size={56} /><div><b>{t(a.zh, a.en)}</b><p>{a.info ? t(a.info.zh, a.info.en) : t('系统内置软件', 'Built-in app')}</p></div><Btn a={a} /></div>
  const k = q.trim().toLowerCase(), hit = k ? APPS.filter((a) => [a.id, a.zh, a.en, a.info?.zh, a.info?.en].some((x) => x?.toLowerCase().includes(k))) : []
  const list = cat === 'mine' ? APPS.filter((a) => !a.ext || inst.includes(a.id)) : EXT.filter((a) => a.cat === cat)
  const d = det ? appOf(det) : null, hero = EXT.find((a) => a.id === 'weather')!
  const title = CATS.find((c) => c[0] === cat)!
  return (
    <div className="split">
      <Side>{CATS.map(([c, z, e, I]) => <SideItem key={c} on={cat === c && !k && !det} icon={<I size={15} />} onClick={() => { setCat(c); setDet(null); setQ('') }}>{t(z, e)}</SideItem>)}</Side>
      <div className="main"><Bar>{d && <IconBtn label={t('返回', 'Back')} onClick={() => setDet(null)}><ChevronLeft size={18} /></IconBtn>}<b className="bar-t">{d ? t(d.zh, d.en) : k ? t('搜索结果', 'Results') : t(title[1], title[2])}</b><i className="grow" /><SearchBox v={q} on={(v) => { setQ(v); setDet(null) }} ph={t('搜索软件', 'Search apps')} /></Bar>
        <div className="scroll as">{d?.info ? <article className="as-d"><header><AppIcon id={d.id} size={116} /><div><h1>{t(d.zh, d.en)}</h1><p>{t(d.info.zh, d.info.en)}</p><div className="row"><Btn a={d} />{d.ext && inst.includes(d.id) && <button className="btn" onClick={() => remove(d)}>{t('卸载', 'Uninstall')}</button>}</div></div></header>
          <dl><div><dt>{t('演示评分', 'Sample rating')}</dt><dd><Star size={14} fill="currentColor" /> {d.info.rate}</dd></div><div><dt>{t('大小', 'Size')}</dt><dd>{d.info.size} MB</dd></div><div><dt>{t('开发者', 'Developer')}</dt><dd>{d.info.by}</dd></div><div><dt>{t('类别', 'Category')}</dt><dd>{(() => { const c = CATS.find((x) => x[0] === d.cat); return c ? t(c[1], c[2]) : d.cat })()}</dd></div></dl>
          <h3>{t('功能', 'Features')}</h3><ul>{d.info.feats.map(([z, e]) => <li key={e}>{t(z, e)}</li>)}</ul><p className="fine">{t('软件随 MacVerse 一起提供。安装只会在虚拟系统中启用它，不会在你的真实电脑上安装任何内容。', 'Apps ship with MacVerse. Installing only enables them here; nothing is installed on your real computer.')}</p></article>
          : k ? hit.length ? <div className="as-g">{hit.map((a) => <Row key={a.id} a={a} />)}</div> : <Empty title={t('没有找到软件', 'No apps found')} />
            : cat === 'today' ? <><button className="as-h" onClick={() => setDet('weather')}><div><small>{t('今日推荐', 'Today’s pick')}</small><h1>{t('抬头之前，先看一眼曼谷的天气', 'Bangkok’s sky, at a glance')}</h1><p>{t(hero.info!.zh, hero.info!.en)}</p></div><AppIcon id="weather" size={150} /></button><h3>{t('全部扩展软件', 'All extensions')}</h3><div className="as-g">{EXT.map((a) => <Row key={a.id} a={a} />)}</div></>
              : list.length ? <div className="as-g">{list.map((a) => <Row key={a.id} a={a} />)}</div> : <Empty icon={<Download size={36} />} title={t('这里还没有软件', 'Nothing here')} />}</div></div>
    </div>
  )
}
