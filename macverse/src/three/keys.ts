// 键盘布局数据：3D 键帽、字符图集、虚拟输入、实体键盘同步共用同一份定义。
export interface KeyDef {
  code: string
  /** 键面主字符 */
  label: string
  shift?: string
  sub?: string
  /** 列起点、宽度（单位 u）、行 */
  x: number
  u: number
  row: number
  half?: 0 | 1
  align?: 'l' | 'r' | 'c'
  fn?: string
}
export const PITCH_X = 0.19
export const PITCH_Z = 0.186
export const COLS = 14.5
export const ROWS = 6
export const KB_Z = -0.462 // 键盘区域中心

const row = (r: number, items: [string, string, number?, Partial<KeyDef>?][]) => {
  let x = 0
  return items.map(([code, label, u = 1, extra]) => {
    const k: KeyDef = { code, label, x, u, row: r, align: 'c', ...extra }
    x += u
    return k
  })
}
const L: Partial<KeyDef> = { align: 'l' }, R: Partial<KeyDef> = { align: 'r' }

export const KEYS: KeyDef[] = [
  ...row(0, [
    ['Escape', 'esc', 1.5, L],
    ...(['☼', '☀', '▭▭', '⌕', '🎙', '☾', '◀◀', '▶❙❙', '▶▶', '🔇', '🔉', '🔊'].map((s, i) => [`F${i + 1}`, `F${i + 1}`, 1, { fn: s }] as [string, string, number, Partial<KeyDef>])),
    ['Power', '', 1],
  ]),
  ...row(1, [
    ['Backquote', '`', 1, { shift: '~' }], ['Digit1', '1', 1, { shift: '!' }], ['Digit2', '2', 1, { shift: '@' }], ['Digit3', '3', 1, { shift: '#' }],
    ['Digit4', '4', 1, { shift: '$' }], ['Digit5', '5', 1, { shift: '%' }], ['Digit6', '6', 1, { shift: '^' }], ['Digit7', '7', 1, { shift: '&' }],
    ['Digit8', '8', 1, { shift: '*' }], ['Digit9', '9', 1, { shift: '(' }], ['Digit0', '0', 1, { shift: ')' }], ['Minus', '-', 1, { shift: '_' }],
    ['Equal', '=', 1, { shift: '+' }], ['Backspace', 'delete', 1.5, R],
  ]),
  ...row(2, [
    ['Tab', 'tab', 1.5, L], ...'QWERTYUIOP'.split('').map((c) => [`Key${c}`, c] as [string, string]),
    ['BracketLeft', '[', 1, { shift: '{' }], ['BracketRight', ']', 1, { shift: '}' }], ['Backslash', '\\', 1, { shift: '|' }],
  ]),
  ...row(3, [
    ['CapsLock', 'caps lock', 1.75, L], ...'ASDFGHJKL'.split('').map((c) => [`Key${c}`, c] as [string, string]),
    ['Semicolon', ';', 1, { shift: ':' }], ['Quote', "'", 1, { shift: '"' }], ['Enter', 'return', 1.75, R],
  ]),
  ...row(4, [
    ['ShiftLeft', 'shift', 2.25, L], ...'ZXCVBNM'.split('').map((c) => [`Key${c}`, c] as [string, string]),
    ['Comma', ',', 1, { shift: '<' }], ['Period', '.', 1, { shift: '>' }], ['Slash', '/', 1, { shift: '?' }], ['ShiftRight', 'shift', 2.25, R],
  ]),
  ...row(5, [
    ['Fn', 'fn', 1, L], ['ControlLeft', 'control', 1, { sub: '⌃', align: 'r' }], ['AltLeft', 'option', 1, { sub: '⌥', align: 'r' }],
    ['MetaLeft', 'command', 1.25, { sub: '⌘', align: 'r' }], ['Space', '', 5], ['MetaRight', 'command', 1.25, { sub: '⌘', align: 'l' }],
    ['AltRight', 'option', 1, { sub: '⌥', align: 'l' }], ['ArrowLeft', '◀', 1, { half: 1 }], ['ArrowUp', '▲', 1, { half: 0 }], ['ArrowRight', '▶', 1, { half: 1 }],
  ]).flatMap((k) => (k.code === 'ArrowUp' ? [k, { ...k, code: 'ArrowDown', label: '▼', half: 1 as const }] : [k])),
]
export const KEY_INDEX = new Map(KEYS.map((k, i) => [k.code, i]))
KEY_INDEX.set('ControlRight', KEY_INDEX.get('ControlLeft')!)

export const isLetter = (k: KeyDef) => /^Key[A-Z]$/.test(k.code)
/** 键帽中心（机身坐标系）与尺寸 */
export function keyRect(k: KeyDef) {
  const gap = 0.021
  const x = (k.x + k.u / 2 - COLS / 2) * PITCH_X
  let z = KB_Z + (k.row + 0.5 - ROWS / 2) * PITCH_Z
  const w = k.u * PITCH_X - gap
  let d = PITCH_Z - gap
  if (k.half != null) {
    const full = d
    d = full / 2 - 0.004
    z += (k.half === 0 ? -1 : 1) * (full / 4 + 0.002)
  }
  return { x, z, w, d }
}
