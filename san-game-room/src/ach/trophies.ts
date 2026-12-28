// 成就：只由真实发生的事件解锁——系统事件（开机、插盘…）或游戏内部上报的事件（进球、完成一圈…）。
import { profile, patchProfile, totalTime, type Profile } from '../core/db'
import { sfx } from '../core/audio'
import { GAMES } from '../games/catalog'

export type Tier = 'bronze' | 'silver' | 'gold' | 'platinum'
export const TIER_ZH: Record<Tier, string> = { bronze: '铜', silver: '银', gold: '金', platinum: '白金' }
export interface Trophy {
  id: string; zh: string; desc: string; tier: Tier; game?: string
  /** 事件触发：事件名 “游戏id:事件” 或 “sys:事件” */
  on?: string; if?: (d: any, p: Profile) => boolean
  /** 状态触发：档案变化后检查 */
  when?: (p: Profile) => boolean
  progress?: (p: Profile) => [number, number]
}
const played = (p: Profile) => GAMES.filter((g) => (p.stats[g.id]?.launches ?? 0) > 0).length
const ev = (p: Profile, g: string, e: string) => p.stats[g]?.events[e] ?? 0
const count = (g: string, e: string, n: number) => ({ when: (p: Profile) => ev(p, g, e) >= n, progress: (p: Profile): [number, number] => [ev(p, g, e), n] })
const T = (id: string, tier: Tier, zh: string, desc: string, o: Partial<Trophy>): Trophy => ({ id, tier, zh, desc, ...o })

