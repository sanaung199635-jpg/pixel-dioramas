// 间接光烘焙器：在显卡上对房间做路径追踪，得到逐顶点辐照度与探针体。由 scripts/bake.mjs 在无头浏览器里驱动。
// 四组灯光在同一条光路上同时累积；光源用面积采样直接连接，天光由逃出窗外的光线贡献。最多 5 次反弹。
import * as THREE from 'three'
import { BVHShaderGLSL, FloatVertexAttributeTexture, MeshBVH, MeshBVHUniformStruct, SAH } from 'three-mesh-bvh'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { GRID, GROUPS, print, statics } from '../src/three/gi'
import { loadRoomAssets } from '../src/three/assets'
import { buildPlant, buildRack, buildRoom, R } from '../src/three/rooms'
import { SCR, buildTv } from '../src/three/tv'
import type { EnvId } from '../src/core/store'

const q = new URLSearchParams(location.search), env = (q.get('env') ?? 'bangkok') as EnvId, SPP = +(q.get('spp') ?? 1024), PSPP = +(q.get('pspp') ?? 1024), BATCH = +(q.get('batch') ?? 1), REST = +(q.get('rest') ?? 0), DEPTH = 5, DIM = 17
const log = (s: string) => { document.getElementById('log')!.textContent += s + '\n'; console.log(s) }
const T0 = performance.now(), sec = () => ((performance.now() - T0) / 1000).toFixed(1) + 's'

/* ———— 场景 ———— */
await loadRoomAssets(env)
const set = buildRoom(env, 'night', 0), scene = new THREE.Group(); scene.add(set.group); scene.updateMatrixWorld(true)
const list = statics(set.group), tv = buildTv(); tv.root.position.set(0, R.table, -21.9); tv.root.updateMatrixWorld(true)
const anchor = new THREE.Vector3().setFromMatrixPosition(tv.anchor.matrixWorld)
const albedo = (m: THREE.MeshStandardMaterial) => { const c = m.userData.alb ? new THREE.Color().fromArray(m.userData.alb) : m.color.clone(); if (m.metalness > 0.5) c.multiplyScalar(0.62); return [Math.min(c.r, 0.9), Math.min(c.g, 0.9), Math.min(c.b, 0.9), m.userData.thin ?? (m.side === THREE.DoubleSide ? 0.0001 : 0)] }
const soup = (m: THREE.Mesh, a: number[]) => { const g = new THREE.BufferGeometry(), n = m.geometry.attributes.position.count, c = new Float32Array(n * 4); for (let i = 0; i < n; i++) c.set(a, i * 4); g.setAttribute('position', m.geometry.attributes.position.clone()); g.setAttribute('alb', new THREE.BufferAttribute(c, 4)); g.setIndex(m.geometry.index ? m.geometry.index.clone() : new THREE.BufferAttribute(Uint32Array.from({ length: n }, (_, i) => i), 1)); return g.applyMatrix4(m.matrixWorld) }
const solids = list.filter((m) => !m.userData.shell).map((m) => soup(m, albedo(m.material as THREE.MeshStandardMaterial)))
const boxAt = (w: number, h: number, d: number, p: THREE.Vector3, a: number[]) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d)); m.position.copy(p); m.updateMatrixWorld(); return soup(m, a) }
solids.push(boxAt(SCR.w + 0.2, SCR.h + 0.2, 0.2, anchor.clone().add(new THREE.Vector3(0, 0, -0.16)), [0.02, 0.02, 0.02, 0]))
for (const [o, p, ry] of [[buildRack(env === 'white' ? 'white' : env === 'wood' ? 'wood' : 'dark').group, [24.2, 0, -20.6], -0.36], [buildPlant('dark'), [-26.6, 0, -19.6], 0]] as [THREE.Group, number[], number][]) { o.position.set(p[0], p[1], p[2]); o.rotation.y = ry; o.updateMatrixWorld(true); o.traverse((x) => { const m = x as THREE.Mesh; if (m.isMesh && !(m as any).isInstancedMesh && (m.material as any).isMeshStandardMaterial) solids.push(soup(m, albedo(m.material as THREE.MeshStandardMaterial))) }) }

