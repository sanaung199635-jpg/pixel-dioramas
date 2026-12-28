import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { GAMES } from '../src/games/catalog'
import { TROPHIES } from '../src/ach/trophies'
import { BTN, KB1, KB2, deadzone, fromGamepad, fromKeys, mergePads, padKind } from '../src/input/mapping'
import { emptyProfile, sanitize } from '../src/core/db'
import { LIBS } from '../src/system/credits'

const pub = join(import.meta.dirname, '../public'), g = (id: string, f = '') => join(pub, 'games', id, f)
const pad = (id: string, o: Partial<Gamepad> = {}) => ({ id, mapping: 'standard' as GamepadMappingType, axes: [0, 0, 0, 0], buttons: Array.from({ length: 18 }, () => ({ pressed: false, touched: false, value: 0 })), ...o }) as any

describe('游戏库', () => {
  it('包含必选 8 款、备用 1 款与自选 6 款，且 id 不重复', () => {
    const ids = GAMES.map((x) => x.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ['racing', 'pixel-pitch', 'neon-rumble', 'rusted-cannon', 'avalanche', 'minigolf', 'hop-twins', 'antigravity', 'pitch-duel']) expect(ids).toContain(id)
    expect(GAMES.filter((x) => x.picked).length).toBe(6)
  })
  it.each(GAMES.map((x) => x.id))('%s：本地文件、输入适配器与许可证齐全', (id) => {
    expect(existsSync(g(id, 'index.html'))).toBe(true)
    const src = readFileSync(g(id, 'adapter.js'), 'utf8') + (existsSync(g(id, 'game.js')) ? readFileSync(g(id, 'game.js'), 'utf8') : '') // 高尔夫的适配器编译在 game.js 中
    expect(src).toMatch(/\.define\(/)
    expect(readFileSync(g(id, 'LICENSE'), 'utf8').length).toBeGreaterThan(200)
  })
  it('页面不从外部地址加载脚本、样式或字体', () => {
    for (const { id } of GAMES) {
      const h = readFileSync(g(id, 'index.html'), 'utf8')
      expect(h.match(/<(script|link|img|iframe|audio)[^>]+(src|href)=["']?https?:/gi) ?? [], id).toEqual([])
      expect(h.match(/(googletagmanager|google-analytics|firebase|gtag\()/gi) ?? [], id).toEqual([])
    }
  })
  it('没有打包配乐文件', () => {
    const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [e.name]))
    expect(GAMES.flatMap((x) => walk(g(x.id))).filter((f) => /(music|theme|bgm|track|soundtrack).*\.(mp3|ogg|wav|m4a)$/i.test(f))).toEqual([])
  })
  it('致谢页引用的许可证文件都存在', () => { for (const l of LIBS) if (l.file) expect(existsSync(join(pub, l.file)), l.name).toBe(true) })
})

describe('成就', () => {
  it('编号唯一，且事件都指向存在的游戏', () => {
    expect(new Set(TROPHIES.map((t) => t.id)).size).toBe(TROPHIES.length)
    const ids = new Set(GAMES.map((x) => x.id))
    for (const t of TROPHIES) { expect(!!(t.on || t.when), t.id).toBe(true); if (t.game) expect(ids.has(t.game), t.id).toBe(true); if (t.on) expect(t.on.startsWith('sys:') || ids.has(t.on.split(':')[0]), t.id).toBe(true) }
  })
  it('每个游戏事件都能在该游戏的代码中找到上报点', () => {
    const read = (d: string): string => readdirSync(d, { withFileTypes: true }).map((e) => (e.isDirectory() ? read(join(d, e.name)) : /\.(js|html)$/.test(e.name) ? readFileSync(join(d, e.name), 'utf8') : '')).join('\n')
    for (const t of TROPHIES) if (t.on && t.game) expect(new RegExp(`event\\(\\s*["'\`]${t.on.split(':')[1]}["'\`]`).test(read(g(t.game))) || (t.on.endsWith(':over') && /event\(/.test(read(g(t.game)))) || /award\(/.test(read(g(t.game))), t.on).toBe(true)
  })
})

describe('输入', () => {
  it('摇杆死区：死区内为 0，外圈饱和为 1，方向不变', () => {
    expect(deadzone(0.08, 0.05, 0.12)).toEqual([0, 0])
    const [x, y] = deadzone(0.7, 0.7, 0.12); expect(x).toBeCloseTo(y); expect(Math.hypot(x, y)).toBeCloseTo(1, 2)
  })
  it('键盘：对角移动归一化，按键落在正确的手柄位', () => {
    const p = fromKeys(new Set(['KeyW', 'KeyD', 'Space']), KB1); expect(p.a[0]).toBeCloseTo(Math.SQRT1_2); expect(p.a[1]).toBeCloseTo(-Math.SQRT1_2); expect(p.b[BTN.a]).toBe(1)
    expect(fromKeys(new Set(['ArrowLeft']), KB2).a[0]).toBe(-1)
  })
  it('识别常见手柄', () => {
    expect(padKind('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)')).toBe('dualsense')
    expect(padKind('Wireless Controller (Vendor: 054c Product: 09cc)')).toBe('dualshock4')
    expect(padKind('Xbox 360 Controller (XInput STANDARD GAMEPAD)')).toBe('xbox')
    expect(padKind('Some USB Pad')).toBe('generic')
  })
  it('线性扳机与自定义映射', () => {
    const p = pad('Xbox'); p.buttons[7].value = 0.4; p.buttons[1].pressed = true
    const s = fromGamepad(p, 0.12, { [BTN.a]: 1 }); expect(s.b[BTN.r2]).toBeCloseTo(0.4); expect(s.b[BTN.a]).toBe(1)
  })
  it('多来源合并取最大值', () => { const a = fromKeys(new Set(['Space']), KB1), b = fromKeys(new Set(['KeyD']), KB1), m = mergePads([a, b]); expect(m.b[BTN.a]).toBe(1); expect(m.a[0]).toBe(1) })
})

describe('存档', () => {
  it('导入时清洗异常数据，保留合法内容', () => {
    const p = sanitize({ ...emptyProfile(), name: 'San', stats: { racing: { time: 12, launches: 1, last: 1, best: 30.5, levels: 0, events: { lap: 2 } } }, favs: ['racing'] })
    expect(p.stats.racing.time).toBe(12); expect(p.favs).toContain('racing')
    for (const bad of [null, 1, 'x', [], { stats: 'no', favs: 3, trophies: null }]) { let r: any; try { r = sanitize(bad) } catch { continue } expect(typeof r.stats).toBe('object'); expect(Array.isArray(r.favs)).toBe(true) }
  })
})
