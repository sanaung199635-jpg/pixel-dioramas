import * as THREE from 'three'
/** 可拆解零件：说明 + 爆炸位移 + 在滑块上的时间窗 */
export interface PartInfo { id: string; zh: string; en: string; role: string; where: string; ex: [number, number, number]; win: [number, number] }
export interface Part { info: PartInfo; obj: THREE.Group }
export interface Teardown { parts: Map<string, Part>; root: THREE.Object3D; center: THREE.Vector3; radius: number; spread: number; lift: number; highlight(id: string | null): void }
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)

export class PartSet {
  parts = new Map<string, Part>()
  constructor(public root: THREE.Object3D, infos: PartInfo[]) {
    for (const info of infos) { const obj = new THREE.Group(); obj.name = info.id; obj.userData.part = info.id; root.add(obj); this.parts.set(info.id, { info, obj }) }
  }
  g(id: string) { return this.parts.get(id)!.obj }
  add(id: string, geo: THREE.BufferGeometry, mat: THREE.Material, o: { cast?: boolean; name?: string } = {}) {
    const m = new THREE.Mesh(geo, mat)
    m.castShadow = o.cast ?? true; m.receiveShadow = true
    if (o.name) m.name = o.name
    this.g(id).add(m)
    return m
  }
  /** 大量重复的小零件用实例化绘制 */
  many(id: string, geo: THREE.BufferGeometry, mat: THREE.Material, list: { p: [number, number, number]; r?: [number, number, number]; s?: [number, number, number] }[], cast = false) {
    const m = new THREE.InstancedMesh(geo, mat, list.length), d = new THREE.Object3D()
    list.forEach((o, i) => { d.position.set(...o.p); d.rotation.set(...(o.r ?? [0, 0, 0])); d.scale.set(...(o.s ?? [1, 1, 1])); d.updateMatrix(); m.setMatrixAt(i, d.matrix) })
    m.castShadow = cast; m.receiveShadow = true
    m.computeBoundingSphere()
    this.g(id).add(m)
    return m
  }
}
/** 悬停 / 选中高亮：临时换成带蓝色自发光的材质副本，不影响共享材质 */
export function highlighter(parts: Map<string, Part>) {
  let cur: string | null = null
  const saved: [THREE.Mesh, THREE.Material | THREE.Material[]][] = [], cache = new Map<THREE.Material, THREE.Material>()
  return (id: string | null) => {
    if (id === cur) return
    cur = id
    saved.forEach(([m, x]) => { m.material = x }); saved.length = 0
    if (!id) return
    parts.get(id)?.obj.traverse((o) => {
      const m = o as THREE.Mesh, a = m.material as THREE.MeshStandardMaterial
      if (!m.isMesh || !a || !('emissive' in a)) return
      let c = cache.get(a) as THREE.MeshStandardMaterial | undefined
      if (!c) { c = a.clone(); c.onBeforeCompile = a.onBeforeCompile; c.customProgramCacheKey = a.customProgramCacheKey; c.emissive.set('#4b93e6'); c.emissiveMap = null; c.emissiveIntensity = 0.1; cache.set(a, c) }
      saved.push([m, a]); m.material = c
    })
  }
}
