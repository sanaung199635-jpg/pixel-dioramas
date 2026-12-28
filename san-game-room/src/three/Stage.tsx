// 3D 主引擎：开场、四种视角、光盘、拆解、灯光与渲染调度。
import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import CameraControls from 'camera-controls'
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js'
import { buildConsole } from './console'
import { buildPad, type PadModel } from './pad'
import { buildHands } from './hands'
import { SCR, buildTv, light, updateLight } from './tv'
import { Discs } from './discs'
import { R, buildDock, buildPlant, buildRack, buildRoom, buildSoundbar, type RoomSet } from './rooms'
import { SUBJECT, Studio, type StudioId } from './studio'
import { CP, PP, createIntro } from './intro'
import { INTRO_LEN, rig } from './rig'
import { Pipeline } from './pipeline'
import { roundGlow } from './tex'
import { GI, attach, loadGi, mixGi } from './gi'
import { loadRoomAssets } from './assets'
import { setGlow } from './mats'
import type { Teardown } from './part'
import { TIERS, adaptive, useQuality } from '../core/quality'
import { clamp, damp, lerp, range, rng, smooth, smoother } from '../core/util'
import { hasSignal, room, setRoom, toast, useRoom, type Movable, type Room } from '../core/store'
import { hub, useHub } from '../input/hub'
import { emptyPad, type BtnName } from '../input/mapping'
import { hum, sfx } from '../core/audio'
import { hero } from '../system/Shell'
import { eject, insert, pickBox, takeDisc } from '../core/disc'
import { powerOn, pressPower } from '../system/power'
import { fire } from '../ach/trophies'
import { bump } from '../core/db'
import { captureTv, shotRoom } from '../core/shot'
import { byId } from '../games/catalog'

CameraControls.install({ THREE })
RectAreaLightUniformsLib.init()
const D2R = Math.PI / 180, V3 = THREE.Vector3
const v1 = new V3(), v2 = new V3(), v3 = new V3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), E3 = new THREE.Euler(), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), col = new THREE.Color(), empty = emptyPad()
/** 可移动设备的默认位置、活动范围与摆放高度 */
const HOME: Record<Movable, { p: [number, number, number]; ry: number; x: [number, number]; z: [number, number]; zh: string }> = {
  console: { p: [CP.x, R.table, CP.z], ry: 0, x: [-12.4, 12.4], z: [-22.4, -19.8], zh: '主机' },
  soundbar: { p: [0, R.table, -19.4], ry: 0, x: [-7.6, 7.6], z: [-22, -19.2], zh: '条形音响' },
  dock: { p: [9.9, R.table, -20.9], ry: 0, x: [-11.4, 11.4], z: [-22.2, -19.8], zh: '手柄充电底座' },
  shelf: { p: [24.2, 0, -20.6], ry: -0.36, x: [-27, 27], z: [-22, 14], zh: '光盘收纳架' },
  plant: { p: [-26.6, 0, -19.6], ry: 0, x: [-28, 28], z: [-21, 22], zh: '绿植' },
}
/** 各房间自由视角的开场构图：方位角、仰角、距离、目标点 */
const SHOT: Record<string, [number, number, number, number, number, number]> = { bangkok: [36, 8, 43, -4.5, 8.2, -12], white: [25, 9, 46, 0, 8.6, -12], cyber: [22, 8, 46, 0, 8.8, -12], wood: [-25, 9, 46, 0, 9, -12] }
const FOVS = { free: 40, sofa: 25, full: 25, teardown: 17.5 }