/* ———— 光源表：按功率分配 2048 个条目，每条是一个三角形 ———— */
const LN = 2048, LT = new Float32Array(2048 * 16 * 4), cnt = [0, 0, 0, 0]
type Tri = { a: THREE.Vector3; e1: THREE.Vector3; e2: THREE.Vector3; c: THREE.Color; area: number }
const lights: Tri[][] = [[], [], [], []]
const addEmit = (g: number, m: THREE.Mesh, c: THREE.Color) => { const p = m.geometry.attributes.position, ix = m.geometry.index, n = ix ? ix.count : p.count, v = [0, 1, 2].map(() => new THREE.Vector3()); m.updateWorldMatrix(true, false); const M = new THREE.Matrix4(), inst = (m as any).isInstancedMesh ? (m as THREE.InstancedMesh) : null; for (let k = 0; k < (inst ? inst.count : 1); k++) { M.copy(m.matrixWorld); if (inst) { const q2 = new THREE.Matrix4(); inst.getMatrixAt(k, q2); M.multiply(q2) } for (let i = 0; i < n; i += 3) { v.forEach((x, j) => x.fromBufferAttribute(p, ix ? ix.getX(i + j) : i + j).applyMatrix4(M)); const e1 = v[1].clone().sub(v[0]), e2 = v[2].clone().sub(v[0]), area = e1.clone().cross(e2).length() / 2; if (area > 1e-6) lights[g].push({ a: v[0].clone(), e1, e2, c, area }) } } }
set.group.traverse((o) => { const m = o as THREE.Mesh, mt = m.material as THREE.MeshBasicMaterial; if (!m.isMesh || Array.isArray(mt)) return; if (mt.isMeshBasicMaterial && mt.userData.base && !o.userData.noEmit) { const r = set.rgb.includes(mt), k = mt.userData.lux ?? 3; addEmit(r ? 2 : 0, m, r ? new THREE.Color(k, k, k) : new THREE.Color().copy(mt.userData.base).multiplyScalar(k)) } else if ((mt as any).emissiveIntensity > 0 && (mt as any).emissive?.getHex() && mt.userData.lux) addEmit(0, m, (mt as any).emissive.clone().multiplyScalar(mt.userData.lux)) })
{ const p = new THREE.Mesh(new THREE.PlaneGeometry(SCR.w, SCR.h)); p.position.copy(anchor).add(new THREE.Vector3(0, 0, 0.02)); addEmit(3, p, new THREE.Color(1, 1, 1)) }
lights.forEach((l, g) => {
  const pw = l.map((t) => t.area * (t.c.r + t.c.g + t.c.b)), S = pw.reduce((a, b) => a + b, 0); if (!l.length) return; cnt[g] = LN; let acc = 0, at = 0; const idx: number[] = []
  l.forEach((_, i) => { acc += (pw[i] / S) * LN; while (at < Math.round(acc) && at < LN) { idx.push(i); at++ } }); while (idx.length < LN) idx.push(l.length - 1)
  const pick = new Map<number, number>(); idx.forEach((i) => pick.set(i, (pick.get(i) ?? 0) + 1)); let area = 0, got = 0; l.forEach((t, i) => { area += pw[i]; if (pick.has(i)) got += pw[i] })
  idx.forEach((i, k) => { const t = l[i], o = ((g * 4 + Math.floor(k / 512)) * 2048 + (k % 512) * 4) * 4, w = ((t.area * LN) / pick.get(i)!) * (area / got); LT.set([...t.a.toArray(), w, ...t.e1.toArray(), 0, ...t.e2.toArray(), 0, t.c.r, t.c.g, t.c.b, 0], o) })
  log(`光源组 ${GROUPS[g]}：${l.length} 个三角形，功率 ${(S / 3).toFixed(1)}`)
})
// 发光面也放进场景：光线恰好打中灯时按多重重要性采样加权，灯槽内壁这类紧贴光源的地方才不会爆亮
const S4 = lights.map((l) => l.reduce((a, t) => a + t.area * (t.c.r + t.c.g + t.c.b), 0))
lights.forEach((l, g) => { if (!l.length) return; const ge = new THREE.BufferGeometry(), P = new Float32Array(l.length * 9), C = new Float32Array(l.length * 12); l.forEach((t, i) => { P.set([...t.a.toArray(), ...t.a.clone().add(t.e1).toArray(), ...t.a.clone().add(t.e2).toArray()], i * 9); for (let k = 0; k < 3; k++) C.set([t.c.r, t.c.g, t.c.b, -(g + 1)], i * 12 + k * 4) }); ge.setAttribute('position', new THREE.BufferAttribute(P, 3)); ge.setAttribute('alb', new THREE.BufferAttribute(C, 4)); ge.setIndex(new THREE.BufferAttribute(Uint32Array.from({ length: l.length * 3 }, (_, i) => i), 1)); solids.push(ge) })
const world = mergeGeometries(solids)!; log(`${env}：${list.length} 个静态网格，${(world.index!.count / 3 / 1000).toFixed(0)}k 三角形`)
const bvh = new MeshBVH(world, { strategy: SAH, maxLeafSize: 4 } as any); log('加速结构 ' + sec())
const lightTex = new THREE.DataTexture(LT, 2048, 16, THREE.RGBAFormat, THREE.FloatType); lightTex.needsUpdate = true
const spots = set.bake.spots, SN = 24; log(`${spots.length} 个射灯`)

