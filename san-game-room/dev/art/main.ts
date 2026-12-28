// 封面渲染页面：?ids=racing,trex&kinds=cover,wide,hero&spp=400&scale=1&rest=1
import * as THREE from 'three'
import { Set3 } from './kit'
import { SCENES, type Cam } from './scenes'
import { Tracer, type Look, type Shot } from './tracer'
const q = new URLSearchParams(location.search), ids = (q.get('ids') || Object.keys(SCENES).join()).split(','), kinds = (q.get('kinds') || 'cover,wide,hero').split(','), spp = +(q.get('spp') || 400), scale = +(q.get('scale') || 1), rest = +(q.get('rest') || 0)
const LOOK: Look = { key: { p: [-8.5, 11, 8.5], to: [0, 1.4, 0], w: 5.5, h: 5.5, c: '#ffe6c8', i: 24 }, rim: { p: [8.5, 8, -5.5], to: [0, 1.6, 0], w: 3, h: 7, c: '#c4dcff', i: 20 }, sky: ['#b3c4dc', '#8c93a0', '#5a504a'], skyI: 0.5, exposure: 1.5, bloom: 0.03, grain: 0.011, vig: 0.34, sat: 1.14 }
/** 三种构图：竖版主体居中偏上；卡片宽版居中略偏右；主页大图主体在右侧三分之一，左侧留给文字 */
const KIND: Record<string, { w: number; h: number; u: number; v: number; fw: number; fh: number }> = { cover: { w: 720, h: 960, u: 0.5, v: 0.57, fw: 0.92, fh: 0.64 }, wide: { w: 1120, h: 630, u: 0.56, v: 0.53, fw: 0.62, fh: 0.78 }, hero: { w: 1920, h: 1080, u: 0.69, v: 0.6, fw: 0.56, fh: 0.62 } }
const log = (s: string) => { document.getElementById('log')!.textContent += s + '\n'; console.log(s) }
const T = new Tracer(), out: Record<string, Uint8Array> = {}
const run = async () => {
  for (const id of ids) {
    const s = SCENES[id], S = new Set3(), t0 = performance.now(); s.build(S); const g = S.build(); T.load(g); T.look({ ...LOOK, ...s.look }); const t1 = performance.now()
    for (const k of kinds) {
      const K = KIND[k], c: Cam = { ...{ yaw: s.yaw ?? 0, pitch: s.pitch ?? 0.15, to: s.to, size: s.size, u: K.u, v: K.v, fov: 26 }, ...((s as any)[k] ?? {}) }, th = Math.tan((c.fov! * Math.PI) / 360), D = Math.max(c.size![1] / (2 * th * K.fh), c.size![0] / (2 * th * (K.w / K.h) * K.fw)), to = new THREE.Vector3(...c.to!), eye = to.clone().add(new THREE.Vector3(Math.sin(c.yaw!) * Math.cos(c.pitch!), Math.sin(c.pitch!), Math.cos(c.yaw!) * Math.cos(c.pitch!)).multiplyScalar(D))
      const shot: Shot = { eye, to, fov: c.fov!, u: c.u!, v: c.v!, ap: s.ap ?? D * 0.0045, focus: D - 0.4 }; out[`${id}-${k}`] = await T.render(shot, Math.round(K.w * scale), Math.round(K.h * scale), spp, rest)
    }
    log(`${id}  ${(g.attributes.position.count / 3000).toFixed(0)}k 面  建模 ${((t1 - t0) / 1000).toFixed(1)}s  渲染 ${((performance.now() - t1) / 1000).toFixed(1)}s`)
  }
  Object.assign(window, { names: Object.keys(out), get: (n: string) => { let s = ''; const a = out[n]; for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192)); return btoa(s) }, done: true })
}
run().catch((e) => { log('错误 ' + (e?.stack ?? e)); Object.assign(window, { bad: String(e?.stack ?? e) }) })
