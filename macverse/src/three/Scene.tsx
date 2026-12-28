// 单台电脑的 3D 场景：动画驱动、相机、交互、DOM 屏幕投影与渲染调度。
import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import CameraControls from 'camera-controls'
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js'
import { buildMacBook, DIM, HINGE, releaseSharedGPU, type MacModel } from './model'
import { bakeTent, buildSet, type StageSet } from './sets'
import { Pipeline } from './pipeline'
import { INTRO_LEN } from './meta'
import { HERO, LIFT, SOC_Y, createIntro, introPowerAt } from './intro'
import { KEYS, KEY_INDEX } from './keys'
import { TIERS, adaptive, useQuality } from '../core/quality'
import { clamp, damp, lerp, range, rng, smooth, smoother } from '../core/util'
import { keyClick } from '../core/sound'
import { effPower, LID_OPEN, screenLit, type ViewName } from '../machine/store'
import { useCtx } from '../machine/context'
import { gobo } from './rooms'
import { scansReady } from './scan'
import { roundGlow } from './textures'

CameraControls.install({ THREE })
RectAreaLightUniformsLib.init()
const SCREEN_LIGHT = new THREE.Matrix4().makeRotationY(Math.PI)

const D2R = Math.PI / 180
const VIEWS: Record<ViewName, [number, number, number, number, number, number]> = {
  hero: [HERO.az, HERO.el, HERO.r, HERO.tx, HERO.ty, HERO.tz],
  front: [0, 7, 6.4, 0, 1.0, -0.4],
  left: [-74, 9, 5.6, 0, 0.75, -0.3],
  right: [70, 10, 5.6, 0, 0.75, -0.3],
  back: [156, 16, 6.6, 0, 0.9, -0.6],
  top: [0, 62, 6.6, 0, 0.3, -0.15],
  ports: [-82, 7, 2.5, -1.2, 0.12, -0.5],
}
/** 操作模式推进时长：相机推进 + 铺平 */
const PUSH = 1.25, FLAT = 0.42
const OPLEN = PUSH + FLAT

export const osSize3D = (ch: number, ui = 1) => osSize3DFrom(ch, ui, DIM.screenW, DIM.screenH)
import { osSize3DFrom, osSizeFlat } from '../core/size'

const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), m3 = new THREE.Matrix4()

