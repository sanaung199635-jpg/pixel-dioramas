import { clamp } from './util'
/** 操作模式铺平后的系统逻辑尺寸 */
export function osSizeFlat(cw: number, ch: number, ui = 1) { const s = Math.min(1, cw / 1080, ch / 680) * ui; return { s, w: cw / s, h: ch / s } }
export function osSize3DFrom(ch: number, ui: number, sw: number, sh: number) { const h = clamp(ch, 780, 1000) / ui; return { h, w: Math.round((h * sw) / sh) } }
