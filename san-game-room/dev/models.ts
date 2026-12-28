// 预计算模型几何：由 scripts/bake.mjs models 在无头浏览器里驱动，写入 public/models/
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { padShells } from '../src/three/pad'
import { pack } from '../src/three/packed'
import { SIZE, rig } from '../src/three/hands'
import { fitGrip } from '../src/three/handfit'

/** 手部模型（WebXR generic-hand，MIT，© 2019 Amazon）：焊接接缝 → 两次 Loop 细分平滑 → 保留每点最重的四根骨骼 */
async function hand() {
  const g = await new GLTFLoader().loadAsync('/dev/src/hand-right.glb'); let sm: THREE.SkinnedMesh | null = null; g.scene.updateMatrixWorld(true); g.scene.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) sm = o as THREE.SkinnedMesh }); const m = sm! as THREE.SkinnedMesh, G = m.geometry, B = m.skeleton.bones, D = 3 + B.length
  let V: Float64Array[] = [], F: number[] = []; const map = new Map<string, number>(), ids: number[] = [], p = G.attributes.position, si = G.attributes.skinIndex, sw = G.attributes.skinWeight
  for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map((x) => Math.round(x * 2e5)).join(); let e = map.get(k); if (e == null) { const v = new Float64Array(D); v[0] = p.getX(i); v[1] = p.getY(i); v[2] = p.getZ(i); for (let c = 0; c < 4; c++) v[3 + si.getComponent(i, c)] += sw.getComponent(i, c); e = V.length; V.push(v); map.set(k, e) } ids.push(e) }
  for (let i = 0; i < G.index!.count; i += 3) { const t = [0, 1, 2].map((c) => ids[G.index!.getX(i + c)]); if (new Set(t).size === 3) F.push(...t) }
  const mix = (l: [Float64Array, number][]) => { const o = new Float64Array(D); for (const [v, w] of l) for (let i = 0; i < D; i++) o[i] += v[i] * w; return o }
  for (let lv = 0; lv < 2; lv++) {
    const E = new Map<number, { a: number; b: number; o: number[]; id: number }>(), n = V.length, nb: Set<number>[] = V.map(() => new Set<number>()), rim: number[][] = V.map(() => [])
    const key = (a: number, b: number) => (a < b ? a * n + b : b * n + a); for (let i = 0; i < F.length; i += 3) for (let c = 0; c < 3; c++) { const a = F[i + c], b = F[i + ((c + 1) % 3)], o = F[i + ((c + 2) % 3)], k = key(a, b), e = E.get(k); nb[a].add(b); nb[b].add(a); if (e) e.o.push(o); else E.set(k, { a, b, o: [o], id: -1 }) }
    for (const e of E.values()) if (e.o.length === 1) { rim[e.a].push(e.b); rim[e.b].push(e.a) }
    const N = V.map((v, i) => { if (rim[i].length === 2) return mix([[v, 0.75], [V[rim[i][0]], 0.125], [V[rim[i][1]], 0.125]]); const k = nb[i].size, b = k === 3 ? 3 / 16 : 3 / (8 * k); return mix([[v, 1 - k * b], ...[...nb[i]].map((j) => [V[j], b] as [Float64Array, number])]) })
    for (const e of E.values()) { e.id = N.length; N.push(e.o.length === 2 ? mix([[V[e.a], 0.375], [V[e.b], 0.375], [V[e.o[0]], 0.125], [V[e.o[1]], 0.125]]) : mix([[V[e.a], 0.5], [V[e.b], 0.5]])) }
    const T: number[] = []; for (let i = 0; i < F.length; i += 3) { const [a, b, c] = [F[i], F[i + 1], F[i + 2]], x = E.get(key(a, b))!.id, y = E.get(key(b, c))!.id, z = E.get(key(c, a))!.id; T.push(a, x, z, x, b, y, z, y, c, x, y, z) } V = N; F = T
  }
  const out = new THREE.BufferGeometry(), P = new Float32Array(V.length * 3), I = new Uint8Array(V.length * 4), W = new Float32Array(V.length * 4); V.forEach((v, i) => { P.set(v.subarray(0, 3), i * 3); const l = Array.from(v.subarray(3), (w, j) => [w, j]).sort((a, b) => b[0] - a[0]).slice(0, 4), s = l.reduce((a, b) => a + b[0], 0); l.forEach(([w, j], c) => { I[i * 4 + c] = j; W[i * 4 + c] = w / s }) })
  out.setAttribute('position', new THREE.BufferAttribute(P, 3)); out.setAttribute('skinIndex', new THREE.BufferAttribute(I, 4)); out.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4)); out.setIndex(F); out.computeVertexNormals()
  // 绑定姿势：骨骼在网格坐标中的矩阵
  const bind = B.map((b, i) => ({ n: b.name, m: m.skeleton.boneInverses[i].clone().invert().toArray().map((x) => +x.toFixed(6)) })), big = out.clone().scale(SIZE, SIZE, SIZE), t0 = performance.now(), f = fitGrip(rig({ geo: big, bind }), big), r5 = (x: unknown): any => JSON.parse(JSON.stringify(x, (_, v) => (typeof v === 'number' ? +v.toFixed(5) : v)))
  ;(window as any).note = `握姿 ${f.hold.map((x) => x.toFixed(2)).join(' ')} 代价 ${f.cost.toFixed(0)} 用时 ${Math.round(performance.now() - t0)}ms\n右 ${JSON.stringify(f.R.err)}\n左 ${JSON.stringify(f.L.err)}`
  return pack({ mesh: out }, r5({ bind, R: f.R.grip, L: f.L.grip }))
}
const out: Record<string, Uint8Array> = { pad: padShells(), hand: await hand() }
;(window as any).names = Object.keys(out)
;(window as any).get = (n: string) => { const s = out[n]; let r = ''; for (let k = 0; k < s.length; k += 32766) r += btoa(String.fromCharCode(...s.subarray(k, k + 32766))); return r }
;(window as any).done = true
