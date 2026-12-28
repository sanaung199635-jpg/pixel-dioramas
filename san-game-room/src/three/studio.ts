// 产品摄影棚：真实 HDRI 环境光 + 三点矩形柔光 + 无缝背景 + 微磨砂地面。
// 灯架与镜头同步环绕（等同于转盘拍摄），机身转动时高光沿曲面流动。
import * as THREE from 'three'
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js'
import { roundedShape, slab } from './geometry'
import { woodMaps } from './tex'
import { giUniforms } from './gi'

export type StudioId = 'gray' | 'black' | 'white' | 'living'
export const STUDIOS: { id: StudioId; zh: string; sw: string }[] = [{ id: 'gray', zh: '自然灰摄影棚', sw: 'radial-gradient(circle at 50% 40%,#5b6673,#1b2027)' }, { id: 'black', zh: '纯黑摄影棚', sw: 'radial-gradient(circle at 50% 40%,#23262b,#000)' }, { id: 'white', zh: '纯白摄影棚', sw: 'radial-gradient(circle at 50% 40%,#fff,#c9cdd2)' }, { id: 'living', zh: '现代客厅', sw: 'linear-gradient(#d9d5cd 0 45%,#8a7f72 45% 62%,#5a4030 62%)' }]
export interface Lamps { sun: THREE.DirectionalLight; spot: THREE.SpotLight; fill: THREE.SpotLight; tvL: THREE.RectAreaLight; cove: THREE.RectAreaLight; win: THREE.RectAreaLight; pl: THREE.PointLight[]; hemi: THREE.HemisphereLight }

interface Look {
  /** 背景：中心光晕、边缘、下方 */ mid: string; edge: string; low: string; /** 拆开后的背景与地面：更亮，让深色零件的轮廓从背景里分出来 */ open?: [string, string, string, string]
  /** 地面基色、反射强度、粗糙度 */ floor: string; refl: number; rough: number
  /** HDRI：来源、亮度、去饱和、下半球压暗 */ hdr: 'studio' | 'living'; hi: number; sat: number; under: number
  /** 环境贴图里的柔光箱亮度、环境强度 */ box: number; env: number
  key: number; strip: number; card: number; sun: number; top: number; hemi: number; exposure: number; vig: number
}
const LOOK: Record<StudioId, Look> = {
  gray: { mid: '#565d66', edge: '#1c2026', low: '#24282e', open: ['#949ca6', '#343a43', '#484e57', '#3c4047'], floor: '#2b2e33', refl: 0.34, rough: 0.62, hdr: 'studio', hi: 0.3, sat: 0, under: 0.3, box: 1, env: 0.55, key: 0.62, strip: 7, card: 17, sun: 0.42, top: 0.7, hemi: 0.06, exposure: 0.9, vig: 0.22 },
  black: { mid: '#191b1e', edge: '#000000', low: '#030304', open: ['#33373d', '#050506', '#0b0c0e', '#101113'], floor: '#0b0c0d', refl: 0.42, rough: 0.5, hdr: 'studio', hi: 0.12, sat: 0, under: 0.1, box: 1.1, env: 0.62, key: 0.9, strip: 7.5, card: 17, sun: 0.45, top: 0.9, hemi: 0.03, exposure: 1, vig: 0.1 },
  white: { mid: '#ffffff', edge: '#e9ebee', low: '#f0f1f3', floor: '#e6e7e9', refl: 0.12, rough: 0.55, hdr: 'studio', hi: 0.55, sat: 0, under: 0.8, box: 0.7, env: 0.62, key: 0.7, strip: 4, card: 12, sun: 0.75, top: 0.5, hemi: 0.2, exposure: 1.05, vig: 0.03 },
  living: { mid: '#000', edge: '#000', low: '#000', floor: '#ffffff', refl: 0.26, rough: 0.5, hdr: 'living', hi: 0.62, sat: 0.85, under: 0.8, box: 0.2, env: 0.8, key: 0.7, strip: 2.5, card: 9, sun: 0.6, top: 0.4, hemi: 0.06, exposure: 1.06, vig: 0.18 },
}
/** 5500K 主光 */
const KEY = '#fafbff', RIM = '#f6f9ff'
const D2R = Math.PI / 180, v = new THREE.Vector3(), c1 = new THREE.Color()

