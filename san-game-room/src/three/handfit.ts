// 握姿离线求解（右手，手柄坐标系，单位 10 厘米）。只在 scripts/bake.mjs models 时运行，结果写入 public/models/hand.bin
import * as THREE from 'three'
import { STICK, body } from './pad'
import { fk, type Grip, type Pose, type Rig } from './hands'
import { clamp } from '../core/util'

const D = Math.PI / 180, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), MM = 0.01
const LIM: [number, number][][] = [[[-0.9, 0.7], [-0.9, 0.9], [-1.0, 1.0], [-1.15, 0.3], [-1.4, 0.45]], [[-0.34, 0.34], [-1.5, 0.4], [-1.75, 0.05], [-1.2, 0.05]]]
/** 逆向运动学：让指腹落到 p（手腕坐标系），掌侧法线朝向 n */
function ik(g: Rig, f: number, start: Pose, p: THREE.Vector3, n: THREE.Vector3, wn = 0.05): Pose {
  const a = start.slice(), rest = start.slice(), lim = LIM[f ? 1 : 0], M: THREE.Matrix4[] = [], k = a.length, q = V(), d = V()
  const ev = (x: Pose) => { fk(g, f, x, M); const e = M[g.chain[f].length - 2]; q.copy(g.pulp[f]).applyMatrix4(e); d.set(0, -1, 0).transformDirection(e); return [q.x - p.x, q.y - p.y, q.z - p.z, (d.x - n.x) * wn, (d.y - n.y) * wn, (d.z - n.z) * wn, ...x.map((v, i) => (v - rest[i]) * 0.012), ...(f ? [(x[3] - 0.62 * x[2]) * 0.05] : [])] }
  // 带自适应阻尼的最小二乘：只接受让误差变小的步子；顶到活动范围边缘的关节先冻结，由其余关节补足
  const sq = (e: number[]) => e.reduce((s, v) => s + v * v, 0); let e0 = ev(a), c0 = sq(e0), lam = 1e-3
  for (let it = 0; it < 60 && lam < 1e3; it++) {
    const J = a.map((_, i) => { const b = a.slice(); b[i] += 1e-3; return ev(b).map((v, j) => (v - e0[j]) / 1e-3) }), g0 = J.map((r) => r.reduce((s, v, q) => s + v * e0[q], 0)), id = a.map((_, i) => i).filter((i) => !((a[i] <= lim[i][0] + 1e-6 && g0[i] > 0) || (a[i] >= lim[i][1] - 1e-6 && g0[i] < 0))), m = id.length; if (!m) break
    let ok = false; for (; lam < 1e3 && !ok; ) {
      const A = id.map((i) => [...id.map((j) => J[i].reduce((s, v, q) => s + v * J[j][q], 0) + (i === j ? lam : 0)), -g0[i]])
      for (let i = 0; i < m; i++) { let b = i; for (let j = i + 1; j < m; j++) if (Math.abs(A[j][i]) > Math.abs(A[b][i])) b = j; [A[i], A[b]] = [A[b], A[i]]; for (let j = 0; j < m; j++) { if (j === i) continue; const w = A[j][i] / A[i][i]; for (let c = i; c <= m; c++) A[j][c] -= w * A[i][c] } }
      const b = a.slice(); id.forEach((i, n) => { b[i] = clamp(a[i] + clamp(A[n][m] / A[n][n], -0.5, 0.5), lim[i][0], lim[i][1]) }); const e = ev(b), c = sq(e)
      if (c < c0) { ok = c0 - c > 1e-9; for (let i = 0; i < k; i++) a[i] = b[i]; e0 = e; c0 = c; lam = Math.max(1e-6, lam * 0.3); if (!ok) lam = 1e9 } else lam *= 4
    }
  }
  return a
}


