// 开发用模型检视：dev/viewer.html?m=console|pad|tv&az=30&el=15&r=7&ex=0&c=white&pose=0&part=xxx&st=gray|black|white|living
import * as THREE from 'three'
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js'
import { Pipeline } from '../src/three/pipeline'
import { SUBJECT, Studio, type Lamps, type StudioId } from '../src/three/studio'
import { TIERS } from '../src/core/quality'
import { buildConsole } from '../src/three/console'
import { buildPad } from '../src/three/pad'
import { buildTv } from '../src/three/tv'
import { range, smoother } from '../src/core/util'
import { buildHands, loadHands } from '../src/three/hands'
import { loadRoomAssets } from '../src/three/assets'
import { emptyPad, BTN } from '../src/input/mapping'
import { Kit } from '../src/three/kit'
import { buildSofa } from '../src/three/sofa'
RectAreaLightUniformsLib.init()
const q = new URLSearchParams(location.search), n = (k: string, d: number) => +(q.get(k) ?? d), kind = (q.get('m') ?? 'console') as 'console' | 'pad' | 'tv'
const sofa = () => { const root = new THREE.Group(), kit = new Kit(root); kit.part('sofa', { t: [0, 1], from: [0, 0, 0] }); buildSofa(kit, (q.get('env') || 'bangkok') as any, 0); kit.build(); return { root, parts: new Map(), center: new THREE.Vector3(0, 4, 0) } }
const gl = new THREE.WebGLRenderer({ antialias: !!q.get('thumb'), preserveDrawingBuffer: !!q.get('thumb') }); document.body.append(gl.domElement)
const w = innerWidth, h = innerHeight, cfg = TIERS[(q.get('t') as 'high') || 'high']; gl.setPixelRatio(1); gl.setSize(w, h)
gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFShadowMap
const pipe = new Pipeline(gl); pipe.configure(w, h, cfg)
const sc = new THREE.Scene(), t0 = performance.now(), m: any = (kind as string) === 'sofa' ? sofa() : kind === 'pad' ? buildPad() : kind === 'tv' ? buildTv() : buildConsole(), ms = performance.now() - t0
sc.add(m.root)
if (kind === 'console') { m.setColor(q.get('c') || 'white'); m.setPose(n('pose', 0)); m.setLed(new THREE.Color(q.get('led') ?? '#3b8cff'), n('li', 1)) }
const ex = n('ex', 0)
for (const p of m.parts.values()) { const e = smoother(range(ex, p.info.win[0], p.info.win[1])); p.obj.position.set(p.info.ex[0] * e, p.info.ex[1] * e, p.info.ex[2] * e); if (q.get('part')) p.obj.visible = q.get('part') === p.info.id; if (q.get('hide')?.split(',').includes(p.info.id)) p.obj.visible = false }
if (kind === 'console' && ex < 0.001 && !q.get('part')) for (const id of ['fan', 'heatsink', 'shieldL', 'shieldR', 'apu', 'ram', 'board', 'ssd', 'psu', 'drive']) m.set.g(id).visible = false
if (m.liner) m.liner.visible = ex < 0.02 && !q.get('part')
if (m.inners) for (const i of m.inners) i.visible = !m.liner.visible
const L: Lamps = { sun: new THREE.DirectionalLight(), spot: new THREE.SpotLight(), fill: new THREE.SpotLight(), tvL: new THREE.RectAreaLight(), cove: new THREE.RectAreaLight(), win: new THREE.RectAreaLight(), pl: [new THREE.PointLight()], hemi: new THREE.HemisphereLight() }
for (const l of [L.sun, L.spot]) { l.castShadow = true; l.shadow.mapSize.set(cfg.shadow, cfg.shadow) } L.spot.shadow.camera.near = 2; L.spot.shadow.camera.far = 60
sc.add(L.sun, L.sun.target, L.spot, L.spot.target, L.fill, L.fill.target, L.tvL, L.cove, L.win, ...L.pl, L.hemi)
const cam = new THREE.PerspectiveCamera(n('fov', 17.5), w / h, 0.05, 900), az = n('az', -38) * Math.PI / 180, el = n('el', 7) * Math.PI / 180, r = n('r', 15.5)
const box = new THREE.Box3().setFromObject(q.get('part') ? m.parts.get(q.get('part')!)!.obj : m.root), c = q.get('part') ? box.getCenter(new THREE.Vector3()) : m.center.clone(), k = SUBJECT[kind] ?? { k: 4.6, foot: [0.1, 12, 4.5, 0.6] }, c0 = c.clone()
c.add(new THREE.Vector3(n('tx', 0), n('ty', 0), n('tz', 0)))
cam.position.set(c.x + Math.sin(az) * Math.cos(el) * r, c.y + Math.sin(el) * r, c.z + Math.cos(az) * Math.cos(el) * r); cam.lookAt(c); cam.updateMatrixWorld()
const S = new Studio(gl); S.id = (q.get('st') as StudioId) || 'gray'; S.group.visible = true; sc.add(S.group); S.resize(cfg.reflect || 512)
/** 批量零件缩略图：每个零件单独取景打光，另渲染一张遮罩合成透明底（scripts/thumbs.mjs 调用） */
const VIEW: Record<string, [number, number]> = { shellLU: [-62, 10], shellLD: [-62, 10], shellRU: [58, 10], shellRL: [58, 10], board: [-70, 12], apu: [-70, 14], ram: [-70, 14], ssd: [68, 12], heatsink: [-58, 14], shieldL: [-62, 10], shieldR: [60, 10], psu: [-50, 18], hdmi: [152, 12], plate: [205, 10], tcon: [180, 20], speaker: [168, 18], back: [205, 10], stand: [28, 20], frame: [24, 8], panel: [24, 8], glass: [24, 8] }
function thumbs() {
  const W = 180, H = 129, K = 4, out: Record<string, string> = {}, white = new THREE.MeshBasicMaterial({ color: '#fff', side: THREE.DoubleSide }), mk = document.createElement('canvas'), oc = document.createElement('canvas'); mk.width = w; mk.height = h; oc.width = W; oc.height = H
  const mg = mk.getContext('2d', { willReadFrequently: true })!, og = oc.getContext('2d')!
  for (const p of m.parts.values()) {
    for (const x of m.parts.values()) { x.obj.visible = x === p; x.obj.position.set(0, 0, 0) } if (m.liner) m.liner.visible = false; if (m.screen) m.screen.visible = false
    const id = p.info.id, [a, e] = VIEW[id] ?? (kind === 'pad' ? [18, 48] : [-38, 14]), dir = new THREE.Vector3(Math.sin(a * Math.PI / 180) * Math.cos(e * Math.PI / 180), Math.sin(e * Math.PI / 180), Math.cos(a * Math.PI / 180) * Math.cos(e * Math.PI / 180)), pts: THREE.Vector3[] = [], im = new THREE.Matrix4(), v = new THREE.Vector3(); m.root.updateWorldMatrix(true, true)
    p.obj.traverse((o: any) => { if (!o.isMesh || !o.visible) return; const g = o.geometry.attributes.position, st = Math.max(1, Math.floor(g.count / 60)); for (let j = 0; j < (o.count ?? 1); j += Math.max(1, Math.floor((o.count ?? 1) / 60))) for (let i = 0; i < g.count; i += st) { v.fromBufferAttribute(g, i); if (o.isInstancedMesh) { o.getMatrixAt(j, im); v.applyMatrix4(im) } pts.push(v.clone().applyMatrix4(o.matrixWorld)) } })
    const crop: Record<string, (v: THREE.Vector3) => boolean> = { speaker: (v) => v.x < 0 }; if (id === 'frame' && kind === 'tv') { pts.length = 0; pts.push(new THREE.Vector3(5.9, 7.7, 0), new THREE.Vector3(7.28, 9.02, 0), new THREE.Vector3(7.28, 9.02, -0.06)) }
    if (crop[id] && kind === 'tv') { const keep = pts.filter(crop[id]); pts.length = 0; pts.push(...keep) }
    const t = new THREE.Box3().setFromPoints(pts).getCenter(new THREE.Vector3()); let r = 6
    for (let i = 0; i < 9; i++) { cam.position.copy(t).addScaledVector(dir, r); cam.lookAt(t); cam.near = r * 0.02; cam.far = r * 20; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (const q2 of pts) { v.copy(q2).project(cam); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y) } const hh = Math.tan(cam.fov * Math.PI / 360) * r; t.addScaledVector(new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion), (x0 + x1) / 2 * hh * cam.aspect).addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion), (y0 + y1) / 2 * hh); r *= Math.max((x1 - x0) / 2, (y1 - y0) / 2) / 0.93 }
    for (let i = 0; i < 10; i++) { S.apply(L, sc, cam, { c: t, k: k.k, y: t.y - 40, size: cfg.env, far: 1, foot: [k.foot[0], k.foot[1], k.foot[2], 0] as any, res: [w, h], base: new THREE.Vector3(), alone: 1, span: 3.4, still: i + 1 }); S.group.visible = false; pipe.render(sc, cam, { dof: 0, focus: r, bloom: 0, vignette: 0, grain: 0, time: 0, exposure: S.look.exposure * (/^shell|^(front|back|touch|face|dpad|menu)$/.test(id) && kind !== 'tv' ? 0.72 : 1.5), aoR: 0.3 * k.k }, null, i + 1) }
    og.globalCompositeOperation = 'source-over'; og.clearRect(0, 0, W, H); const c1 = document.createElement('canvas'); c1.width = w; c1.height = h; const g1 = c1.getContext('2d')!; g1.drawImage(gl.domElement, 0, 0)
    const hid: any[] = []; p.obj.traverse((o: any) => { if (o.isMesh && o.visible && o.material.transparent && o.material.depthWrite === false) { o.visible = false; hid.push(o) } }); sc.overrideMaterial = white; const bg = sc.background; sc.background = null; gl.setRenderTarget(null); gl.setClearColor(0, 1); gl.toneMapping = THREE.NoToneMapping; gl.clear(); gl.render(sc, cam); mg.drawImage(gl.domElement, 0, 0); sc.overrideMaterial = null; sc.background = bg; hid.forEach((o) => { o.visible = true })
    const d = mg.getImageData(0, 0, w, h); for (let i = 0; i < d.data.length; i += 4) d.data[i + 3] = d.data[i]; mg.putImageData(d, 0, 0); g1.globalCompositeOperation = 'destination-in'; g1.drawImage(mk, 0, 0)
    og.imageSmoothingQuality = 'high'; og.filter = `blur(${0.001}px)`; const h2 = document.createElement('canvas'); h2.width = W * 2; h2.height = H * 2; const g2 = h2.getContext('2d')!; g2.imageSmoothingQuality = 'high'; g2.drawImage(c1, 0, 0, W * 2, H * 2); og.drawImage(h2, 0, 0, W, H); out[id] = oc.toDataURL('image/webp', 0.92); void K
  }
  return out
}
S.load('/').then(async () => {
  if (q.get('hands')) { await Promise.all([loadHands('/models/hand.bin'), loadRoomAssets('bangkok')]); const H = buildHands(m.root)!, s = emptyPad(); for (const k of (q.get('b') ?? '').split(',')) if (k in BTN) s.b[(BTN as any)[k]] = 1; s.a = (q.get('a') ?? '0,0,0,0').split(',').map(Number); for (let i = 0; i < 60; i++) { H.update(s, 0.05, 0, true); m.apply(s, 0.05) } if (q.get('hands') === '2') for (const id of m.parts.values()) id.obj.visible = false }
  if (q.get('thumb')) { (window as any).done = thumbs(); return }
  let st: any; const N = n('n', 1)
  for (let i = 0; i < N; i++) {
    S.apply(L, sc, cam, { c: c0, k: k.k, y: kind === 'pad' ? -1.2 : kind === 'tv' ? 0 : -0.01, size: cfg.env, far: 1 + ex * 1.1, foot: [k.foot[0], k.foot[1], k.foot[2], k.foot[3] * (1 - ex)] as any, res: [w, h], base: new THREE.Vector3(0, 0, 0), alone: q.get('part') ? 1 : 0, span: 3.4 + ex * 5, still: N > 1 ? i + 1 : 0 })
    if (q.get('e') === '0') sc.environmentIntensity = 0
    if (q.get('li2')) for (const x of q.get('li2')!.split(',')) (L as any)[x].intensity = 0
    st = pipe.render(sc, cam, { dof: n('dof', 0), focus: r, bloom: 0.03, vignette: S.look.vig, grain: 0.004, time: 0, exposure: S.look.exposure * n('exp', 1), aoR: n('ao', 0.3) * k.k }, null, N > 1 ? i + 1 : 0)
  }
  ;(window as any).done = { ms: Math.round(ms), ...st, size: box.getSize(new THREE.Vector3()).toArray().map((x) => +x.toFixed(2)) }
})
