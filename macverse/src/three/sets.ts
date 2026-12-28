// 四种展示环境：黑色摄影棚、白色摄影棚、现代书桌、夜晚落地窗。
import * as THREE from 'three'
import * as T from './textures'
import { bokehMap, buildDesk, buildNight, gobo } from './rooms'
import type { EnvName } from '../machine/store'

export interface StageSet {
  group: THREE.Group
  env: THREE.WebGLRenderTarget
  gobo: THREE.Texture
  bg: THREE.Color
  fog: THREE.Fog | null
  key: { color: string; intensity: number; pos: [number, number, number]; angle?: number; soft?: number; map?: 'plain' | 'window' }
  rim: { color: string; intensity: number; pos: [number, number, number] }
  /** 场景里的台灯。实际的灯由 Scene 常驻持有，避免切换场景时灯的数量变化引发重新编译 */
  lamp: { color: string; intensity: number; distance: number; pos: [number, number, number] } | null
  fill: number
  envI: number
  bloom: number
  vignette: number
  shadow: number
  /** 屏幕光映在机身上的强度 */
  screen?: number
  /** 展示模式的景深强度：主体清晰，背景虚化 */
  dof?: number
  beam: THREE.ShaderMaterial | null
  floors: MirrorFloor[]
  maxPolar: number
  maxR: number
  update(t: number): void
  dispose(): void
}

/** 背景光晕始终位于视线正前方；地面远处与它无缝衔接 */
const HALO = 'vec3 halo(vec3 d,vec3 cam){ vec3 f=normalize(vec3(0.0,1.1,0.0)-cam); float a=max(dot(d,f),0.0); float g=pow(a,18.0)*0.062+pow(a,5.0)*0.026; return vec3(.0042,.0042,.0044)+mix(vec3(.93,.95,1.0),vec3(1.0,.985,.965),pow(a,14.0))*g; }\n'

