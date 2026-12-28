// 实体光盘系统：每款游戏都有独立的盒子（正面、书脊、背面均为原创排版）与蓝光光盘。
import * as THREE from 'three'
import { giUniforms } from './gi'
import { box, merge, slab } from './geometry'
import { common, glassy, phys, std } from './mats'
import * as T from './tex'
import { artURL } from '../games/art'
import { GAMES, byId, type GameDef } from '../games/catalog'

/** 盒子外尺寸（单位 10 厘米） */
export const BOX = { w: 1.35, h: 1.71, d: 0.14 }
export const DISC_R = 0.6
const img = (u: string) => new Promise<HTMLImageElement>((ok) => { const i = new Image(); i.onload = i.onerror = () => ok(i); i.src = u })
const F = '"Noto Sans SC","PingFang SC","Microsoft YaHei UI",sans-serif', E = '"Barlow Condensed","Noto Sans SC","Microsoft YaHei UI",sans-serif'
function wrap(g: CanvasRenderingContext2D, t: string, x: number, y: number, w: number, lh: number, max = 99) {
  let line = '', n = 0
  for (const ch of t) { if (g.measureText(line + ch).width > w) { g.fillText(line, x, y); y += lh; line = ''; if (++n >= max) return y } line += ch }
  if (line) { g.fillText(line, x, y); y += lh }
  return y
}
/** 一张画布装下 正面 | 书脊 | 背面，UV 在几何体中划分 */
const CW = 600, CH = 760, SP = 62
async function sleeve(d: GameDef) {
  const [c, g] = T.canvas(CW * 2 + SP, CH), im = await img(artURL(d.id, 'cover')), wide = await img(artURL(d.id, 'wide'))
  g.drawImage(im, 0, 0, CW, 800)
  // 正面：顶部系列条 + 底部标题
  let k = g.createLinearGradient(0, CH - 260, 0, CH); k.addColorStop(0, 'rgba(8,9,13,0)'); k.addColorStop(0.5, 'rgba(8,9,13,.42)'); k.addColorStop(1, 'rgba(8,9,13,.78)'); g.fillStyle = k; g.fillRect(0, CH - 260, CW, 260)
  g.fillStyle = '#0c0e13'; g.fillRect(0, 0, CW, 58)
  g.fillStyle = '#fff'; g.font = `700 30px ${E}`; g.fillText('SAN GAME ROOM', 24, 40); g.textAlign = 'right'; g.fillStyle = 'rgba(255,255,255,.6)'; g.font = `600 24px ${E}`; g.fillText('BLU-RAY DISC', CW - 24, 39); g.textAlign = 'left'
  g.fillStyle = '#fff'; let fs = 68; g.font = `700 ${fs}px ${F}`; while (g.measureText(d.zh).width > CW - 60) { fs -= 4; g.font = `700 ${fs}px ${F}` } g.fillText(d.zh, 28, CH - 92)
  g.fillStyle = 'rgba(255,255,255,.78)'; g.font = `600 30px ${E}`; g.fillText(d.en.toUpperCase(), 30, CH - 50); g.fillStyle = 'rgba(255,255,255,.62)'; g.font = `400 21px ${F}`; g.fillText(`${d.genre} · ${d.players}`, 30, CH - 20)
  // 书脊
  g.fillStyle = '#0a0d14'; g.fillRect(CW, 0, SP, CH); g.fillStyle = d.accent; g.fillRect(CW, 0, SP, 64); g.save(); g.translate(CW + SP / 2, 92); g.rotate(Math.PI / 2); g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.font = `700 32px ${F}`; g.fillText(d.zh, 0, 2); const tw = g.measureText(d.zh).width; g.fillStyle = 'rgba(255,255,255,.6)'; g.font = `500 24px ${E}`; g.fillText(d.en.toUpperCase(), tw + 20, 3); g.restore()
  g.fillStyle = '#0a0d14'; g.textAlign = 'center'; g.font = `800 26px ${E}`; g.fillText('SGR', CW + SP / 2, 41); g.textAlign = 'left'
  // 背面：简介、画面、操作、版权
  const X = CW + SP; k = g.createLinearGradient(X, 0, X + CW, CH); k.addColorStop(0, d.color); k.addColorStop(1, '#07090e'); g.fillStyle = k; g.fillRect(X, 0, CW, CH)
  g.save(); g.beginPath(); g.roundRect(X + 28, 30, CW - 56, 250, 12); g.clip(); g.drawImage(wide, X + 28, 5, CW - 56, (CW - 56) * 0.5625); g.restore()
  g.fillStyle = '#fff'; g.font = `800 32px ${F}`; g.fillText(d.tagline, X + 28, 330); g.fillStyle = 'rgba(255,255,255,.82)'; g.font = `400 20px ${F}`; let y = wrap(g, d.desc, X + 28, 366, CW - 56, 30, 5) + 12
  g.fillStyle = d.accent; g.font = `700 20px ${F}`; g.fillText('操作', X + 28, y); y += 28
  g.font = `400 17px ${F}`; d.controls.slice(0, 6).forEach(([a, b], i) => { const cx = X + 28 + (i % 2) * 276; g.fillStyle = '#fff'; g.fillText(a.length > 10 ? a.slice(0, 10) + '…' : a, cx, y + Math.floor(i / 2) * 25); g.fillStyle = 'rgba(255,255,255,.6)'; g.fillText(b.length > 8 ? b.slice(0, 8) + '…' : b, cx + 160, y + Math.floor(i / 2) * 25) })
  g.fillStyle = 'rgba(0,0,0,.42)'; g.fillRect(X, CH - 78, CW, 78); g.fillStyle = 'rgba(255,255,255,.66)'; g.font = `400 14px ${F}`
  g.fillText(`游戏 © ${d.author}（${d.license}）`, X + 28, CH - 48); g.fillText('封面为原创三维插画。个人学习作品，与任何主机厂商无关。', X + 28, CH - 24)
  g.fillStyle = '#fff'; g.fillRect(X + CW - 122, CH - 66, 94, 52); g.fillStyle = '#000'; let bx = X + CW - 116; for (let i = 0; i < 26; i++) { const w = 1 + ((d.id.charCodeAt(i % d.id.length) + i * 7) % 3); if (i % 2 === 0) g.fillRect(bx, CH - 61, w, 42); bx += w + 1.2 }
  return c
}
async function face(d: GameDef) {
  const [c, g] = T.canvas(512, 512), im = await img(artURL(d.id, 'wide')), q = im.naturalHeight, x0 = im.naturalWidth * 0.56 - q / 2
  g.save(); g.beginPath(); g.arc(256, 256, 253, 0, 7); g.clip(); if (q) g.drawImage(im, x0, 0, q, q, 0, 0, 512, 512); g.fillStyle = 'rgba(6,9,16,.3)'; g.fillRect(0, 0, 512, 512)
  g.fillStyle = 'rgba(6,9,16,.72)'; g.fillRect(0, 330, 512, 182); g.fillStyle = d.accent; g.fillRect(0, 326, 512, 4)
  g.textAlign = 'center'; g.fillStyle = '#fff'; let fs = 46; g.font = `800 ${fs}px ${F}`; while (g.measureText(d.zh).width > 330) { fs -= 2; g.font = `800 ${fs}px ${F}` } g.fillText(d.zh, 256, 384); g.fillStyle = d.accent; g.font = `600 24px ${E}`; g.fillText(d.en.toUpperCase(), 256, 416); g.fillStyle = 'rgba(255,255,255,.7)'; g.font = `600 17px ${E}`; g.fillText('SAN GAME ROOM  ·  BLU-RAY', 256, 446)
  g.restore(); g.fillStyle = 'rgba(220,226,236,.9)'; g.beginPath(); g.arc(256, 256, 98, 0, 7); g.fill(); g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 2; for (const r of [62, 74]) { g.beginPath(); g.arc(256, 256, r, 0, 7); g.stroke() }
  return c
}
/** 立方体六面贴图坐标：+z 正面，-z 背面，-x 书脊 */
function sleeveBox(w: number, h: number, d: number) {
  const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, tot = CW * 2 + SP, r: Record<number, [number, number]> = { 4: [0, CW / tot], 5: [(CW + SP) / tot, 1], 1: [CW / tot, (CW + SP) / tot], 0: [0.001, 0.002], 2: [0.001, 0.002], 3: [0.001, 0.002] }
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const k = f * 4 + i; uv.setX(k, r[f][0] + uv.getX(k) * (r[f][1] - r[f][0])) }
  return g
}
export class Discs {
  shelf = new THREE.Group()
  /** 架上的盒子 */
  boxes = new Map<string, THREE.Group>()
  /** 正被拿起的可开合盒子 */
  hero = new THREE.Group()
  cover = new THREE.Group()
  disc = new THREE.Group()
  private texes = new Map<string, THREE.CanvasTexture>()
  private faces = new Map<string, THREE.CanvasTexture>()
  private mats = new Map<string, THREE.MeshStandardMaterial>()
  private hMat = std({ roughness: 0.42 }); private hSpine = std({ roughness: 0.42 }); private faceM = phys({ roughness: 0.3, clearcoat: 0.7 })
  heroId = ''
  constructor() {
    const M = common(), shellM = phys({ color: '#1b2a44', roughness: 0.18, transparent: true, opacity: 0.62, clearcoat: 0.8 }), caseG = slab({ w: BOX.w + 0.03, d: BOX.h + 0.03, r: 0.05, y0: -BOX.d / 2 - 0.006, y1: BOX.d / 2 + 0.006, rt: 0.02, rb: 0.02, seg: 4, arc: 2 }).rotateX(Math.PI / 2), pap = sleeveBox(BOX.w, BOX.h, BOX.d)
    for (const g of GAMES) {
      const o = new THREE.Group(), m = std({ roughness: 0.4, color: g.color }); this.mats.set(g.id, m)
      const p = new THREE.Mesh(pap, m); p.castShadow = p.receiveShadow = true
      const s = new THREE.Mesh(caseG, shellM); s.renderOrder = 3
      o.add(p, s); o.userData.box = g.id; this.boxes.set(g.id, o); this.shelf.add(o)
    }
    void this.load()
    /* 可开合的盒子：底盒（含托盘与光盘）+ 以书脊为轴的前盖 */
    const sh = glassy({ color: '#33507e', roughness: 0.12, base: 0.4, edge: 0.8 }), hw = BOX.w / 2, hh = BOX.h / 2, t = 0.012, dd = BOX.d / 2
    const back = new THREE.Group(); this.hero.add(back)
    const bm = (g: THREE.BufferGeometry, m: THREE.Material, p: THREE.Object3D, ro = 0) => { const x = new THREE.Mesh(g, m); x.castShadow = true; x.receiveShadow = true; x.renderOrder = ro; p.add(x); return x }
    bm(merge([box(BOX.w + 0.03, BOX.h + 0.03, t, 0, 0, -dd), box(t, BOX.h + 0.03, dd, hw + 0.01, 0, -dd / 2), box(BOX.w + 0.03, t, dd, 0, hh + 0.01, -dd / 2), box(BOX.w + 0.03, t, dd, 0, -hh - 0.01, -dd / 2), box(t, BOX.h + 0.03, BOX.d, -hw - 0.01, 0, 0)]), sh, back, 3)
    const tray = std({ color: '#16181d', roughness: 0.38 }), tr = new THREE.Shape(); tr.moveTo(-hw + 0.03, -hh + 0.03); tr.lineTo(hw - 0.03, -hh + 0.03); tr.lineTo(hw - 0.03, hh - 0.03); tr.lineTo(-hw + 0.03, hh - 0.03); const ho = new THREE.Path(); ho.absarc(0, 0.02, DISC_R + 0.025, 0, 7, true); tr.holes.push(ho)
    bm(new THREE.ExtrudeGeometry(tr, { depth: 0.03, bevelEnabled: false, curveSegments: 48 }).translate(0, 0, -0.045), tray, back); bm(box(BOX.w - 0.06, BOX.h - 0.06, 0.01, 0, 0, -0.05), tray, back)
    bm(merge([new THREE.CylinderGeometry(0.065, 0.07, 0.035, 24).rotateX(Math.PI / 2).translate(0, 0.02, -0.02), new THREE.RingGeometry(0.07, 0.19, 32).translate(0, 0.02, -0.044)]), M.black, back)
    // 背面与书脊封皮
    const tot = CW * 2 + SP, plane = (w: number, h: number, u0: number, u1: number) => { const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv; for (let i = 0; i < 4; i++) uv.setX(i, u0 + uv.getX(i) * (u1 - u0)); return g }
    bm(plane(BOX.w, BOX.h, (CW + SP) / tot, 1).rotateY(Math.PI).translate(0, 0, -dd - 0.0075), this.hMat, back); bm(plane(BOX.d, BOX.h, CW / tot, (CW + SP) / tot).rotateY(-Math.PI / 2).translate(-hw - 0.0175, 0, 0), this.hSpine, back)
    this.cover.position.set(-hw - 0.004, 0, dd - 0.004); this.hero.add(this.cover)
    bm(merge([box(BOX.w + 0.026, BOX.h + 0.03, t, hw + 0.012, 0, 0), box(t, BOX.h + 0.03, dd, hw * 2 + 0.018, 0, -dd / 2), box(BOX.w + 0.02, t, dd, hw + 0.012, hh + 0.01, -dd / 2), box(BOX.w + 0.02, t, dd, hw + 0.012, -hh - 0.01, -dd / 2)]), sh, this.cover, 3)
    bm(plane(BOX.w, BOX.h, 0, CW / tot).translate(hw + 0.012, 0, 0.0075), this.hMat, this.cover)
    // 封面内侧：说明书与卡扣
    const leaf = bm(new THREE.PlaneGeometry(BOX.w - 0.2, BOX.h - 0.2).rotateY(Math.PI).translate(hw + 0.02, 0, -0.012), std({ roughness: 0.7, map: T.label('leaf', 460, 600, (g, w, h) => { g.fillStyle = '#eef0f3'; g.fillRect(0, 0, w, h); g.fillStyle = '#10141c'; g.font = `800 40px ${F}`; g.fillText('快速入门', 36, 74); g.font = `400 21px ${F}`; ['1. 主机开机后，将光盘标签面朝右放入光驱。', '2. 光盘会自动吸入并读取。', '3. 按 ✕ 键开始游戏。', '4. 按 Esc / PS 键随时返回主页。', '5. 按弹出键取回光盘。'].forEach((t, i) => g.fillText(t, 36, 130 + i * 44)); g.fillStyle = '#4d7dff'; g.fillRect(36, 350, 388, 5); g.fillStyle = '#59616d'; g.font = `400 17px ${F}`; g.fillText('SAN GAME ROOM · 个人学习作品', 36, 392) }) }), this.cover); leaf.castShadow = false
    /* 光盘 */
    const ds = new THREE.Shape(); ds.absarc(0, 0, DISC_R, 0, Math.PI * 2, false); const dh = new THREE.Path(); dh.absarc(0, 0, 0.075, 0, Math.PI * 2, true); ds.holes.push(dh)
    const dg = new THREE.ExtrudeGeometry(ds, { depth: 0.011, bevelEnabled: false, curveSegments: 72 }).translate(0, 0, -0.0055), rim = phys({ color: '#d5dbe6', roughness: 0.1, clearcoat: 1 }), m0 = bm(dg, rim, this.disc); void m0
    const ringUV = (g: THREE.BufferGeometry) => { const p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / DISC_R / 2 + 0.5, p.getY(i) / DISC_R / 2 + 0.5); return g }
    bm(ringUV(new THREE.RingGeometry(0.078, DISC_R - 0.004, 96)).translate(0, 0, 0.0062), this.faceM, this.disc)
    const data = phys({ color: '#5a4f8a', roughness: 0.16, metalness: 0.95, iridescence: 1, iridescenceIOR: 2.1, iridescenceThicknessRange: [180, 700], clearcoat: 1, clearcoatRoughness: 0.02 })
    // 径向彩虹光栅：随视角变化
    data.onBeforeCompile = (s) => { giUniforms(s); s.vertexShader = 'varying vec3 vP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=position;'); s.fragmentShader = 'varying vec3 vP;\n' + s.fragmentShader.replace('#include <opaque_fragment>', `float an=atan(vP.y,vP.x); vec3 vv=normalize(vViewPosition); float ph=an*2.0+dot(vv,normalize(normal))*7.0+vv.x*4.0; vec3 rb=0.5+0.5*cos(ph+vec3(0.0,2.1,4.2)); outgoingLight+=rb*pow(abs(sin(an+vv.x*2.6+vv.y*1.7)),14.0)*0.55;\n#include <opaque_fragment>`) }; data.customProgramCacheKey = () => 'disc'
    bm(new THREE.RingGeometry(0.21, DISC_R - 0.012, 96).rotateY(Math.PI).translate(0, 0, -0.0062), data, this.disc)
  }
  private async load() {
    try { await Promise.all(['700 30px "Barlow Condensed"', '600 30px "Barlow Condensed"'].map((f) => document.fonts.load(f))) } catch {}
    for (const g of GAMES) { const t = T.tex(await sleeve(g)); t.anisotropy = 8; this.texes.set(g.id, t as THREE.CanvasTexture); const m = this.mats.get(g.id)!; m.map = t; m.color.set('#fff'); m.emissive.set('#fff'); m.emissiveMap = t; m.emissiveIntensity = 0.24; /* 层板灯照亮封面 */ m.needsUpdate = true; if (this.heroId === g.id) { this.heroId = ''; void this.setHero(g.id) } await new Promise((r) => setTimeout(r, 0)) }
  }
  async setHero(id: string) {
    if (this.heroId === id) return
    this.heroId = id
    const t = this.texes.get(id)
    for (const m of [this.hMat, this.hSpine]) { const had = !!m.map; m.map = t ?? null; if (had !== !!m.map) m.needsUpdate = true }
    if (!this.faces.has(id)) this.faces.set(id, T.tex(await face(byId(id))) as THREE.CanvasTexture)
    if (this.heroId === id) { const had = !!this.faceM.map; this.faceM.map = this.faces.get(id)!; if (!had) this.faceM.needsUpdate = true }
  }
  /** 0 = 合上，1 = 完全打开 */
  open(k: number) { this.cover.rotation.y = -k * 2.55 }
}
