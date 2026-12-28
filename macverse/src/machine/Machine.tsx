// 一台完整的虚拟电脑 = 3D 画布 + 实时 DOM 系统 + HUD。可在 Safari 中递归挂载。
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import * as THREE from 'three'
import type { StoreApi } from 'zustand/vanilla'
import { Ctx, useLayers, type MacCtx } from './context'
import { createMachineStore, createRig, effPower, hydrateMachine, screenLit, type MachineState, LID_OPEN } from './store'
import { createOSStore, hydrateOS, type OSState } from '../os/store'
import { OS } from '../os/OS'
import { Hud } from './Hud'
import { keyup, shortcut, systemKey, typeKey } from '../os/input'
import { leaveLayer } from '../os/MenuBar'
import { login, sleep, wake } from '../os/power'
import { bindKeySound } from './keysound'
import { osSizeFlat } from '../core/size'

const Scene = lazy(() => import('../three/Scene').then((m) => ({ default: m.Scene })))

/** 每层状态常驻内存与 IndexedDB：关闭标签页后再次进入可以继续 */
const registry = new Map<number, { machine: StoreApi<MachineState>; os: StoreApi<OSState>; ready: Promise<void> }>()
export function layer(depth: number) {
  if (!registry.has(depth)) {
    const machine = createMachineStore(depth), os = createOSStore(depth)
    registry.set(depth, { machine, os, ready: Promise.all([hydrateMachine(machine), hydrateOS(os)]).then(() => { if (!os.getState().settings.playIntro) machine.setState({ intro: false, introPower: null }) }) })
  }
  return registry.get(depth)!
}

interface Props { depth: number; visible?: boolean; onImmersive?: (v: boolean) => void; onLeave?: () => void }

