import type { ReactNode } from 'react'
import type { Tier } from '../ach/trophies'
import { F } from './focus'
import { Icon } from '../ui/Icon'

const C: Record<Tier, [string, string]> = { bronze: ['#e8a272', '#8f4f28'], silver: ['#eef3fa', '#7f8b9c'], gold: ['#ffe28a', '#b5791a'], platinum: ['#bfe9ff', '#5a7bd6'] }
export function Cup({ t, s = 46 }: { t: Tier; s?: number }) {
  const [a, b] = C[t], id = 'cup' + t
  return <svg className="cup" width={s} height={s} viewBox="0 0 48 48"><defs><linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={a} /><stop offset="1" stopColor={b} /></linearGradient></defs><g fill={`url(#${id})`}><path d="M14 6h20v14c0 7-4 11-10 11s-10-4-10-11z" /><path d="M14 10H7c0 8 3 12 8 13l-1-4c-2-1-3-3-3.500-6H14zM34 10h7c0 8-3 12-8 13l1-4c2-1 3-3 3.500-6H34z" /><path d="M22 30h4v6h6v5H16v-5h6z" /></g>{t === 'platinum' && <path d="M24 11l2 4.200 4.600.6-3.400 3.200.9 4.500L24 21.300l-4.100 2.200.9-4.500-3.400-3.200 4.600-.6z" fill="#fff" />}</svg>
}
/* 设置行 */
interface RowP { id: string; label: string; hint?: string; auto?: boolean; disabled?: boolean; icon?: string }
export function Act({ children, onOk, ...r }: RowP & { onOk(): void; children?: ReactNode }) {
  return <F id={r.id} auto={r.auto} disabled={r.disabled} className="row" onOk={onOk}>{r.icon && <Icon n={r.icon} s={34} />}<span className="lb">{r.label}{r.hint && <small>{r.hint}</small>}</span><span className="vl">{children}</span></F>
}
export function Toggle({ v, set, ...r }: RowP & { v: boolean; set(v: boolean): void }) {
  return <F id={r.id} auto={r.auto} disabled={r.disabled} className="row" onOk={() => set(!v)}>{r.icon && <Icon n={r.icon} s={34} />}<span className="lb">{r.label}{r.hint && <small>{r.hint}</small>}</span><span className={'tg' + (v ? ' y' : '')}><i /></span></F>
}
export function Pick<T extends string | number>({ v, set, list, ...r }: RowP & { v: T; set(v: T): void; list: [T, string][] }) {
  const i = list.findIndex((x) => x[0] === v), step = (d: number) => set(list[(i + d + list.length) % list.length][0])
  return <F id={r.id} auto={r.auto} disabled={r.disabled} className="row" onOk={() => step(1)} onLeft={() => { step(-1); return true }} onRight={() => { step(1); return true }}>{r.icon && <Icon n={r.icon} s={34} />}<span className="lb">{r.label}{r.hint && <small>{r.hint}</small>}</span><span className="pk"><Icon n="left" s={26} /><b>{list[i]?.[1] ?? '—'}</b><Icon n="right" s={26} /></span></F>
}
export function Slide({ v, set, min = 0, max = 1, step = 0.05, fmt, ...r }: RowP & { v: number; set(v: number): void; min?: number; max?: number; step?: number; fmt?(v: number): string }) {
  const mv = (d: number) => { set(Math.min(max, Math.max(min, +(v + d * step).toFixed(3)))); return true }
  return <F id={r.id} auto={r.auto} disabled={r.disabled} className="row" onLeft={() => mv(-1)} onRight={() => mv(1)}>{r.icon && <Icon n={r.icon} s={34} />}<span className="lb">{r.label}{r.hint && <small>{r.hint}</small>}</span>
    <span className="sl" onClick={(e) => { const b = e.currentTarget.getBoundingClientRect(); set(+(min + Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)) * (max - min)).toFixed(3)) }}><i style={{ width: `${((v - min) / (max - min)) * 100}%` }} /></span><span className="vl num">{fmt ? fmt(v) : Math.round(v * 100) + '%'}</span></F>
}
