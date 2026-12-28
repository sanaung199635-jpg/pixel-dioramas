/** SAN GAME ROOM：Mini Golf Mania 的独立外壳（替代原 Svelte/Firebase 界面）。
 *  计分、关卡推进、手柄瞄准击球、双人轮流都在这里；引擎与球场为上游原样代码。 */
import * as THREE from 'three'
import { GameEngine } from './lib/engine/GameEngine'
import { carnivalParkCourse } from './lib/courses/carnivalParkCourse'
import { MAX_IMPULSE_FORCE, computeCurvedPower } from './lib/engine/player/SlingshotInput'

const Room = (window as any).Room
const $ = (id: string) => document.getElementById(id)!
const holes = carnivalParkCourse.holes
const players: number = Math.max(1, Math.min(2, Room.opts.players || 1))
const MAX_STROKES = 12
const NAMES = ['玩家 1', '玩家 2']

type Mode = 'loading' | 'title' | 'play' | 'sunk' | 'card' | 'final'
let mode: Mode = 'loading'
let hole = Math.min(holes.length - 1, Math.max(0, +(localStorage.getItem('golf.next') || 0)))
let turn = 0
let cards: (number | null)[][] = [0, 1].map(() => holes.map(() => null))
let power = 0, charging = false, chargeT = 0, wait = 0, lockA = false
const engine = new GameEngine($('c') as HTMLCanvasElement)
;(window as any).__golf = { engine, get mode() { return mode }, get hole() { return hole }, get cards() { return cards }, get turn() { return turn } }

const show = (id: string, on: boolean) => $(id).classList.toggle('on', on)
const total = (p: number) => cards[p].reduce<number>((a, b) => a + (b ?? 0), 0)
const toPar = (p: number) => cards[p].reduce<number>((a, b, i) => a + (b == null ? 0 : b - holes[i].par), 0)
const sign = (n: number) => (n === 0 ? '平' : n > 0 ? '+' + n : String(n))

function hud() {
  const h = holes[hole]
  $('hole').textContent = `第 ${hole + 1} 洞`
  $('par').textContent = `标准杆 ${h.par}`
  $('strokes').textContent = String(engine.ballController?.strokes ?? 0)
  $('who').textContent = players > 1 ? NAMES[turn] : ''
  $('who').className = 'p' + turn
  $('total').textContent = `总成绩 ${sign(toPar(turn))}`
}
function toast(t: string, ms = 1800) { const e = $('toast'); e.textContent = t; e.classList.remove('go'); void e.offsetWidth; e.style.animationDuration = ms + 'ms'; e.classList.add('go') }

function load(i: number, fly = true) {
  hole = i
  const h = holes[i]
  engine.courseManager.loadHole(h)
  tee(fly)
  mode = 'play'
  Room.status('playing')
  show('title', false); show('card', false); show('hud', true)
  toast(`第 ${i + 1} 洞 · ${h.name}`, 2600)
}
function tee(fly: boolean) {
  const c = engine.courseManager
  engine.ballController.strokes = 0
  engine.ballController.createPhysicsBody(c.spawnPosition)
  if (fly && c.goalPosition) engine.cameraController.playIntroFlyover(c.spawnPosition, c.goalPosition, 2.0, c.spawnHeading)
  else { engine.cameraController.setHeading(c.spawnHeading); engine.cameraController.setTarget(c.spawnPosition); engine.cameraController.snapToTarget() }
  charging = false; power = 0
  hud()
}

function finishHole(strokes: number, sunk: boolean) {
  const par = holes[hole].par
  cards[turn][hole] = strokes
  const d = strokes - par
  const word = !sunk ? '已达杆数上限' : strokes === 1 ? '一杆进洞！' : d <= -2 ? '老鹰！' : d === -1 ? '小鸟！' : d === 0 ? '平标准杆' : d === 1 ? '柏忌' : `+${d}`
  toast(word, 2600)
  if (sunk) Room.event('hole', { hole: hole + 1, strokes, par })
  mode = 'sunk'; wait = 2.4
  hud()
}
function next() {
  if (turn + 1 < players) { turn++; tee(false); mode = 'play'; toast(`${NAMES[turn]} 开球`); return }
  turn = 0
  card(hole + 1 >= holes.length)
}
function card(final: boolean) {
  mode = final ? 'final' : 'card'
  lockA = true
  const head = `<tr><th></th>${holes.map((_, i) => `<th>${i + 1}</th>`).join('')}<th>合计</th></tr>`
  const par = `<tr class="par"><td>标准杆</td>${holes.map((h) => `<td>${h.par}</td>`).join('')}<td>${holes.reduce((a, h) => a + h.par, 0)}</td></tr>`
  const rows = Array.from({ length: players }, (_, p) => `<tr class="p${p}"><td>${players > 1 ? NAMES[p] : 'San'}</td>${cards[p].map((v, i) => `<td class="${v == null ? '' : v < holes[i].par ? 'good' : v > holes[i].par ? 'bad' : ''}">${v ?? '·'}</td>`).join('')}<td>${total(p)}（${sign(toPar(p))}）</td></tr>`).join('')
  $('table').innerHTML = head + par + rows
  $('cardt').textContent = final ? '全场结束' : '计分卡'
  $('cardh').innerHTML = final ? '<b>✕</b> 重新打一场' : '<b>✕</b> 下一洞　<b>△</b> 重打本洞'
  show('card', true); show('hud', false)
  localStorage.setItem('golf.next', String(final ? 0 : hole + 1))
  Room.status(final ? 'over' : 'card')
  if (final) {
    const played = cards[0].every((v) => v != null)
    const best = +(localStorage.getItem('golf.best') || 0)
    if (played && (!best || total(0) < best)) localStorage.setItem('golf.best', String(total(0)))
    Room.event('over', { score: played ? total(0) : null, lower: true, win: players === 1 ? toPar(0) <= 0 : total(0) < total(1) })
  }
}
function restart() { cards = [0, 1].map(() => holes.map(() => null)); turn = 0; load(0) }
;(window as any).__golf.restart = restart
;(window as any).__golf.load = load

