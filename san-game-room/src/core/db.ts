// 本机档案：IndexedDB 保存游戏存档、统计、成就、截图；内存中有同步镜像，写入去抖。不联网、不依赖任何账号。
import { openDB, type IDBPDatabase } from 'idb'
import { create } from 'zustand'
import { dayKey } from './util'

export interface GameStat { time: number; launches: number; last: number; best: number | null; levels: number; events: Record<string, number> }
export interface Score { game: string; value: number; at: number; players: number }
export interface Profile {
  version: 1; name: string; avatar: number; created: number
  stats: Record<string, GameStat>
  trophies: Record<string, number>
  favs: string[]; recent: string[]
  scores: Score[]
  days: Record<string, number>
  counters: Record<string, number>
  /** 每款游戏自己的 localStorage 快照 */
  saves: Record<string, Record<string, string>>
}
export const emptyStat = (): GameStat => ({ time: 0, launches: 0, last: 0, best: null, levels: 0, events: {} })
export const emptyProfile = (): Profile => ({ version: 1, name: 'San', avatar: 0, created: Date.now(), stats: {}, trophies: {}, favs: [], recent: [], scores: [], days: {}, counters: {}, saves: {} })
export interface Shot { id: string; at: number; from: string; w: number; h: number; blob: Blob }

export const useProfile = create<Profile & { ready: boolean }>(() => ({ ...emptyProfile(), ready: false }))
export const profile = useProfile.getState
export const stat = (id: string) => profile().stats[id] ?? emptyStat()

let db: IDBPDatabase | null = null
let dirty = false, timer = 0
export async function openProfile() {
  try {
    db = await openDB('san-game-room', 1, { upgrade(d) { d.createObjectStore('kv'); d.createObjectStore('shots', { keyPath: 'id' }).createIndex('at', 'at') } })
    const p = await db.get('kv', 'profile')
    if (p) useProfile.setState({ ...emptyProfile(), ...p })
  } catch (e) { console.warn('IndexedDB 不可用，本次进度只保存在内存中', e) }
  useProfile.setState({ ready: true })
  addEventListener('pagehide', () => void flush())
  document.addEventListener('visibilitychange', () => document.hidden && void flush())
}
const plain = (): Profile => { const { ready: _r, ...p } = profile(); return p }
export async function flush() {
  clearTimeout(timer); timer = 0
  if (!dirty || !db) return
  dirty = false
  await db.put('kv', plain(), 'profile').catch((e) => { dirty = true; console.warn('保存失败', e) })
}
export function patchProfile(p: Partial<Profile>) {
  useProfile.setState(p)
  dirty = true
  if (!timer) timer = setTimeout(() => void flush(), 600) as unknown as number
}
export const patchStat = (id: string, f: (s: GameStat) => Partial<GameStat>) => { const s = stat(id); patchProfile({ stats: { ...profile().stats, [id]: { ...s, ...f(s) } } }) }
export const bump = (k: string, n = 1) => { const c = profile().counters; patchProfile({ counters: { ...c, [k]: (c[k] ?? 0) + n } }) }
export const totalTime = (p: Pick<Profile, 'stats'> = profile()) => Object.values(p.stats).reduce((a, s) => a + s.time, 0)

export function addPlay(id: string, sec: number) {
  patchStat(id, (s) => ({ time: s.time + sec, last: Date.now() }))
  const k = dayKey(), d = profile().days
  patchProfile({ days: { ...d, [k]: (d[k] ?? 0) + sec } })
}
export function addLaunch(id: string) {
  patchStat(id, (s) => ({ launches: s.launches + 1, last: Date.now() }))
  patchProfile({ recent: [id, ...profile().recent.filter((x) => x !== id)].slice(0, 12) })
}
export function addScore(id: string, value: number, lower: boolean, players: number) {
  if (!Number.isFinite(value) || (value <= 0 && !lower)) return false
  const s = stat(id), better = s.best == null || (lower ? value < s.best : value > s.best)
  if (better) patchStat(id, () => ({ best: value }))
  const mine = [...profile().scores.filter((x) => x.game === id), { game: id, value, at: Date.now(), players }].sort((a, b) => (lower ? a.value - b.value : b.value - a.value)).slice(0, 10)
  patchProfile({ scores: [...profile().scores.filter((x) => x.game !== id), ...mine] })
  return better
}
export const toggleFav = (id: string) => { const f = profile().favs; patchProfile({ favs: f.includes(id) ? f.filter((x) => x !== id) : [id, ...f] }) }