export function Stage() {
  const { gl, scene, camera: cam0, size } = useThree(), camera = cam0 as THREE.PerspectiveCamera

  const W = useMemo(() => {
    const con = buildConsole(), tv = buildTv(), pads = [buildPad(), buildPad()] as PadModel[], discs = new Discs(), bar = buildSoundbar(), dock = buildDock(), rack = buildRack('dark')
    const props = new THREE.Group(); props.name = 'props'; scene.add(props)
    con.root.position.set(CP.x, R.table, CP.z); tv.root.position.set(0, R.table, -21.9)
    const place: Record<Movable, THREE.Object3D> = { console: con.root, soundbar: bar, dock: dock.group, shelf: rack.group, plant: new THREE.Group() }
    place.plant.add(buildPlant('dark'))
    for (const k of ['soundbar', 'dock', 'shelf', 'plant'] as const) { place[k].userData.kind = k; props.add(place[k]) }
    con.root.userData.kind = 'console'; tv.root.userData.kind = 'tv'; pads.forEach((p, i) => { p.root.userData.kind = 'pad'; p.root.userData.slot = i })
    scene.add(con.root, tv.root, pads[0].root, pads[1].root, discs.hero, discs.disc)
    discs.boxes.forEach((b) => { b.userData.kind = 'box' })
    ;[...discs.boxes.values()].forEach((b, i) => { rack.slots[i].add(b) })
    // 灯：数量恒定，只调亮度与位置（数量变化会导致所有材质重新编译）
    const sun = new THREE.DirectionalLight('#fff', 1), spot = new THREE.SpotLight('#fff', 1000, 0, 0.7, 0.7), fill = new THREE.SpotLight('#fff', 0, 0, 0.5, 0.8), tvL = new THREE.RectAreaLight('#fff', 0, SCR.w, SCR.h), cove = new THREE.RectAreaLight('#fff', 0, 44, 30), win = new THREE.RectAreaLight('#fff', 0, 46, 24), pl = [0, 1, 2].map(() => new THREE.PointLight('#fff', 0, 0, 2)), hemi = new THREE.HemisphereLight('#fff', '#000', 0.4)
    sun.castShadow = spot.castShadow = true
    Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 34, bottom: -34, near: 1, far: 160 }); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.06
    spot.shadow.camera.near = 2; spot.shadow.camera.far = 60; spot.shadow.bias = -0.0004; spot.shadow.normalBias = 0.03; spot.shadow.radius = 4
    cove.position.set(0, R.h - 1.8, 0); cove.lookAt(0, 0, 0); win.position.set(-R.x + 0.6, 13, 1); win.lookAt(0, 9, 1)
    scene.add(sun, sun.target, spot, spot.target, fill, fill.target, tvL, cove, win, ...pl, hemi)
    const studio = new Studio(gl); scene.add(studio.group); void studio.load().catch((e) => { console.warn('摄影棚环境贴图载入失败，改用程序化灯光', e); studio.ready = true })
    const cables = [0, 1, 2].map((i) => { const m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: i ? '#0e0f11' : '#15171b', roughness: 0.6 })); m.castShadow = true; m.frustumCulled = false; scene.add(m); return m })
    return { con, tv, pads, discs, bar, dock, rack, props, place, sun, spot, fill, tvL, cove, win, pl, hemi, studio, cables, intro: createIntro(), pipe: new Pipeline(gl), adapt: adaptive() }
  }, [gl, scene])

  const dust = useMemo(() => {
    const n = 520, r = rng(3), p = new Float32Array(n * 3), s = new Float32Array(n)
    for (let i = 0; i < n; i++) { p.set([(r() - 0.5) * 26, r() * 15, (r() - 0.5) * 22], i * 3); s[i] = r() }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('s', new THREE.BufferAttribute(s, 1))
    const m = new THREE.ShaderMaterial({
      uniforms: { t: { value: 0 }, k: { value: 0 }, map: { value: roundGlow() }, h: { value: 1000 }, c: { value: new V3() }, sc: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      vertexShader: 'attribute float s; uniform float t,h,sc; uniform vec3 c; varying float a; void main(){ vec3 p=position; p.x+=sin(t*.11+s*40.0)*.8; p.y=mod(p.y+t*.05*(s+.3),15.0)-7.0; p.z+=cos(t*.09+s*70.0)*.8; p=c+p*sc; vec4 mv=viewMatrix*vec4(p,1.0); a=max(0.0,.35+.65*sin(t*.7+s*90.0))*smoothstep(.3,1.6,-mv.z/sc); gl_PointSize=clamp(h*(.010+.022*s*s)*sc/-mv.z*1.6,0.0,h*.03); gl_Position=projectionMatrix*mv; }',
      fragmentShader: 'uniform sampler2D map; uniform float k; varying float a; void main(){ float d=texture2D(map,gl_PointCoord).a; gl_FragColor=vec4(vec3(.92,.95,1.0)*d*a*k,d*a*k); }',
    })
    const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 12
    return { pts, m }
  }, [])

  const controls = useMemo(() => {
    const c = new CameraControls(camera, gl.domElement)
    c.smoothTime = 0.32; c.draggingSmoothTime = 0.1; c.minDistance = 2; c.maxDistance = 60; c.dollySpeed = 0.7
    c.mouseButtons.left = CameraControls.ACTION.ROTATE; c.mouseButtons.right = CameraControls.ACTION.TRUCK; c.mouseButtons.wheel = CameraControls.ACTION.DOLLY; c.mouseButtons.middle = CameraControls.ACTION.TRUCK
    return c
  }, [camera, gl])

  const st = useRef({
    t: 0, frames: 0, fit: 1, set: null as RoomSet | null, env: null as THREE.WebGLRenderTarget | null, /** 着色器已按此尺寸编译的环境反射，以及 env 实际的尺寸 */ envSize: TIERS[useQuality.getState().tier].env, envOf: 0, dirtyEnv: true, envAt: 0, hash: '', cableHash: '',
    void_: 0, fan: 0, spinA: 0, pose: room().pose === 'horizontal' ? 1 : 0, led: 0, ledC: new THREE.Color(), explode: 0, cur: { p: new V3(0, 12, 20), q: new THREE.Quaternion(), fov: 32 }, from: null as null | { p: THREE.Vector3; q: THREE.Quaternion; fov: number; t: number; d: number }, lastKey: '',
    look: { yaw: 0, pitch: 0, vy: 0, vp: 0, drag: false }, op: 0, spin: { dx: 0, dy: 0, vx: 0, vy: 0, drag: false }, partQ: new THREE.Quaternion(), iso: 0, padK: [0, 0], padP: [new V3(), new V3()], padQ: [new THREE.Quaternion(), new THREE.Quaternion()], padInit: false,
    held: '' as string, back: 0, phase: 'shelf', pt: 0, boxP: new V3(), boxQ: new THREE.Quaternion(), openK: 0, flipK: 0, discP: new V3(), discQ: new THREE.Quaternion(), dragDisc: null as null | THREE.Vector3, boxSpin: { x: 0, y: 0, vx: 0, vy: 0 },
    drag: null as null | { kind: Movable; off: THREE.Vector3 }, flash: 0, wasIntro: false, pads: [false, false], bootAt: 0, demoT: 0, ready: false, tvK: 1, lit: 0, breath: 0, adapt: -1, envAd: 0, canBake: false, job: 0, still: 0, sig: [] as number[], sigS: '', grip: [0, 1].map(() => ({ dip: 0, pull: 0, lx: 0, ly: 0, k: 0 })), dip: 0, dofS: 0, bounds: new Map<string, THREE.Box3>(), rig: '', padT: 0, gi: null as Awaited<ReturnType<typeof loadGi>>,
  }).current

  /* ———— 视角预设 ———— */
  const setView = (az: number, el: number, r: number, x: number, y: number, z: number, anim: boolean) => {
    controls.normalizeRotations()
    let a = az * D2R; a += Math.round((controls.azimuthAngle - a) / (Math.PI * 2)) * Math.PI * 2
    controls.setTarget(x, y, z, anim); controls.rotateTo(a, Math.PI / 2 - el * D2R, anim); controls.dollyTo(r * st.fit, anim); controls.setFocalOffset(0, 0, 0, anim)
  }
  const tdModel = (m: Room): Teardown => (m.teardownOf === 'pad' ? W.pads[0] : m.teardownOf === 'tv' ? W.tv : W.con)
  const tdBase = (m: Room) => (m.teardownOf === 'pad' ? v3.set(PP.x, PP.y, PP.z) : m.teardownOf === 'tv' ? v3.set(0, R.table, -21.9) : v3.set(CP.x, R.table, CP.z)).clone()
  const homeView = (anim = true) => setView(...SHOT[room().env], anim)
  /** 主机拆开后的取景 [距离, 横移, 纵移]：显示界面时让开左侧列表和右上角小窗，纯净展示时铺满画面 */
  const TD = [[27.6, -0.15, 0.42], [23, 0.06, -0.04]]
  const teardownView = (anim: boolean) => {
    const m = room(), t = tdModel(m), b = tdBase(m), e = m.explode, pad = m.teardownOf === 'pad', isTv = m.teardownOf === 'tv'
    st.dofS = 0; setView(pad ? 28 : isTv ? lerp(-34, -48, e) : lerp(-38, -33, e), pad ? 30 : isTv ? 6 : lerp(7, 11, e), pad ? lerp(8.4, 17, e) : isTv ? lerp(54, 60, e) : lerp(16.4, TD[+m.clean][0], e), b.x + t.center.x + (pad ? 0 : isTv ? 0.6 * e : TD[+m.clean][1] * e), b.y + t.center.y + (pad ? lerp(-0.06, 0.4, e) : isTv ? lerp(-0.5, 0.5, e) : lerp(-0.13, TD[+m.clean][2], e)), b.z + t.center.z, anim)
  }
  const resetView = () => { const m = room(); if (m.view === 'teardown') m.isolated ? focusPart(m.isolated) : teardownView(true); else if (m.view === 'free') homeView(true); else { st.look.yaw = st.look.pitch = 0 } }
  const focusPart = (id: string) => {
    st.partQ.identity(); Object.assign(st.spin, { dx: 0, dy: 0, vx: 0, vy: 0 })
    requestAnimationFrame(() => { const p = tdModel(room()).parts.get(id); if (!p) return; const sp = new THREE.Box3().setFromObject(p.obj).getBoundingSphere(new THREE.Sphere()); controls.setTarget(sp.center.x, sp.center.y, sp.center.z, true); controls.dollyTo(Math.max(1.5, sp.radius * 7.6 * st.fit), true) })
  }

  /* ———— 画质与房间 ———— */
  const tier = useQuality((s) => s.tier), scaleQ = useQuality((s) => s.scale)
  const free = (o: THREE.Object3D) => o.traverse((x) => { const m = x as THREE.Mesh; if (m.isMesh) m.geometry.dispose() })
  const rebuild = async () => {
    const job = ++st.job, env = room().env, [baked] = await Promise.all([loadGi(env), loadRoomAssets(env)]); if (job !== st.job) return
    const m = room(), cfg = TIERS[useQuality.getState().tier], first = !st.set
    const set = buildRoom(m.env, m.time, cfg); attach(set, baked)
    const kind = m.env === 'white' ? 'white' : m.env === 'wood' ? 'wood' : 'dark', nr = W.rack.group.userData.m !== kind ? buildRack(kind as 'dark') : null
    const plant = nr && buildPlant(m.env === 'white' ? 'white' : m.env === 'wood' ? 'clay' : 'dark')
    const swap = () => {
      if (job !== st.job) { set.dispose(); if (nr) free(nr.group); if (plant) free(plant); return } // 期间又换了房间：丢弃这一份
      if (st.set) { scene.remove(st.set.group); st.set.dispose() }
      if (st.envSize !== cfg.env) { st.envSize = cfg.env; st.envAt = -1 } // 新尺寸的着色器已就绪，当帧就重取反射
      st.set = set; st.gi = baked; scene.add(set.group); if (room().time !== m.time) set.setTime(room().time)
      if (nr && plant) {
        const old = W.rack.group; [...W.discs.boxes.values()].forEach((b, i) => nr.slots[i].add(b)); nr.group.userData = { kind: 'shelf', m: kind }; W.props.remove(old); free(old); W.props.add(nr.group); W.rack = nr; W.place.shelf = nr.group
        ;[...W.place.plant.children].forEach((c) => { W.place.plant.remove(c); free(c) }); W.place.plant.add(plant)
      }
      st.dirtyEnv = true; st.hash = ''; st.flash = first ? 0 : 1; layout()
    }
    if (first || warm.current < 2) { swap(); return }
    const g = new THREE.Group(); g.add(set.group); if (nr && plant) g.add(nr.group, plant)
    // 画质档位改变时，房间以外的物体（主机、电视、手柄、双手…）也要按新的反射尺寸编译
    const tex = st.envSize !== cfg.env ? W.studio.env('black', cfg.env) : null
    // 首次切到某一档可能要十几秒：期间照常显示旧画面，并告诉用户正在准备
    let told = false; const tip = tex ? setTimeout(() => { told = true; toast(`正在准备「${cfg.zh}」画质，好了会自动换上`, 'speed') }, 1500) : undefined
    Promise.all([W.pipe.prep(g, scene, camera, tex, tex ? 30000 : 6000), tex && W.pipe.prep(scene, scene, camera, tex, 30000)]).catch((e) => console.warn('房间预编译失败，直接切换', e)).finally(() => { clearTimeout(tip); g.clear(); const ok = job === st.job; swap(); if (told && ok) toast(`已换上「${cfg.zh}」画质`, 'speed') })
  }
  const layout = () => {
    const m = room(), half = (m.tvSize / 65) * (SCR.w / 2)
    for (const k of Object.keys(HOME) as Movable[]) {
      const h = HOME[k], o = m.offsets[k]; let x = o ? o[0] : h.p[0]
      if (!o && (k === 'console' || k === 'dock') && m.tvMount === 'stand') { const lim = half + (k === 'dock' ? 2.1 : m.pose === 'horizontal' ? 2 : 0.75); x = Math.sign(x) * Math.max(Math.abs(x), lim) }
      W.place[k].position.set(clamp(x, h.x[0] - 1, h.x[1] + 1), h.p[1], o ? o[1] : h.p[2]); W.place[k].rotation.y = h.ry
    }
    const s = m.tvSize / 65, wall = m.tvMount === 'wall'
    W.tv.root.scale.setScalar(s); W.tv.mount(wall); W.tv.root.position.set(0, wall ? 10.4 - 4.91 * s : R.table, wall ? R.z0 + 0.62 + 0.62 * s : -21.9)
    st.hash = ''; st.cableHash = ''
  }
  useEffect(() => { void rebuild() }, [tier])
  useEffect(() => useRoom.subscribe((a, b) => {
    if (a.env !== b.env) { void rebuild(); bump('env:' + a.env); fire('env:' + a.env); if (a.view === 'free' && !a.held) homeView(true) }
    else if (a.time !== b.time) { st.set?.setTime(a.time); st.dirtyEnv = true; st.flash = 1 }
    if (a.offsets !== b.offsets || a.tvSize !== b.tvSize || a.tvMount !== b.tvMount || a.pose !== b.pose) layout()
    if (a.color !== b.color) W.con.setColor(a.color)
    if (a.rgb !== b.rgb || a.rgbLevel !== b.rgbLevel || a.lampLevel !== b.lampLevel) st.dirtyEnv = true
    if (a.explode !== b.explode && a.view === 'teardown' && !a.isolated) teardownView(true)
    if (a.explode > 0.98 && b.explode <= 0.98) fire('sys:exploded')
    if (a.clean !== b.clean && a.view === 'teardown' && b.view === 'teardown' && a.teardownOf === 'console' && !a.isolated && a.explode > 0.5) { const p = TD[+a.clean], q = TD[+b.clean], c = controls.getTarget(new THREE.Vector3()); controls.moveTo(c.x + (p[1] - q[1]) * a.explode, c.y + (p[2] - q[2]) * a.explode, c.z, true); controls.dollyTo((controls.distance * p[0]) / q[0], true) } // 保留用户转到的角度，只平移和推拉
    if (a.isolated !== b.isolated && a.view === 'teardown') { if (a.isolated) focusPart(a.isolated); else teardownView(true) }
    if (a.teardownOf !== b.teardownOf && a.view === 'teardown') { W.con.highlight(null); W.pads[0].highlight(null); W.tv.highlight(null); setRoom({ part: null, isolated: null, hoverPart: null, explode: 0 }); st.explode = 0; teardownView(false) }
    if (a.intro !== b.intro && a.intro) { W.intro.tl.time(a.introT); st.bootAt = 0 }
  }), [])
  useEffect(() => {
    const s = TIERS[tier]
    for (const l of [W.sun, W.spot]) { const k = l === W.sun ? s.shadow : Math.min(2048, s.shadow); l.shadow.mapSize.set(k, k); l.shadow.map?.dispose(); l.shadow.map = null as any }
    gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFShadowMap; gl.shadowMap.autoUpdate = false; st.hash = ''
  }, [tier])
  useEffect(() => {
    const cfg = TIERS[tier], dpr = Math.min(window.devicePixelRatio || 1, cfg.dpr) * (cfg.dpr < 1 ? cfg.dpr : 1) * scaleQ
    gl.setPixelRatio(dpr); gl.setSize(size.width, size.height, false); W.pipe.configure(size.width * dpr, size.height * dpr, cfg); W.studio.resize(cfg.reflect); st.still = 0
    st.fit = Math.max(1, 1.6 / (size.width / size.height)); camera.aspect = size.width / size.height
  }, [size.width, size.height, tier, scaleQ])

  /* ———— 环境反射：直接从当前房间中心采样六面，再做预过滤 ———— */
  const bakeRoom = () => {
    const set = st.set; if (!set) return
    const n = st.envSize, same = st.envOf === n, rt = new THREE.WebGLCubeRenderTarget(n, { type: THREE.HalfFloatType, generateMipmaps: false }), cc = new THREE.CubeCamera(0.3, 1600, rt), hide = [W.con.root, ...W.pads.map((p) => p.root), W.discs.hero, W.discs.disc, dust.pts, W.studio.group], vis = hide.map((o) => o.visible)
    hide.forEach((o) => { o.visible = false }); set.group.visible = W.props.visible = true
    cc.position.copy(GI.giEye.value); scene.add(cc); cc.updateMatrixWorld()
    const tm = gl.toneMapping; gl.toneMapping = THREE.NoToneMapping; const old = st.env; scene.environment = old && same ? old.texture : W.studio.env('black', n); scene.environmentIntensity = old && same ? 0.8 : 0; scene.environmentRotation.set(0, 0, 0)
    const kR = set.planes.map((x) => x.p.u.kRf.value); set.planes.forEach((x) => { x.p.u.kRf.value = 0 })
    cc.update(gl, scene); set.planes.forEach((x, i) => { x.p.u.kRf.value = kR[i] })
    const pm = new THREE.PMREMGenerator(gl); st.env = pm.fromCubemap(rt.texture); st.envOf = n; if (old && !same) st.dirtyEnv = true; /* 换尺寸后的第一次没有二次反射，稍后再取一次 */ pm.dispose(); rt.dispose(); old?.dispose(); scene.remove(cc); gl.toneMapping = tm
    hide.forEach((o, i) => { o.visible = vis[i] })
  }

  /* ———— 屏幕平面 → 视口像素，写入电视 DOM 的 matrix3d ———— */
  const project = (blend: number, m: Room) => {
    const el = rig.tv, h = rig.host
    if (!el || !h) return
    const cw = h.clientWidth, ch = h.clientHeight, w = 1920, hh = 1080
    if (!cw || !ch) return
    if (m.view === 'teardown' && st.void_ > 0.5 && !m.intro) { // 拆解时缩成右上角画中画，游戏继续运行
      if (m.clean) { el.style.visibility = 'hidden'; return }
      const k = Math.min(cw * 0.2, 340) / w, x = cw - w * k - 20, y = 78
      el.style.transform = `translate(${x}px,${y}px) scale(${k})`; el.style.visibility = m.tvOn && m.power !== 'off' && m.power !== 'sleep' ? 'visible' : 'hidden'; h.style.zIndex = '4'; h.style.background = 'transparent'; h.style.pointerEvents = 'none'; el.dataset.pip = '1'; return
    }
    if (el.dataset.pip) { delete el.dataset.pip; h.style.background = ''; h.style.pointerEvents = '' }
    const k = Math.min(cw / w, ch / hh), fx = (cw - w * k) / 2, fy = (ch - hh * k) / 2
    h.style.zIndex = blend > 0 ? '4' : '0'
    if (blend >= 1) { el.style.transform = `translate(${fx}px,${fy}px) scale(${k})`; el.style.visibility = 'visible'; return }
    const a = W.tv.anchor; a.updateWorldMatrix(true, false)
    v1.setFromMatrixPosition(a.matrixWorld); v2.set(0, 0, 1).transformDirection(a.matrixWorld)
    const facing = v2.dot(v3.copy(camera.position).sub(v1)) > 0
    m1.set(cw / 2, 0, 0, cw / 2, 0, -ch / 2, 0, ch / 2, 0, 0, 0, 0, 0, 0, 0, 1).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse).multiply(a.matrixWorld).multiply(m2.set(SCR.w / w, 0, 0, -SCR.w / 2, 0, -SCR.h / hh, 0, SCR.h / 2, 0, 0, 1, 0, 0, 0, 0, 1))
    const e = m1.elements, front = [[0, 0], [w, 0], [0, hh], [w, hh]].every(([x, y]) => e[3] * x + e[7] * y + e[15] > 0.05)
    if ((!facing || !front || !W.tv.screen.visible || !W.tv.root.visible) && blend === 0) { el.style.visibility = 'hidden'; return }
    el.style.visibility = 'visible'
    const i = 1 / e[15], o = [e[0] * i, e[1] * i, 0, e[3] * i, e[4] * i, e[5] * i, 0, e[7] * i, 0, 0, 1, 0, e[12] * i, e[13] * i, 0, 1]
    if (blend > 0) { const t = [k, 0, 0, 0, 0, k, 0, 0, 0, 0, 1, 0, fx, fy, 0, 1]; for (let q = 0; q < 16; q++) o[q] = lerp(o[q], t[q], blend) }
    el.style.transform = `matrix3d(${o.map((x) => x.toFixed(8)).join(',')})`
  }

  /* ———— 指针交互 ———— */
  useEffect(() => {
    const el = gl.domElement, ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane()
    ;(ray as any).firstHitOnly = true
    let down: null | { x: number; y: number; btn: number; what: Pick | null; moved: boolean; t: number } = null, last = { x: 0, y: 0 }, queued: PointerEvent | null = null
    type Pick = { kind: string; id?: string; d: number; p: THREE.Vector3; slot?: number }
    const cast = (x: number, y: number) => { const r = el.getBoundingClientRect(); ndc.set(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2); ray.setFromCamera(ndc, camera) }
    const shown = (o: THREE.Object3D | null) => { while (o) { if (!o.visible) return false; o = o.parent } return true }
    const up = (o: THREE.Object3D | null, k: string) => { while (o && o.userData[k] == null) o = o.parent; return o }
    const pick = (): Pick | null => {
      const m = room()
      if (m.view === 'teardown') { const h = ray.intersectObject(tdModel(m).root, true).filter((x) => shown(x.object)).find((x) => up(x.object, 'part')); return h ? { kind: 'part', id: up(h.object, 'part')!.userData.part, d: h.distance, p: h.point } : null }
      const out: Pick[] = []
      const hit = (o: THREE.Object3D[], kind: string, f?: (h: THREE.Intersection) => Partial<Pick>) => { const h = ray.intersectObjects(o, true).filter((x) => shown(x.object))[0]; if (h) out.push({ kind, d: h.distance, p: h.point, ...f?.(h) }) }
      if (m.held) { if (W.discs.disc.visible) hit([W.discs.disc], 'disc'); hit([W.discs.hero], 'hero') }
      W.pads.forEach((p, i) => { if (!p.root.visible) return; if (st.padK[i] > 0.5) hit(p.hits, 'btn', (h) => ({ id: h.object.name, slot: i })); hit([p.set.g('front'), p.set.g('deck')], 'pad', () => ({ slot: i })) })
      hit(W.con.hits, 'conBtn', (h) => ({ id: h.object.name })); hit([W.con.set.g('core'), W.con.set.g('shellLU'), W.con.set.g('shellLL'), W.con.set.g('shellRU'), W.con.set.g('shellRL')], 'console')
      hit([W.tv.screen], 'tv'); hit([...W.discs.boxes.values()], 'box', (h) => ({ id: up(h.object, 'box')!.userData.box }))
      for (const k of ['soundbar', 'dock', 'shelf', 'plant'] as const) if (m.arrange || k === 'dock') hit([W.place[k]], k)
      out.sort((a, b) => a.d - b.d)
      const b = out[0]; if (!b) return null
      if (b.kind === 'console' || b.kind === 'conBtn') { // 机身按键很小：在屏幕上离得足够近就算点中
        const r = el.getBoundingClientRect(); let best = b.kind === 'conBtn' ? 0 : 11, id = b.id
        for (const h of W.con.hits) { h.getWorldPosition(v1); if (v1.distanceTo(b.p) > 0.6) continue; v1.project(camera); const d = Math.hypot((v1.x - ndc.x) * r.width, (v1.y - ndc.y) * r.height) / 2; if (d < best) { best = d; id = h.name } }
        return id ? { ...b, kind: 'conBtn', id } : b
      }
      const c = out.find((x) => x.kind === 'btn' && x.d - b.d < 0.35); return c && (b.kind === 'pad' || b.kind === 'btn') ? c : b
    }
    /** 把点击转交给电视里的系统界面 */
    const forward = (x: number, y: number) => {
      const old = el.style.pointerEvents; el.style.pointerEvents = 'none'; const layer = document.querySelector<HTMLElement>('.ui'), lo = layer?.style.pointerEvents ?? ''
      const t = document.elementFromPoint(x, y) as HTMLElement | null; el.style.pointerEvents = old; if (layer) layer.style.pointerEvents = lo
      if (t && t.closest('[data-tv-os]') && t !== document.querySelector('[data-tv-os]')) { t.click(); return true }
      return false
    }
    const onPlane = (y: number) => { plane.set(v1.set(0, 1, 0), -y); const p = new V3(); return ray.ray.intersectPlane(plane, p) ? p : null }
    let pressed: { b: BtnName; slot: number; x: number; y: number } | null = null
    const onDown = (e: PointerEvent) => {
      const m = room()
      st.demoT = 0; if (m.demo) setRoom({ demo: false })
      last = { x: e.clientX, y: e.clientY }; cast(e.clientX, e.clientY)
      const w = m.intro || e.button !== 0 ? null : pick()
      down = { x: e.clientX, y: e.clientY, btn: e.button, what: w, moved: false, t: performance.now() }
      if (m.intro) return
      if (m.view === 'teardown') { if (m.isolated && e.button === 0) { controls.enabled = false; st.spin.drag = true; st.spin.vx = st.spin.vy = 0 } return }
      if (e.button !== 0) return
      if (w?.kind === 'btn') { pressed = { b: w.id as BtnName, slot: w.slot!, x: e.clientX, y: e.clientY }; hub.press(pressed.b, 1, pressed.slot); sfx('click'); controls.enabled = false }
      else if (w?.kind === 'disc' && m.discPhase === 'disc') { st.dragDisc = W.discs.disc.position.clone(); controls.enabled = false }
      else if (w?.kind === 'hero') { controls.enabled = false }
      else if (m.arrange && w && w.kind in HOME) { const k = w.kind as Movable, p = onPlane(HOME[k].p[1]); if (p) { st.drag = { kind: k, off: W.place[k].position.clone().sub(p) }; controls.enabled = false } }
      else if (m.view === 'sofa') st.look.drag = true
    }
    const onMove = (e: PointerEvent) => {
      const m = room(), dx = e.clientX - last.x, dy = e.clientY - last.y
      queued = e
      if (!down) return
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) down.moved = true
      last = { x: e.clientX, y: e.clientY }
      if (m.view === 'teardown' && m.isolated && st.spin.drag) { st.spin.dx += dx; st.spin.dy += dy; return }
      if (pressed) { if (pressed.b === 'l3' || pressed.b === 'r3') { const x = clamp((e.clientX - pressed.x) / 46, -1, 1), y = clamp((e.clientY - pressed.y) / 46, -1, 1); if (down.moved) { hub.press(pressed.b, 0, pressed.slot); hub.stick(pressed.b === 'l3' ? 0 : 1, x, y, pressed.slot) } } return }
      cast(e.clientX, e.clientY)
      if (st.dragDisc) { camera.getWorldDirection(v1); plane.setFromNormalAndCoplanarPoint(v1, st.dragDisc); const p = new V3(); if (ray.ray.intersectPlane(plane, p)) st.dragDisc.copy(p); return }
      if (down.what?.kind === 'hero') { st.boxSpin.vx = dx * 0.6; st.boxSpin.vy = dy * 0.6; st.boxSpin.x += dx * 0.01; st.boxSpin.y += dy * 0.01; return }
      if (st.drag) { const h = HOME[st.drag.kind], p = onPlane(h.p[1]); if (p) { p.add(st.drag.off); const o = { ...m.offsets, [st.drag.kind]: [clamp(p.x, ...h.x), clamp(p.z, ...h.z)] as [number, number] }; setRoom({ offsets: o }) } return }
      if (st.look.drag) { st.look.yaw = clamp(st.look.yaw + dx * 0.0016, -1.1, 1.1); st.look.pitch = clamp(st.look.pitch + dy * 0.0014, -0.42, 0.5) }
    }
    const release = () => { if (pressed) { if (pressed.b === 'l3' || pressed.b === 'r3') hub.stick(pressed.b === 'l3' ? 0 : 1, 0, 0, pressed.slot); hub.press(pressed.b, 0, pressed.slot); pressed = null } st.spin.drag = false; st.look.drag = false; st.drag = null; controls.enabled = room().view === 'free' || room().view === 'teardown' }
    const onUp = (e: PointerEvent) => {
      const d = down, m = room(); down = null
      if (st.dragDisc && d) { // 松手：离光驱口足够近就吸入
        W.con.slot.getWorldPosition(v1).project(camera); const r = el.getBoundingClientRect(), sx = (v1.x * 0.5 + 0.5) * r.width + r.left, sy = (0.5 - v1.y * 0.5) * r.height + r.top
        st.dragDisc = null; release(); if (Math.hypot(sx - e.clientX, sy - e.clientY) < Math.max(90, r.height * 0.14)) insert(); else if (d.moved) toast('把光盘拖到主机正面的光驱口', 'disc'); return
      }
      const wasPress = !!pressed; release()
      if (!d || d.btn !== 0 || m.intro || wasPress) return
      if (d.moved) return
      cast(e.clientX, e.clientY)
      const w = d.what
      if (m.view === 'teardown') { if (m.isolated || m.clean) return; setRoom({ part: w?.id ?? null }); if (w) sfx('tick'); return } // 单独查看时点空白处不退出
      if (m.arrange) return
      if (!w) { if (m.panel) setRoom({ panel: null }); return }
      if (w.kind === 'conBtn') { sfx('click'); w.id === 'power' ? pressPower() : eject() }
      else if (w.kind === 'console') setRoom({ panel: m.panel === 'console' ? null : 'console' })
      else if (w.kind === 'box') pickBox(w.id!)
      else if (w.kind === 'hero') { if (m.discPhase === 'open') takeDisc() }
      else if (w.kind === 'pad' || w.kind === 'dock') { if (m.view === 'free') setRoom({ padView: !m.padView }) }
      else if (w.kind === 'tv') { if (!forward(e.clientX, e.clientY)) { if (!m.tvOn) setRoom({ tvOn: true }); else if (m.power === 'off' || m.power === 'sleep') powerOn(); else if (m.front && m.session) setRoom({ view: 'full', lastRoomView: m.view === 'sofa' ? 'sofa' : 'free' }) } }
    }
    const TIPS: Record<string, string> = { console: '主机 · 点击打开控制面板', tv: '', pad: '手柄 · 点击拿起 / 放回', dock: '手柄充电底座', soundbar: '条形音响', shelf: '光盘收纳架', plant: '绿植', hero: '拖动旋转盒子', disc: '按住光盘，拖到主机光驱' }
    const hover = () => {
      const e = queued; if (!e) return; queued = null
      const m = room(), tip = rig.tip
      if (m.intro || m.view === 'full' || rig.flat || (down && e.buttons)) { if (tip) tip.style.opacity = '0'; return }
      if (e.target !== el) { if (tip) tip.style.opacity = '0'; return }
      cast(e.clientX, e.clientY)
      const w = pick(); let s = ''
      if (m.view === 'teardown') { const id = m.clean ? null : w?.id ?? null; if (id !== m.hoverPart) setRoom({ hoverPart: id }); el.style.cursor = m.isolated ? 'grab' : id ? 'pointer' : 'grab' }
      else {
        s = !w ? '' : w.kind === 'box' ? `《${byId(w.id!).zh}》· 点击拿起` : w.kind === 'conBtn' ? (w.id === 'power' ? (m.power === 'on' ? '电源键 · 睡眠' : '电源键 · 开机') : '弹出键') : w.kind === 'btn' ? '' : m.arrange && w.kind in HOME ? `拖动移动${HOME[w.kind as Movable].zh}` : TIPS[w.kind] ?? ''
        el.style.cursor = w && (w.kind !== 'soundbar' && w.kind !== 'plant' && w.kind !== 'shelf' || m.arrange) ? (w.kind === 'disc' || w.kind === 'hero' || m.arrange ? 'grab' : 'pointer') : 'grab'
      }
      if (tip) { tip.style.opacity = s ? '1' : '0'; if (s) { tip.textContent = s; tip.style.transform = `translate(${Math.min(e.clientX + 16, innerWidth - 220)}px,${e.clientY + 18}px)` } }
    }
    const dbl = () => { const m = room(); if (!m.intro && m.view !== 'full' && !m.held && st.padK[0] < 0.5) resetView() }
    const no = (e: Event) => e.preventDefault()
    const lost = () => { down = null; st.dragDisc = null; release() }
    el.addEventListener('pointerdown', onDown); addEventListener('pointermove', onMove); addEventListener('pointerup', onUp); addEventListener('pointercancel', lost); addEventListener('blur', lost); el.addEventListener('dblclick', dbl); el.addEventListener('contextmenu', no); el.addEventListener('mousedown', no)
    const iv = setInterval(hover, 45)
    return () => { clearInterval(iv); el.removeEventListener('pointerdown', onDown); removeEventListener('pointermove', onMove); removeEventListener('pointerup', onUp); removeEventListener('pointercancel', lost); removeEventListener('blur', lost); el.removeEventListener('dblclick', dbl); el.removeEventListener('contextmenu', no); el.removeEventListener('mousedown', no) }
  }, [])

  /* ———— 初始化与销毁 ———— */
  useEffect(() => {
    scene.add(dust.pts)
    rig.scene = scene; rig.resetView = resetView; rig.insertDisc = () => insert(); rig.eject = eject; rig.shotView = shotView
    rig.look = (id) => { if (room().view !== 'free') return; if (id === 'room') return homeView(true); if (id === 'tv') return setView(0, 3, 34, 0, 9, -21, true); const p = W.place[id].position; setView(id === 'shelf' ? -16 : id === 'console' ? 24 : 0, 8, id === 'plant' ? 34 : id === 'shelf' ? 21 : 12, p.x, p.y + (id === 'shelf' ? 4.7 : id === 'plant' ? 7 : 1.6), p.z, true) }
    W.con.setColor(room().color); W.con.setPose(st.pose); homeView(false); controls.update(0)
    if (import.meta.env.DEV || (window as any).__sgr) (window as any).__sgr3d = { W, st, camera, controls, scene, gl, rig }
    return () => { controls.dispose(); W.pipe.dispose(); st.set?.dispose(); st.env?.dispose(); W.studio.dispose(); W.intro.tl.kill(); scene.clear() }
  }, [])

  /* ———— 线缆：HDMI 与两根电源线 ———— */
  const updateCables = (k: number, m: Room) => {
    const c = W.con.root, back = (x: number, y: number) => W.con.body.localToWorld(v1.set(x, y, -1.02)).clone(), h = `${c.position.x.toFixed(2)},${c.position.z.toFixed(2)},${st.pose.toFixed(2)},${m.tvSize},${m.tvMount}`
    if (h !== st.cableHash) {
      st.cableHash = h; c.updateWorldMatrix(true, true); W.tv.root.updateWorldMatrix(true, true)
      const tvp = (p: THREE.Vector3) => W.tv.root.localToWorld(v2.copy(p)).clone(), z = -23.35, T = R.table
      const a = back(-0.07, 0.98), b = tvp(W.tv.ports.hdmi), pw = back(0.02, 0.44), tp = tvp(W.tv.ports.ac)
      const paths = [[a, a.clone().add(v3.set(0, 0, -0.5)), new V3(a.x * 0.75 + b.x * 0.25, T + 0.12, z + 0.3), new V3(b.x - 1.2, T + 0.16, z + 0.25), new V3(b.x - 0.12, b.y - 0.9, b.z - 0.42), new V3(b.x, b.y - 0.12, b.z - 0.34), b], [pw, pw.clone().add(v3.set(0, -0.05, -0.55)), new V3(pw.x - 0.6, T + 0.1, z + 0.1), new V3(pw.x - 1, T - 1.6, -23.8), new V3(pw.x - 1.2, 1.2, -23.85)], [tp, tp.clone().add(v3.set(0, -0.06, -0.34)), tp.clone().add(v3.set(0.1, -0.7, -0.45)), new V3(tp.x + 0.6, T + 0.1, z), new V3(tp.x + 0.8, T - 1.8, -23.8), new V3(tp.x + 1, 1.2, -23.85)]]
      W.cables.forEach((x, i) => { x.geometry.dispose(); x.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(paths[i], false, 'centripetal'), 90, i ? 0.055 : 0.065, 8) })
    }
    W.cables.forEach((x, i) => { x.visible = k > 0.01; const n = x.geometry.index?.count ?? 0, u = clamp(k * 1.25 - i * 0.12); x.geometry.setDrawRange(0, Math.floor((n * u) / 48) * 48) })
  }
  const poseParts = (t: Teardown, ex: (id: string, win: [number, number]) => number, ap: (id: string) => number, only: string | null) => {
    t.parts.forEach(({ info, obj }) => {
      const e = ex(info.id, info.win), a = ap(info.id), [x, y, z] = info.ex, q = 1 - a, l = Math.hypot(x, y, z) || 1, d = t.radius * 1.6
      obj.position.set(x * e + (x / l) * q * d, y * e + (y / l) * q * d + q * t.radius * 0.35, z * e + (z / l) * q * d); obj.rotation.set(q * 0.5, q * 0.7, 0); obj.scale.setScalar(0.55 + 0.45 * a)
      obj.visible = a > 0.004 && (!only || only === info.id)
    })
  }
  const INNER = ['fan', 'heatsink', 'shieldL', 'shieldR', 'apu', 'ram', 'board', 'ssd', 'psu', 'drive']
  const conDetail = (on: boolean) => { for (const id of INNER) if (!on) W.con.set.g(id).visible = false }
  const padDetail = (p: PadModel, on: boolean) => { if (!on) for (const id of ['pcb', 'battery', 'haptic']) p.set.g(id).visible = false; (p as any).liner.visible = !on; for (const i of (p as any).inners) i.visible = on }
  const PIV = useRef(new Map<string, { c: THREE.Vector3; r: number }>()).current

  /* ———————————— 每帧 ———————————— */
  const frame = (dtRaw: number) => {
    const m = room(), set = st.set
    if (!set) return null
    const cfg = TIERS[useQuality.getState().tier], dt = Math.min(dtRaw, 0.05), I = W.intro, S = I.S, intro = m.intro
    st.t += dt; st.frames++
    let dofA = 0, focus = 20, expo = 1
    const S3 = W.studio

    /* —— 开场推进 —— */
    if (intro) {
      let t = m.introT
      if (m.introPlaying) t = Math.min(INTRO_LEN, t + dt * m.introRate)
      I.tl.time(t)
      if (t !== m.introT) setRoom({ introT: t })
      if (t > 56.4 && m.power === 'off') powerOn()
      if (t >= INTRO_LEN) endIntro()
      st.wasIntro = true; dofA = S.dof; focus = S.r; expo = S.expo
    }
    const td = m.view === 'teardown' && !intro
    // 进出拆解：画面压暗 → 切换场景 → 渐亮
    st.void_ = intro ? (S.stage < 3 ? 1 : 0) : clamp(st.void_ + (td ? dt : -dt) / 0.7)
    const dark = intro ? S.stage < 3 : st.void_ > 0.5
    if (!intro) expo = smooth(Math.abs(st.void_ * 2 - 1))
    const tdA = td && dark, model = tdModel(m), only = tdA ? m.isolated : null, what = intro ? (['console', 'pad', 'tv', ''] as const)[S.stage] : dark ? m.teardownOf : ''
    const exT = td ? (m.isolated ? st.explode : m.explode) : 0 // 单独查看时冻结拆解进度，零件不会从镜头里跑掉
    st.explode = Math.abs(st.explode - exT) < 0.0004 ? exT : damp(st.explode, exT, 5.5, dt)

    /* —— 可见性 —— */
    set.group.visible = W.props.visible = !dark
    // 展示环境切换：先压暗再换景
    const wantS: StudioId = intro ? 'black' : m.studio; if (dark && S3.id !== wantS && !intro && st.void_ >= 1) { st.dip = clamp(st.dip + dt / 0.22); if (st.dip >= 1) S3.id = wantS } else { if (S3.id !== wantS) S3.id = wantS; st.dip = clamp(st.dip - dt / 0.3) }
    if (!intro) expo *= 1 - smooth(st.dip)
    S3.group.visible = dark; const floorY = what === 'pad' ? R.table - 1.2 : R.table - 0.01
    W.con.root.visible = !dark || what === 'console'; W.tv.root.visible = !dark || what === 'tv'
    if (intro && S.stage === 3) set.appear(S.room); else if (st.wasIntro && !intro) { set.appear(99); st.wasIntro = false }
    if (!dark) W.props.children.forEach((o, i) => { const k = intro ? smoother(range(S.room, 2.2 + i * 0.35, 3.4 + i * 0.35)) : 1; o.visible = k > 0.001; o.scale.setScalar(lerp(0.4, 1, k)); if (intro) o.position.y = HOME[o.userData.kind as Movable].p[1] + (1 - k) * 9 })

    /* —— 主机 —— */
    const con = W.con, wantPose = dark || intro ? 0 : m.pose === 'horizontal' ? 1 : 0
    if (st.pose !== wantPose) { st.pose = dark ? 0 : clamp(st.pose + Math.sign(wantPose - st.pose) * dt / 0.9); if (Math.abs(st.pose - wantPose) < 0.001) st.pose = wantPose; st.hash = ''; st.cableHash = '' }
    con.setPose(st.pose); con.standM.roughness = dark || intro ? 0.25 : 0.5 // 房间里离得远：放宽高光，避免细金属环闪烁成亮点
    const conEx = what === 'console' && !intro ? st.explode : 0
    if (intro && S.stage === 0) poseParts(con, (id) => S.e[id], (id) => S.a[id], null)
    else poseParts(con, (_i, w) => smoother(range(conEx, w[0], w[1])), () => 1, what === 'console' ? only : null)
    con.body.position.y += conEx * con.lift
    con.root.rotation.y = HOME.console.ry
    if (dark && !intro) con.root.position.set(CP.x, R.table, CP.z); else if (intro) con.root.position.set(CP.x, R.table, CP.z); else if (st.hash === '') layoutConsole(m)
    const conShut = intro && S.stage === 0 ? Object.values(S.e).every((e) => e < 0.004) && Object.values(S.a).every((a) => a > 0.996) : conEx < 0.0005 && !(what === 'console' && only)
    if (conShut && m.color !== 'clear') conDetail(false)
    con.liner.visible = conShut && !con.liner.userData.off
    // 风扇：关机后惯性渐停；LED 反映电源与工作状态
    const run = m.session?.phase === 'running' && m.front, wantFan = dark && !intro ? 0 : m.power === 'on' ? (run ? 1 : 0.38) : m.power === 'booting' || m.power === 'restarting' ? 0.75 : 0
    st.fan = damp(st.fan, intro && S.stage === 0 ? 0.25 : wantFan, wantFan > st.fan ? 1.4 : 0.42, dt); st.spinA += st.fan * dt * 26; con.fan.rotation.x = st.spinA
    con.roll(m.discPhase === 'loading' || m.discReading ? st.t * 14 : 0)
    if (st.frames % 6 === 0) hum(document.hidden ? 0 : st.fan, m.discReading ? 1 : m.disc && run ? 0.35 : 0)
    let li = 0
    if (intro) { li = S.led; col.set('#4a9bff') } else if (dark) { li = 0.8; col.set(m.power === 'sleep' ? '#ff8a2b' : '#3f92ff') } else if (m.power === 'sleep') { li = 0.72 + 0.28 * Math.sin(st.t * 1.5); col.set('#ff8a2b') } else if (m.power === 'booting' || m.power === 'restarting') { li = 0.55 + 0.45 * Math.sin(st.t * 4.2); col.set('#2f86ff') } else if (m.power === 'shutting') { li = 0.4; col.set('#ff8a2b') } else if (m.power === 'on') { if (m.discReading) { li = 0.6 + 0.4 * Math.sin(st.t * 19) * Math.sin(st.t * 7.3); col.set('#4a9bff') } else if (run) { li = 0.78 + 0.18 * Math.sin(st.t * 1.8); col.set('#5aa6ff') } else { li = 0.75; col.set('#cfe3ff') } }
    st.led = damp(st.led, li, 9, dt); st.ledC.lerp(col, 1 - Math.exp(-7 * dt)); con.setLed(st.ledC, st.led)
    con.highlight(tdA && what === 'console' && !only ? m.hoverPart ?? m.part : null)

    /* —— 电视 —— */
    const tv = W.tv, tvEx = what === 'tv' && !intro ? st.explode : 0
    if (dark) { tv.root.scale.setScalar(1); tv.root.position.set(0, R.table, -21.9); tv.mount(false); st.tvK = 0 } else if (st.tvK === 0) { st.tvK = 1; layout() }
    if (intro && S.stage === 2) poseParts(tv, (id) => S.te[id], (id) => S.ta[id], null); else poseParts(tv, (_i, w) => smoother(range(tvEx, w[0], w[1])), () => 1, what === 'tv' ? only : null)
    const tvClosed = intro ? S.stage === 3 || S.te.glass < 0.02 && S.ta.glass > 0.98 && S.te.panel < 0.02 : tvEx < 0.002 && !(what === 'tv' && only)
    tv.set.g('stand').visible &&= m.tvMount === 'stand' || dark
    tv.screen.visible = tvClosed; if (tvClosed) { tv.set.g('panel').visible = tv.set.g('glass').visible = false; tv.set.g('tcon').visible = tv.set.g('speaker').visible = false }
    tv.holeU.box.value = damp(tv.holeU.box.value, dark && !intro ? { gray: 0.95, black: 0.7, white: 1.6, living: 0.5 }[W.studio.id] : 0, 8, dt); tv.holeU.sheen.value = dark ? 1.1 : m.tvOn && m.power === 'on' ? 0.35 : 0.9
    tv.highlight(tdA && what === 'tv' && !only ? m.hoverPart ?? m.part : null)
    const sig = hasSignal(m), gameOn = m.tvOn && sig && m.power === 'on' && m.front && !!m.session
    if (st.frames % 2 === 0) updateLight(!m.tvOn ? 'off' : gameOn ? 'game' : !sig || m.power !== 'on' ? 'dim' : 'os', hero.id, 0.35 + 0.75 * m.tvBright, dt * 2)
    const lum = light.lum
    W.tvL.color.copy(light.avg).multiplyScalar(lum > 0.0005 ? 1 / lum : 0); W.tvL.intensity = dark ? 0 : Math.pow(lum, 0.8) * 7.5
    W.tv.anchor.updateWorldMatrix(true, false); W.tvL.position.setFromMatrixPosition(W.tv.anchor.matrixWorld); W.tvL.position.z += 0.05; W.tvL.width = SCR.w * tv.root.scale.x; W.tvL.height = SCR.h * tv.root.scale.x; W.tvL.rotation.set(0, Math.PI, 0)

    /* —— 手柄 —— */
    const joined = useHub.getState().joined, half = Math.tan((camera.fov * D2R) / 2)
    W.pads.forEach((p, i) => {
      const inPad = what === 'pad' && i === 0, hand = !dark && !intro && !m.held && ((m.view === 'sofa' && m.fpv !== 'clean') || (m.view === 'free' && m.padView)) && (i === 0 || joined[1])
      p.root.visible = !dark || inPad
      if (p.hold && (!hand && st.padK[i] < 0.01 || inPad)) p.hold.root.visible = false
      if (!p.root.visible) return
      const ex = inPad && !intro ? st.explode : 0
      if (inPad && intro) poseParts(p, (id) => S.pe[id], (id) => S.pa[id], null); else poseParts(p, (_k, w) => smoother(range(ex, w[0], w[1])), () => 1, inPad ? only : null)
      padDetail(p, inPad && (intro ? Object.values(S.pe).some((e) => e > 0.004) || S.pa.menu < 0.99 : ex > 0.0005 || !!only))
      p.highlight(tdA && inPad && !only ? m.hoverPart ?? m.part : null)
      p.apply(intro ? empty : hub.pads[i], dt)
      // 目标姿态：底座 / 手中 / 展示位
      if (inPad) { p.root.position.set(PP.x, PP.y, PP.z); p.root.quaternion.setFromAxisAngle(v1.set(1, 0, 0), intro ? 0.35 : lerp(0.35, 0, smooth(ex * 2))); p.root.scale.setScalar(1); st.padP[i].copy(p.root.position); st.padQ[i].copy(p.root.quaternion); st.padK[i] = 0; st.padInit = true; return }
      const slot = W.dock.slots[i]; slot.updateWorldMatrix(true, false)
      slot.getWorldPosition(v1); slot.getWorldQuaternion(q1)
      st.padK[i] = damp(st.padK[i], hand ? 1 : 0, 6, dt); if (Math.abs(st.padK[i] - (hand ? 1 : 0)) < 0.0015) st.padK[i] = hand ? 1 : 0
      const k = smooth(st.padK[i])
      if (k > 0) {
        const d = 2.02 / half, x = joined[1] ? (i ? 1.45 : -1.45) : 0, sh = i === 0 ? hub.shake : 0
        // 呼吸带来的缓慢起伏、手腕的细小游移，以及按键时手柄被压下的回弹
        const g = st.grip[i], b = hub.pads[i].b, a = hub.pads[i].a, calm = m.reduceMotion || !m.sway, w = calm ? 0 : 1, T = st.t + i * 1.7
        g.dip = damp(g.dip, Math.min(1, (b[0] + b[1] + b[2] + b[3] + b[12] + b[13] + b[14] + b[15]) * 0.7 + (b[4] + b[5]) * 0.4), 20, dt); g.pull = damp(g.pull, (b[6] + b[7]) * 0.5, 14, dt); g.lx = damp(g.lx, (a[0] + a[2]) * 0.5, 7, dt); g.ly = damp(g.ly, (a[1] + a[3]) * 0.5, 7, dt)
        const br = Math.sin(T * 1.45) + 0.25 * Math.sin(T * 2.9 + 0.6), wx = Math.sin(T * 0.53) + 0.5 * Math.sin(T * 1.17 + 1.3), wz = Math.sin(T * 0.41 + 2.1) + 0.5 * Math.sin(T * 0.97)
        v2.set(x + (Math.random() - 0.5) * sh * 0.05 + w * wx * 0.0045, -half * d * 0.7 + (Math.random() - 0.5) * sh * 0.05 + w * br * 0.009 - g.dip * 0.007, -d).applyQuaternion(st.cur.q).add(st.cur.p)
        q2.copy(st.cur.q).multiply(q3.setFromEuler(E3.set(0.92 + w * (br * 0.0035 + wz * 0.002) + g.dip * 0.006 - g.pull * 0.014 + g.ly * 0.008, (joined[1] ? (i ? -0.12 : 0.12) : 0) + w * wx * 0.003 - g.lx * 0.01, w * wz * 0.0035 - g.lx * 0.012)))
        // 双手：从画面下方伸入，握住手柄
        const on = m.fpv === 'hands' || (m.view === 'free' && m.padView && m.fpv !== 'pad'); const near = !st.from || st.from.t > 0.72; g.k = damp(g.k, on && hand && near ? 1 : 0, near ? 7 : 16, dt); // 镜头快到位时才伸手，途中看不到断开的袖口
        if (on) p.hold ??= buildHands(p.root); if (p.hold) { p.hold.root.visible = g.k > 0.01; if (p.hold.root.visible) { p.hold.update(hub.pads[i], dt, T, calm, 1 - smooth(g.k)) } }
        v1.lerp(v2, k); q1.slerp(q2, k); if (k < 1) v1.y += Math.sin(k * Math.PI) * 1.4
      }
      if (intro) { const f = smoother(S.padDock); v1.lerp(v2.set(i * 2 - 1, 16, 4), 1 - f); p.root.visible = f > 0.001 }
      p.root.position.copy(v1); p.root.quaternion.copy(q1)
      p.root.scale.setScalar(1)
    })
    const on1 = intro ? S.pad : m.power === 'on' || m.power === 'booting' ? 1 : m.power === 'sleep' ? 0.12 : 0
    W.pads[0].setLight(col.set('#2f7dff'), 0.25 + on1 * 2.1); W.pads[1].setLight(col.set('#ff3b3b'), 0.25 + (intro ? S.pad : joined[1] ? on1 : on1 * 0.25) * 2.1)
    W.dock.leds.forEach((l, i) => setGlow(l, null, (i === 0 || joined[1] ? 0.5 : 0.25) + 0.9 * on1 * (0.6 + 0.4 * Math.sin(st.t * 1.3 + i * 2))))

    /* —— 光盘 —— */
    discs(dt, m, dark || intro)

    /* —— 单独查看零件：按屏幕方向任意翻转，带惯性 —— */
    if (only && model.parts.has(only)) {
      const k = st.spin
      if (k.drag) { k.vx = damp(k.vx, (k.dx * 0.01) / Math.max(dt, 0.001), 18, dt); k.vy = damp(k.vy, (k.dy * 0.01) / Math.max(dt, 0.001), 18, dt) } else { k.vx = damp(k.vx, 0, 3.5, dt); k.vy = damp(k.vy, 0, 3.5, dt) }
      const ax = k.drag ? k.dx * 0.01 : k.vx * dt, ay = k.drag ? k.dy * 0.01 : k.vy * dt; k.dx = k.dy = 0
      st.partQ.premultiply(q1.setFromAxisAngle(v1.set(0, 1, 0).applyQuaternion(camera.quaternion), ax)).premultiply(q1.setFromAxisAngle(v1.set(1, 0, 0).applyQuaternion(camera.quaternion), ay)); if (m.autoRotate && !k.drag) st.partQ.premultiply(q1.setFromAxisAngle(v1.set(0, 1, 0), dt * 0.6)); st.partQ.normalize()
      const o = model.parts.get(only)!.obj, key = m.teardownOf + only
      if (!PIV.has(key)) { o.quaternion.identity(); o.updateWorldMatrix(true, true); const b = new THREE.Box3().setFromObject(o).getBoundingSphere(new THREE.Sphere()); PIV.set(key, { c: o.worldToLocal(b.center), r: b.radius }) }
      const { c, r } = PIV.get(key)!
      o.parent!.updateWorldMatrix(true, false); o.parent!.getWorldQuaternion(q2); o.quaternion.copy(q2).invert().multiply(st.partQ).multiply(q2)
      v1.copy(c).applyQuaternion(o.quaternion); o.position.add(v3.copy(c).sub(v1))
      const low = floorY + r + 0.15 - o.parent!.localToWorld(v3.copy(o.position).add(v1)).y // 抬到转一整圈也碰不到地面
      if (low > 0) o.position.add(v3.set(0, low, 0).applyQuaternion(q2.invert()))
    }
    updateCables(intro ? S.cable : dark ? 0 : 1, m); if (dark) W.cables.forEach((x) => { x.visible = false })

    /* —— 相机 —— */
    camera.up.set(0, 1, 0)
    const cur = st.cur
    if (intro) {
      const f = lerp(1, st.fit, smooth(range(S.r, 2, 9))), a = S.az * D2R, e = S.el * D2R, r = S.r * f
      cur.p.set(S.tx + Math.sin(a) * Math.cos(e) * r, S.ty + Math.sin(e) * r, S.tz + Math.cos(a) * Math.cos(e) * r); camera.position.copy(cur.p); camera.lookAt(S.tx, S.ty, S.tz); cur.q.copy(camera.quaternion); cur.fov = S.fov; st.lastKey = 'intro'; st.from = null
    } else {
      const key = tdA ? 'td' : m.held ? 'disc' : m.view === 'teardown' ? st.lastKey : m.view === 'full' ? (st.lastKey === 'free' || st.lastKey === 'disc' ? 'fullF' : st.lastKey.startsWith('full') ? st.lastKey : 'fullS') : m.demo ? 'demo' : m.view
      if (key !== st.lastKey) {
        if (key === 'td') { teardownView(false); controls.update(0); st.from = null } else if (st.lastKey === 'td') { st.from = null; if (key === 'free') { homeView(false); controls.update(0) } } else { st.from = { p: cur.p.clone(), q: cur.q.clone(), fov: cur.fov, t: 0, d: key.startsWith('full') || st.lastKey.startsWith('full') ? 1.05 : key === 'demo' ? 1.6 : 1.25 }; if (key === 'free' && st.lastKey === 'intro') { homeView(false); controls.update(0) } }
        st.lastKey = key; controls.enabled = key === 'free' || key === 'td'; if (key === 'free') { st.look.yaw = st.look.pitch = 0 }
      }
      let fov = FOVS[m.view], p = v1, q = q1
      if (key === 'free' || key === 'td') {
        controls.minDistance = key === 'td' ? 1.1 : 5; controls.maxDistance = key === 'td' ? 130 : 62; controls.dollyToCursor = key === 'td' && !m.isolated; controls.maxPolarAngle = key === 'td' ? 2.2 : 1.62
        if (m.autoRotate && !m.isolated) controls.rotate(dt * 0.24, 0, false)
        camera.fov = fov; controls.update(dt); if (key === 'td') camera.position.y = Math.max(camera.position.y, floorY + 0.1); else inside(controls.getTarget(v3), camera.position); p.copy(camera.position); q.copy(camera.quaternion)
      } else if (key === 'sofa' || key === 'demo') {
        if (key === 'demo') { fov = demoCam(p, q, dt) } else { const l = st.look; if (!l.drag) { l.yaw = damp(l.yaw, 0, 0.9, dt); l.pitch = damp(l.pitch, 0, 0.9, dt) } p.set(0, 11.2, 13.6); camera.position.copy(p); camera.lookAt(0, 9.1 * 0.62 + W.tvL.position.y * 0.25 + 0.6, -21.9); q.copy(camera.quaternion).premultiply(q2.setFromAxisAngle(v2.set(0, 1, 0), l.yaw)).multiply(q2.setFromAxisAngle(v2.set(1, 0, 0), l.pitch)); fov = 25 * Math.min(1.5, st.fit)
          // 镜头的呼吸起伏极轻微；游戏运行时保持静止，屏幕内容始终清晰
          st.breath = damp(st.breath, m.sway && !m.reduceMotion && !gameOn && !l.drag && !cfg.still ? 1 : 0, 2, dt); if (st.breath > 0.001) { p.y += st.breath * 0.014 * Math.sin(st.t * 1.45 - 0.5); q.multiply(q2.setFromEuler(E3.set(st.breath * 0.00022 * Math.sin(st.t * 1.45), st.breath * 0.00025 * Math.sin(st.t * 0.61), 0))) } }
      } else if (key === 'disc') {
        const c = con.root.position; p.set(c.x + 5.4 * st.fit, c.y + 3.7, c.z + 12.6 * st.fit); camera.position.copy(p); camera.lookAt(c.x + 1.35, c.y + 1.75, c.z); q.copy(camera.quaternion); fov = 30
      } else { // 推向电视：最终让屏幕恰好占满画面
        const a = tv.anchor, s = tv.root.scale.x, asp = camera.aspect; v2.setFromMatrixPosition(a.matrixWorld); const hN = Math.max(SCR.h * s, (SCR.w * s) / asp); p.set(v2.x, v2.y, v2.z + hN / 2 / Math.tan((fov * D2R) / 2)); q.identity()
      }
      if (st.from) { const f = st.from; f.t = Math.min(1, f.t + dt / f.d); const k = smoother(f.t); cur.p.lerpVectors(f.p, p, k); cur.q.slerpQuaternions(f.q, q, k); cur.fov = lerp(f.fov, fov, k); if (f.t >= 1) st.from = null } else { cur.p.copy(p); cur.q.copy(q); cur.fov = fov }
      camera.position.copy(cur.p); camera.quaternion.copy(cur.q)
      if (tdA) { focus = camera.position.distanceTo(controls.getTarget(v3)); dofA = st.dofS }
      if (m.held && !st.from && (m.discPhase === 'hand' || m.discPhase === 'open')) { dofA = 0.1; focus = Math.max(2, camera.position.distanceTo(W.discs.hero.position)) }
    }
    if (camera.fov !== cur.fov || st.frames < 3) camera.fov = cur.fov
    camera.near = dark ? clamp((intro ? S.r : focus) * 0.05, 0.03, 3) : 0.2; camera.far = dark ? 900 : 1700; camera.updateProjectionMatrix(); camera.updateMatrixWorld()

    /* —— 灯光 —— */
    lights(dt, m, dark, intro, !!only, st.envSize, what, floorY)
    /* —— 粒子与光束 —— */
    const du = dust.m.uniforms, dk = intro ? S.dust * (S.stage < 3 ? 0.4 : 0.3) : dark ? 0 : m.time === 'night' ? 0.22 : 0.12
    du.t.value = st.t; du.k.value = dk * 0.8; du.h.value = size.height * gl.getPixelRatio(); dust.pts.visible = cfg.dust > 0 && dk > 0.01; dust.pts.geometry.setDrawRange(0, cfg.dust)
    const sc = intro ? clamp(S.r / 16, 0.12, 1) : dark ? clamp(focus / 16, 0.2, 1) : 1; du.sc.value = sc; dark || intro && S.stage < 3 ? du.c.value.set(intro ? S.tx : 0, intro ? S.ty : 8, intro ? S.tz : -18).copy(intro ? v1.set(S.tx, S.ty, S.tz) : controls.getTarget(v1)) : du.c.value.set(0, 9, -6)
    set.city?.update(st.t, size.height * gl.getPixelRatio()); if (!dark) set.tick.forEach((f) => f(st.t))

    /* —— 阴影按需更新 —— */
    const cp = con.root.position, h = `${dark}|${what}|${st.explode.toFixed(3)}|${intro ? m.introT.toFixed(2) : ''}|${only}|${only ? st.partQ.toArray().map((x) => x.toFixed(3)) : ''}|${m.env}${m.time}|${st.pose.toFixed(3)}|${cp.x.toFixed(2)},${cp.z.toFixed(2)}|${JSON.stringify(m.offsets)}|${m.tvSize}${m.tvMount}|${m.color}|${st.padK.map((x) => (x > 0.99 ? 1 : x.toFixed(2)))}|${m.held}${m.discPhase}${st.back > 0 ? st.t : ''}|${m.held && st.pt < 2 ? st.t : ''}`
    if (h !== st.hash) { st.hash = h; gl.shadowMap.needsUpdate = true }
    /* —— 静止检测：画面完全不变时逐帧累积，约半秒后达到离线渲染的平滑度 —— */
    if (dark && !intro) {
      const pd = hub.pads[0], pk = pd.a.some((x) => x) || pd.b.some((x) => x); st.padT = pk ? 40 : Math.max(0, st.padT - 1)
      const e = camera.matrixWorld.elements, n = [...e, camera.fov, st.explode, st.led, st.ledC.r, st.ledC.b, st.iso, st.dip, st.fan, st.dofS, expo, W.pipe.scene.width, what === 'pad' ? pd.a[0] + pd.a[1] * 3 + pd.a[2] * 7 + pd.a[3] * 13 + pd.b.reduce((a, b, i) => a + b * (i + 1), 0) + (st.padT > 0 ? st.frames : 0) : 0], sS = h + (m.hoverPart ?? '') + (m.part ?? '') + S3.id
      const same = sS === st.sigS && n.length === st.sig.length && n.every((x, i) => Math.abs(x - st.sig[i]) < 2e-5 * Math.max(1, Math.abs(x) * 0.2)); st.sigS = sS; if (!same) st.sig = n
      st.still = same ? st.still + 1 : 0; if (st.still < REST) gl.shadowMap.needsUpdate = true
    } else if (cfg.still && !intro && !dark && m.view !== 'full' && !m.held && !st.from && !m.arrange) {
      // 摄影级：镜头停下后逐帧累积，抗锯齿、灯光半影与反射收敛到离线渲染的干净程度；车流会留下淡淡的光轨
      const calm = m.reduceMotion || !m.sway, busy = st.padK.some((k, i) => k > 0 && (k < 1 || !calm || hub.pads[i].b.some((x) => x > 0) || hub.pads[i].a.some((x) => x))), n = [...camera.matrixWorld.elements, camera.fov, expo, st.pose, st.led, st.adapt]
      const sS = `${h}|${m.rgb}${m.rgbLevel}${m.rgbFlow}${m.lampLevel}${m.tvOn}${m.power}${m.view}`, same = !busy && sS === st.sigS && n.length === st.sig.length && n.every((x, i) => Math.abs(x - st.sig[i]) < 2e-5 * Math.max(1, Math.abs(x))); st.sigS = sS; if (!same) st.sig = n
      st.still = same ? st.still + 1 : 0; if (st.still) gl.shadowMap.needsUpdate = true
    } else st.still = 0
    leader(m, tdA && !only ? m.hoverPart ?? m.part : null, model)

    /* —— 电视全屏铺平 —— */
    const wantFlat = !intro && m.view === 'full' && !st.from
    st.op = clamp(st.op + (wantFlat ? dt / 0.35 : -dt / 0.22)); const blend = intro ? 0 : smooth(st.op)
    gl.domElement.style.opacity = blend > 0 ? String(1 - blend) : '1'; gl.domElement.style.pointerEvents = m.view === 'full' ? 'none' : 'auto'
    project(blend, m); rig.flat = blend >= 1
    return { set, dofA, focus, expo, dark, what, floorY }
  }
  /** 零件相对自身原点的包围盒（合拢姿态，只算一次） */
  const boundsOf = (t: Teardown, id: string) => {
    const key = room().teardownOf + id, hit = st.bounds.get(key); if (hit) return hit
    const o = t.parts.get(id)!.obj; o.updateWorldMatrix(true, true); const b = new THREE.Box3().setFromObject(o); b.translate(v3.setFromMatrixPosition(o.matrixWorld).negate()); st.bounds.set(key, b); return b
  }
  /** 细线引线：从零件引到机身轮廓之外，文字不压住产品 */
  const leader = (m: Room, id: string | null, t: Teardown) => {
    const L = rig.leader; if (!L) return
    const p = id && !m.clean && !m.isolated ? t.parts.get(id) : null, cw = rig.host?.clientWidth ?? 0, ch = rig.host?.clientHeight ?? 0
    if (!p || !cw) { L.root.style.opacity = '0'; return }
    const rect = (pid: string) => { const b = boundsOf(t, pid), o = t.parts.get(pid)!.obj; o.getWorldPosition(v3); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (let i = 0; i < 8; i++) { v1.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).add(v3).project(camera); const x = (v1.x * 0.5 + 0.5) * cw, y = (0.5 - v1.y * 0.5) * ch; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) } return [x0, y0, x1, y1] }
    const b0 = rect(id!)[1], bb = boundsOf(t, id!), hd = v2.setFromMatrixPosition(camera.matrixWorld).sub(v3).normalize() // 引线端点落在零件朝向镜头的表面上
    const f = (v: number) => clamp(v * 1.3, -1, 1), cx = (bb.min.x + bb.max.x) / 2, shell = id!.startsWith('shell'); v1.set(cx + (bb.max.x - bb.min.x) / 2 * (shell ? Math.sign(cx) * 0.62 : f(hd.x) * 0.7), (bb.min.y + bb.max.y) / 2 + (bb.max.y - bb.min.y) / 2 * (st.explode > 0.3 ? 0.5 : 0.22), (bb.min.z + bb.max.z) / 2 + (bb.max.z - bb.min.z) / 2 * f(hd.z) * (shell ? 0.86 : 0.7)).add(v3).project(camera)
    const ax = (v1.x * 0.5 + 0.5) * cw, sy = (0.5 - v1.y * 0.5) * ch, key = m.teardownOf + id
    if (L.id !== key) { L.id = key; L.zh.textContent = p.info.zh; L.en.textContent = p.info.en; L.w = L.box.offsetWidth }
    let lx: number, ly: number, tx: number, ty: number, path: string
    if (st.explode > 0.3) { tx = ax; ty = sy; lx = clamp(ax, 260 + L.w / 2, cw - 24 - L.w / 2) - L.w / 2; ly = clamp(b0 - 78, 84, ch - 170); path = `M${tx} ${ty}V${ly + 46}` } else {
      let m0 = 1e9, m1x = -1e9; for (const [pid] of t.parts) { const r = rect(pid); m0 = Math.min(m0, r[0]); m1x = Math.max(m1x, r[2]) }
      const right = p.info.ex[0] * Math.cos(Math.atan2(camera.position.x - v3.x, camera.position.z - v3.z)) >= 0; tx = ax; ty = sy; lx = right ? Math.min(m1x + 70, cw - L.w - 24) : Math.max(m0 - 70 - L.w, 268); ly = clamp(ty - 70, 90, ch - 200); const ex = right ? lx - 10 : lx + L.w + 10; path = `M${tx} ${ty}L${tx + Math.sign(ex - tx) * Math.min(40, Math.abs(ex - tx))} ${ly + 23}H${ex}`
    }
    L.path.setAttribute('d', path); L.halo.setAttribute('d', path); L.dot.setAttribute('transform', `translate(${tx} ${ty})`); L.box.style.transform = `translate(${lx}px,${ly}px)`; L.root.style.opacity = '1'
  }
  /** 产品镜位：整机与近距离细节。[方位, 仰角, 距离, 目标 x, y, z（相对主体原点）, 景深] */
  const shotView = (id: string) => {
    const s = SHOTS[id], m = room(); if (!s) return
    if (m.isolated || m.explode > 0 || m.part) setRoom({ isolated: null, part: null, hoverPart: null, explode: 0 })
    if (m.teardownOf !== 'console') { requestAnimationFrame(() => { teardownView(true); controls.normalizeRotations(); if (id !== 'hero') { const a = s[0] * D2R; controls.rotateTo(a + Math.round((controls.azimuthAngle - a) / (Math.PI * 2)) * Math.PI * 2, Math.PI / 2 - (m.teardownOf === 'pad' ? 20 : 4) * D2R, true) } }); return }
    requestAnimationFrame(() => { const b = tdBase(room()); setView(s[0], s[1], s[2], b.x + s[3], b.y + 0.06 + s[4], b.z + s[5], true); st.dofS = s[6] })
  }
  /** 自由视角始终留在房间内：沿视线把相机拉回墙内 */
  const inside = (t: THREE.Vector3, c: THREE.Vector3) => {
    let k = 1; const f = (a: number, b: number, lo: number, hi: number) => { if (b > hi) k = Math.min(k, (hi - a) / (b - a)); if (b < lo) k = Math.min(k, (lo - a) / (b - a)) }
    f(t.x, c.x, -R.x + 1.2, R.x - 1.2); f(t.y, c.y, 0.8, R.h - 1.2); f(t.z, c.z, R.z0 + 1.4, R.z1 - 1.2)
    if (k < 1) c.lerpVectors(t, c, clamp(k, 0.05, 1))
  }
  const layoutConsole = (m: Room) => { void m; layout() }
  const endIntro = () => { W.intro.tl.time(INTRO_LEN); setRoom({ intro: false, introT: INTRO_LEN, view: 'sofa', lastRoomView: 'sofa' }); st.void_ = 0; if (room().power === 'off') powerOn() }

  /* ———— 产品展示模式：一组缓慢运镜循环 ———— */
  const DEMO = useMemo(() => [
    { d: 11, a: [30, 9, 46, 0, 8, -15], b: [-14, 7, 40, 0, 8.5, -18] }, { d: 8, a: [40, 10, 12, -9.8, 6.4, -21.2], b: [-24, 6, 9.6, -9.8, 6.5, -21.2] }, { d: 8, a: [-20, 14, 9.5, 9.9, 5.8, -20.9], b: [24, 20, 7.4, 9.9, 5.7, -20.9] },
    { d: 8, a: [-34, 6, 20, 23, 5.4, -20], b: [4, 7, 17, 23.4, 5.4, -20] }, { d: 9, a: [62, 10, 36, -14, 9, -4], b: [78, 6, 30, -22, 11, 0] }, { d: 10, a: [8, 4, 42, 0, 9, -21], b: [-4, 3, 27, 0, 9.2, -21] },
  ], [])
  const demoCam = (p: THREE.Vector3, q: THREE.Quaternion, dt: number) => {
    st.demoT += dt; let t = st.demoT % DEMO.reduce((a, x) => a + x.d, 0), i = 0; while (t > DEMO[i].d) t -= DEMO[i++].d
    const s = DEMO[i], k = smooth(t / s.d) * 0.4 + (t / s.d) * 0.6, [az, el, r, x, y, z] = s.a.map((v, j) => lerp(v, s.b[j], k)), a = az * D2R, e = el * D2R, f = r * st.fit
    p.set(x + Math.sin(a) * Math.cos(e) * f, y + Math.sin(e) * f, z + Math.cos(a) * Math.cos(e) * f); camera.position.copy(p); camera.lookAt(x, y, z); q.copy(camera.quaternion); return 32
  }

  /* ———— 灯光 ———— */
  const lights = (dt: number, m: Room, dark: boolean, intro: boolean, alone: boolean, envN: number, what: string, floorY: number) => {
    const { sun, spot, fill, cove, win, pl, hemi } = W, set = st.set!, M = set.mood, S = W.intro.S
    st.flash = damp(st.flash, 0, 4, dt); st.iso = Math.abs(st.iso - (alone ? 1 : 0)) < 0.004 ? (alone ? 1 : 0) : damp(st.iso, alone ? 1 : 0, 6, dt)
    if (dark) {
      st.rig = 'studio'; GI.giK.value = 0
      const kind = (what || 'console') as keyof typeof SUBJECT, sub = SUBJECT[kind], base = kind === 'pad' ? v2.set(PP.x, floorY, PP.z) : kind === 'tv' ? v2.set(0, floorY, -21.9) : v2.set(CP.x, floorY, CP.z)
      const c = intro ? v1.set(S.tx, S.ty, S.tz).clone() : alone ? controls.getTarget(v1).clone() : tdBase(m).add(tdModel(m).center), e = intro ? 0 : st.explode, far = intro ? clamp(S.r / (kind === 'tv' ? 26 : kind === 'pad' ? 4.4 : 8.2), 0.12, 2.3) : 1 + e * 1.1
      const open = intro ? Math.max(...Object.values(kind === 'console' ? S.e : kind === 'pad' ? S.pe : S.te)) : e
      W.studio.apply(W, scene, camera, { c, k: sub.k, y: floorY, key: intro ? S.key : 1 + 0.35 * e, rim: intro ? S.rim : 1 + 1.1 * e, env: intro ? S.env : 1, lift: e, alone: st.iso, size: envN, foot: [sub.foot[0], sub.foot[1], sub.foot[2], sub.foot[3] * (1 - Math.min(1, open * 1.6))], res: [W.pipe.scene.width, W.pipe.scene.height], base: base.clone(), far, span: intro ? 3.4 * Math.max(0.4, far) + open * 3 : 3.4 + e * 5, still: st.still })
      return
    }
    if (st.rig !== 'room') { // 从摄影棚回到房间：恢复房间灯位与阴影范围
      st.rig = 'room'; Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 34, bottom: -34, near: 1, far: 160 }); sun.shadow.camera.updateProjectionMatrix(); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.06; sun.shadow.radius = 1; spot.shadow.bias = -0.0004; spot.shadow.normalBias = 0.03; spot.shadow.radius = 4; spot.penumbra = 0.7; fill.penumbra = 0.8
      scene.environmentRotation.set(0, 0, 0); gl.shadowMap.needsUpdate = true
    }
    const on = intro ? 0.38 + 0.62 * smooth(range(S.room, 0.3, 3.2)) : 1, L = m.lampLevel / 0.7, f = 1 - st.flash * 0.6
    // 关灯后眼睛逐渐适应黑暗：曝光抬高，窗外的城市光和电视的反光显出房间轮廓，暗处不再死黑
    const dim = intro ? 0 : 1 - smooth(Math.min(1, (L + m.rgbLevel * 0.3 + (m.time === 'night' ? 0 : M.W.i * 0.35)) / 0.6)); st.adapt = st.adapt < 0 ? dim : damp(st.adapt, dim, 1.7, dt); if (Math.abs(st.adapt - dim) < 0.002) st.adapt = dim /* 收尾，否则画面迟迟不算静止 */; const ad = st.adapt; if (Math.abs(ad - dim) < 0.03 && Math.abs(ad - st.envAd) > 0.15) st.dirtyEnv = true // 适应完成后，反射也按新的明暗重取一次
    if (st.canBake && !intro && ((st.dirtyEnv && st.t - st.envAt > 0.25) || !st.env)) { st.dirtyEnv = false; st.envAt = st.t; st.envAd = ad; apply(); bakeRoom() }
    apply()
    function apply() {
      sun.color.set(M.sun.c); sun.intensity = M.sun.i * f * on; sun.position.set(...M.sun.p); sun.target.position.set(0, 4, -2)
      spot.color.set(M.spot.c); spot.position.set(3, R.h - 1.4, -5); if (st.still > 0) { const a = st.still * 2.39996, q = 0.75 * Math.sqrt(((st.still * 0.618034) % 1)); spot.position.x += Math.cos(a) * q; spot.position.z += Math.sin(a) * q } spot.target.position.set(0, 3, -17); spot.angle = 0.98; spot.intensity = M.spot.i * L * f * on
      // 天花灯带、窗外天光与环境光全部来自烘焙的间接光；这些实时灯只在摄影棚里使用
      cove.intensity = win.intensity = hemi.intensity = 0; pl.forEach((p) => { p.intensity = 0 })
      if (set.fire) { pl[0].color.set('#ff8a3a'); pl[0].position.set(...set.fire); pl[0].intensity = 26 * on * (0.75 + 0.35 * Math.sin(st.t * 13) * Math.sin(st.t * 7.1)) }
      const hue = (i: number) => (m.rgbFlow ? col.setHSL((st.t * 0.05 + 0.13 * i) % 1, 0.85, 0.58) : col.set(m.rgb))
      wR.setRGB(0, 0, 0); for (const i of [0, 1, 2]) wR.add(hue(i)); wR.multiplyScalar((m.rgbLevel * on * f) / 3); wA.setScalar(M.A * L * on * f); wW.set(M.W.c).multiplyScalar(M.W.i * on * f * (1 + 2.8 * ad)); wT.copy(W.tvL.color).multiplyScalar(W.tvL.intensity * (1 + 2.2 * ad))
      mixGi(st.gi, { A: wA, W: wW, R: wR, T: wT })
      set.rgb.forEach((g, i) => { setGlow(g, hue(i % 3), 2.4 * (g.userData.show ?? 1) * m.rgbLevel * on) })
      set.lamps.forEach(({ m: g, k }) => { if ((g as any).isMeshBasicMaterial) setGlow(g, null, k * L * on * (m.time === 'day' ? 0.7 : 1)); else (g as any).emissiveIntensity = k * L * on }); setGlow(W.rack.led, null, 1.8 * L * on)
    }
    scene.environment = st.env && st.envOf === envN ? st.env.texture : W.studio.env('black', envN); scene.environmentIntensity = M.envI * (st.gi ? f * on : 1); scene.background = null
    fill.color.set('#fff3e6'); fill.angle = 0.42; const hand = Math.max(...st.padK), hb = m.held ? 1 : 0
    v2.set(0, -0.35, -1).applyQuaternion(camera.quaternion); fill.position.copy(camera.position).add(v3.set(-2, 3.4, 1).applyQuaternion(camera.quaternion)); fill.target.position.copy(camera.position).addScaledVector(v2, 9); fill.intensity = (hand * 26 + hb * 20) * (m.time === 'day' ? 0.5 : 1)
  }

  /* ———— 光盘盒与光盘的运动 ———— */
  const discs = (dt: number, m: Room, off: boolean) => {
    const D = W.discs, boxOf = (id: string) => D.boxes.get(id)!
    if (off) { D.hero.visible = D.disc.visible = false; D.boxes.forEach((b) => { b.visible = true }); return }
    if (m.held && st.held !== m.held) { if (st.held) boxOf(st.held).visible = true; st.held = m.held; void D.setHero(m.held); const b = boxOf(m.held); b.updateWorldMatrix(true, false); b.getWorldPosition(st.boxP); b.getWorldQuaternion(st.boxQ); st.back = 0; st.pt = 0; st.boxSpin = { x: 0, y: 0, vx: 0, vy: 0 }; st.flipK = 0; st.openK = 0; if (m.discPhase === 'disc') { W.con.slot.getWorldPosition(st.discP); W.con.slot.getWorldQuaternion(st.discQ); st.phase = 'eject'; st.openK = 1 } }
    if (!m.held && st.held && st.back === 0) { st.back = 0.0001; st.pt = 0 }
    if (st.phase !== m.discPhase && st.phase !== 'eject') { st.phase = m.discPhase; st.pt = 0 } else if (st.phase === 'eject' && st.pt > 1.1) { st.phase = m.discPhase; st.pt = 2 }
    st.pt += dt
    if (!st.held) { D.hero.visible = D.disc.visible = false; return }
    const id = st.held; boxOf(id).visible = false; D.hero.visible = true
    if (st.back > 0) { // 放回架上
      st.back += dt / 0.75; const b = boxOf(id); b.updateWorldMatrix(true, false); b.getWorldPosition(v1); b.getWorldQuaternion(q1); st.openK = damp(st.openK, 0, 9, dt); D.open(st.openK); st.flipK = damp(st.flipK, 0, 9, dt)
      const k = smoother(range(st.back, 0.15, 1)); D.hero.position.lerpVectors(st.boxP, v1, k); D.hero.quaternion.slerpQuaternions(st.boxQ, q1, k); D.hero.scale.setScalar(1)
      if (m.disc !== id) { D.disc.visible = st.openK > 0.02; discInBox() } else D.disc.visible = false
      if (st.back >= 1) { boxOf(id).visible = true; D.hero.visible = D.disc.visible = false; st.held = ''; st.back = 0 }
      return
    }
    // 手中姿态：画面右侧，随拖拽旋转
    const sp = st.boxSpin; sp.x += sp.vx * dt * 0.3; sp.y += sp.vy * dt * 0.3; sp.vx = damp(sp.vx, 0, 4, dt); sp.vy = damp(sp.vy, 0, 4, dt); if (m.discPhase !== 'hand') { sp.x = damp(sp.x, 0, 6, dt); sp.y = damp(sp.y, 0, 6, dt) }
    st.flipK = damp(st.flipK, m.boxFlip ? 1 : 0, 7, dt); st.openK = damp(st.openK, m.discPhase === 'open' ? 1 : 0, 6, dt); D.open(st.openK)
    const half = Math.tan((camera.fov * D2R) / 2), dd = 1.5 / half, ox = half * dd * Math.min(camera.aspect, 1.9) * 0.46
    const away = m.discPhase === 'disc' || m.discPhase === 'loading' ? 1 : 0
    v1.set(ox * (1 + away * 0.42) + st.openK * 0.42, 0.12 - away * 0.5, -dd * (1 + away * 0.5)).applyQuaternion(st.cur.q).add(st.cur.p); q1.copy(st.cur.q).multiply(q2.setFromEuler(new THREE.Euler(sp.y + 0.06, sp.x - 0.22 * (1 - st.openK) + st.flipK * Math.PI, 0)))
    const k = 1 - Math.exp(-7 * dt); st.boxP.lerp(v1, st.pt < 0.05 && m.discPhase === 'hand' ? k * 0.5 : k); st.boxQ.slerp(q1, k); D.hero.position.copy(st.boxP); D.hero.quaternion.copy(st.boxQ)
    D.disc.visible = true
    const s = W.con.slot; s.updateWorldMatrix(true, false)
    if (st.phase === 'eject') { // 从光驱吐出
      const e = smooth(range(st.pt, 0, 0.8)); s.getWorldPosition(v1); s.getWorldQuaternion(q1); v2.set(0, 0, -0.95 + e * 1.75).applyQuaternion(q1).add(v1); st.discP.copy(v2); st.discQ.copy(q1).multiply(q2.setFromAxisAngle(v3.set(0, 1, 0), Math.PI / 2)); place()
    } else if (m.discPhase === 'disc') {
      if (st.dragDisc) { s.getWorldPosition(v2); s.getWorldQuaternion(q1); const near = 1 - smooth(range(st.dragDisc.distanceTo(v2), 1, 4)); q2.copy(st.cur.q); q2.slerp(q1.multiply(new THREE.Quaternion().setFromAxisAngle(v3.set(0, 1, 0), Math.PI / 2)), near); st.discP.lerp(st.dragDisc, 1 - Math.exp(-18 * dt)); st.discQ.slerp(q2, 1 - Math.exp(-10 * dt)) }
      else { v1.set(ox * 0.42, 0.05 + Math.sin(st.t * 1.6) * 0.03, -dd * 0.98).applyQuaternion(st.cur.q).add(st.cur.p); q2.copy(st.cur.q).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.12, 0.34 + Math.sin(st.t * 0.9) * 0.22, 0))); const g = 1 - Math.exp(-5.5 * dt); st.discP.lerp(v1, g); st.discQ.slerp(q2, g) }
      place()
    } else if (m.discPhase === 'loading') { // 对准插槽 → 被滚轮吸入
      s.getWorldPosition(v1); s.getWorldQuaternion(q1); const a = smooth(range(st.pt, 0, 0.5)), b = smooth(range(st.pt, 0.55, 1.45)); v2.set(0, 0, lerp(0.8, -0.95, b)).applyQuaternion(q1).add(v1); q2.copy(q1).multiply(new THREE.Quaternion().setFromAxisAngle(v3.set(0, 1, 0), Math.PI / 2)); st.discP.lerp(v2, a < 1 ? 1 - Math.exp(-13 * dt) : 1); st.discQ.slerp(q2, 1 - Math.exp(-14 * dt)); place(); D.disc.visible = b < 0.985
    } else discInBox()
    function place() { D.disc.position.copy(st.discP); D.disc.quaternion.copy(st.discQ) }
    function discInBox() { D.hero.updateWorldMatrix(true, false); v1.set(0, 0.02, -0.012).applyMatrix4(D.hero.matrixWorld); st.discP.copy(v1); st.discQ.copy(D.hero.quaternion); D.disc.position.copy(st.discP); D.disc.quaternion.copy(st.discQ); if (st.openK < 0.02) D.disc.visible = false }
  }

  /* ———— 渲染 ———— */
  const fx = (r: NonNullable<ReturnType<typeof frame>>) => ({ dof: r.dofA, focus: r.focus, bloom: r.dark ? 0.03 : r.set.bloom, vignette: r.dark ? W.studio.look.vig : 0.16, grain: r.dark ? 0.004 : 0.009, aoR: r.dark ? 0.3 * SUBJECT[(r.what || 'console') as keyof typeof SUBJECT].k : 0.7, time: st.t % 60, exposure: (r.dark ? W.studio.look.exposure : r.set.mood.exposure * (1 + 0.5 * Math.max(0, st.adapt))) * r.expo, wb: r.dark ? undefined : r.set.mood.wb, avg: r.dark ? 40 : 20 })
  const mirror = (r: NonNullable<ReturnType<typeof frame>>) => { if (!r.dark) for (const x of r.set.planes) x.p.render(gl, scene, camera, [...x.hide, dust.pts]) }
  const warm = useRef<0 | 1 | 2>(0)
  useFrame((_, dt) => {
    if (warm.current < 2) {
      if (!warm.current && st.set && W.studio.ready && W.pipe.sized) {
        warm.current = 1; W.tv.mainCam = camera // 主相机里屏幕打孔露出真实画面；反射与环境采样用低清色块
        frame(0.016); set2(true) // 房间与开场物件全部参与预编译；完成后再烘焙，避免同步等待着色器
        Promise.all([W.pipe.warm(scene, camera), (W.con.setColor('clear'), W.pipe.prep(W.con.root, scene, camera, null, 6000, Infinity))].map((x) => { W.con.setColor(room().color); return x })).catch((e) => console.error('着色器预编译失败', e)).finally(() => { try { W.pipe.touch(scene, camera) } catch (e) { console.warn(e) } set2(false); st.canBake = true; prebake(); warm.current = 2; rig.ready = true; dispatchEvent(new Event('sgr:ready')) })
      }
      return
    }
    if (document.hidden) return
    const r = frame(dt)
    if (!r) return
    if (rig.flat) { W.adapt(0); return } // 电视全屏：完全停止 3D 渲染，把性能让给游戏
    if (r.dark && st.still >= REST) { W.adapt(dt); return } // 画面已收敛：保持上一帧，显卡归零
    mirror(r)
    const s = W.pipe.render(scene, camera, fx(r), null, st.still)
    W.adapt(dt); rig.stats = s
    if (st.frames % 30 === 0) useQuality.getState().set({ calls: s.calls, tris: s.tris })
  }, 1)
  /** 开场期间不烘焙，提前在载入阶段完成，避免房间出现时卡顿 */
  const prebake = () => { const m = room(); if (st.env) return; st.set!.appear(99); W.props.children.forEach((o) => { o.visible = true; o.scale.setScalar(1); o.position.y = HOME[o.userData.kind as Movable].p[1] }); lights(0.016, { ...m, intro: false }, false, false, false, st.envSize, '', 0); frame(0) }
  const set2 = (on: boolean) => { if (on) { st.set!.group.visible = W.props.visible = W.studio.group.visible = W.con.root.visible = W.tv.root.visible = W.discs.hero.visible = W.discs.disc.visible = true; scene.environment ??= W.studio.env('black', TIERS[useQuality.getState().tier].env); W.con.parts.forEach((p) => { p.obj.visible = true }); W.tv.parts.forEach((p) => { p.obj.visible = true }); W.pads.forEach((p) => p.parts.forEach((x) => { x.obj.visible = true })) } }

  /* ———— 高清房间截图：先栅格化电视内容贴到屏幕，再以目标分辨率离屏渲染 ———— */
  useEffect(() => {
    const shoot = async (w: number, h: number) => {
      const m = room(), c = await captureTv(1920), t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16
      const cfg = TIERS[useQuality.getState().tier], pr = gl.getPixelRatio(), asp = camera.aspect, k = Math.min(1, gl.capabilities.maxTextureSize / w); w = Math.round(w * k); h = Math.round(h * k)
      if (m.tvOn) { const g = c.getContext('2d')!; g.fillStyle = `rgba(0,0,0,${(1 - m.tvBright) * 0.75})`; g.fillRect(0, 0, c.width, c.height) }
      try {
        W.tv.setShot(t); const r = frame(0)!
        camera.aspect = w / h; camera.updateProjectionMatrix(); gl.setPixelRatio(1); gl.setSize(w, h, false); W.pipe.configure(w, h, { ...cfg, samples: 8 })
        if (r.dark) { W.pipe.configure(w, h, { ...cfg, samples: 4 }); for (let i = 1; i <= 24; i++) { st.still = i; lights(0, m, true, m.intro, !!m.isolated, st.envSize, r.what, r.floorY); gl.shadowMap.needsUpdate = true; W.pipe.render(scene, camera, fx(r), null, i) } st.still = 0; st.sig = [] } else { W.pipe.configure(w, h, { ...cfg, samples: 4 }); mirror(r); for (let i = 1; i <= 12; i++) { st.still = i; lights(0, m, false, m.intro, false, st.envSize, '', r.floorY); gl.shadowMap.needsUpdate = true; W.pipe.render(scene, camera, fx(r), null, i) } st.still = 0; st.sig = [] }
        const out = document.createElement('canvas'); out.width = w; out.height = h; out.getContext('2d')!.drawImage(gl.domElement, 0, 0); return out
      } finally { W.tv.setShot(null); t.dispose(); camera.aspect = asp; camera.updateProjectionMatrix(); gl.setPixelRatio(pr); const h2 = rig.host!; gl.setSize(h2.clientWidth, h2.clientHeight, false); W.pipe.configure(h2.clientWidth * pr, h2.clientHeight * pr, cfg) }
    }
    rig.shot = shoot; shotRoom.fn = () => (room().view === 'full' ? captureTv(1920) : shoot(3840, Math.round(3840 / camera.aspect)))
    return () => { rig.shot = null; shotRoom.fn = null }
  }, [])
  return null
}
/** 主机镜位 */
export const SHOTS: Record<string, [number, number, number, number, number, number, number]> = {
  hero: [-38, 7, 16.4, 0.06, 1.67, 0, 0], front: [0, 3, 16.4, 0.06, 1.67, 0, 0], back: [180, 4, 16.4, 0.06, 1.67, 0, 0], right: [38, 7, 16.4, 0.06, 1.67, 0, 0],
  usb: [-14, 8, 3.6, 0, 1.16, 1.04, 0.05], slot: [24, 9, 5.4, 0.42, 0.86, 1.08, 0.05], seam: [-52, 10, 4.6, -0.3, 1.98, 0.7, 0.05], vent: [-30, 34, 5.6, 0, 3.24, 0.1, 0.05], base: [-34, 9, 5.4, 0, 0.12, 0.62, 0.05], shell: [-66, 14, 4.2, -0.42, 2.9, 0.1, 0.04], rear: [170, 7, 5.6, 0, 0.78, -1.02, 0.05],
}
/** 静止累积的总帧数 */
const REST = 72
const wA = new THREE.Color(), wW = new THREE.Color(), wR = new THREE.Color(), wT = new THREE.Color()