const dir = new THREE.Vector3()
const yaw = () => (engine.cameraController as any).yawAngle as number
let used = 0
engine.on('strokeTaken', () => { hud(); wait = 0 })
engine.on('cupSink', (e) => { if (mode === 'play') finishHole(e.totalStrokes, true) })
engine.on('outOfBounds', (e) => { toast(e.reason === 'water' ? '落水！回到上一位置，罚一杆' : '出界！回到上一位置，罚一杆'); setTimeout(hud, 30) })

Room.define({
  dom: true,
  map: {},
  state: () => (mode === 'play' || mode === 'sunk' ? 'playing' : mode === 'loading' ? 'loading' : mode === 'final' ? 'over' : 'menu'),
  update(pads: any[], dt: number) {
    if (mode === 'loading') return
    const p = players > 1 && pads[1].on ? pads[turn] : pads[0]
    const A = p.b[0] > 0.5 || p.b[7] > 0.5
    if (!A) lockA = false
    const press = (i: number) => p.b[i] > 0.5 && p.prev[i] <= 0.5
    if (mode === 'title') { if (press(0) || press(9)) { lockA = true; load(hole) } return }
    if (mode === 'card') { if (press(0) && !lockA) { lockA = true; load(hole + 1) } else if (press(3)) { cards.forEach((c) => (c[hole] = null)); load(hole, false) } return }
    if (mode === 'final') { if (press(0) && !lockA) { lockA = true; restart() } return }
    const cam = engine.cameraController, ball = engine.ballController
    const ax = Math.abs(p.a[0]) > 0.1 ? p.a[0] : p.b[15] - p.b[14]
    const slow = p.b[4] > 0.5 ? 0.25 : 1
    if (ax) cam.handleOrbitDrag(-ax * Math.abs(ax) * 260 * dt * slow, 0)
    if (Math.hypot(p.a[2], p.a[3]) > 0.12) cam.handleOrbitDrag(p.a[2] * 420 * dt, p.a[3] * 260 * dt)
    const z = p.b[13] - p.b[12] - (Math.abs(p.a[1]) > 0.5 ? 0 : 0)
    if (z) cam.handleZoomScroll(z * 700 * dt)
    if (press(3)) cam.toggleOverview()
    if (mode === 'sunk') { wait -= dt; if (wait <= 0) next(); return }
    if ((cam as any).mode === 'flyover' && (press(0) || press(1))) { cam.skipFlyover(); lockA = true }
    const dragging = engine.slingshotInput.isDraggingActive()
    if (ball.state === 'aiming' && !dragging) {
      if (ball.strokes >= MAX_STROKES) { finishHole(MAX_STROKES, false); return }
      dir.set(-Math.sin(yaw()), 0, -Math.cos(yaw())).normalize()
      if (A && !lockA && !charging) { charging = true; chargeT = 0 }
      if (charging && press(1)) { charging = false; power = 0; lockA = true }
      if (charging) {
        // 蓄力条往返：0 → 1 → 0，松开击球
        const was = Math.floor(power * 4)
        chargeT += dt / 1.25
        const k = chargeT % 2
        power = k < 1 ? k : 2 - k
        if (Math.floor(power * 4) !== was) engine.audio.playAimTick(Math.floor(power * 4))
        if (!A) {
          charging = false
          if (power > 0.03) {
            const imp = dir.clone().multiplyScalar(computeCurvedPower(power) * MAX_IMPULSE_FORCE)
            ball.shoot(imp)
            engine.slingshotInput.onStrokeTaken?.(power, imp)
            Room.rumble(power * 0.7, power, 90)
            used++
          }
          power = 0
        }
      }
      if (ball.state === 'aiming') engine.slingshotInput.arrow.update(ball.getPosition(), dir, Math.max(0.12, computeCurvedPower(power)), performance.now() / 1000, 0)
    } else if (!dragging) { engine.slingshotInput.arrow.hide(); charging = false; power = 0 }
    $('bar').style.transform = `scaleX(${power})`
    show('pow', charging)
    if ($('strokes').textContent !== String(ball.strokes)) hud()
  },
})

;(async () => {
  await engine.init()
  engine.renderPipeline.resize()
  engine.courseManager.loadHole(holes[hole])
  tee(false)
  engine.start()
  mode = 'title'
  $('resume').textContent = hole ? `继续：第 ${hole + 1} 洞` : `${holes.length} 洞 · 嘉年华公园`
  $('best').textContent = localStorage.getItem('golf.best') ? `最佳总杆 ${localStorage.getItem('golf.best')}` : ''
  $('mode').textContent = players > 1 ? '双人轮流' : '单人'
  show('title', true)
})()