const Fd = (x: number, y: number, z: number) => body(x * 100, y * 100, z * 100) * MM
export interface Fit { grip: Grip; cost: number; err: Record<string, number> }
/** h：[偏航, 俯仰, 翻滚（度）, y, z] —— x 由手掌贴合自动决定 */
function solve(g: Rig, pts: THREE.Vector3[], left: boolean, h: number[]): Fit {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(h[1] * D, h[0] * D, h[2] * D, 'YXZ')).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -Math.PI / 2))), pos = V(0.95, h[3], h[4]), W = new THREE.Matrix4(), err: Record<string, number> = {}; let cost = 0
  // 掌面贴合：沿掌心方向推到刚好压住曲面 1.5 毫米
  const palm = V(0, -1, 0).applyQuaternion(q), v = V(); for (let it = 0; it < 16; it++) { W.compose(pos, q, V(1, 1, 1)); let m = 9; for (const x of pts) { v.copy(x).applyMatrix4(W); m = Math.min(m, Fd(v.x, v.y, v.z)) } const d = m + 0.015; if (Math.abs(d) < 0.0006) break; pos.addScaledVector(palm, clamp(d, -0.12, 0.12) * 0.8) } W.compose(pos, q, V(1, 1, 1))
  const M: THREE.Matrix4[] = [], a1 = V(), a2 = V()
  const touch = (f: number, a: Pose, from: number) => { fk(g, f, a, M); const c = g.chain[f]; let m = 9; for (let i = from; i < c.length - 1; i++) { a1.setFromMatrixPosition(M[i]); a2.setFromMatrixPosition(M[i + 1]); for (let k = i === from ? 2 : 0; k <= 4; k++) { v.copy(a1).lerp(a2, k / 4).applyMatrix4(W); m = Math.min(m, Fd(v.x, v.y, v.z) - g.r[f][i] * 0.86) } } return m }
  const wrap = (f: number, ab: number): Pose => { const a: Pose = [ab, 0.1, -0.08, -0.05], st = [1, 2, 3], mx = [-1.45, -1.7, -1.05]; st.forEach((i, k) => { for (let s = 0; s < 120; s++) { a[i] -= 0.016; if (a[i] < mx[k] || touch(f, a, i) < -0.004) { a[i] += 0.016; break } } }); return a }
  const fixed = [[], [], wrap(2, 0.02), wrap(3, 0.05), wrap(4, 0.1)] as Pose[], Wi = W.clone().invert(), L = (x: number, y: number, z: number) => V(x * MM, y * MM, z * MM).applyMatrix4(Wi), N = (x: number, y: number, z: number) => V(x, y, z).normalize().transformDirection(Wi)
  // 食指：扳机（静止 / 压下）与肩键
  const i0: Pose = [0, -0.35, -0.7, -0.4], r2 = ik(g, 1, i0, L(54, -10.5, -51.5), N(0, 0.12, 1)), r2p = ik(g, 1, r2, L(54, -13, -46.5), N(0, 0.3, 1)), r1 = ik(g, 1, i0, L(55, 9.6, -40.5), N(0, -0.8, 0.6)), r1p = ik(g, 1, r1, L(55, 7.9, -39.6), N(0, -0.8, 0.6))
  // 拇指：摇杆（含四个方向与按下）、四个功能键 / 方向键、其余小键。左右手镜像，坐标统一用右侧
  const t0: Pose = [-0.1, 0.15, 0, -0.2, -0.25], th: Record<string, Pose> = {}, down = N(-0.12, -1, -0.1), [sx, sy, sz] = STICK[1], starts: Pose[] = [t0, [0.1, 0.35, 0.2, -0.75, -0.8], [0.35, 0.1, -0.3, -1.0, -0.5], [-0.3, 0.5, 0.4, -0.4, -1.1], [0.45, -0.4, 0.3, -0.9, -0.9]]
  const S = (k: string, x: number, y: number, z: number, b?: Pose) => { const p = L(x, y, z); let bc = 1e9; for (const st of b ? [b] : [...(th.st ? [th.st] : []), ...starts]) { const a = ik(g, 0, st, p, down), e = (fk(g, 0, a, M), v.copy(g.pulp[0]).applyMatrix4(M[2]).distanceTo(p)), c = e + Math.max(0, -0.015 - touch(0, a, 0)) * 0.8 + 0.012 * a.reduce((s, x, i) => s + Math.abs(x - (b ?? th.st ?? t0)[i]), 0); if (c < bc) { bc = c; th[k] = a } } }
  const top = sy + 6.6; S('st', sx + 1.5, top, sz + 0.5); for (const [k, a, b] of [['xp', 1, 0], ['xn', -1, 0], ['yp', 0, 1], ['yn', 0, -1]] as const) S(k, sx + 1.5 + a * 7, top - 1.4, sz + 0.5 + b * 7, th.st); S('st3', sx + 1.5, top - 1.7, sz + 0.5, th.st)
  const by = left ? 12.4 : 13.6, r = left ? 8.6 : 9.6; for (const [k, a, b] of [['up', 0, -r], ['out', r, 0], ['dn', 0, r], ['in', -r, 0]] as const) { S(k, 51.5 + a, by + 0.4, -13 + b); S(k + 'p', 51.5 + a, by - 1.2, -13 + b, th[k]) }
  S('mn', 37.6, 13.5, -28); S('mnp', 37.6, 12.4, -28, th.mn); S('tc', 20, 15.6, -20); S('tcp', 20, 14.8, -20, th.tc); S('ps', 3, 14.6, 8.5); S('psp', 3, 13.7, 8.5, th.ps)
  // 代价：指腹到按键的误差（毫米）、手指穿入外壳、手腕过度弯折
  const er = (n: string, f: number, a: Pose, w: number, x: number, y: number, z: number) => { fk(g, f, a, M); const e = v.copy(g.pulp[f]).applyMatrix4(M[g.chain[f].length - 2]).distanceTo(L(x, y, z)) * 100; err[n] = +e.toFixed(1); cost += w * e * e; if (f === 0) { const c = a2.set(0, -1, 0).transformDirection(M[2]).dot(down); if (n === 'st') err.flat = +c.toFixed(2); cost += w * 26 * (1 - c) + w * 30 * Math.max(0, -a[4] - 0.55) ** 2 } }
  er('st', 0, th.st, 4, sx + 1.5, top, sz + 0.5); er('xp', 0, th.xp, 1, sx + 8.5, top - 1.4, sz + 0.5); er('xn', 0, th.xn, 1, sx - 5.5, top - 1.4, sz + 0.5); er('yp', 0, th.yp, 1, sx + 1.5, top - 1.4, sz + 7.5); er('yn', 0, th.yn, 1, sx + 1.5, top - 1.4, sz - 6.5)
  er('up', 0, th.up, 2, 51.5, by + 0.4, -13 - r); er('dn', 0, th.dn, 2.5, 51.5, by + 0.4, -13 + r); er('out', 0, th.out, 2, 51.5 + r, by + 0.4, -13); er('in', 0, th.in, 2, 51.5 - r, by + 0.4, -13); er('mn', 0, th.mn, 0.6, 37.6, 13.5, -28); er('tc', 0, th.tc, 0.15, 20, 15.6, -20); er('ps', 0, th.ps, 0.15, 3, 14.6, 8.5)
  er('r2', 1, r2, 3, 54, -10.5, -51.5); er('r2p', 1, r2p, 2, 54, -13, -46.5); er('r1', 1, r1, 2, 55, 9.6, -40.5)
  const pen = (n: string, d: number, w: number) => { const e = Math.max(0, -d * 100 - 1.5); err[n] = +(d * 100).toFixed(1); cost += w * e * e }; pen('pThumb', touch(0, th.st, 0), 3); for (const k of ['up', 'dn', 'out', 'in']) pen('p_' + k, touch(0, th[k], 0), 1.5); pen('pIndex', touch(1, r2, 1), 3)
  for (const f of [2, 3, 4]) { const d = touch(f, fixed[f], 2) * 100; err['f' + f] = +d.toFixed(1); cost += 1.2 * Math.max(0, Math.abs(d) - 1) ** 2 } cost += 0.05 * (Math.max(0, h[0] - 34) ** 2 + Math.max(0, -h[1] - 14) ** 2 + Math.max(0, h[1] - 22) ** 2) * 10
  return { grip: { wrist: W.toArray(), fixed, index: { r2, r2p, r1, r1p }, thumb: th }, cost, err }
}
/** 五个自由度的下山单纯形搜索 */
export function fitGrip(g: Rig, geo: THREE.BufferGeometry, evals = 560) {
  const inv = g.bind[g.names.indexOf('wrist')].clone().invert(), p = geo.attributes.position, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight, pts: THREE.Vector3[] = []
  for (let i = 0; i < p.count; i += 23) { let b = 0; for (let c = 1; c < 4; c++) if (sw.getComponent(i, c) > sw.getComponent(i, b)) b = c; const n = g.names[si.getComponent(i, b)]; if (n === 'wrist' || (n.endsWith('metacarpal') && n[0] !== 't')) pts.push(V().fromBufferAttribute(p, i).applyMatrix4(inv)) }
  let n = 0; const F = (h: number[]) => (n++, solve(g, pts, false, h).cost + solve(g, pts, true, h).cost), best = { x: [0], c: 1e9 }
  for (const st of [[30, -7, 11, 0.1, 1.1], [30, 8, 20, -0.12, 1.0], [24, -4, 28, 0, 1.15], [34, 0, -2, 0.08, 1.05]]) {
    const step = [8, 8, 12, 0.12, 0.14]; let S = [st, ...step.map((d, i) => st.map((x, j) => (i === j ? x + d : x)))].map((x) => ({ x, c: F(x) })); const end = n + evals / 4
    while (n < end) { S.sort((a, b) => a.c - b.c); const w = S[5], c = st.map((_, j) => S.slice(0, 5).reduce((a, b) => a + b.x[j] / 5, 0)), at = (k: number) => { const x = c.map((v, j) => v + (w.x[j] - v) * k); return { x, c: F(x) } }, r = at(-1); if (r.c < S[0].c) { const e = at(-2); S[5] = e.c < r.c ? e : r } else if (r.c < S[4].c) S[5] = r; else { const k = at(r.c < w.c ? -0.5 : 0.5); if (k.c < Math.min(r.c, w.c)) S[5] = k; else S = S.map((q, i) => { if (!i) return q; const x = q.x.map((v, j) => (v + S[0].x[j]) / 2); return { x, c: F(x) } }) } }
    S.sort((a, b) => a.c - b.c); if (S[0].c < best.c) Object.assign(best, S[0])
  }
  const R = solve(g, pts, false, best.x), L = solve(g, pts, true, best.x); return { hold: best.x, cost: best.c, R, L }
}
