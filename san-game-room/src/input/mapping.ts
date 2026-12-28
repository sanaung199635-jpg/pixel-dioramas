// 虚拟手柄定义与默认映射。索引沿用 W3C 标准手柄布局，17 = 触摸板按压。
export const BTN = { a: 0, b: 1, x: 2, y: 3, l1: 4, r1: 5, l2: 6, r2: 7, create: 8, options: 9, l3: 10, r3: 11, up: 12, down: 13, left: 14, right: 15, ps: 16, touch: 17 } as const
export type BtnName = keyof typeof BTN
export const N = 18
export const BTN_NAMES = Object.keys(BTN) as BtnName[]
export const LABEL: Record<BtnName, string> = { a: '✕', b: '○', x: '□', y: '△', l1: 'L1', r1: 'R1', l2: 'L2', r2: 'R2', create: '创建', options: '选项', l3: 'L3', r3: 'R3', up: '方向键 上', down: '方向键 下', left: '方向键 左', right: '方向键 右', ps: 'PS 键', touch: '触摸板' }

/** 键盘动作：按钮 + 四个摇杆方向 */
export type KbAct = BtnName | 'lu' | 'ld' | 'll' | 'lr' | 'ru' | 'rd' | 'rl' | 'rr'
export const KB_LABEL: Record<KbAct, string> = { ...LABEL, lu: '左摇杆 上', ld: '左摇杆 下', ll: '左摇杆 左', lr: '左摇杆 右', ru: '右摇杆 上', rd: '右摇杆 下', rl: '右摇杆 左', rr: '右摇杆 右' }
export type KbMap = Partial<Record<KbAct, string[]>>
export const KB1: KbMap = {
  lu: ['KeyW'], ld: ['KeyS'], ll: ['KeyA'], lr: ['KeyD'], ru: ['KeyT', 'Numpad8'], rd: ['KeyG', 'Numpad5'], rl: ['KeyF', 'Numpad4'], rr: ['KeyH', 'Numpad6'],
  up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'],
  a: ['Space', 'Enter', 'KeyK'], b: ['KeyL', 'Backspace'], x: ['KeyJ'], y: ['KeyI'], l1: ['KeyQ'], r1: ['KeyE'], l2: ['ShiftLeft', 'KeyZ'], r2: ['KeyC', 'KeyU'],
  create: ['Digit1'], touch: ['Digit2'], options: ['KeyP', 'Digit3'], l3: ['KeyX'], r3: ['KeyN'], ps: ['Escape', 'Home'],
}
/** 第二套键盘（键盘双人）：方向键 + 小键盘 / 标点键 */
export const KB2: KbMap = {
  lu: ['ArrowUp'], ld: ['ArrowDown'], ll: ['ArrowLeft'], lr: ['ArrowRight'],
  x: ['Numpad1', 'Comma'], a: ['Numpad2', 'Period'], b: ['Numpad3', 'Slash'], y: ['Numpad5', 'Quote'], l1: ['Numpad4', 'Semicolon'], r1: ['Numpad6', 'BracketLeft'], l2: ['Numpad7'], r2: ['Numpad9', 'BracketRight'], options: ['NumpadEnter'],
}
export const keyName = (c: string) => ({ Space: '空格', Enter: '回车', Backspace: '退格', Escape: 'Esc', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', ShiftLeft: '左Shift', ShiftRight: '右Shift', ControlLeft: '左Ctrl', ControlRight: '右Ctrl', Comma: '，', Period: '。', Slash: '/', Semicolon: '；', Quote: '‘', BracketLeft: '【', BracketRight: '】', Home: 'Home', Tab: 'Tab', NumpadEnter: '小键盘回车' })[c] ?? c.replace(/^Key|^Digit/, '').replace(/^Numpad/, '小键盘')

export interface PadState { b: number[]; a: number[] }
export const emptyPad = (): PadState => ({ b: new Array(N).fill(0), a: [0, 0, 0, 0] })

/** 径向死区：死区内归零，其余重新映射到 0..1，外圈 3% 饱和 */
export function deadzone(x: number, y: number, dz: number): [number, number] {
  const m = Math.hypot(x, y)
  if (m <= dz) return [0, 0]
  const k = Math.min(1, (m - dz) / (0.97 - dz)) / m
  return [x * k, y * k]
}
export function fromKeys(down: Set<string>, map: KbMap, skip?: Set<string>): PadState {
  const p = emptyPad(), on = (a: KbAct) => (map[a]?.some((c) => down.has(c) && !skip?.has(c)) ? 1 : 0)
  for (const n of BTN_NAMES) p.b[BTN[n]] = on(n)
  const st = (l: KbAct, r: KbAct, u: KbAct, d: KbAct) => { let x = on(r) - on(l), y = on(d) - on(u); if (x && y) { x *= Math.SQRT1_2; y *= Math.SQRT1_2 } return [x, y] }
  p.a = [...st('ll', 'lr', 'lu', 'ld'), ...st('rl', 'rr', 'ru', 'rd')]
  return p
}
export type PadKind = 'dualsense' | 'dualshock4' | 'xbox' | 'elite' | 'switch' | 'generic'
export function padKind(id: string): PadKind {
  const s = id.toLowerCase()
  if (/0ce6|0df2|dualsense/.test(s)) return 'dualsense'
  if (/05c4|09cc|dualshock|054c/.test(s)) return 'dualshock4'
  if (/elite|0b00|0b05/.test(s)) return 'elite'
  if (/xbox|xinput|045e/.test(s)) return 'xbox'
  if (/057e|joy-con|pro controller/.test(s)) return 'switch'
  return 'generic'
}
export const KIND_ZH: Record<PadKind, string> = { dualsense: 'DualSense 无线手柄', dualshock4: 'DualShock 4 手柄', xbox: 'Xbox 手柄', elite: 'Xbox Elite 手柄', switch: 'Switch 手柄', generic: '标准手柄' }

/** 任意手柄 → 标准布局。remap[i] = 物理按钮编号 */
export function fromGamepad(gp: Pick<Gamepad, 'id' | 'mapping' | 'axes' | 'buttons'>, dz: number, remap?: Record<number, number>): PadState {
  const p = emptyPad(), v = (i: number) => gp.buttons[i]?.value || (gp.buttons[i]?.pressed ? 1 : 0)
  const raw = new Array(N).fill(0)
  let ax = [gp.axes[0] ?? 0, gp.axes[1] ?? 0, gp.axes[2] ?? 0, gp.axes[3] ?? 0]
  if (gp.mapping === 'standard' || !/054c|sony|wireless controller/i.test(gp.id)) for (let i = 0; i < N; i++) raw[i] = v(i)
  else {
    // 非标准映射的 PS 手柄（部分浏览器/驱动）：□✕○△ L1 R1 L2 R2 Create Options L3 R3 PS 触摸板，扳机与方向键在轴上
    ;[2, 0, 1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 16, 17].forEach((to, i) => { raw[to] = v(i) })
    ax = [gp.axes[0] ?? 0, gp.axes[1] ?? 0, gp.axes[2] ?? 0, gp.axes[5] ?? 0]
    if (gp.axes.length > 4) { raw[6] = ((gp.axes[3] ?? -1) + 1) / 2; raw[7] = ((gp.axes[4] ?? -1) + 1) / 2 }
    const h = gp.axes[9]
    if (h !== undefined && h <= 1) { const d = Math.round(((h + 1) / 2) * 7); raw[12] = [7, 0, 1].includes(d) ? 1 : 0; raw[15] = [1, 2, 3].includes(d) ? 1 : 0; raw[13] = [3, 4, 5].includes(d) ? 1 : 0; raw[14] = [5, 6, 7].includes(d) ? 1 : 0 }
  }
  for (let i = 0; i < N; i++) p.b[i] = raw[remap?.[i] ?? i] ?? 0
  p.a = [...deadzone(ax[0], ax[1], dz), ...deadzone(ax[2], ax[3], dz)]
  return p
}
export function mergePads(list: PadState[]): PadState {
  const o = emptyPad()
  for (const p of list) {
    for (let i = 0; i < N; i++) o.b[i] = Math.max(o.b[i], p.b[i])
    for (const k of [0, 2]) if (Math.hypot(p.a[k], p.a[k + 1]) > Math.hypot(o.a[k], o.a[k + 1])) { o.a[k] = p.a[k]; o.a[k + 1] = p.a[k + 1] }
  }
  return o
}
