import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react'
import type { AppProps } from './registry'
import { useOS } from '../machine/context'
import { useData, useEsc, useMenus, useNow, useT, useWinKeys } from '../os/hooks'
import { uid } from '../core/util'
import { Bar, IconBtn } from './ui'

export interface Ev { id: string; title: string; date: string; time: string; note: string; color: string }
const COL = ['#ff453a', '#ff9f0a', '#30d158', '#0a84ff', '#bf5af2', '#8e8e93']
const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export function Calendar({ win, props }: AppProps) {
  const t = useT(), en = useOS((s) => s.settings.lang === 'en')
  const now = useNow(30000), today = key(now)
  const [evs, setEvs] = useData<Ev[]>('calendar', [])
  const [cur, setCur] = useState(() => { const d = props.date ? new Date(props.date + 'T00:00') : new Date(); return { y: d.getFullYear(), m: d.getMonth() } })
  const [sel, setSel] = useState(props.date ?? today)
  const [ed, setEd] = useState<(Ev & { fresh?: boolean }) | null>(null)
  useEsc(!!ed, () => setEd(null))
  const goto = (s: string) => { const d = new Date(s + 'T00:00'); setCur({ y: d.getFullYear(), m: d.getMonth() }); setSel(s) }
  useEffect(() => { if (props.date) goto(props.date) }, [props.nonce])
  const shift = (n: number) => { const d = new Date(cur.y, cur.m + n, 1); setCur({ y: d.getFullYear(), m: d.getMonth() }) }
  const cells = useMemo(() => { const f = new Date(cur.y, cur.m, 1), st = f.getDay(), n = Math.ceil((st + new Date(cur.y, cur.m + 1, 0).getDate()) / 7) * 7; return Array.from({ length: n }, (_, i) => new Date(cur.y, cur.m, 1 - st + i)) }, [cur])
  const by = useMemo(() => { const m: Record<string, Ev[]> = {}; for (const e of evs) (m[e.date] ??= []).push(e); Object.values(m).forEach((l) => l.sort((a, b) => a.time.localeCompare(b.time))); return m }, [evs])
  const add = (date = sel) => setEd({ id: uid(), title: '', date, time: '', note: '', color: COL[3], fresh: true })
  const save = () => { if (!ed) return; const { fresh, ...e } = ed; setEvs((l) => [...l.filter((x) => x.id !== e.id), { ...e, title: e.title.trim() || t('新日程', 'New Event') }]); goto(e.date); setEd(null); void fresh }
  const del = (id: string) => { setEvs((l) => l.filter((x) => x.id !== id)); setEd(null) }
  useWinKeys(win, (e) => { if (ed || (e.target as HTMLElement).closest('input,textarea')) return; const m: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }; if (m[e.key]) { e.preventDefault(); const d = new Date(sel + 'T00:00'); d.setDate(d.getDate() + m[e.key]); goto(key(d)) } if (e.key === 'Enter') add() })
  useMenus(win, [{ label: 'file', items: () => [{ label: t('新建日程', 'New Event'), on: () => add() }, { sep: true }] }, { label: t('显示', 'View'), items: () => [{ label: t('前往今天', 'Go to Today'), on: () => goto(today) }, { label: t('上个月', 'Previous Month'), on: () => shift(-1) }, { label: t('下个月', 'Next Month'), on: () => shift(1) }] }])
  const W = en ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] : ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
  const loc = en ? 'en-US' : 'zh-CN', sd = new Date(sel + 'T00:00')
  return (
    <>
      <Bar className="inset"><h2 className="cal-t">{new Date(cur.y, cur.m, 1).toLocaleDateString(loc, { year: 'numeric', month: 'long' })}</h2><i className="grow" /><IconBtn label={t('上个月', 'Previous month')} onClick={() => shift(-1)}><ChevronLeft size={17} /></IconBtn><button className="btn" onClick={() => goto(today)}>{t('今天', 'Today')}</button><IconBtn label={t('下个月', 'Next month')} onClick={() => shift(1)}><ChevronRight size={17} /></IconBtn><button className="btn pri" onClick={() => add()}><Plus size={14} /> {t('日程', 'Event')}</button></Bar>
      <div className="cal"><div className="cal-g" onWheel={(e) => { if (Math.abs(e.deltaY) > 60) shift(e.deltaY > 0 ? 1 : -1) }}>
        <div className="cal-w">{W.map((w) => <span key={w}>{w}</span>)}</div>
        <div className="cal-m" style={{ gridTemplateRows: `repeat(${cells.length / 7},1fr)` }}>{cells.map((d) => { const k = key(d), l = by[k] ?? []; return <div key={k} data-date={k} className={`${d.getMonth() !== cur.m ? 'out' : ''} ${k === sel ? 'sel' : ''} ${k === today ? 'today' : ''} ${d.getDay() % 6 === 0 ? 'we' : ''}`} onClick={() => setSel(k)} onDoubleClick={() => add(k)}><i>{d.getDate()}</i>{l.slice(0, 3).map((e) => <button key={e.id} style={{ ['--c' as any]: e.color }} onClick={(x) => { x.stopPropagation(); setSel(k); setEd(e) }}>{e.time && <em>{e.time}</em>}{e.title}</button>)}{l.length > 3 && <small>{t(`还有 ${l.length - 3} 项`, `${l.length - 3} more`)}</small>}</div> })}</div></div>
        <aside className="cal-s scroll"><h3>{sd.toLocaleDateString(loc, { month: 'long', day: 'numeric' })}</h3><p>{sd.toLocaleDateString(loc, { weekday: 'long' })}</p>{(by[sel] ?? []).map((e) => <button key={e.id} style={{ ['--c' as any]: e.color }} onClick={() => setEd(e)}><b>{e.title}</b><span>{e.time || t('全天', 'All day')}</span>{e.note && <em>{e.note}</em>}</button>)}{!by[sel]?.length && <p className="none">{t('没有日程', 'No events')}</p>}<button className="btn" onClick={() => add()}>{t('添加日程', 'Add event')}</button></aside></div>
      {ed && <div className="sheet-bg" onPointerDown={(e) => e.target === e.currentTarget && setEd(null)}><form className="sheet glass" onSubmit={(e) => { e.preventDefault(); save() }}><h3>{ed.fresh ? t('新建日程', 'New Event') : t('编辑日程', 'Edit Event')}</h3><label><span>{t('标题', 'Title')}</span><input type="text" autoFocus value={ed.title} placeholder={t('新日程', 'New Event')} onChange={(e) => setEd({ ...ed, title: e.target.value })} /></label><label><span>{t('日期', 'Date')}</span><input type="date" required value={ed.date} onChange={(e) => setEd({ ...ed, date: e.target.value })} /></label><label><span>{t('时间', 'Time')}</span><input type="time" value={ed.time} onChange={(e) => setEd({ ...ed, time: e.target.value })} /></label><label><span>{t('备注', 'Notes')}</span><textarea rows={3} value={ed.note} onChange={(e) => setEd({ ...ed, note: e.target.value })} /></label><div className="dots">{COL.map((c) => <button type="button" key={c} aria-label={c} aria-pressed={ed.color === c} style={{ background: c }} className={ed.color === c ? 'on' : ''} onClick={() => setEd({ ...ed, color: c })} />)}</div><div className="sheet-b">{!ed.fresh && <button type="button" className="btn danger" onClick={() => del(ed.id)}><Trash2 size={13} /> {t('删除', 'Delete')}</button>}<button type="button" className="btn" onClick={() => setEd(null)}>{t('取消', 'Cancel')}</button><button className="btn pri">{t('存储', 'Save')}</button></div></form></div>}
    </>
  )
}