/* ———— 接收点：去重，并向所在面的内部微移，避免贴着墙角采样 ———— */
const uniq = new Map<string, number>(), RP: number[] = [], RN2: number[] = [], maps: Uint32Array[] = []
for (const m of list) {
  const g = m.geometry, p = g.attributes.position, nn = g.attributes.normal, ix = g.index, n = p.count, map = new Uint32Array(n), nm = new THREE.Matrix3().getNormalMatrix(m.matrixWorld), cen = new Float32Array(n * 4), up = m.userData.shell ? 0.32 : 0.025, /* 地毯绒毛在底板之上采样 */ v = new THREE.Vector3(), w = new THREE.Vector3(), t = [0, 0, 0]
  const W = new Float32Array(n * 3); for (let i = 0; i < n; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); W.set([v.x, v.y, v.z], i * 3) }
  for (let i = 0, e = ix ? ix.count : n; i < e; i += 3) { for (let k = 0; k < 3; k++) t[k] = ix ? ix.getX(i + k) : i + k; const cx = (W[t[0] * 3] + W[t[1] * 3] + W[t[2] * 3]) / 3, cy = (W[t[0] * 3 + 1] + W[t[1] * 3 + 1] + W[t[2] * 3 + 1]) / 3, cz = (W[t[0] * 3 + 2] + W[t[1] * 3 + 2] + W[t[2] * 3 + 2]) / 3; for (const a of t) { cen[a * 4] += cx; cen[a * 4 + 1] += cy; cen[a * 4 + 2] += cz; cen[a * 4 + 3]++ } }
  for (let i = 0; i < n; i++) {
    w.fromBufferAttribute(nn, i).applyMatrix3(nm).normalize(); v.fromArray(W, i * 3); const key = `${Math.round(v.x * 200)},${Math.round(v.y * 200)},${Math.round(v.z * 200)},${Math.round(w.x * 12)},${Math.round(w.y * 12)},${Math.round(w.z * 12)}`; let id = uniq.get(key)
    if (id === undefined) { id = RP.length / 4; uniq.set(key, id); const c = cen[i * 4 + 3] || 1, dx = cen[i * 4] / c - v.x, dy = cen[i * 4 + 1] / c - v.y, dz = cen[i * 4 + 2] / c - v.z, l = Math.hypot(dx, dy, dz), k = l ? Math.min(0.3, 0.14 / l) : 0; RP.push(v.x + dx * k + w.x * up, v.y + dy * k + w.y * up, v.z + dz * k + w.z * up, 1); RN2.push(w.x, w.y, w.z, 0) }
    map[i] = id
  }
  maps.push(map)
}
const NR = RP.length / 4, total = maps.reduce((a, m) => a + m.length, 0); log(`${(total / 1000).toFixed(0)}k 顶点，去重后 ${(NR / 1000).toFixed(0)}k 个接收点  ${sec()}`)

