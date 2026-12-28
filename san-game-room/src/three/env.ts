// 平面反射：地板、黑玻璃茶几、落地窗。从镜像机位再渲染一次房间，反射位置与视差完全正确。
import * as THREE from 'three'
import { giUniforms } from './gi'

export class Planar {
  rt: THREE.WebGLRenderTarget | null
  u = { tRf: { value: null as THREE.Texture | null }, mRf: { value: new THREE.Matrix4() }, kRf: { value: 0 }, bRf: { value: 2 } }
  private cam = new THREE.PerspectiveCamera(); private static busy = false; private fr = new THREE.Frustum()
  /** n·x = d 的平面；res 为 0 时不启用（低画质档退回环境贴图反射）。at 为平面上物体的包围盒，看不见时不渲染 */
  constructor(res: number, private n: THREE.Vector3, private d: number, private at: THREE.Box3 | null = null, public strength = 1, blur = 2) {
    this.rt = res > 0 ? new THREE.WebGLRenderTarget(res * 2, res, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: blur < 1 ? 4 : 0 }) : null
    this.u.tRf.value = this.rt?.texture ?? null; this.u.kRf.value = this.rt ? strength : 0; this.u.bRf.value = blur
  }
  /** 让材质的环境反射改用这面镜子；粗糙度、菲涅尔仍由材质自身决定 */
  apply<M extends THREE.MeshStandardMaterial>(m: M) { m.defines = { ...m.defines, GI_PLANAR: '' }; m.onBeforeCompile = (s) => { giUniforms(s); Object.assign(s.uniforms, this.u) }; m.customProgramCacheKey = () => 'planar'; return m }
  render(gl: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera, hide: THREE.Object3D[]) {
    if (!this.rt || Planar.busy) return
    const { n, d } = this, p = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld), side = p.dot(n) - d; if (side <= 0.05) return
    if (this.at) { this.fr.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); if (!this.fr.intersectsBox(this.at)) return }
    Planar.busy = true
    const v = this.cam, dir = new THREE.Vector3(0, 0, -1).transformDirection(cam.matrixWorld), up = new THREE.Vector3(0, 1, 0).transformDirection(cam.matrixWorld)
    v.position.copy(p).addScaledVector(n, -2 * side); v.up.copy(up).reflect(n); v.lookAt(new THREE.Vector3().copy(v.position).add(dir.reflect(n)))
    v.near = cam.near; v.far = Math.min(cam.far, 400); v.updateMatrixWorld(); v.projectionMatrix.copy(cam.projectionMatrix); v.projectionMatrixInverse.copy(cam.projectionMatrixInverse)
    const plane = new THREE.Plane(n.clone(), -d - 0.002).applyMatrix4(v.matrixWorldInverse), c = new THREE.Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant), e = v.projectionMatrix.elements
    const q = new THREE.Vector4((Math.sign(c.x) + e[8]) / e[0], (Math.sign(c.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14])
    c.multiplyScalar(2 / c.dot(q)); e[2] = c.x; e[6] = c.y; e[10] = c.z + 1; e[14] = c.w
    this.u.mRf.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse)
    const prev = gl.getRenderTarget(), au = gl.shadowMap.autoUpdate, nu = gl.shadowMap.needsUpdate, vis = hide.map((o) => o.visible)
    gl.shadowMap.autoUpdate = false; gl.shadowMap.needsUpdate = false; hide.forEach((o) => { o.visible = false })
    gl.setRenderTarget(this.rt); gl.setClearColor(0, 1); gl.clear(); gl.render(scene, v)
    hide.forEach((o, i) => { o.visible = vis[i] }); gl.shadowMap.autoUpdate = au; gl.shadowMap.needsUpdate = nu; gl.setRenderTarget(prev); Planar.busy = false
  }
  dispose() { this.rt?.dispose() }
}