export function Scene({ active }: { active: boolean }) {
  const { machine, os, rig, depth } = useCtx()
  const gl = useThree((s) => s.gl), scene = useThree((s) => s.scene), size = useThree((s) => s.size)
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera

  const world = useMemo(() => {
    const model: MacModel = buildMacBook()
    const key = new THREE.SpotLight('#fff', 100, 0, 0.42, 0.75, 2)
    key.castShadow = true
    key.map = gobo('plain')
    key.shadow.bias = -0.00012; key.shadow.normalBias = 0.006; key.shadow.radius = 5
    key.shadow.camera.near = 3; key.shadow.camera.far = 16
    const rim = new THREE.SpotLight('#fff', 40, 0, 0.6, 0.9, 2)
    const chip = new THREE.SpotLight('#fff6ec', 0, 0, 0.2, 1, 2)
    const amb = new THREE.HemisphereLight('#f2f3f6', '#4a4542', 0.1)
    const lamp = new THREE.PointLight('#fff', 0, 9, 2)
    const screenLight = new THREE.RectAreaLight('#7fa0ff', 0, DIM.screenW, DIM.screenH)
    screenLight.matrixAutoUpdate = false // 不挂在上盖下面：上盖隐藏时灯的数量也要保持不变
    key.target.position.set(0, 0.4, 0); rim.target.position.set(0, 0.6, 0)
    scene.add(model.root, key, key.target, rim, rim.target, chip, chip.target, amb, screenLight, lamp)
    const intro = createIntro()
    const pipe = new Pipeline(gl)
    return { model, key, rim, chip, amb, screenLight, lamp, intro, pipe, adapt: adaptive() }
  }, [gl, scene])
  const { model } = world

  // 空气粒子
  const dust = useMemo(() => {
    const n = 520, r = rng(3), p = new Float32Array(n * 3), s = new Float32Array(n)
    for (let i = 0; i < n; i++) { p.set([(r() - 0.5) * 11, r() * 6, (r() - 0.5) * 9], i * 3); s[i] = r() }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('s', new THREE.BufferAttribute(s, 1))
    const m = new THREE.ShaderMaterial({
      uniforms: { t: { value: 0 }, k: { value: 0 }, map: { value: roundGlow() }, h: { value: 1000 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      vertexShader: 'attribute float s; uniform float t,h; varying float a; void main(){ vec3 p=position; p.x+=sin(t*.11+s*40.0)*.35; p.y=mod(p.y+t*.02*(s+.3),6.0); p.z+=cos(t*.09+s*70.0)*.35; vec4 mv=modelViewMatrix*vec4(p,1.0); a=max(0.0,.35+.65*sin(t*.7+s*90.0))*smoothstep(.5,2.0,-mv.z); gl_PointSize=h*(.004+.010*s*s)/-mv.z*1.6; gl_Position=projectionMatrix*mv; }',
      fragmentShader: 'uniform sampler2D map; uniform float k; varying float a; void main(){ float d=texture2D(map,gl_PointCoord).a; gl_FragColor=vec4(vec3(1.0,.97,.93)*d*a*k,d*a*k); }',
    })
    const pts = new THREE.Points(g, m)
    pts.frustumCulled = false; pts.renderOrder = 12
    return pts
  }, [])

  /* ---- 相机控制 ---- */
  const controls = useMemo(() => {
    const c = new CameraControls(camera, gl.domElement)
    c.smoothTime = 0.32; c.draggingSmoothTime = 0.1
    c.minDistance = 0.7; c.maxDistance = 15
    c.dollyToCursor = false
    c.mouseButtons.left = CameraControls.ACTION.ROTATE; c.mouseButtons.right = CameraControls.ACTION.TRUCK
    c.mouseButtons.wheel = CameraControls.ACTION.DOLLY; c.mouseButtons.middle = CameraControls.ACTION.TRUCK
    return c
  }, [camera, gl])

  const st = useRef({
    set: null as StageSet | null, hash: '', t: 0, fit: 1, wasIntro: true, entry: null as null | { p: THREE.Vector3; q: THREE.Quaternion }, frames: 0, bright: 1, kb: 0, lit: 0,
    held: new Map<number, number>(), kv: new Float32Array(KEYS.length), partQ: new THREE.Quaternion(), iso: 0, tent: null as THREE.WebGLRenderTarget | null, spin: { dx: 0, dy: 0, vx: 0, vy: 0, drag: false }, shotTex: null as THREE.Texture | null, flash: 0, idle: 0,
  })

  const applyView = (v: [number, number, number, number, number, number], smoothT: boolean, fit = st.current.fit) => {
    const [az, el, r, x, y, z] = v
    controls.normalizeRotations()
    const cur = controls.azimuthAngle
    let a = az * D2R
    a += Math.round((cur - a) / (Math.PI * 2)) * Math.PI * 2
    controls.setTarget(x, y, z, smoothT)
    controls.rotateTo(a, Math.PI / 2 - el * D2R, smoothT)
    controls.dollyTo(r * fit, smoothT)
    controls.setFocalOffset(0, 0, 0, smoothT)
  }

  useEffect(() => {
    rig.model = model
    scene.add(dust)
    rig.seek = (t) => { machine.getState().set({ introT: clamp(t, 0, INTRO_LEN) }) }
    rig.view = (n) => applyView(VIEWS[n], true)
    if (depth === 1) (window as any).__macverse3d = { keys: KEYS.map((k) => k.code), model, scene, camera, controls, gl, pipe: world.pipe }
    return () => {
      controls.dispose(); model.dispose(); world.pipe.dispose(); st.current.set?.dispose(); st.current.tent?.dispose(); st.current.tent = null; world.key.dispose(); world.rim.dispose()
      world.intro.tl.kill()
      dust.geometry.dispose(); (dust.material as THREE.Material).dispose()
      scene.clear(); rig.model = null
      // 共享几何体会引用每个渲染器：内层电脑关闭后解除引用，否则已销毁的上下文无法回收
      if (depth > 1) releaseSharedGPU()
    }
  }, [])

  /* ---- 画质与环境 ---- */
  const tier = useQuality((s) => s.tier), scaleQ = useQuality((s) => s.scale)
  const makeSet = (name: any) => { const cfg = TIERS[useQuality.getState().tier]; return buildSet(name, gl, { reflect: depth > 1 ? Math.min(cfg.reflect, 512) : cfg.reflect, env: cfg.env }) }
  const applySet = (set: StageSet) => {
    const s = st.current
    if (s.set) { scene.remove(s.set.group); s.set.dispose() }
    s.tent?.dispose(); s.tent = null
    s.set = set
    scene.add(set.group)
    scene.environment = set.env.texture
    scene.background = set.bg
    scene.fog = set.fog
    world.key.color.set(set.key.color); world.key.position.set(...set.key.pos); world.key.map = set.gobo; world.key.shadow.radius = set.key.soft ?? 5
    scansReady().then(() => { gl.shadowMap.needsUpdate = true })
    world.rim.color.set(set.rim.color); world.rim.position.set(...set.rim.pos)
    world.lamp.intensity = set.lamp?.intensity ?? 0
    if (set.lamp) { world.lamp.color.set(set.lamp.color); world.lamp.distance = set.lamp.distance; world.lamp.position.set(...set.lamp.pos) }
    s.hash = ''
  }
  useEffect(() => {
    applySet(makeSet(machine.getState().env))
    let turn = 0
    const off = machine.subscribe((a, b) => {
      if (a.env === b.env) return
      const my = ++turn, next = makeSet(a.env)
      const swap = () => { if (my !== turn) next.dispose(); else { applySet(next); st.current.flash = 1 } }
      if (!world.pipe.sized) return swap()
      const job = world.pipe.prepare(next.group, scene as THREE.Scene, camera as THREE.PerspectiveCamera).catch((e) => console.error('场景预编译失败', e))
      job.then(swap)
    })
    return () => { turn++; off() }
  }, [tier])
  useEffect(() => {
    model.setColor(machine.getState().color)
    return machine.subscribe((a, b) => { if (a.color !== b.color) model.setColor(a.color) })
  }, [])
  useEffect(() => {
    const s = TIERS[tier]
    world.key.shadow.mapSize.set(s.shadow, s.shadow)
    world.key.shadow.map?.dispose(); world.key.shadow.map = null as any
    gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFShadowMap; gl.shadowMap.autoUpdate = false
    st.current.hash = ''
  }, [tier])
  useEffect(() => {
    const cfg = TIERS[tier]
    const dpr = Math.min(window.devicePixelRatio || 1, cfg.dpr) * (cfg.dpr < 1 ? cfg.dpr : 1) * scaleQ * (depth > 1 ? 0.9 : 1)
    gl.setPixelRatio(dpr); gl.setSize(size.width, size.height, false)
    world.pipe.configure(size.width * dpr, size.height * dpr, cfg)
    st.current.fit = Math.max(1, 1.42 / (size.width / size.height))
    if (!machine.getState().intro && machine.getState().mode !== 'operate') applyView(VIEWS.hero, true)
  }, [size.width, size.height, tier, scaleQ])

  /* ---- 指针与键盘交互 ---- */
  useEffect(() => {
    const el = gl.domElement, ray = new THREE.Raycaster(), ndc = new THREE.Vector2()
    ;(ray as any).firstHitOnly = true
    const s = st.current
    let down: { x: number; y: number; key: number; t: number; btn: number; part?: string } | null = null
    let longT = 0, moveQueued: PointerEvent | null = null
    const M = () => machine.getState()
    const cast = (e: { offsetX: number; offsetY: number }) => {
      ndc.set((e.offsetX / el.clientWidth) * 2 - 1, 1 - (e.offsetY / el.clientHeight) * 2)
      ray.setFromCamera(ndc, camera)
    }
    const visible = (o: THREE.Object3D | null) => { while (o) { if (!o.visible) return false; o = o.parent } return true }
    const pickPart = () => {
      const hits = ray.intersectObject(model.root, true).filter((h) => visible(h.object))
      for (const h of hits) { let o: THREE.Object3D | null = h.object; while (o && !o.userData.part) o = o.parent; if (o) return o.userData.part as string }
      return null
    }
    const pickKey = () => {
      const ph = ray.intersectObject(model.parts.get('touchid')!.obj, true)[0]
      const kh = ray.intersectObjects(model.keyMeshes, false).sort((a, b) => a.distance - b.distance)[0]
      const lh = ray.intersectObject(model.screen, false)[0], bh = ray.intersectObject(model.parts.get('lidHousing')!.obj, true)[0]
      const near = Math.min(lh?.distance ?? 1e9, bh?.distance ?? 1e9)
      if (ph && ph.distance < near && (!kh || ph.distance < kh.distance)) return KEYS.findIndex((k) => k.code === 'Power')
      if (kh && kh.distance < near) return (kh.object.userData.keys as number[])[kh.instanceId!]
      return -1
    }
    const pickScreen = () => {
      const h = ray.intersectObject(model.screen, false)[0]
      if (!h) return false
      const b = ray.intersectObjects([model.deckTargets[0], model.parts.get('lidHousing')!.obj], true)[0]
      return !b || b.distance > h.distance - 1e-3
    }
    const onDown = (e: PointerEvent) => {
      const m = M()
      s.idle = 0
      down = { x: e.clientX, y: e.clientY, key: -1, t: performance.now(), btn: e.button }
      if (m.intro) return
      cast(e)
      if (e.button !== 0) return
      if (m.mode === 'showcase') {
        const k = rig.lid > 20 ? pickKey() : -1
        down.key = k
        if (k >= 0) {
          s.held.set(k, 1); keyClick()
          if (KEYS[k].code === 'Power') longT = window.setTimeout(() => { if (screenLit(M()) && M().power === 'desktop') { M().set({ powerDialog: true }); down && (down.t = -1e9) } }, 900)
          else if (effPower(m) === 'desktop') rig.typeKey?.(KEYS[k].code)
        }
      } else if (m.mode === 'teardown' && m.isolated) { controls.enabled = false; (el as any).setPointerCapture?.(e.pointerId); s.spin.drag = true; s.spin.vx = s.spin.vy = 0; last = { x: e.clientX, y: e.clientY } }
    }
    let last = { x: 0, y: 0 }
    const onMove = (e: PointerEvent) => {
      const m = M()
      if (down && m.mode === 'teardown' && m.isolated && down.btn === 0) { s.spin.dx += e.clientX - last.x; s.spin.dy += e.clientY - last.y; last = { x: e.clientX, y: e.clientY }; return }
      moveQueued = e
    }
    const hover = () => {
      const e = moveQueued
      if (!e) return
      moveQueued = null
      const m = M()
      if (m.intro || m.mode === 'operate' || (down && e.buttons)) return
      cast(e)
      if (m.mode === 'teardown') { const p = pickPart(); if (p !== m.hovered) m.set({ hovered: p }); el.style.cursor = p ? 'pointer' : 'grab' }
      else { const k = rig.lid > 20 ? pickKey() : -1; el.style.cursor = k >= 0 || (rig.lid > 20 && pickScreen()) ? 'pointer' : 'grab' }
    }
    const release = () => { clearTimeout(longT); if (down && down.key >= 0) s.held.delete(down.key); s.spin.drag = false; controls.enabled = true }
    const onUp = (e: PointerEvent) => {
      const d = down
      release(); down = null
      const m = M()
      if (!d || m.intro || d.btn !== 0) return
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) return
      cast(e)
      if (m.mode === 'teardown') {
        if (m.isolated) return // 单独查看时点空白处不取消选中，否则说明卡和返回按钮会消失
        const p = pickPart()
        m.set({ selected: p })
        return
      }
      if (d.key >= 0) {
        if (KEYS[d.key].code === 'Power' && performance.now() - d.t < 850) rig.typeKey?.('Power')
        return
      }
      if (rig.lid > 20 && pickScreen()) {
        if (m.power === 'off' || m.power === 'sleep') rig.typeKey?.('Power')
        else m.set({ mode: 'operate' })
      }
    }
    const onDbl = (e: MouseEvent) => { const m = M(); if (m.intro || m.mode === 'operate') return; cast(e); if (m.mode === 'showcase' && rig.lid > 20 && pickKey() >= 0) return; resetView() }
    const noCtx = (e: Event) => e.preventDefault()
    // 保持系统内输入焦点，点击 3D 键帽时文字才能落入当前软件
    const keepFocus = (e: Event) => e.preventDefault()
    el.addEventListener('pointerdown', onDown); el.addEventListener('pointermove', onMove); window.addEventListener('pointerup', onUp); window.addEventListener('pointercancel', release)
    el.addEventListener('dblclick', onDbl); el.addEventListener('contextmenu', noCtx); el.addEventListener('mousedown', keepFocus)
    const iv = window.setInterval(hover, 40)
    return () => {
      clearInterval(iv); clearTimeout(longT)
      el.removeEventListener('pointerdown', onDown); el.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); window.removeEventListener('pointercancel', release)
      el.removeEventListener('dblclick', onDbl); el.removeEventListener('contextmenu', noCtx); el.removeEventListener('mousedown', keepFocus)
    }
  }, [])

  /** 单独查看：零件回正，镜头对准它的中心 */
  const focusPart = (id: string) => {
    const { partQ, spin } = st.current
    partQ.identity(); spin.dx = spin.dy = spin.vx = spin.vy = 0
    requestAnimationFrame(() => {
      const sp = new THREE.Box3().setFromObject(model.parts.get(id)!.obj).getBoundingSphere(new THREE.Sphere())
      controls.setTarget(sp.center.x, sp.center.y, sp.center.z, true)
      controls.dollyTo(Math.max(0.8, sp.radius * 4.1 * st.current.fit), true)
      controls.rotateTo(controls.azimuthAngle, 62 * D2R, true)
    })
  }
  const resetView = () => {
    const m = machine.getState()
    if (m.mode === 'teardown' && m.isolated) return focusPart(m.isolated)
    if (m.mode === 'teardown') applyView([24, 25, lerp(6.4, 13.6, m.explode), 0, lerp(0.35, 2.42, m.explode), 0], true)
    else applyView(VIEWS.hero, true)
  }

  useEffect(() => machine.subscribe((a, b) => {
    if (a.mode !== b.mode) {
      if (a.mode === 'operate') {
        st.current.entry = { p: camera.position.clone(), q: camera.quaternion.clone() }
        controls.enabled = false
      }
      if (a.mode === 'teardown') setTimeout(() => machine.getState().mode === 'teardown' && resetView(), 0)
      if (a.mode === 'showcase' && b.mode === 'teardown') applyView(VIEWS.hero, true)
    }
    if (a.mode === 'teardown' && a.explode !== b.explode && !a.isolated) {
      controls.moveTo(0, lerp(0.35, 2.42, a.explode), 0, true)
      controls.dollyTo(lerp(6.4, 13.6, a.explode) * st.current.fit, true)
    }
    if (a.isolated !== b.isolated) {
      if (a.isolated) focusPart(a.isolated)
      else resetView()
    }
    if (a.intro !== b.intro && a.intro) { st.current.wasIntro = true; world.intro.tl.time(a.introT) }
  }), [])

  // 自由相机的 WASD 移动
  const keysDown = useRef(new Set<string>())
  useEffect(() => {
    const d = (e: KeyboardEvent) => machine.getState().freeCam && keysDown.current.add(e.code), u = (e: KeyboardEvent) => keysDown.current.delete(e.code)
    window.addEventListener('keydown', d); window.addEventListener('keyup', u)
    return () => { window.removeEventListener('keydown', d); window.removeEventListener('keyup', u) }
  }, [])

  /** 计算屏幕平面 → 视口像素 的矩阵，写入系统 DOM 的 matrix3d */
  const project = (blend: number) => {
    const el = rig.osEl, host = rig.hostEl
    if (!el || !host) return
    const cw = host.clientWidth, ch = host.clientHeight
    if (!cw || !ch) return
    const a = osSize3D(ch, rig.uiScale), b = osSizeFlat(cw, ch, rig.uiScale)
    const w = lerp(a.w, b.w, blend), h = lerp(a.h, b.h, blend)
    const ws = `${w.toFixed(1)}px`, hs = `${h.toFixed(1)}px`
    if (el.style.width !== ws) el.style.width = ws
    if (el.style.height !== hs) el.style.height = hs
    if (blend >= 1) { el.style.transform = b.s === 1 ? 'none' : `scale(${b.s})`; el.style.visibility = 'visible'; return }
    model.screenAnchor.updateWorldMatrix(true, false)
    // 背面朝向时隐藏
    v1.setFromMatrixPosition(model.screenAnchor.matrixWorld); v2.set(0, 0, 1).transformDirection(model.screenAnchor.matrixWorld)
    const facing = v2.dot(v3.copy(camera.position).sub(v1)) > 0
    const lit = screenLit(machine.getState())
    m1.set(cw / 2, 0, 0, cw / 2, 0, -ch / 2, 0, ch / 2, 0, 0, 0, 0, 0, 0, 0, 1).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse).multiply(model.screenAnchor.matrixWorld)
    m2.set(DIM.screenW / w, 0, 0, -DIM.screenW / 2, 0, -DIM.screenH / h, 0, DIM.screenH / 2, 0, 0, 1, 0, 0, 0, 0, 1)
    m1.multiply(m2)
    const e = m1.elements
    const wOK = [[0, 0], [w, 0], [0, h], [w, h]].every(([x, y]) => e[3] * x + e[7] * y + e[15] > 0.05)
    if ((!facing || !wOK || !lit) && blend === 0) { el.style.visibility = 'hidden'; return }
    el.style.visibility = 'visible'
    const k = 1 / e[15]
    const o = [e[0] * k, e[1] * k, 0, e[3] * k, e[4] * k, e[5] * k, 0, e[7] * k, 0, 0, 1, 0, e[12] * k, e[13] * k, 0, 1]
    if (blend > 0) { const t = [b.s, 0, 0, 0, 0, b.s, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; for (let i = 0; i < 16; i++) o[i] = lerp(o[i], t[i], blend) }
    el.style.transform = `matrix3d(${o.map((v) => v.toFixed(8)).join(',')})`
  }

  const frame = (dtRaw: number) => {
    const s = st.current, m = machine.getState(), set = s.set
    if (!set) return
    const cfg = TIERS[useQuality.getState().tier]
    const dt = Math.min(dtRaw, 0.05)
    s.t += dt; s.frames++
    const { intro } = world, S = intro.S
    let dofA = 0, focus = 5, dead = 0

    /* —— 开场 —— */
    if (m.intro) {
      let t = m.introT
      if (m.introPlaying) t = Math.min(INTRO_LEN, t + dt)
      intro.tl.time(t)
      rig.bootT = clamp((t - 38) / 4.7)
      const p = introPowerAt(t)
      if (t !== m.introT || p !== m.introPower) m.set({ introT: t, introPower: p })
      rig.lid = S.lid
      const az = S.az * D2R, el = S.el * D2R
      const f = lerp(1, s.fit, smooth(range(S.r, 1.4, 5)))
      camera.position.set(S.tx + Math.sin(az) * Math.cos(el) * S.r * f, S.ty + Math.sin(el) * S.r * f, S.tz + Math.cos(az) * Math.cos(el) * S.r * f)
      camera.lookAt(S.tx, S.ty, S.tz)
      dofA = S.dof * 0.75; focus = S.r * f
      if (t >= INTRO_LEN) {
        m.set({ intro: false, introPower: null, introSeen: true, power: m.power === 'off' ? 'off' : m.power === 'sleep' ? 'login' : m.power, lid: LID_OPEN })
      }
      s.wasIntro = true
    } else if (s.wasIntro) {
      s.wasIntro = false
      intro.tl.time(INTRO_LEN)
      applyView(VIEWS.hero, false)
      controls.update(0)
    }

    /* —— 拆解姿态 —— */
    const wantEx = m.mode === 'teardown' ? m.explode : 0
    if (!m.intro) {
      rig.explode = Math.abs(rig.explode - wantEx) < 0.0004 ? wantEx : damp(rig.explode, wantEx, 5.5, dt)
      const lidT = m.mode === 'teardown' ? (rig.explode > 0.002 || m.explode > 0 ? 0 : m.lid) : m.mode === 'operate' ? Math.max(m.lid, 85) : m.lid
      // 分解前先合盖；复原后再翻开
      rig.lid = Math.abs(rig.lid - lidT) < 0.02 ? lidT : damp(rig.lid, rig.explode > 0.02 && lidT > 0 ? 0 : lidT, 5, dt)
    }
    // 单独查看：按屏幕方向任意翻转，松手后带惯性；自动环绕时持续转动
    if (m.isolated && !m.intro) {
      const k = s.spin
      if (k.drag) { k.vx = damp(k.vx, (k.dx * 0.01) / Math.max(dt, 0.001), 18, dt); k.vy = damp(k.vy, (k.dy * 0.01) / Math.max(dt, 0.001), 18, dt) }
      else { k.vx = damp(k.vx, 0, 3.5, dt); k.vy = damp(k.vy, 0, 3.5, dt) }
      const ax = k.drag ? k.dx * 0.01 : k.vx * dt, ay = k.drag ? k.dy * 0.01 : k.vy * dt
      k.dx = k.dy = 0
      s.partQ.premultiply(q1.setFromAxisAngle(v1.set(0, 1, 0).applyQuaternion(camera.quaternion), ax)).premultiply(q1.setFromAxisAngle(v1.set(1, 0, 0).applyQuaternion(camera.quaternion), ay))
      if (m.autoRotate && !k.drag) s.partQ.premultiply(q1.setFromAxisAngle(v1.set(0, 1, 0), dt * 0.6))
      s.partQ.normalize()
    }
    let lift = 0
    for (const p of model.parts.values()) {
      const { info, obj } = p
      let e: number, a = 1
      if (m.intro) { e = S.e[info.id]; a = S.a[info.id] } else e = smoother(range(rig.explode, info.win[0], info.win[1]))
      const [x, y, z] = info.explode
      obj.position.set(x * e + info.from[0] * (1 - a), y * e + info.from[1] * (1 - a), z * e + info.from[2] * (1 - a))
      obj.rotation.set((1 - a) * info.from[2] * 0.16, (1 - a) * info.from[0] * 0.2, (1 - a) * info.from[0] * -0.12)
      const iso = !m.intro && m.mode === 'teardown' && m.isolated
      obj.visible = a > 0.002 && (!iso || m.isolated === info.id) && !(m.mode === 'teardown' && !iso && m.hidden.includes(info.id))
      lift = Math.max(lift, e)
    }
    const ex = m.intro ? Math.max(S.e.bottom, S.e.screws * 0.98) : smoother(rig.explode)
    if (m.isolated && !m.intro && model.parts.has(m.isolated)) {
      // 绕自身中心旋转
      const o = model.parts.get(m.isolated)!.obj
      const { c, r } = PIVOT.get(m.isolated) ?? (() => { o.updateWorldMatrix(true, true); const b = new THREE.Box3().setFromObject(o).getBoundingSphere(new THREE.Sphere()), v = { c: o.worldToLocal(b.center), r: b.radius }; PIVOT.set(m.isolated!, v); return v })()
      o.parent!.getWorldQuaternion(q2)
      o.quaternion.premultiply(q1.copy(q2).invert().multiply(s.partQ).multiply(q2)) // 世界方向 → 父级坐标
      v1.copy(c).applyQuaternion(o.quaternion)
      o.position.add(v3.copy(c).sub(v1))
      // 抬到转一整圈也碰不到桌面的高度
      const low = r + 0.12 - o.parent!.localToWorld(v3.copy(o.position).add(v1)).y
      if (low > 0) o.position.add(v3.set(0, low, 0).applyQuaternion(q2.invert()))
    }
    model.setDetail(ex > 0.002 || (m.mode === 'teardown' && !!m.isolated) || (m.intro && m.introT < 24))
    // 斜向展开：整摞零件绕中心倾斜，宽屏里构图更舒展，每层都露出正面
    const tilt = (m.intro ? S.tilt : m.isolated ? 0 : ex) * 0.42
    model.root.quaternion.setFromAxisAngle(v1.set(Math.sin(0.34), 0, Math.cos(0.34)), -tilt).multiply(q1.setFromAxisAngle(v2.set(0, 1, 0), m.intro ? S.spin : 0))
    model.root.position.set(0, 1.5, 0).applyQuaternion(model.root.quaternion).negate().add(v1.set(0, 1.5 + DIM.foot + ex * LIFT + tilt * 0.5, 0))
    const tear = m.intro ? S.tilt : m.mode === 'teardown' && !m.isolated ? ex : 0
    model.lid.position.copy(HINGE)
    model.lid.rotation.x = -rig.lid * D2R
    model.spinFans(s.t * (m.intro ? 4 : ex > 0.01 ? 3.4 : 1))
    model.highlight(m.mode === 'teardown' && !m.intro && !m.isolated ? m.hovered ?? m.selected : null)

    /* —— 键帽 —— */
    const down = s.held
    rig.pressed.forEach((c) => { const i = KEY_INDEX.get(c); if (i != null) down.set(i, 2) })
    for (let i = 0; i < KEYS.length; i++) {
      const h = down.get(i), want = h ? 1 : 0
      if (h === 2 && !rig.pressed.has(KEYS[i].code) && !(KEYS[i].code === 'ControlLeft' && rig.pressed.has('ControlRight'))) down.delete(i)
      const v = s.kv[i]
      if (v !== want) { const n = Math.abs(v - want) < 0.01 ? want : damp(v, want, want ? 48 : 20, dt); s.kv[i] = n; model.pressKey(i, n) }
    }
    model.flushKeys()

    /* —— 灯光与屏幕 —— */
    const lit = screenLit(m) ? 1 : 0
    s.lit = damp(s.lit, lit, 9, dt)
    s.bright = damp(s.bright, rig.brightness, 10, dt)
    model.setScreenOn(lit && rig.lid > 2 ? 1 : 0)
    const kbOn = m.intro ? S.kb : lit && rig.lid > 25 ? 1 : 0
    s.kb = damp(s.kb, kbOn * rig.kbLight, 6, dt)
    model.setBacklight(s.kb)
    const boot = effPower(m) === 'boot' || effPower(m) === 'restart' ? 0.12 : 1
    world.screenLight.intensity = s.lit * s.bright * boot * 0.55 * (set.screen ?? 1) * smooth(range(rig.lid, 8, 60))
    world.screenLight.color.copy(tint(os.getState().tint))
    world.screenLight.matrix.multiplyMatrices(model.screenAnchor.matrixWorld, SCREEN_LIGHT)
    s.flash = damp(s.flash, 0, 5, dt)
    const kI = m.intro ? S.key : 1, eI = m.intro ? S.env : 1
    world.key.intensity = set.key.intensity * kI * (1 - tear * (m.color === 'silver' ? 0.6 : 0.25)) * (m.color === 'silver' && m.env === 'black' ? 0.55 : 1); world.rim.intensity = set.rim.intensity * (0.25 + 0.75 * kI)
    const alone = !!m.isolated && m.mode === 'teardown' && !m.intro
    s.iso = damp(s.iso, alone ? 1 : 0, 5, dt)
    if (alone && !s.tent) s.tent = bakeTent(gl, cfg.env)
    scene.environment = alone ? s.tent!.texture : set.env.texture
    world.amb.intensity = set.fill * eI + s.iso * Math.max(0, 0.9 - set.fill)
    // 银色机身反光强得多，黑棚里要单独减光
    const ev = m.color === 'silver' && m.env === 'black' ? 0.5 : 1
    scene.environmentIntensity = set.envI * Math.max(eI, 0.0) * (1 - s.flash * 0.5) * ev
    if (alone) scene.environmentIntensity = 1.35 * s.iso
    else if (m.env === 'black') scene.environmentIntensity *= 1 + tear * TEAR_EV[m.color] // 拆开后提亮，深色零件才能从背景里分出来
    scene.environmentRotation.y = m.intro ? S.az * D2R + S.envRot : 0 // 反光板跟着镜头走，偏移量由时间线控制
    world.key.target.position.set(0, 0.35 + ex * 1.9, 0); world.key.angle = (set.key.angle ?? 0.36) + ex * 0.1
    const chipI = m.intro ? S.beam * (1 - smooth(range(m.introT, 6, 12))) : 0
    // 灯只调亮度、不切换可见性：灯的数量一变，所有材质都要重新编译
    world.chip.intensity = chipI * 60; world.chip.position.set(-0.7, 5.5, 0.7); world.chip.target.position.set(0, SOC_Y, -0.55)
    world.chip.angle = 0.2
    if (s.iso > 0.01 && !m.intro) {
      // 单独查看时，这盏灯改作跟随镜头的补光，翻到背面也看得清
      controls.getTarget(v1); const d = camera.position.distanceTo(v1)
      world.chip.angle = 0.5; world.chip.target.position.copy(v1)
      world.chip.position.copy(camera.position).add(v2.set(-0.35, 0.45, 0).multiplyScalar(d).applyQuaternion(camera.quaternion))
      world.chip.intensity = s.iso * 6 * d * d
    }
    if (set.beam) { set.beam.uniforms.k.value = (m.intro ? S.beam : 0.12) * 0.13; set.beam.uniforms.t.value = s.t }
    set.floors.forEach((f) => { f.material.uniforms.gain.value = (m.intro ? 0.12 + 0.88 * S.key : 1) * (1 + tear * 1.1) })
    const dome = set.group.getObjectByName('dome') as THREE.Mesh | undefined
    if (dome) (dome.material as THREE.ShaderMaterial).uniforms.gain.value = (m.intro ? S.key : 1) * (1 + tear * 1.1)
    const con = set.group.getObjectByName('contact') as THREE.Mesh | undefined
    if (con) { const o = con.material as THREE.MeshBasicMaterial; o.opacity = 0.95 * Math.pow(1 - clamp(ex * 1.6), 2) * (m.isolated ? 0 : 1); con.visible = o.opacity > 0.01 }
    const du = dust.material as THREE.ShaderMaterial
    du.uniforms.t.value = s.t; du.uniforms.k.value = (m.env === 'black' ? 0.5 : m.env === 'night' ? 0.16 : 0) * (m.intro ? S.dust : 1); du.uniforms.h.value = size.height * gl.getPixelRatio()
    dust.visible = cfg.dust > 0 && du.uniforms.k.value > 0; dust.geometry.setDrawRange(0, cfg.dust)

    /* —— 相机 —— */
    if (!m.intro) {
      const op = m.mode === 'operate'
      rig.opT = clamp(rig.opT + (op ? dt : -dt), 0, OPLEN)
      controls.maxPolarAngle = m.freeCam ? Math.PI * 0.98 : m.mode === 'teardown' ? Math.max(set.maxPolar, 1.9) : set.maxPolar
      controls.maxDistance = m.freeCam ? 22 : set.maxR * s.fit; controls.minDistance = m.freeCam ? 0.15 : 0.7
      if (rig.opT > 0) {
        const t = smoother(rig.opT / PUSH)
        model.root.updateMatrixWorld(true)
        v1.setFromMatrixPosition(model.screenAnchor.matrixWorld); q1.setFromRotationMatrix(m3.extractRotation(model.screenAnchor.matrixWorld))
        const d = DIM.screenH / 2 / Math.tan((camera.fov * D2R) / 2)
        v2.set(0, 0, 1).applyQuaternion(q1).multiplyScalar(d).add(v1)
        if (!s.entry) { controls.update(0); s.entry = { p: camera.position.clone(), q: camera.quaternion.clone() } }
        camera.position.lerpVectors(s.entry.p, v2, t); camera.quaternion.slerpQuaternions(s.entry.q, q1, t)
        const flat = rig.opT >= OPLEN
        if (flat !== m.flat) m.set({ flat })
      } else {
        if (s.entry && !op) { s.entry = null; controls.enabled = true }
        if (m.autoRotate && m.mode !== 'operate' && !m.isolated) controls.rotate(dt * 0.24, 0, false)
        if (m.freeCam) {
          const k = keysDown.current, sp = dt * (k.has('ShiftLeft') ? 5 : 2.2)
          if (k.has('KeyW')) controls.dolly(sp * 1.2, false); if (k.has('KeyS')) controls.dolly(-sp * 1.2, false)
          if (k.has('KeyA')) controls.truck(-sp, 0, true); if (k.has('KeyD')) controls.truck(sp, 0, true)
          if (k.has('KeyQ')) controls.truck(0, sp, true); if (k.has('KeyE')) controls.truck(0, -sp, true)
        }
        controls.update(dt)
      }
      camera.updateMatrixWorld()
    } else { camera.updateMatrixWorld(); rig.opT = 0 }
    model.setLOD(cfg.dpr < 1 || camera.position.distanceTo(v1.set(0, 0.2, 0)) > 11)

    /* —— 阴影按需更新 —— */
    const h = `${rig.lid.toFixed(2)}|${rig.explode.toFixed(3)}|${m.intro ? m.introT.toFixed(2) : ''}|${m.isolated}|${s.partQ.toArray().map((x) => x.toFixed(3))}|${m.hidden.length}|${m.env}`
    if (h !== s.hash) { s.hash = h; gl.shadowMap.needsUpdate = true }

    const blend = m.intro ? 0 : smoother((rig.opT - PUSH) / FLAT)
    gl.domElement.style.opacity = blend > 0 ? String(1 - blend) : '1'
    project(blend)
    if (rig.osEl) rig.osEl.style.zIndex = blend > 0 ? '3' : '0'
    if (!m.intro && set.dof && m.mode === 'showcase' && !m.freeCam) { dofA = set.dof * (1 - smooth(range(rig.opT, 0, 0.5))); focus = camera.position.distanceTo(v1.set(0, 0.7, 0)); dead = 0.26 }
    return { set, dofA, focus, dead }
  }

  const fx = (r: { set: StageSet; dofA: number; focus: number; dead?: number }) => ({ dof: r.dofA, dead: r.dead, focus: r.focus, bloom: r.set.bloom, vignette: r.set.vignette, grain: 0.018, time: st.current.t % 60, exposure: 1 })

  const warm = useRef<0 | 1 | 2>(0)
  useFrame((_, dt) => {
    if (!active) return
    if (warm.current < 2) {
      // 场景与渲染目标都就绪后才预编译；失败也必须继续渲染
      if (!warm.current && st.current.set && world.pipe.sized) { warm.current = 1; world.pipe.warm(scene as THREE.Scene, camera as THREE.PerspectiveCamera).catch((e) => console.error('着色器预编译失败', e)).finally(() => { warm.current = 2 }) }
      return
    }
    const r = frame(dt)
    if (!r) return
    const stats = world.pipe.render(scene, camera, fx(r))
    world.adapt(dt)
    if (st.current.frames % 30 === 0) useQuality.getState().set({ calls: stats.calls, tris: stats.tris })
  }, 1)

  /* ---- 高清截图：临时提升分辨率，把实时系统 DOM 栅格化后贴到屏幕 ---- */
  useEffect(() => {
    rig.shot = async ({ w, h, view, caption }) => {
      const m = machine.getState()
      let shot: THREE.Mesh | null = null
      if (screenLit(m) && rig.osEl && rig.lid > 5) {
        const { domToCanvas } = await import('modern-screenshot')
        const el = rig.osEl
        const c = await domToCanvas(el, { scale: 1.6, width: el.offsetWidth, height: el.offsetHeight, style: { transform: 'none', visibility: 'visible', zIndex: '0' }, timeout: 6000, font: false as any, filter: (n) => !(n instanceof HTMLElement && n.classList.contains('bright')) })
        const t = new THREE.CanvasTexture(c)
        t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16
        const g = model.screen.geometry.clone(), p = g.attributes.position, uv = g.attributes.uv
        for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / DIM.screenW + 0.5, p.getY(i) / DIM.screenH + 0.5)
        shot = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color().setScalar(0.35 + 0.65 * rig.brightness), toneMapped: false }))
        model.screen.updateWorldMatrix(true, false)
        shot.matrixAutoUpdate = false; shot.matrix.copy(model.screen.matrixWorld)
      }
      const cfg = TIERS[useQuality.getState().tier], pr = gl.getPixelRatio(), asp = camera.aspect
      const keep = { p: camera.position.clone(), q: camera.quaternion.clone() }
      const max = gl.capabilities.maxTextureSize
      const k = Math.min(1, max / w, max / h); w = Math.round(w * k); h = Math.round(h * k)
      try {
        camera.aspect = w / h; camera.updateProjectionMatrix()
        if (view) {
          const [az, el, r, x, y0, z] = VIEWS[view], a = az * D2R, e = el * D2R, f = Math.max(1, 1.42 / (w / h)) * (caption ? 1.14 : 1), y = y0 + (caption ? 0.2 : 0)
          camera.position.set(x + Math.sin(a) * Math.cos(e) * r * f, y + Math.sin(e) * r * f, z + Math.cos(a) * Math.cos(e) * r * f); camera.lookAt(x, y, z)
        }
        camera.updateMatrixWorld()
        gl.setPixelRatio(1); gl.setSize(w, h, false)
        world.pipe.configure(w, h, { ...cfg, samples: 8 })
        gl.shadowMap.needsUpdate = true
        const out = document.createElement('canvas'); out.width = w; out.height = h
        const g = out.getContext('2d')!
        g.fillStyle = '#000'; g.fillRect(0, 0, w, h)
        // 与实时画面同样的合成顺序：先画系统屏幕，再叠上屏幕处透明的 3D 画面
        if (shot) {
          const s2 = new THREE.Scene(); s2.add(shot)
          const cs = gl.outputColorSpace; gl.outputColorSpace = THREE.SRGBColorSpace
          gl.setRenderTarget(null); gl.setClearColor(0, 1); gl.clear(); gl.render(s2, camera); g.drawImage(gl.domElement, 0, 0)
          gl.outputColorSpace = cs
        }
        world.pipe.render(scene, camera, fx({ set: st.current.set!, dofA: 0, focus: 5 }))
        g.drawImage(gl.domElement, 0, 0)
        if (caption) {
          const dark = m.env !== 'white'
          g.fillStyle = dark ? 'rgba(255,255,255,.94)' : 'rgba(20,20,24,.9)'; g.textAlign = 'center'
          g.font = `600 ${h * 0.05}px "Inter Variable","SF Pro Display","PingFang SC","Microsoft YaHei UI",sans-serif`; g.fillText(caption, w / 2, h * 0.095)
          g.globalAlpha = 0.6; g.font = `400 ${h * 0.02}px "Inter Variable","PingFang SC","Microsoft YaHei UI",sans-serif`; g.fillText('MacVerse — A Computer Within a Computer', w / 2, h * 0.132)
        }
        return await new Promise<Blob>((res, rej) => out.toBlob((b) => (b ? res(b) : rej(new Error('toBlob failed'))), 'image/png'))
      } finally {
        if (shot) { shot.removeFromParent(); (shot.material as THREE.MeshBasicMaterial).map?.dispose(); (shot.material as THREE.Material).dispose(); shot.geometry.dispose() }
        camera.aspect = asp; camera.updateProjectionMatrix(); camera.position.copy(keep.p); camera.quaternion.copy(keep.q)
        const host = rig.hostEl!
        gl.setPixelRatio(pr); gl.setSize(host.clientWidth, host.clientHeight, false)
        world.pipe.configure(host.clientWidth * pr, host.clientHeight * pr, cfg)
      }
    }
    return () => { rig.shot = null }
  }, [])
  return null
}
/** 拆解时环境光的增减：深色机身提亮，银色机身压暗，避免过曝 */
const TEAR_EV = { black: 0.55, midnight: 0.6, silver: 0 }
const PIVOT = new Map<string, { c: THREE.Vector3; r: number }>()
const TC = new THREE.Color()
const WHITE = new THREE.Color('#fff')
const tint = (c: string) => TC.set(c).lerp(WHITE, 0.55)