/* ---------- 截图 ---------- */
export const useShots = create<{ list: Shot[] }>(() => ({ list: [] }))
export async function loadShots() { if (db) useShots.setState({ list: ((await db.getAllFromIndex('shots', 'at')) as Shot[]).reverse() }) }
export async function addShot(s: Shot) { useShots.setState({ list: [s, ...useShots.getState().list] }); await db?.put('shots', s) }
export async function delShot(id: string) { useShots.setState({ list: useShots.getState().list.filter((x) => x.id !== id) }); await db?.delete('shots', id) }

/* ---------- 备份 ---------- */
const b64 = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = no; r.readAsDataURL(b) })
export async function exportBackup(withShots: boolean) {
  const shots = withShots ? await Promise.all(useShots.getState().list.map(async (s) => ({ ...s, blob: await b64(s.blob) }))) : []
  return new Blob([JSON.stringify({ app: 'san-game-room', version: 1, at: new Date().toISOString(), profile: plain(), prefs: JSON.parse(localStorage.getItem('sgr:prefs') || '{}'), shots })], { type: 'application/json' })
}
/** 校验并规整外来数据：只取认识的字段，类型不对的丢弃 */
export function sanitize(x: any): Profile {
  if (!x || typeof x !== 'object') throw new Error('备份文件内容不正确')
  const e = emptyProfile(), num = (v: any, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d)
  const rec = <T,>(o: any, f: (v: any) => T | undefined): Record<string, T> => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).map(([k, v]) => [String(k).slice(0, 80), f(v)]).filter(([, v]) => v !== undefined)) as any
  const ids = (a: any) => (Array.isArray(a) ? a.filter((v) => typeof v === 'string').slice(0, 200) : [])
  return {
    ...e, name: typeof x.name === 'string' ? x.name.slice(0, 16) || 'San' : 'San', avatar: num(x.avatar), created: num(x.created, e.created),
    stats: rec(x.stats, (s) => (s && typeof s === 'object' ? { time: Math.max(0, num(s.time)), launches: num(s.launches), last: num(s.last), best: typeof s.best === 'number' ? s.best : null, levels: num(s.levels), events: rec(s.events, (v) => num(v)) } : undefined)),
    trophies: rec(x.trophies, (v) => (typeof v === 'number' ? v : undefined)), favs: ids(x.favs), recent: ids(x.recent),
    scores: (Array.isArray(x.scores) ? x.scores : []).filter((s: any) => s && typeof s.game === 'string' && Number.isFinite(s.value)).map((s: any) => ({ game: s.game, value: s.value, at: num(s.at), players: num(s.players, 1) })).slice(0, 400),
    days: rec(x.days, (v) => num(v)), counters: rec(x.counters, (v) => num(v)),
    saves: rec(x.saves, (s) => rec(s, (v) => (typeof v === 'string' ? v : undefined))),
  }
}
export async function importBackup(text: string) {
  let j: any
  try { j = JSON.parse(text) } catch { throw new Error('不是有效的 JSON 备份文件') }
  if (j?.app !== 'san-game-room') throw new Error('这不是 SAN GAME ROOM 的备份文件')
  patchProfile(sanitize(j.profile))
  let n = 0
  for (const s of Array.isArray(j.shots) ? j.shots : []) {
    if (typeof s?.blob !== 'string' || !s.blob.startsWith('data:image/')) continue
    const blob = await (await fetch(s.blob)).blob()
    await addShot({ id: String(s.id), at: +s.at || Date.now(), from: String(s.from || ''), w: +s.w || 0, h: +s.h || 0, blob }); n++
  }
  await flush()
  if (n) await loadShots()
  return n
}
export const saveBytes = (id: string) => Object.entries(profile().saves[id] ?? {}).reduce((a, [k, v]) => a + (k.length + v.length) * 2, 0)
export const deleteSave = (id: string) => { const { [id]: _x, ...rest } = profile().saves; patchProfile({ saves: rest }) }