export function Machine({ depth, visible = true, onImmersive, onLeave }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const L = useMemo(() => layer(depth), [depth])
  const ctx = useMemo<MacCtx>(() => ({ depth, machine: L.machine, os: L.os, rig: createRig() }), [L])
  const [ready, setReady] = useState(false)
  const [glErr, setGlErr] = useState(false)
  const m = ctx.machine
  const [flat, setFlat] = useState(m.getState().flat)
  useEffect(() => m.subscribe((s) => setFlat(s.flat)), [])
  useEffect(() => { let on = true; L.ready.then(() => on && setReady(true)); return () => { on = false } }, [L])

  // 注册图层焦点
  useEffect(() => {
    ctx.rig.hostEl = host.current
    ctx.rig.typeKey = (c) => typeKey(ctx, c)
    const l = useLayers.getState()
    l.set({ open: [...new Set([...l.open, depth])], focus: depth })
    if (depth === 1) (window as any).__macverse = { layer, layers: useLayers }
    return () => { const q = useLayers.getState(); q.set({ open: q.open.filter((d) => d !== depth), focus: Math.max(1, Math.min(q.focus, depth - 1)) }) }
  }, [])
  useEffect(() => {
    const el = host.current!
    const h = () => { onImmersive?.(false); onLeave?.() }
    el.addEventListener('macverse-leave', h)
    // 最内层图层获得焦点
    const p = (e: Event) => { if ((e as any).__layer) return; (e as any).__layer = depth; if (useLayers.getState().focus !== depth) useLayers.getState().set({ focus: depth }) }
    el.addEventListener('pointerdown', p)
    return () => { el.removeEventListener('macverse-leave', h); el.removeEventListener('pointerdown', p) }
  }, [onImmersive, onLeave])

  // 模式切换副作用
  useEffect(() => m.subscribe((a, b) => {
    if (a.mode !== b.mode) {
      if (a.mode === 'operate') { onImmersive?.(true); if (a.power === 'sleep') wake(ctx) }
      if (b.mode === 'teardown') m.setState({ selected: null, hovered: null, isolated: null, hidden: [], explode: 0 })
      if (b.mode === 'operate') m.setState({ flat: false })
    }
    // 合盖睡眠，开盖恢复
    if (a.lid !== b.lid) {
      if (a.lid < 8 && b.lid >= 8 && screenLit(a) && a.power !== 'boot') sleep(ctx)
      if (a.lid >= 14 && b.lid < 14 && a.power === 'sleep') wake(ctx)
    }
    if (effPower(a) !== effPower(b) && a.powerDialog && a.power !== 'desktop') m.setState({ powerDialog: false })
  }), [onImmersive])

  const exit = () => { if (m.getState().mode === 'operate') m.setState({ mode: 'showcase', flat: false }) }

  // 键盘：仅由获得焦点的图层处理
  useEffect(() => {
    const mine = () => useLayers.getState().focus === depth
    const down = (e: KeyboardEvent) => {
      if (!mine() || (e as any).__virtual) return
      ctx.rig.pressed.add(e.code)
      const s = m.getState()
      if (s.intro) { if (e.code === 'Space') { e.preventDefault(); m.setState({ introPlaying: !s.introPlaying }) } if (e.code === 'Escape') m.setState({ introT: 43 }); return }
      if (e.isComposing) return
      if (s.power === 'sleep' && s.lid > 10) { e.preventDefault(); wake(ctx); return }
      if (e.code === 'Escape' && s.powerDialog) { m.setState({ powerDialog: false }); e.preventDefault(); return }
      if (s.power === 'desktop') {
        if (shortcut(ctx, e)) { e.preventDefault(); e.stopPropagation(); return }
        if (/^F([1-46-9]|10)$/.test(e.code) && s.mode === 'operate' && systemKey(ctx, e.code)) { e.preventDefault(); return }
      }
      if ((s.power === 'login' || s.power === 'locked') && s.mode === 'operate' && e.code === 'Enter') { e.preventDefault(); login(ctx); return }
      if (e.code === 'Escape') {
        if (s.isolated) { m.setState({ isolated: null }); return }
        if (s.mode === 'operate') { e.preventDefault(); if (ctx.rig.osEl?.dispatchEvent(new CustomEvent('macverse-esc', { cancelable: true })) !== false) exit(); else e.stopPropagation() }
        else if (depth > 1) leaveLayer(ctx)
      }
    }
    const up = (e: KeyboardEvent) => { ctx.rig.pressed.delete(e.code); if (mine()) keyup(ctx, e) }
    const blur = () => ctx.rig.pressed.clear()
    window.addEventListener('keydown', down, true); window.addEventListener('keyup', up, true); window.addEventListener('blur', blur)
    return () => { window.removeEventListener('keydown', down, true); window.removeEventListener('keyup', up, true); window.removeEventListener('blur', blur) }
  }, [])
  useEffect(() => bindKeySound(ctx), [])

  // 铺平后窗口尺寸变化由 DOM 自适应，不再依赖 3D 帧循环
  useEffect(() => {
    if (!flat) return
    const el = host.current!, fit = () => {
      const o = ctx.rig.osEl
      if (!o || !el.clientWidth) return
      const f = osSizeFlat(el.clientWidth, el.clientHeight, ctx.rig.uiScale)
      o.style.width = `${f.w}px`; o.style.height = `${f.h}px`; o.style.transform = f.s === 1 ? 'none' : `scale(${f.s})`; o.style.visibility = 'visible'; o.style.zIndex = '3'
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    const un = ctx.os.subscribe((a, b) => { if (a.settings.uiScale !== b.settings.uiScale) requestAnimationFrame(fit) })
    return () => { ro.disconnect(); un() }
  }, [flat])

  const run = visible && !flat
  return (
    <Ctx.Provider value={ctx}>
      <div className={`machine depth-${depth} ${flat ? 'flat' : ''}`} ref={host} data-machine={depth}>
        {ready && !glErr && (
          <div className="gl" aria-hidden style={{ visibility: flat ? 'hidden' : 'visible' }}>
            <Canvas
              flat linear
              frameloop={run ? 'always' : 'never'}
              dpr={1}
              resize={{ offsetSize: true, debounce: 0 } as any}
              camera={{ fov: 32, near: 0.05, far: 130, position: [2, 3, 7] }}
              gl={{ alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: 'high-performance', stencil: false }}
              onCreated={({ gl }) => {
                gl.toneMapping = THREE.NoToneMapping
                gl.outputColorSpace = THREE.LinearSRGBColorSpace
                gl.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault() })
              }}
              events={undefined}
              fallback={null}
              onError={() => setGlErr(true)}
            >
              <Suspense fallback={null}><Scene active={run} /></Suspense>
            </Canvas>
          </div>
        )}
        {ready && <OS onExit={exit} />}
        {ready && <Hud host={host} onError={glErr} />}
        {!ready && <div className="mload"><i className="spinner big" /></div>}
      </div>
    </Ctx.Provider>
  )
}
export { LID_OPEN }