/* ———— 着色器 ———— */
const FRAG = /* glsl */ `
precision highp float; precision highp int; precision highp isampler2D; precision highp usampler2D;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2; layout(location=3) out vec4 o3;
${BVHShaderGLSL.common_functions}
${BVHShaderGLSL.bvh_struct_definitions}
${BVHShaderGLSL.bvh_ray_functions}
uniform int probe, basis; uniform BVH bvh; uniform sampler2D tAlb, tP, tN, tL; uniform float Q0[${DEPTH * DIM}]; float hs; float Q_(int i){ if(probe==1) return Q0[i]; float h=fract(sin(float(i)*12.9898+hs*78.233)*43758.5453+hs*float(i+1)*.7548777); return fract(Q0[i]+h); } uniform ivec4 cnt; uniform int ns; uniform vec4 sumL; uniform vec4 sP[${SN}], sD[${SN}], sC[${SN}]; uniform vec3 skyA, skyB;
bool blocked(vec3 o, vec3 d, float m){ uvec4 fi=uvec4(0u); vec3 fn=vec3(0.), bc=vec3(0.); float sd=1., t=0.; return bvhIntersectFirstHit(bvh,o,d,fi,fn,bc,sd,t) && t<m-0.02; }
mat3 frame(vec3 n){ float s=n.z>=0.?1.:-1., a=-1./(s+n.z), b=n.x*n.y*a; return mat3(vec3(1.+s*n.x*n.x*a,s*b,-s*n.x),vec3(b,s+n.y*n.y*a,-n.y),n); }
float bas(vec3 w){ return basis==0?1.:basis==1?w.x:basis==2?w.y:w.z; }
void main(){
  ivec2 px=ivec2(gl_FragCoord.xy); hs=fract(dot(vec2(px),vec2(.7548776662,.5698402910))+fract(sin(dot(vec2(px),vec2(12.9898,78.233)))*43758.5453)); vec4 P=texelFetch(tP,px,0); vec3 acc[4]; for(int i=0;i<4;i++) acc[i]=vec3(0.); float back=0.; if(P.w<.5){ o0=o1=o2=o3=vec4(0.); return; }
  vec3 p=P.xyz, n=texelFetch(tN,px,0).xyz, thr=vec3(1.);
  for(int b=0;b<${DEPTH};b++){ int d=b*${DIM}; bool pr=probe==1&&b==0;
    for(int g=0;g<4;g++){ if(cnt[g]==0) continue; int k=min(int(Q_(d+g*3)*2048.),2047); ivec2 at=ivec2((k%512)*4,g*4+k/512); vec4 A=texelFetch(tL,at,0); vec3 e1=texelFetch(tL,at+ivec2(1,0),0).xyz, e2=texelFetch(tL,at+ivec2(2,0),0).xyz, Le=texelFetch(tL,at+ivec2(3,0),0).rgb;
      float u=sqrt(Q_(d+g*3+1)), v=Q_(d+g*3+2); vec3 x=A.xyz+e1*(1.-u)+e2*(u*v), w=x-p; float r2=dot(w,w), r=sqrt(r2); w/=r; float cl=max(-dot(w,normalize(cross(e1,e2))),0.), cs=pr?1.:max(dot(n,w),0.); if(cl*cs<=0.) continue;
      float pn=dot(Le,vec3(1.))/sumL[g]*r2/max(cl,1e-4), pb=pr?.0795775:cs*.3183099, G=A.w*cl*cs/max(r2,1e-4)*pn*pn/(pn*pn+pb*pb); if(pr) G*=.25*bas(w); if(!blocked(p,w,r)) acc[g]+=thr*Le*G; }
    if(ns>0){ // 按未遮挡的贡献大小挑一盏射灯，再测遮挡：比均匀挑选的噪点低得多
      float W=0., f[${SN}]; for(int k=0;k<ns;k++){ f[k]=0.; if(b==0&&sC[k].w<.5) continue; vec3 w=sP[k].xyz-p; float r=length(w); w/=r; f[k]=smoothstep(sP[k].w,sD[k].w,-dot(w,sD[k].xyz))*(pr?1.:max(dot(n,w),0.))/(r*r)*dot(sC[k].rgb,vec3(1.)); W+=f[k]; }
      if(W>0.){ float x=Q_(d+12)*W; int k=0; for(int i=0;i<ns;i++){ if(f[i]<=0.) continue; k=i; x-=f[i]; if(x<=0.) break; } vec3 w=sP[k].xyz-p; float r=length(w); w/=r; float G=W/dot(sC[k].rgb,vec3(1.)); if(pr) G*=.25*bas(w); if(!blocked(p,w,r)) acc[0]+=thr*sC[k].rgb*G; } }
    vec3 w; float pb; float u=Q_(d+13), v=Q_(d+14)*6.2831853; if(pr){ float z=1.-2.*u, s=sqrt(max(0.,1.-z*z)); w=vec3(s*cos(v),s*sin(v),z); thr*=bas(w); pb=.0795775; } else { float s=sqrt(u); pb=sqrt(max(0.,1.-u))*.3183099; w=normalize(frame(n)*vec3(s*cos(v),s*sin(v),sqrt(max(0.,1.-u)))); }
    uvec4 fi=uvec4(0u); vec3 fn=vec3(0.), bc=vec3(0.); float sd=1., t=0.;
    if(!bvhIntersectFirstHit(bvh,p,w,fi,fn,bc,sd,t)){ if(p.x+w.x*8.<-20.||w.x<0.) acc[1]+=thr*3.14159265*mix(skyA,skyB,smoothstep(-.25,.35,w.y)); break; }
    vec4 al=textureSampleBarycoord(tAlb,bc,fi.xyz);
    if(al.w<-.5){ int g=int(-al.w-.5); if(sd>0.){ float cl=abs(dot(normalize(fn),w)), pn=dot(al.rgb,vec3(1.))/sumL[g]*t*t/max(cl,1e-4); acc[g]+=thr*3.14159265*al.rgb*pb*pb/(pn*pn+pb*pb); } break; }
    if(sd<0.&&al.w<=0.){ if(b==0) back=1.; break; }
    if(dot(fn,w)>0.) fn=-fn; if(al.w>.001&&Q_(d+15)<al.w) fn=-fn; // 薄布：一部分光从背面透出
    p=p+w*t+fn*.02; n=fn; thr*=al.rgb;
  }
  float l0=dot(acc[0],vec3(.3333)), l1=dot(acc[1],vec3(.3333)), l3=dot(acc[3],vec3(.3333)); o0=vec4(acc[0],back); o1=vec4(acc[1],l0*l0); o2=vec4(acc[2],l1*l1); o3=vec4(acc[3],l3*l3);
}`
const gl = new THREE.WebGLRenderer({ powerPreference: 'high-performance' }); gl.setSize(16, 16); gl.autoClear = false; for (const e of ['EXT_color_buffer_float', 'EXT_float_blend', 'OES_texture_float_linear']) if (!gl.extensions.has(e)) throw new Error('缺少 ' + e)
const bu = new MeshBVHUniformStruct(); bu.updateFrom(bvh); const at = new FloatVertexAttributeTexture(); at.updateFrom(world.attributes.alb as THREE.BufferAttribute)
const pad = (l: any[], z: () => any) => { while (l.length < SN) l.push(z()); return l }
const mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, vertexShader: 'void main(){ gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: FRAG, uniforms: {
  bvh: { value: bu }, tAlb: { value: at }, tP: { value: null }, tN: { value: null }, tL: { value: lightTex }, Q0: { value: new Array(DEPTH * DIM).fill(0.5) }, probe: { value: 0 }, basis: { value: 0 }, cnt: { value: new THREE.Vector4(...cnt as [number, number, number, number]) }, ns: { value: spots.length }, sumL: { value: new THREE.Vector4(...S4 as [number, number, number, number]) }, skyA: { value: new THREE.Color(...set.bake.sky[0]) }, skyB: { value: new THREE.Color(...set.bake.sky[1]) },
  sP: { value: pad(spots.map((s) => new THREE.Vector4(...s.p, Math.cos(s.a1))), () => new THREE.Vector4()) }, sD: { value: pad(spots.map((s) => { const d = new THREE.Vector3(...s.d).normalize(); return new THREE.Vector4(d.x, d.y, d.z, Math.cos(s.a0)) }), () => new THREE.Vector4()) }, sC: { value: pad(spots.map((s) => { const c = new THREE.Color(s.c).multiplyScalar(s.i); return new THREE.Vector4(c.r, c.g, c.b, s.live ? 0 : 1) }), () => new THREE.Vector4()) } } })
const quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)), mat); quad.frustumCulled = false; const qs = new THREE.Scene().add(quad), cam = new THREE.Camera()
const ftex = (a: Float32Array, w: number, h: number) => { const t = new THREE.DataTexture(a, w, h, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t }

/** 低差异序列：顶点各自做独立旋转（误差变成白噪声，随后按几何降噪）；探针共用同一组，误差在空间上平滑 */
function sequence(n: number, seed: number) {
  let s = seed; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }, D = DEPTH * DIM, P = Array.from({ length: D }, () => { const a = Uint32Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a }), sh = rnd()
  const inv = (i: number, b: number) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b) } return r }
  return (i: number, out: number[]) => { for (let d = 0; d < D; d++) out[d] = (P[d][i] + rnd()) / n; out[13] = (i + 0.5) / n; out[14] = (inv(i + 1, 2) + sh) % 1 }
}
async function run(pos: Float32Array, nor: Float32Array, w: number, h: number, spp: number, probe: number, basis: number, name: string) {
  const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, format: THREE.RGBAFormat, count: 4, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), U = mat.uniforms, seq = sequence(spp, 77 + basis * 0)
  U.tP.value = ftex(pos, w, h); U.tN.value = ftex(nor, w, h); U.probe.value = probe; U.basis.value = basis; gl.setRenderTarget(rt); gl.setClearColor(0, 0); gl.clear()
  const g2 = gl.getContext() as WebGL2RenderingContext, one = new Uint8Array(4)
  for (let i = 0; i < spp; i++) { const t0 = performance.now(); seq(i, U.Q0.value); gl.setRenderTarget(rt); gl.render(qs, cam); if (i % (probe && !REST ? 8 : BATCH) === 0) { const f = g2.fenceSync(g2.SYNC_GPU_COMMANDS_COMPLETE, 0)!; g2.flush(); while (g2.clientWaitSync(f, 0, 0) === g2.TIMEOUT_EXPIRED) await new Promise((r) => setTimeout(r, 1)); g2.deleteSync(f); if (REST) await new Promise((r) => setTimeout(r, (performance.now() - t0) * REST)) /* 让出显卡 */ } if (i % 256 === 255) log(`  ${name} ${i + 1}/${spp}  ${sec()}`) }
  void one; const out = GROUPS.map((_, k) => { const b = new Float32Array(w * h * 4); gl.readRenderTargetPixels(rt, 0, 0, w, h, b, undefined, k); for (let i = 0; i < b.length; i++) b[i] /= spp; return b }); rt.dispose(); return out
}
/* ———— 顶点 ———— */
const vw = Math.ceil(Math.sqrt(NR)), vh = Math.ceil(NR / vw), A = new Float32Array(vw * vh * 4), B = new Float32Array(vw * vh * 4); A.set(RP); B.set(RN2)
const V = await run(A, B, vw, vh, SPP, 0, 0, '顶点')
// 埋在别的物体里的顶点（大部分光线打到背面）：用相邻的有效顶点向外补，接触处不会出现漏光或黑边外溢
const good = new Uint8Array(NR); for (let i = 0; i < NR; i++) good[i] = V[0][i * 4 + 3] < 0.3 ? 1 : 0
const near: number[][] = Array.from({ length: NR }, () => []); list.forEach((m, k) => { const ix = m.geometry.index, mp = maps[k], n = ix ? ix.count : mp.length; for (let i = 0; i < n; i += 3) { const t = [0, 1, 2].map((j) => mp[ix ? ix.getX(i + j) : i + j]); if (t.every((x) => good[x])) continue; for (let j = 0; j < 3; j++) near[t[j]].push(t[(j + 1) % 3], t[(j + 2) % 3]) } })
for (let it = 0; it < 6; it++) { const done: number[] = []; for (let i = 0; i < NR; i++) { if (good[i]) continue; const l = near[i].filter((j) => good[j]); if (!l.length) continue; for (let g = 0; g < 4; g++) for (let c = 0; c < 3; c++) V[g][i * 4 + c] = l.reduce((a, j) => a + V[g][j * 4 + c], 0) / l.length; done.push(i) } done.forEach((i) => { good[i] = 1 }) }
// 按几何与方差降噪：只在同一平面、朝向一致、差异不超过噪声水平的相邻点之间平均，接触阴影与灯槽边界保留
function denoise(pass: number) {
  const sg = [new Float32Array(NR), new Float32Array(NR), new Float32Array(NR), new Float32Array(NR)], L = [0, 1, 2, 3].map((g) => { const a = new Float32Array(NR); for (let i = 0; i < NR; i++) a[i] = (V[g][i * 4] + V[g][i * 4 + 1] + V[g][i * 4 + 2]) / 3; return a })
  for (let i = 0; i < NR; i++) { const k = pass ? 0.12 : 1; sg[0][i] = (Math.max(V[1][i * 4 + 3] - L[0][i] ** 2, 0) / SPP) * k; sg[1][i] = (Math.max(V[2][i * 4 + 3] - L[1][i] ** 2, 0) / SPP) * k; sg[3][i] = (Math.max(V[3][i * 4 + 3] - L[3][i] ** 2, 0) / SPP) * k; sg[2][i] = (L[2][i] * 0.2) ** 2 * k }
  const out = V.map((a) => a.slice(0, NR * 4)), levels = [0.3, 0.7, 1.6, 3.4], left = new Uint8Array(NR).fill(1)
  for (const R0 of levels) {
    const cell = new Map<number, number[]>(), key = (x: number, y: number, z: number) => (x + 512) * 1048576 + (y + 512) * 1024 + (z + 512), C = (v: number) => Math.floor(v / R0)
    for (let i = 0; i < NR; i++) { if (!good[i]) continue; const k = key(C(RP[i * 4]), C(RP[i * 4 + 1]), C(RP[i * 4 + 2])), l = cell.get(k); if (l) l.push(i); else cell.set(k, [i]) }
    for (let i = 0; i < NR; i++) {
      if (!left[i] || !good[i]) continue; const x = RP[i * 4], y = RP[i * 4 + 1], z = RP[i * 4 + 2], nx = RN2[i * 4], ny = RN2[i * 4 + 1], nz = RN2[i * 4 + 2], cx = C(x), cy = C(y), cz = C(z), N: number[] = [], W: number[] = []
      for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) { const l = cell.get(key(cx + a, cy + b, cz + c)); if (!l) continue; const st = Math.max(1, Math.floor(l.length / 40)); for (let q = (i % st); q < l.length; q += st) { const j = l[q], dx = RP[j * 4] - x, dy = RP[j * 4 + 1] - y, dz = RP[j * 4 + 2] - z, d2 = dx * dx + dy * dy + dz * dz; if (d2 > R0 * R0) continue; const nd = nx * RN2[j * 4] + ny * RN2[j * 4 + 1] + nz * RN2[j * 4 + 2]; if (nd < 0.8) continue; const pl = Math.abs(dx * nx + dy * ny + dz * nz); if (pl > 0.06 + 0.3 * R0) continue; N.push(j); W.push(Math.exp((-2 * d2) / (R0 * R0)) * nd ** 6) } }
      if (N.length < 14 && R0 !== levels[levels.length - 1]) continue; left[i] = 0
      for (let g = 0; g < 4; g++) { let sw = 1, r = V[g][i * 4], gg = V[g][i * 4 + 1], b = V[g][i * 4 + 2]; const li = L[g][i], si = sg[g][i]; N.forEach((j, q) => { if (j === i) return; const dl = L[g][j] - li, w = W[q] * Math.exp((-dl * dl) / (6 * (si + sg[g][j]) + 1e-5 + li * li * 0.0016)); sw += w; r += V[g][j * 4] * w; gg += V[g][j * 4 + 1] * w; b += V[g][j * 4 + 2] * w }); out[g][i * 4] = r / sw; out[g][i * 4 + 1] = gg / sw; out[g][i * 4 + 2] = b / sw }
    }
  }
  for (let g = 0; g < 4; g++) for (let i = 0; i < NR; i++) for (let c = 0; c < 3; c++) V[g][i * 4 + c] = out[g][i * 4 + c]
}
denoise(0); denoise(1); log('降噪 ' + sec())
if (q.has('v')) list.forEach((m, k) => { const a = [0, 0, 0, 0]; for (const i of maps[k]) for (let g = 0; g < 4; g++) a[g] += V[g][i * 4 + 1] / maps[k].length; const c = new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3()); log(`  ${k} ${m.parent?.name}/${(m.material as THREE.Material).name || (m.material as any).color?.getHexString()} n=${maps[k].length} @${c.toArray().map((x) => x.toFixed(0))} E=${a.map((x) => x.toFixed(3))}`) })
const rgbe = new Uint8Array(total * 4 * 4); let off = 0
maps.forEach((mp) => { for (let i = 0; i < mp.length; i++) for (let g = 0; g < 4; g++) { const s = mp[i] * 4, r = Math.max(V[g][s], 0), gg = Math.max(V[g][s + 1], 0), b = Math.max(V[g][s + 2], 0), m = Math.max(r, gg, b, 1e-9), e = Math.max(-100, Math.min(100, Math.ceil(Math.log2(m) + 1e-6))), k = 255 / Math.pow(2, e), o = (g * total + off + i) * 4; rgbe[o] = Math.min(255, Math.round(r * k)); rgbe[o + 1] = Math.min(255, Math.round(gg * k)); rgbe[o + 2] = Math.min(255, Math.round(b * k)); rgbe[o + 3] = e + 128 } off += mp.length })
/* ———— 探针体 ———— */
const [NX, NY, NZ] = GRID.n, NP = NX * NY * NZ, pw = NX * NY, PA = new Float32Array(pw * NZ * 4), PB = new Float32Array(pw * NZ * 4)
for (let z = 0; z < NZ; z++) for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) PA.set([GRID.lo[0] + (x / (NX - 1)) * (GRID.hi[0] - GRID.lo[0]), GRID.lo[1] + (y / (NY - 1)) * (GRID.hi[1] - GRID.lo[1]), GRID.lo[2] + (z / (NZ - 1)) * (GRID.hi[2] - GRID.lo[2]), 1], (z * pw + y * NX + x) * 4)
const half = new Uint16Array(NP * 12 * 4), res: Float32Array[][] = []; for (let b = 0; b < 4; b++) res.push(await run(PA, PB, pw, NZ, PSPP, 1, b, '探针 ' + 'Lxyz'[b]))
const ok = new Uint8Array(NP); for (let i = 0; i < NP; i++) ok[i] = res[0][0][i * 4 + 3] < 0.22 ? 1 : 0
const fix = ok.slice(); for (let it = 0; it < 4; it++) { const done: number[] = []; for (let z = 0; z < NZ; z++) for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) { const i = z * pw + y * NX + x; if (fix[i]) continue; const l: number[] = []; for (const [a, b, c] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const X = x + a, Y = y + b, Z = z + c; if (X < 0 || Y < 0 || Z < 0 || X >= NX || Y >= NY || Z >= NZ) continue; const j = Z * pw + Y * NX + X; if (fix[j]) l.push(j) } if (!l.length) continue; for (let k = 0; k < 4; k++) for (let g = 0; g < 4; g++) for (let c = 0; c < 3; c++) res[k][g][i * 4 + c] = l.reduce((s, j) => s + res[k][g][j * 4 + c], 0) / l.length; done.push(i) } done.forEach((i) => { fix[i] = 1 }) }
for (let g = 0; g < 4; g++) for (let c = 0; c < 3; c++) for (let i = 0; i < NP; i++) { const o = (g * NP * 3 + c * NP + i) * 4; for (let k = 0; k < 3; k++) half[o + k] = THREE.DataUtils.toHalfFloat(res[k + 1][g][i * 4 + c]); half[o + 3] = THREE.DataUtils.toHalfFloat(Math.max(res[0][g][i * 4 + c], 0)) }
log(`有效探针 ${ok.reduce((a, b) => a + b, 0)}/${NP}`)
/* ———— 输出 ———— */
let head = JSON.stringify({ env, total, meshes: list.map((m) => ({ n: m.geometry.attributes.position.count, h: print(m) })) }); while (new TextEncoder().encode(head).length % 4) head += ' '
const hb = new TextEncoder().encode(head), out = new Uint8Array(4 + hb.length + half.byteLength + rgbe.length); new DataView(out.buffer).setUint32(0, hb.length, true); out.set(hb, 4); out.set(new Uint8Array(half.buffer), 4 + hb.length); out.set(rgbe, 4 + hb.length + half.byteLength)
const mean = GROUPS.map((_, g) => { let s = 0, c = 0; for (let i = 0; i < NR; i++) if (good[i]) { s += V[g][i * 4] + V[g][i * 4 + 1] + V[g][i * 4 + 2]; c += 3 } return (s / c).toFixed(3) }); log('平均辐照度 A/W/R/T：' + mean.join(' / '))
;(window as any).chunk = (i: number) => { const s = out.subarray(i * 3e6, (i + 1) * 3e6); let r = ''; for (let k = 0; k < s.length; k += 32766) r += btoa(String.fromCharCode(...s.subarray(k, k + 32766))); return r }
;(window as any).done = { size: out.length, chunks: Math.ceil(out.length / 3e6) }; log('完成 ' + sec())