/** 带粗糙模糊与距离衰减的反射地面 */
export class MirrorFloor extends THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  strengthScale = 1
  private rt: THREE.WebGLRenderTarget | null
  private vcam = new THREE.PerspectiveCamera()
  constructor(size: number, res: number, base: string, pool: string, strength: number, poolR: number, blur: number) {
    const rt = res > 0 ? new THREE.WebGLRenderTarget(res, res, { type: THREE.UnsignedByteType, colorSpace: THREE.SRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }) : null
    const mat = new THREE.ShaderMaterial({
      uniforms: { tR: { value: rt?.texture ?? null }, m: { value: new THREE.Matrix4() }, base: { value: new THREE.Color(base) }, pool: { value: new THREE.Color(pool) }, strength: { value: rt ? strength : 0 }, poolR: { value: poolR }, blur: { value: blur }, gain: { value: 1 }, haze: { value: 0 } },
      vertexShader: `uniform mat4 m; varying vec4 vR; varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; vR=m*w; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: HALO + `uniform float haze; uniform sampler2D tR; uniform vec3 base,pool; uniform float strength,poolR,blur,gain; varying vec4 vR; varying vec3 vW;
        void main(){ float d=length(vW.xz); float p=exp(-d*d/(poolR*poolR)); vec3 c=base+pool*p*gain;
          vec3 V=normalize(cameraPosition-vW); float f=0.25+0.75*pow(1.0-max(V.y,0.0),3.0);
          if(strength>0.0){ vec2 u=vR.xy/vR.w; vec3 r=vec3(0.0); float k=blur; 
            r+=textureLod(tR,u,k).rgb*.4; r+=textureLod(tR,u+vec2(.004,0.),k).rgb*.15; r+=textureLod(tR,u-vec2(.004,0.),k).rgb*.15; r+=textureLod(tR,u+vec2(0.,.005),k+.5).rgb*.15; r+=textureLod(tR,u-vec2(0.,.005),k+.5).rgb*.15;
            c+=min(r,vec3(3.0))*strength*f*smoothstep(9.0,2.0,d); }
          if(haze>0.0) c=mix(c,halo(-V,cameraPosition)*gain,haze*smoothstep(3.0,17.0,d)); gl_FragColor=vec4(c,1.0); }`,
      toneMapped: false,
    })
    super(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), mat)
    this.rt = rt
    if (rt) this.onBeforeRender = (gl, scene, cam) => this.reflect(gl as THREE.WebGLRenderer, scene as THREE.Scene, cam as THREE.PerspectiveCamera)
  }
  private busy = false
  private reflect(gl: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera) {
    if (this.busy || !this.rt) return
    const y = this.position.y
    const p = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld)
    if (p.y <= y) return
    this.busy = true
    const v = this.vcam
    const refl = new THREE.Matrix4().set(1, 0, 0, 0, 0, -1, 0, 2 * y, 0, 0, 1, 0, 0, 0, 0, 1)
    // 镜像相机：用朝向向量构造，避免负行列式翻转绕序
    const dir = new THREE.Vector3(0, 0, -1).transformDirection(cam.matrixWorld), up = new THREE.Vector3(0, 1, 0).transformDirection(cam.matrixWorld)
    v.position.copy(p).applyMatrix4(refl)
    v.up.set(up.x, -up.y, up.z)
    v.lookAt(v.position.x + dir.x, v.position.y - dir.y, v.position.z + dir.z)
    v.far = cam.far; v.updateMatrixWorld(); v.projectionMatrix.copy(cam.projectionMatrix); v.projectionMatrixInverse.copy(cam.projectionMatrixInverse)
    // 斜裁剪面：剔除地面以下物体
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -y - 0.0005).applyMatrix4(v.matrixWorldInverse)
    const c = new THREE.Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant), e = v.projectionMatrix.elements
    const q = new THREE.Vector4((Math.sign(c.x) + e[8]) / e[0], (Math.sign(c.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14])
    c.multiplyScalar(2 / c.dot(q)); e[2] = c.x; e[6] = c.y; e[10] = c.z + 1; e[14] = c.w
    ;(this.material.uniforms.m.value as THREE.Matrix4).set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse)
    const prev = gl.getRenderTarget(), au = gl.shadowMap.autoUpdate, bg = scene.background
    gl.shadowMap.autoUpdate = false
    scene.background = null
    this.visible = false
    gl.setRenderTarget(this.rt); gl.setClearColor(0, 1); gl.clear(); gl.render(scene, v)
    this.visible = true
    scene.background = bg
    gl.shadowMap.autoUpdate = au
    gl.setRenderTarget(prev)
    this.busy = false
  }
  dispose() { this.rt?.dispose(); this.geometry.dispose(); this.material.dispose() }
}

type Former = { p: [number, number, number]; s: [number, number]; c: string; i: number; look?: [number, number, number]; /** 横向亮度渐变，0 为均匀 */ g?: number }
function bakeEnv(gl: THREE.WebGLRenderer, base: [string, string, number], forms: Former[], size: number, backdrop?: THREE.Texture) {
  const s = new THREE.Scene()
  const dome = new THREE.Mesh(new THREE.SphereGeometry(40, 32, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, uniforms: { a: { value: new THREE.Color(base[0]).multiplyScalar(base[2]) }, b: { value: new THREE.Color(base[1]).multiplyScalar(base[2]) } },
    vertexShader: 'varying vec3 p; void main(){ p=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 a,b; varying vec3 p; void main(){ gl_FragColor=vec4(mix(b,a,smoothstep(-0.35,0.75,p.y)),1.0); }', toneMapped: false,
  }))
  s.add(dome)
  for (const f of forms) {
    // 柔光箱：边缘羽化，可带横向渐变，金属上的高光才会过渡自然
    const m = new THREE.Mesh(new THREE.PlaneGeometry(f.s[0] * 1.25, f.s[1] * 1.25), new THREE.ShaderMaterial({
      uniforms: { c: { value: new THREE.Color(f.c).multiplyScalar(f.i * 1.08) }, g: { value: f.g ?? 0 } }, side: THREE.DoubleSide, transparent: true, depthWrite: false, toneMapped: false,
      vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 c; uniform float g; varying vec2 u; void main(){ vec2 e=smoothstep(vec2(0.0),vec2(0.3),u)*smoothstep(vec2(0.0),vec2(0.3),1.0-u); gl_FragColor=vec4(c*mix(1.0,u.x*1.6+0.1,g),e.x*e.y); }',
    }))
    m.position.set(...f.p); m.lookAt(...(f.look ?? [0, 0, 0])); s.add(m)
  }
  if (backdrop) { const c = new THREE.Mesh(new THREE.CylinderGeometry(30, 30, 29, 64, 1, true), new THREE.MeshBasicMaterial({ map: backdrop, side: THREE.BackSide, color: new THREE.Color(2.2, 2.2, 2.2), toneMapped: false })); c.position.y = 1.7; s.add(c) }
  const pm = new THREE.PMREMGenerator(gl)
  const rt = pm.fromScene(s, 0.012, 0.1, 100, { size } as any)
  pm.dispose()
  s.traverse((o: any) => { o.geometry?.dispose(); o.material?.dispose() })
  return rt
}

/** 柔光棚：上下左右都有柔光箱，单独查看零件时使用，翻到任何一面都有反光 */
export const bakeTent = (gl: THREE.WebGLRenderer, size: number) => bakeEnv(gl, ['#aab4c6', '#77808f', 0.34], [
  { p: [0, 9, 1], s: [9, 5], c: '#ffffff', i: 3.2 }, { p: [0, -9, 2], s: [10, 5], c: '#e6edff', i: 2.2 },
  { p: [-10, 1.5, 3], s: [3, 9], c: '#ffffff', i: 2.6 }, { p: [10, -0.5, 1], s: [2.4, 9], c: '#ffe9d2', i: 2.2 },
  { p: [3, 4, 11], s: [6, 2.4], c: '#ffffff', i: 2 }, { p: [-3, -5, 10], s: [6, 2], c: '#dfe8ff', i: 1.6 }, { p: [0, 3, -11], s: [12, 2], c: '#cfdcff', i: 2 },
], size)

function contactPlane(op: number) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(5.05, 3.95).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: T.contactShadow(), transparent: true, depthWrite: false, opacity: op, toneMapped: false }))
  m.position.y = 0.0012; m.renderOrder = 1; m.name = 'contact'
  return m
}
function shadowPlane(size: number, op: number) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: op }))
  m.position.y = 0.0006; m.receiveShadow = true; m.name = 'shadow'
  return m
}
function beamMesh(color: string, top: THREE.Vector3, r: number, h: number) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { c: { value: new THREE.Color(color) }, k: { value: 0 }, t: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    vertexShader: 'varying vec3 vN,vV,vP; varying float vY; void main(){ vY=uv.y; vP=position; vec4 mv=modelViewMatrix*vec4(position,1.0); vN=normalMatrix*normal; vV=-mv.xyz; gl_Position=projectionMatrix*mv; }',
    fragmentShader: `uniform vec3 c; uniform float k,t; varying vec3 vN,vV,vP; varying float vY;
      float n(vec3 p){ return sin(p.x*3.1+t*.23)*sin(p.y*2.3-t*.31)*sin(p.z*2.7+t*.17); }
      void main(){ float y=clamp(vY,0.0,1.0); float f=pow(clamp(abs(dot(normalize(vN+1e-5),normalize(vV))),0.0,1.0),2.6); float a=f*pow(y,1.7)*smoothstep(0.0,0.12,y)*(0.8+0.35*n(vP)); gl_FragColor=vec4(c*a*k,a*k); }`,
  })
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.12, r, h, 64, 1, true), mat)
  m.position.copy(top).y -= h / 2
  m.renderOrder = 10
  m.frustumCulled = false
  return { m, mat }
}

export function buildSet(name: EnvName, gl: THREE.WebGLRenderer, q: { reflect: number; env: number }): StageSet {
  let lampLight: StageSet['lamp'] = null
  const group = new THREE.Group()
  const floors: MirrorFloor[] = []
  const add = (g: THREE.BufferGeometry, m: THREE.Material, cast = true) => { const x = new THREE.Mesh(g, m); x.castShadow = cast; x.receiveShadow = true; group.add(x); return x }
  let out: Omit<StageSet, 'group' | 'floors' | 'dispose' | 'lamp' | 'gobo'>

  if (name === 'black') {
    const f = new MirrorFloor(60, q.reflect, '#040404', '#282726', 0.5, 4.8, 2.4)
    f.material.uniforms.haze.value = 1
    floors.push(f); group.add(f)
    group.add(contactPlane(0.95))
    const dome = new THREE.Mesh(new THREE.SphereGeometry(48, 48, 32), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, toneMapped: false, uniforms: { gain: { value: 1 } },
      vertexShader: 'varying vec3 p; void main(){ p=position; vec4 v=projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_Position=v; }',
      fragmentShader: HALO + 'uniform float gain; varying vec3 p; void main(){ gl_FragColor=vec4(halo(normalize(p-cameraPosition),cameraPosition)*gain,1.0); }',
    }))
    dome.name = 'dome'; dome.renderOrder = -10; group.add(dome)
    const b = beamMesh('#e6ebf5', new THREE.Vector3(0, 9.5, -0.6), 3.1, 9.6)
    group.add(b.m)
    out = {
      env: bakeEnv(gl, ['#4a4a4e', '#050505', 1], [
        { p: [-1, 9, -1.5], s: [10, 6], c: '#ffffff', i: 3.6, g: 0.5 },
        { p: [-9.5, 3.4, 1], s: [3.4, 9], c: '#fffaf4', i: 9 },
        { p: [9.5, 3.4, -1], s: [2.6, 9], c: '#f3f5fb', i: 8 },
        { p: [0, 4.8, -10], s: [16, 5.4], c: '#ffffff', i: 4.6, g: 0.4 },
        { p: [0, 1.4, 11], s: [16, 1.8], c: '#ffffff', i: 2.8 },
        { p: [5, 7, 7], s: [7, 4], c: '#fff4e6', i: 2.6 },
      ], q.env),
      bg: new THREE.Color('#040404'), fog: null,
      key: { color: '#fffaf3', intensity: 330, pos: [-3.4, 7.4, 4.2] }, rim: { color: '#f1f3fa', intensity: 46, pos: [3.6, 3.8, -5.6] },
      fill: 0.12, envI: 0.78, bloom: 0.14, vignette: 0.36, shadow: 0.5, beam: b.mat, maxPolar: 2.62, maxR: 15, update: () => {},
    }
  } else if (name === 'white') {
    const f = new MirrorFloor(90, 0, '#c4c3c1', '#4a4a48', 0, 7.5, 3.2)
    floors.push(f); group.add(f)
    group.add(shadowPlane(24, 0.1), contactPlane(0.78))
    out = {
      env: bakeEnv(gl, ['#ffffff', '#c9cbd0', 0.72], [
        { p: [0, 10, 0], s: [9, 5], c: '#ffffff', i: 5 },
        { p: [-9, 4, 2], s: [2.4, 7], c: '#ffffff', i: 4.6 },
        { p: [9, 4, 1], s: [2.4, 7], c: '#ffffff', i: 3.6 },
        { p: [0, 1.2, 11], s: [14, 1.6], c: '#33353a', i: 0.5 },
        { p: [-7, 1.5, -8], s: [1.4, 6], c: '#22252a', i: 0.4 },
        { p: [7, 1.5, -8], s: [1.4, 6], c: '#22252a', i: 0.4 },
      ], q.env),
      bg: new THREE.Color('#c4c3c1'), fog: null,
      key: { color: '#ffffff', intensity: 110, pos: [-1.6, 9.8, 2.8], soft: 16 }, screen: 0.3, rim: { color: '#ffffff', intensity: 30, pos: [4, 4, -5] },
      fill: 0.12, envI: 0.82, bloom: 0.08, vignette: 0.16, shadow: 1, beam: null, maxPolar: 2.62, maxR: 15, update: () => {},
    }
  } else if (name === 'desk') {
    lampLight = buildDesk(group, add)
    group.add(contactPlane(0.8))
    out = {
      env: bakeEnv(gl, ['#b0a79c', '#5a4a3d', 0.55], [
        { p: [-11, 4.5, 4], s: [9, 7], c: '#fff3e2', i: 5.4 },
        { p: [-3, 9, 3], s: [8, 5], c: '#fff6ea', i: 1.8 },
        { p: [3.4, 2.4, -3.6], s: [1.5, 1.2], c: '#ffcb8a', i: 5 },
        { p: [10, 2, 5], s: [3, 6], c: '#7a6a5c', i: 0.7 },
        { p: [0, 1.4, 11], s: [14, 2], c: '#e9dccb', i: 1 },
      ], q.env),
      bg: new THREE.Color('#8d8275'), fog: null,
      key: { color: '#fff0dc', intensity: 900, pos: [-7.6, 5.0, 6.4], angle: 0.6, map: 'window' }, screen: 0.5, rim: { color: '#ffd9b0', intensity: 10, pos: [4, 3.4, -3] },
      fill: 0.3, envI: 1.0, bloom: 0.12, vignette: 0.3, shadow: 1, dof: 0.62, beam: null, maxPolar: 1.53, maxR: 10.5, update: () => {},
    }
  } else {
    lampLight = buildNight(group, add)
    group.add(contactPlane(0.9))
    out = {
      env: bakeEnv(gl, ['#0c0e14', '#08080a', 1], [
        { p: [0, 7.4, -3], s: [9, 2.4], c: '#ffe2c2', i: 2.6 },
        { p: [5.2, 1.6, -2.6], s: [1.6, 1.4], c: '#ffb877', i: 8 },
        { p: [-9, 4.5, 3], s: [2.6, 7], c: '#cdd6ee', i: 3 },
        { p: [1, 9, 4], s: [7, 3], c: '#e9ecf4', i: 1.8 },
        { p: [0, 1.6, 11], s: [14, 1.6], c: '#cfd3dd', i: 0.8 },
      ], q.env, bokehMap()),
      bg: new THREE.Color('#07080b'), fog: null,
      key: { color: '#eceaf0', intensity: 300, pos: [-4.4, 7, 3.6] }, screen: 0.8, rim: { color: '#ffb880', intensity: 60, pos: [4.6, 2.8, -3.8] },
      fill: 0.1, envI: 1.5, bloom: 0.2, vignette: 0.4, shadow: 1, dof: 0.4, beam: null, maxPolar: 1.53, maxR: 11, update: () => {},
    }
  }
  return {
    ...out, group, floors, lamp: lampLight,
    gobo: gobo(out.key.map ?? 'plain'),
    dispose() {
      out.env.dispose()
      group.traverse((x: any) => { if (x instanceof MirrorFloor) x.dispose(); else { x.geometry?.dispose(); x.material?.dispose?.(); if (x.isInstancedMesh) x.dispose() } })
    },
  }
}