/** 柔光箱：相对镜头方位角、仰角、距离、宽高、滚转 */
const RIG = {
  key: { a: -48, e: 34, d: 13, w: 9, h: 7.5, r: 0 },
  strip: { a: 90, e: 3, d: 11, w: 0.9, h: 9, r: 0 },
  card: { a: -107, e: 1, d: 11, w: 1.25, h: 8, r: 28 },
}

const BACK = /* glsl */ `
uniform vec3 uMid,uEdge,uLow; uniform vec2 uRes; uniform float uLive; uniform sampler2D uPano; uniform float uYaw;
vec3 backdrop(vec3 d){
  if(uLive>0.5){ vec2 u=vec2(atan(d.z,d.x)*0.15915494+0.5+uYaw, asin(clamp(d.y,-1.0,1.0))*0.31830989+0.5); vec3 c=textureLod(uPano,u,0.0).rgb; return pow(c,vec3(2.2))*6.0*0.42; }
  vec2 q=gl_FragCoord.xy/uRes-vec2(0.5,0.54); q.x*=min(uRes.x/uRes.y,2.0)*0.78; float r=length(q*vec2(1.0,1.12));
  vec3 c=mix(uMid,uEdge,smoothstep(0.02,0.86,r)); return mix(c,uLow,smoothstep(0.02,-0.5,q.y)*0.75); }`

export class Studio {
  group = new THREE.Group()
  floor: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  id: StudioId = 'gray'
  ready = false
  /** 相机绕物体转动时，灯架跟随的方位角 */
  az = 0
  private u = { uMid: { value: new THREE.Color() }, uEdge: { value: new THREE.Color() }, uLow: { value: new THREE.Color() }, uRes: { value: new THREE.Vector2(1, 1) }, uLive: { value: 0 }, uPano: { value: null as THREE.Texture | null }, uYaw: { value: 0.33 }, tR: { value: null as THREE.Texture | null }, uM: { value: new THREE.Matrix4() }, uCtr: { value: new THREE.Vector3() }, uFoot: { value: new THREE.Vector4(0.8, 0.4, 1.05, 1) }, uRefl: { value: 0.5 }, uK: { value: 1 }, uFade: { value: 1 } }
  private dome: THREE.Mesh
  private table: THREE.Group
  private plane: THREE.BufferGeometry
  private top: THREE.BufferGeometry
  private wood = woodMaps()
  private mats!: THREE.MeshStandardMaterial[]
  private hdr: Partial<Record<'studio' | 'living', THREE.DataTexture>> = {}
  private envs: Partial<Record<string, THREE.WebGLRenderTarget>> = {}
  private rt: THREE.WebGLRenderTarget | null = null
  private vcam = new THREE.PerspectiveCamera()

