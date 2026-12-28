// 内置壁纸：由 tools/wallshaders.ts 渲染、tools/bake-walls.mjs 烘焙成图片。
import { blobGet } from '../core/db'

export const WALLS: { id: string; zh: string; en: string; tint: string; dark: boolean; css: string }[] = [
  { id: 'verse', zh: 'MacVerse', en: 'MacVerse', tint: '#d9b6b0', dark: true, css: 'linear-gradient(145deg,#10121f,#4b4b78 45%,#c08a72 80%,#8d5a45)' },
  { id: 'aurora', zh: '极光', en: 'Aurora', tint: '#7fd0b8', dark: true, css: 'linear-gradient(180deg,#0a0c22,#2c7f72 45%,#12242f 70%,#0c1a22)' },
  { id: 'dunes', zh: '沙丘', en: 'Dunes', tint: '#ffdcb0', dark: false, css: 'linear-gradient(180deg,#a9a6b0,#ddd0be 38%,#e3bd88 60%,#c49468)' },
  { id: 'bangkok', zh: '曼谷黄昏', en: 'Bangkok Dusk', tint: '#e8b4b4', dark: true, css: 'linear-gradient(180deg,#34437e,#b585ac 45%,#f0c9a4 66%,#8d5f7c)' },
  { id: 'lagoon', zh: '泻湖', en: 'Lagoon', tint: '#9fd4dc', dark: false, css: 'linear-gradient(125deg,#d8d2c8 30%,#27b3bd 48%,#0b4f86 75%,#06234a)' },
  { id: 'peaks', zh: '群山', en: 'Peaks', tint: '#cfcfda', dark: true, css: 'linear-gradient(180deg,#5d7aa8,#d9cdc4 40%,#8d93a8 70%,#262a38)' },
  { id: 'ember', zh: '余烬', en: 'Ember', tint: '#ff9a63', dark: true, css: 'linear-gradient(145deg,#2a0606,#a32a16 42%,#d8762a 72%,#7a2c12)' },
  { id: 'graphite', zh: '石墨', en: 'Graphite', tint: '#c4c6cc', dark: true, css: 'linear-gradient(150deg,#101113,#4b4d50 45%,#9a9ca0 72%,#1c1d1f)' },
]
export const wallOf = (id: string) => WALLS.find((w) => w.id === id) ?? WALLS[0]

const IMG = import.meta.glob('../assets/walls/*.jpg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
const img = (n: string) => IMG[`../assets/walls/${n}.jpg`]
/** 内置壁纸的小图，用于缩略图 */
export const wallThumb = (id: string) => img(id + '-s') ?? img('verse-s')
/** 示例专辑封面 */
export const coverOf = (i: number) => img('cover-' + i)
export const wallBlob = async (id: string): Promise<Blob> => (await fetch(img(id) ?? img('verse'))).blob()
const urls = new Map<string, Promise<string>>()
/** key 形如 "aurora" 或 "blob:<id>" */
export function wallURL(key: string): Promise<string> {
  if (!urls.has(key)) urls.set(key, (async () => {
    const b = key.startsWith('blob:') ? await blobGet(key.slice(5)) : null
    return b ? URL.createObjectURL(b) : img(key) ?? img('verse')
  })())
  return urls.get(key)!
}
/** 计算图片主色，用于屏幕映在键盘上的光 */
export async function tintOf(url: string): Promise<string> {
  const i = new Image(); i.src = url; await i.decode()
  const c = document.createElement('canvas'); c.width = c.height = 8
  const g = c.getContext('2d')!; g.drawImage(i, 0, 0, 8, 8)
  const d = g.getImageData(0, 0, 8, 8).data; let r = 0, gg = 0, b = 0
  for (let k = 0; k < d.length; k += 4) { r += d[k]; gg += d[k + 1]; b += d[k + 2] }
  const m = Math.max(r, gg, b, 1), f = (v: number) => Math.round((v / m) * 255)
  return `rgb(${f(r)},${f(gg)},${f(b)})`
}