export const TROPHIES: Trophy[] = [
  T('boot', 'bronze', '欢迎回家', '第一次开机', { on: 'sys:boot' }),
  T('disc', 'bronze', '咔嗒一声', '第一次把光盘送进光驱', { on: 'sys:disc' }),
  T('shot', 'bronze', '定格瞬间', '拍下第一张截图', { on: 'sys:shot' }),
  T('teardown', 'bronze', '好奇心', '把主机完全拆解一次', { on: 'sys:exploded' }),
  T('duo', 'bronze', '并肩而坐', '以双人模式开始一局游戏', { on: 'sys:duo' }),
  T('tour', 'silver', '四处为家', '走遍四个房间', { when: (p) => ['bangkok', 'white', 'cyber', 'wood'].every((e) => p.counters['env:' + e]), progress: (p) => [['bangkok', 'white', 'cyber', 'wood'].filter((e) => p.counters['env:' + e]).length, 4] }),
  T('try5', 'bronze', '尝鲜', '玩过 5 款不同的游戏', { when: (p) => played(p) >= 5, progress: (p) => [played(p), 5] }),
  T('tryall', 'gold', '收藏家', '玩过游戏库中的每一款游戏', { when: (p) => played(p) >= GAMES.length, progress: (p) => [played(p), GAMES.length] }),
  T('h1', 'bronze', '热身完毕', '累计游玩 1 小时', { when: (p) => totalTime(p) >= 3600, progress: (p) => [Math.floor(totalTime(p) / 60), 60] }),
  T('h10', 'gold', '十小时俱乐部', '累计游玩 10 小时', { when: (p) => totalTime(p) >= 36000, progress: (p) => [Math.floor(totalTime(p) / 60), 600] }),

  T('racing-1', 'bronze', '第一圈', '第一次完成赛车挑战：跑完整整一圈', { game: 'racing', on: 'racing:lap' }),
  T('racing-10', 'silver', '赛道常客', '累计跑完 10 圈', { game: 'racing', ...count('racing', 'lap', 10) }),
  T('pp-goal', 'bronze', '球进啦！', '第一次在像素球场进球', { game: 'pixel-pitch', on: 'pixel-pitch:goal', if: (d) => d.mine }),
  T('pp-win', 'silver', '终场哨响', '在像素球场赢下一场比赛', { game: 'pixel-pitch', on: 'pixel-pitch:over', if: (d) => d.win }),
  T('nr-win', 'silver', '最后站着的人', '第一次赢得格斗', { game: 'neon-rumble', on: 'neon-rumble:over', if: (d) => d.win || d.two }),
  T('nr-super', 'bronze', '霓虹爆发', '释放一次超必杀', { game: 'neon-rumble', on: 'neon-rumble:super' }),
  T('rc-1', 'bronze', '突破封锁线', '完成锈蚀加农的一场任务', { game: 'rusted-cannon', on: 'rusted-cannon:level', if: (d) => d.level > 1 }),
  T('rc-end', 'gold', '战争机器终结者', '打通锈蚀加农全部任务', { game: 'rusted-cannon', on: 'rusted-cannon:over', if: (d) => d.win }),
  T('av-trick', 'bronze', '腾空而起', '第一次完成滑雪特技', { game: 'avalanche', on: 'avalanche:trick' }),
  T('av-far', 'silver', '比雪更快', '单局滑行 1000 米', { game: 'avalanche', on: 'avalanche:over', if: (d) => d.meters >= 1000 }),
  T('golf-1', 'bronze', '落袋为安', '第一次高尔夫进洞', { game: 'minigolf', on: 'minigolf:hole' }),
  T('golf-ace', 'gold', '一杆进洞', '任意一洞一杆进洞', { game: 'minigolf', on: 'minigolf:hole', if: (d) => d.strokes === 1 }),
  T('golf-all', 'silver', '走完全场', '打完全部九个洞', { game: 'minigolf', on: 'minigolf:over' }),
  T('hop-1', 'bronze', '落地平稳', '通过像素双子的一个关卡', { game: 'hop-twins', on: 'hop-twins:level', if: (d) => d.level > 1 }),
  T('hop-end', 'silver', '双子通关', '通关像素双子', { game: 'hop-twins', on: 'hop-twins:over', if: (d) => d.win }),
  T('ag-1', 'bronze', '掠过深渊', '在反重力中取得 500 分', { game: 'antigravity', on: 'antigravity:over', if: (d) => d.score >= 500 }),
  T('pd-win', 'silver', '决斗胜者', '赢下一场球场决斗', { game: 'pitch-duel', on: 'pitch-duel:over', if: (d) => d.win }),
  T('q1-kill', 'bronze', '第一枪', '在量子回廊击败第一个敌人', { game: 'q1k3', on: 'q1k3:kill' }),
  T('q1-end', 'gold', '走出回廊', '通关量子回廊', { game: 'q1k3', on: 'q1k3:over', if: (d) => d.win }),
  T('2048', 'gold', '两千零四十八', '拼出 2048 方块', { game: '2048', on: '2048:tile2048' }),
  T('rr-5', 'silver', '弹幕舞者', '在半径突袭中到达第 5 级', { game: 'radius-raid', on: 'radius-raid:over', if: (d) => d.level >= 5 }),
  T('tw-10', 'bronze', '十层小楼', '盖到第 10 层', { game: 'tower', on: 'tower:floor', if: (d) => d.floors >= 10 }),
  T('tw-30', 'silver', '云端之上', '盖到第 30 层', { game: 'tower', on: 'tower:floor', if: (d) => d.floors >= 30 }),
  T('tr-300', 'silver', '远古跑者', '霸王龙单局跑到 300 分', { game: 'trex', on: 'trex:over', if: (d) => d.score >= 300 }),
  T('as-2', 'bronze', '看见出口', '走出迷途的第一座迷宫', { game: 'astray', on: 'astray:level', if: (d) => d.level >= 2 }),
  T('plat', 'platinum', 'SAN GAME ROOM', '解锁其余全部成就', { when: (p) => TROPHIES.every((t) => t.id === 'plat' || p.trophies[t.id]), progress: (p) => [TROPHIES.filter((t) => t.id !== 'plat' && p.trophies[t.id]).length, TROPHIES.length - 1] }),
]

const queue: Trophy[] = []
let showing = false
export const onTrophy: { show: ((t: Trophy | null) => void) | null } = { show: null }
function pump() {
  if (showing || !queue.length) return
  showing = true
  onTrophy.show?.(queue.shift()!); sfx('trophy')
  setTimeout(() => { onTrophy.show?.(null); setTimeout(() => { showing = false; pump() }, 400) }, 4200)
}
export function unlock(t: Trophy) {
  if (profile().trophies[t.id]) return
  patchProfile({ trophies: { ...profile().trophies, [t.id]: Date.now() } })
  queue.push(t); pump()
}
/** 每次事件与档案变化后调用 */
export function fire(name: string, data: any = {}) {
  const p = profile()
  for (const t of TROPHIES) if (t.on === name && !p.trophies[t.id] && (!t.if || t.if(data, p))) unlock(t)
  checkState()
}
export function checkState() { const p = profile(); for (const t of TROPHIES) if (t.when && !p.trophies[t.id] && t.when(p)) unlock(t) }