  constructor(private gl: THREE.WebGLRenderer) {
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(420, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, toneMapped: false, uniforms: this.u, vertexShader: 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }', fragmentShader: `varying vec3 vD; ${BACK} void main(){ gl_FragColor=vec4(backdrop(normalize(vD)),1.0); }` }))
    this.dome.renderOrder = -10; this.dome.frustumCulled = false; this.dome.name = 'dome'
    const make = (wood: boolean) => { const m = new THREE.MeshStandardMaterial(wood ? { roughness: 0.6, map: this.wood.map, normalMap: this.wood.normal, normalScale: new THREE.Vector2(0.35, 0.35) } : { color: '#222', roughness: 0.6 }); m.onBeforeCompile = (s) => {
      giUniforms(s); Object.assign(s.uniforms, this.u)
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFW; varying vec4 vFR; uniform mat4 uM;').replace('#include <project_vertex>', '#include <project_vertex>\n vec4 fw=modelMatrix*vec4(transformed,1.0); vFW=fw.xyz; vFR=uM*fw;')
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vFW; varying vec4 vFR; uniform sampler2D tR; uniform vec3 uCtr; uniform vec4 uFoot; uniform float uRefl,uK,uFade;\n${BACK}`)
        .replace('#include <opaque_fragment>', /* glsl */ `
          vec2 fp=vFW.xz-uCtr.xz; vec3 fv=normalize(vFW-cameraPosition);
          // 接触阴影：按底座与机身投影的有向距离解析计算
          vec2 bq=abs(fp)-uFoot.yz+0.16; float db=length(max(bq,0.0))+min(max(bq.x,bq.y),0.0)-0.16, dc=length(fp)-uFoot.x, sk=0.22, h0=clamp(0.5+0.5*(dc-db)/sk,0.0,1.0);
          float ds=max(mix(dc,db,h0)-sk*h0*(1.0-h0),0.0)/uK, occ=uFoot.w*(0.62*exp(-ds*ds/0.012)+0.36*exp(-ds/0.42)); outgoingLight*=1.0-min(occ,0.96);
          // 短距离模糊反射：倒影越高越淡、越糊
          vec2 rx=vec2(fv.x,fv.z); float tt=max(dot(-fp,rx),0.0)/max(dot(rx,rx),1e-4); float hh=max(-fv.y,0.0)*tt/uK;
          float lod=1.8+min(hh*4.0,3.6); vec2 ru=vFR.xy/max(vFR.w,1e-4); vec4 rf=vec4(0.0); float px=0.0011*exp2(lod);
          for(int i=0;i<8;i++){ float a=float(i)*2.39996+0.6; rf+=textureLod(tR,ru+vec2(cos(a),sin(a)*1.6)*px*sqrt((float(i)+0.5)/8.0),lod); } rf/=8.0;
          float fr=0.16+0.84*pow(1.0-max(-fv.y,0.0),4.0); outgoingLight+=min(rf.rgb,vec3(2.0))*uRefl*fr*exp(-hh*2.1);
          if(uLive<0.5){ float far=length(fp)/uK; outgoingLight=mix(outgoingLight,backdrop(fv),smoothstep(1.4,10.0,far)*uFade); }
          #include <opaque_fragment>`)
    }
    m.customProgramCacheKey = () => 'studio-floor' + wood; return m }
    this.mats = [make(false), make(true)]
    this.plane = new THREE.PlaneGeometry(800, 800).rotateX(-Math.PI / 2)
    this.top = new THREE.ShapeGeometry(roundedShape(19, 9.4, 0.35), 12).rotateX(-Math.PI / 2)
    { const uv = this.top.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 9, uv.getY(i) / 9) }
    this.floor = new THREE.Mesh(this.plane, this.mats[0]); const spare = new THREE.Mesh(this.top, this.mats[1]); spare.visible = false; spare.receiveShadow = true; this.floor.receiveShadow = true; this.floor.name = 'studio-floor'; this.floor.frustumCulled = false
    const edge = new THREE.MeshStandardMaterial({ map: this.wood.map, normalMap: this.wood.normal, roughness: 0.55 })
    this.table = new THREE.Group(); const body = new THREE.Mesh(slab({ w: 19.06, d: 9.46, r: 0.38, y0: -0.42, y1: -0.004, rt: 0.05, rb: 0.05 }), edge); body.receiveShadow = true; this.table.add(body)
    this.group.add(this.dome, this.floor, spare, this.table); this.group.visible = false
    this.floor.onBeforeRender = (g, sc, cam) => this.reflect(g as THREE.WebGLRenderer, sc as THREE.Scene, cam as THREE.PerspectiveCamera)
  }
  async load(base = import.meta.env.BASE_URL) {
    const L = new HDRLoader(), T = new THREE.TextureLoader()
    const [a, b, p] = await Promise.all([L.loadAsync(base + 'hdri/studio.hdr'), L.loadAsync(base + 'hdri/living.hdr'), T.loadAsync(base + 'hdri/living.jpg')])
    for (const t of [a, b]) { t.mapping = THREE.EquirectangularReflectionMapping; t.wrapS = THREE.RepeatWrapping }
    this.hdr = { studio: a, living: b }; p.wrapS = THREE.RepeatWrapping; p.colorSpace = THREE.NoColorSpace; p.generateMipmaps = false; p.minFilter = THREE.LinearFilter; this.u.uPano.value = p; this.ready = true
  }
  resize(res: number) { if (this.rt?.width === res || (!res && !this.rt)) return; this.rt?.dispose(); this.rt = res ? new THREE.WebGLRenderTarget(res, res, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 0 }) : null; this.u.tR.value = this.rt?.texture ?? null }

  /** 把 HDRI 与柔光箱一起烘焙成预过滤环境贴图；alone 为单独查看零件时的四面柔光 */
  env(id: StudioId, size: number, alone = false) {
    const key = id + size + alone; if (this.envs[key]) return this.envs[key]!.texture
    const k = LOOK[id], s = new THREE.Scene(), hdr = this.hdr[k.hdr] ?? null, dome = new THREE.Mesh(new THREE.SphereGeometry(60, 64, 48), new THREE.ShaderMaterial({ side: THREE.BackSide, toneMapped: false, uniforms: { t: { value: hdr }, on: { value: hdr ? 1 : 0 }, hi: { value: k.hi * (alone ? 1.3 : 1) }, sat: { value: k.sat }, und: { value: alone ? 0.9 : k.under }, yaw: { value: k.hdr === 'living' ? 0.33 : 0.12 } }, vertexShader: 'varying vec3 p; void main(){ p=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'uniform sampler2D t; uniform float on,hi,sat,und,yaw; varying vec3 p; void main(){ vec3 d=normalize(p); vec3 c=vec3(0.55); if(on>0.5){ c=min(textureLod(t,vec2(atan(d.z,d.x)*0.15915494+0.5+yaw,asin(clamp(d.y,-1.0,1.0))*0.31830989+0.5),0.0).rgb,vec3(3.0)); } float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,sat)*hi; c*=mix(und,1.0,smoothstep(-0.25,0.12,d.y)); gl_FragColor=vec4(c,1.0); }' }))
    s.add(dome)
    const box = (a: number, e: number, w: number, h: number, i: number, r = 0, c = '#fff') => { // 柔光布：中心亮、边缘略暗，边框清晰
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({ side: THREE.DoubleSide, toneMapped: false, uniforms: { c: { value: new THREE.Color(c).multiplyScalar(i) } }, vertexShader: 'varying vec2 u; void main(){ u=uv*2.0-1.0; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }', fragmentShader: 'uniform vec3 c; varying vec2 u; void main(){ gl_FragColor=vec4(c*(1.0-0.45*dot(u,u)*0.5),1.0); }' }))
      m.position.setFromSphericalCoords(12, (90 - e) * D2R, a * D2R); m.lookAt(0, 0, 0); m.rotateZ(r * D2R); s.add(m)
    }
    const b = k.box
    if (alone) { box(-50, 38, 9, 7, 3); box(70, 5, 2.4, 10, 3.2); box(0, 84, 9, 9, 2.4); box(180, 20, 9, 5, 2); box(-120, -10, 3, 10, 2.4); box(0, -80, 10, 8, 1); box(20, -20, 5, 3, 1.2) }
    else { box(-48, 34, 8, 6.5, 2.6 * b, 0, KEY); box(90, 4, 0.9, 9.5, 5.5 * b, 0, RIM); box(-107, 1, 1.2, 7.4, 4 * b, 28); box(0, 80, 7, 3.4, 3.4 * b); box(158, 12, 1.4, 9, 3.6 * b, 0, RIM); box(-160, 24, 5, 3, 1.6 * b) }
    const pm = new THREE.PMREMGenerator(this.gl), rt = pm.fromScene(s, 0.045, 0.1, 100, { size } as any); pm.dispose(); s.traverse((o: any) => { o.geometry?.dispose(); o.material?.dispose() })
    this.envs[key] = rt; return rt.texture
  }
  get look() { return LOOK[this.id] }

  /** 布光。c 为主体中心，k 为主体尺度（主机 = 1），foot 为落地面积 */
  apply(L: Lamps, scene: THREE.Scene, camera: THREE.PerspectiveCamera, o: { c: THREE.Vector3; k: number; y: number; key?: number; rim?: number; env?: number; alone?: number; size: number; foot?: [number, number, number, number]; res: [number, number]; span?: number; far?: number; /** 拆开后背景提亮的程度 */ lift?: number; still?: number; base?: THREE.Vector3 }) {
    const q = this.look, { c } = o, k = o.k * (o.far ?? 1), key = o.key ?? 1, rim = o.rim ?? 1, al = o.alone ?? 0, near = 1 - al
    this.az = Math.atan2(camera.position.x - c.x, camera.position.z - c.z)
    // 始终让大柔光箱落在镜头看得到的那一侧面板上：绕到另一侧时灯架平滑换边
    const mr = THREE.MathUtils.clamp(-Math.sin(2 * this.az) * 2.4, -1, 1), am = Math.abs(mr)
    const at = (r: { a: number; e: number; d: number }, out: THREE.Vector3, off = 0) => { const a = this.az + (r.a * mr + off * (1 - am)) * D2R, e = r.e * D2R; return out.set(c.x + Math.sin(a) * Math.cos(e) * r.d * k, c.y + Math.sin(e) * r.d * k, c.z + Math.cos(a) * Math.cos(e) * r.d * k) }
    const rect = (l: THREE.RectAreaLight, r: typeof RIG.key, i: number, col: string, off: number) => { at(r, l.position, off); l.width = r.w * k; l.height = r.h * k; l.lookAt(c); l.rotateZ(r.r * mr * D2R); l.intensity = i; l.color.set(col) }
    rect(L.cove, RIG.key, q.key * key * (0.35 + 0.65 * near), KEY, -34); rect(L.win, RIG.strip, q.strip * rim * (0.3 + 0.7 * near), RIM, 13); rect(L.tvL, RIG.card, q.card * key * am * (0.3 + 0.7 * near), '#ffffff', -100)
    L.pl.forEach((p) => { p.intensity = 0 }); L.hemi.color.set('#ffffff'); L.hemi.groundColor.set('#777777'); L.hemi.intensity = q.hemi * (o.env ?? 1) + 0.5 * al
    // 投影光：与主柔光同向的平行光（柔和长影）+ 顶部补光
    at({ a: -44, e: 48, d: 20 }, L.sun.position, -34); L.sun.target.position.copy(c)
    if (o.still) { const n = o.still % 64, h = (i: number, b: number) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b) } return r - 0.5 }; v.set(h(n + 1, 2) * 5.2 * k, h(n + 1, 3) * 4.4 * k, 0).applyQuaternion(L.cove.quaternion); L.sun.position.add(v) } // 在柔光箱面积内取样，累积出真实的面光源软阴影
    L.sun.color.set(KEY); L.sun.intensity = q.sun * key
    const sc = L.sun.shadow.camera, sz = o.k * (o.span ?? 3.4); if (sc.right !== sz) { sc.left = sc.bottom = -sz; sc.right = sc.top = sz; sc.near = 1; sc.far = 60 * Math.max(1, k); sc.updateProjectionMatrix() }
    L.sun.shadow.radius = 5; L.sun.shadow.bias = -0.0009; L.sun.shadow.normalBias = 0.028 * k
    at({ a: 20, e: 76, d: 14 }, L.spot.position); L.spot.target.position.copy(c); L.spot.angle = Math.min(0.5, 0.1 + ((o.span ?? 3.4) / (o.far ?? 1)) * 0.045); L.spot.penumbra = 0.9; L.spot.color.set('#ffffff'); L.spot.intensity = 150 * q.top * key * k * k * (1 + al); L.spot.shadow.radius = 6; L.spot.shadow.normalBias = 0.035 * k; L.spot.shadow.bias = -0.0006
    const d = camera.position.distanceTo(c); L.fill.color.set('#ffffff'); L.fill.angle = 0.4; L.fill.penumbra = 1; L.fill.target.position.copy(c); L.fill.position.copy(camera.position).add(v.set(-0.3, 0.35, 0).multiplyScalar(d).applyQuaternion(camera.quaternion)); L.fill.intensity = (0.18 * key + 2.6 * al) * d * d
    scene.environment = this.env(this.id, o.size, al > 0.5); scene.environmentIntensity = q.env * (o.env ?? 1) * (1 + 0.9 * al); scene.environmentRotation.set(0, this.id === 'living' ? 0 : this.az + (mr < 0 ? -mr : 0) * 1.7, 0); scene.background = null; scene.fog = null
    // 地面与背景
    const u = this.u, live = this.id === 'living'; this.floor.position.y = this.table.position.y = o.y; this.dome.position.copy(camera.position)
    u.uMid.value.set(q.mid); u.uEdge.value.set(q.edge); u.uLow.value.set(q.low); const lf = q.open ? (o.lift ?? 0) * near : 0; if (lf) { u.uMid.value.lerp(c1.set(q.open![0]), lf); u.uEdge.value.lerp(c1.set(q.open![1]), lf); u.uLow.value.lerp(c1.set(q.open![2]), lf) } const kk = (o.env ?? 1); if (!live) { for (const x of [u.uMid, u.uEdge, u.uLow]) x.value.multiplyScalar(kk) }
    u.uRes.value.set(...o.res); u.uLive.value = live ? 1 : 0; u.uCtr.value.copy(o.base ?? c); u.uFoot.value.set(...(o.foot ?? [0, 0, 0, 0])); u.uFoot.value.w *= near; u.uRefl.value = this.rt ? q.refl : 0; u.uK.value = o.k
    const m = this.mats[+live], g = live ? this.top : this.plane; this.floor.material = m; this.floor.geometry = g
    this.floor.position.x = this.table.position.x = live ? u.uCtr.value.x : 0; this.floor.position.z = this.table.position.z = live ? u.uCtr.value.z : 0; const ts = live ? Math.max(1, o.k) : 1; this.floor.scale.setScalar(ts); this.table.scale.setScalar(ts); this.table.visible = live
    m.color.copy(c1.set(q.floor)); if (lf) m.color.lerp(c1.set(q.open![3]), lf); m.roughness = q.rough; m.envMapIntensity = live ? 0.8 : 0.5
  }
  private busy = false
  private reflect(gl: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera) {
    const rt = this.rt; if (this.busy || !rt) return
    const y = this.floor.position.y, p = v.setFromMatrixPosition(cam.matrixWorld).clone(); if (p.y <= y) return
    this.busy = true; const c = this.vcam, dir = new THREE.Vector3(0, 0, -1).transformDirection(cam.matrixWorld), up = new THREE.Vector3(0, 1, 0).transformDirection(cam.matrixWorld)
    c.position.set(p.x, 2 * y - p.y, p.z); c.up.set(up.x, -up.y, up.z); c.lookAt(c.position.x + dir.x, c.position.y - dir.y, c.position.z + dir.z); c.far = cam.far; c.updateMatrixWorld(); c.projectionMatrix.copy(cam.projectionMatrix); c.projectionMatrixInverse.copy(cam.projectionMatrixInverse)
    const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), -y - 0.0005).applyMatrix4(c.matrixWorldInverse), k = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), e = c.projectionMatrix.elements, q = new THREE.Vector4((Math.sign(k.x) + e[8]) / e[0], (Math.sign(k.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14])
    k.multiplyScalar(2 / k.dot(q)); e[2] = k.x; e[6] = k.y; e[10] = k.z + 1; e[14] = k.w
    this.u.uM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse)
    const prev = gl.getRenderTarget(), au = gl.shadowMap.autoUpdate, col = gl.getClearColor(new THREE.Color()).clone(), ca = gl.getClearAlpha(); gl.shadowMap.autoUpdate = false; this.group.visible = false
    gl.setRenderTarget(rt); gl.setClearColor(0, 0); gl.clear(); gl.render(scene, c); this.group.visible = true; gl.setClearColor(col, ca); gl.shadowMap.autoUpdate = au; gl.setRenderTarget(prev); this.busy = false
  }
  dispose() { this.rt?.dispose(); Object.values(this.envs).forEach((e) => e?.dispose()); Object.values(this.hdr).forEach((t) => t?.dispose()); this.u.uPano.value?.dispose() }
}
/** 与展示相关的主体参数：灯光尺度、落地面积 [圆半径, 半宽, 半深, 强度] */
export const SUBJECT = { console: { k: 1, foot: [0.8, 0.36, 1.02, 1] }, pad: { k: 0.55, foot: [0.1, 0.6, 0.35, 0.35] }, tv: { k: 2.7, foot: [0.1, 2.4, 1.2, 1] } } as const
