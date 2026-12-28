// 落地窗外的世界。城市按 1 单位 = 1 米建模，房间在约 48 层（地面以上 160 米）；着色器里按相机位置换算，
// 所以走动时近处楼顶与远处天际线有真实的视差，而不是一张贴在窗上的图。
// 楼面来自扫描立面：每层取自贴图中不同的一行并错位，每扇窗独立决定亮灭、色温与亮度，全城没有两栋楼的灯光相同。
import * as THREE from 'three'
import { rng, lerp, clamp } from '../core/util'
import type { DayTime } from '../core/store'
import { FACADES, facades } from './assets'
import * as T from './tex'

export type Outside = 'bangkok' | 'neon' | 'garden'
/** 天顶、中段、地平线 */
const SKY: Record<Outside, Record<DayTime, [string, string, string]>> = {
  bangkok: { day: ['#3f7fc4', '#9fc3e0', '#d9e2e6'], dusk: ['#2d4877', '#8d95b2', '#c9a49a'], night: ['#070a14', '#121826', '#3b3638'] },
  neon: { day: ['#59647e', '#8f93a8', '#b9aebb'], dusk: ['#223258', '#6f7099', '#b99f9e'], night: ['#05070f', '#10172b', '#2b2e4c'] },
  garden: { day: ['#4b95d8', '#b9dcf0', '#eef3e6'], dusk: ['#2f4c80', '#93a0bd', '#d8b4a0'], night: ['#050a18', '#0e1a33', '#1c2b45'] },
}
const GY = -160
/** 米制坐标 → 裁剪空间。深度压到房间之后，城市内部仍有正确的前后关系 */
const PROJ = /* glsl */ `
vec4 far(vec3 p) { vec4 q = projectionMatrix * viewMatrix * vec4(cameraPosition * 0.9 + p, 1.0); q.z = q.w - 0.1; return q; }
vec3 eye() { return cameraPosition * 0.1; }`
const HASH = /* glsl */ `
float h1(float p) { p = fract(p * 0.1031); p *= p + 33.33; return fract(p * (p + p)); }
float h3(vec3 q) { q = fract(q * 0.1031); q += dot(q, q.zyx + 31.32); return fract((q.x + q.y) * q.z); }
float n2(vec2 q) { vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f); return mix(mix(h3(vec3(i, 1.0)), h3(vec3(i + vec2(1, 0), 1.0)), f.x), mix(h3(vec3(i + vec2(0, 1), 1.0)), h3(vec3(i + vec2(1, 1), 1.0)), f.x), f.y); }`
/** 大气：越远越融进天际线的雾霭，低处的雾被街灯染成暖色 */
const AIR = /* glsl */ `
uniform vec3 haze, hazeS, glow, sunC, sunD, amb; uniform float night, t;
vec3 air(vec3 c, vec3 w, vec3 e) { float d = distance(w, e), k = 1.0 - exp(-d * mix(0.00016, 0.00026, night) * (1.0 + 1.6 * exp(-(w.y + 160.0) * 0.012))); vec2 a = normalize(w.xz - e.xz); vec3 h0 = mix(haze, hazeS, pow(max(dot(a, normalize(sunD.xz)), 0.0), 9.0)); vec3 hz = mix(h0, h0 * 0.62 + glow, clamp(exp(-(w.y + 160.0) * 0.011), 0.0, 1.0)); return mix(c, hz, k); }`
type Box = { p: number[]; s: number[]; ry?: number; f?: number; k?: number; lit?: number; tint?: number }

export class City {
  group = new THREE.Group()
  private u = { t: { value: 0 }, haze: { value: new THREE.Color() }, hazeS: { value: new THREE.Color() }, glow: { value: new THREE.Color() }, sunC: { value: new THREE.Color() }, sunD: { value: new THREE.Vector3(-0.6, 0.5, 0.3) }, amb: { value: new THREE.Color() }, night: { value: 1 }, lit: { value: 0.5 }, neon: { value: 0 }, px: { value: 900 }, tC: { value: null as THREE.Texture | null }, tE: { value: null as THREE.Texture | null }, fac: { value: FACADES.map(([a, b]) => new THREE.Vector2(a, b)) } }
  private skyU = { a: { value: new THREE.Color() }, b: { value: new THREE.Color() }, c: { value: new THREE.Color() }, warm: { value: new THREE.Color() }, dusk: { value: 0 }, night: { value: 1 }, sunY: { value: 0.3 }, t: this.u.t, sunC: { value: new THREE.Color('#fff2d0') } }
  constructor(public kind: Outside, time: DayTime) {
    const G = this.group, r = rng(kind === 'neon' ? 71 : 23)
    const sky = new THREE.Mesh(new THREE.SphereGeometry(100, 48, 32), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, toneMapped: false, uniforms: this.skyU,
      vertexShader: 'varying vec3 p; void main(){ p=normalize(position); vec4 q=projectionMatrix*viewMatrix*vec4(cameraPosition+position,1.0); q.z=q.w*0.99999; gl_Position=q; }',
      fragmentShader: `uniform vec3 a,b,c,warm,sunC; uniform float night,dusk,sunY,t; varying vec3 p; ${HASH}
        void main(){ vec3 d=normalize(p); float y=max(d.y,0.0); vec3 col=mix(c,b,1.0-exp(-y*9.0)); col=mix(col,a,smoothstep(0.08,0.65,y));
          vec2 q=d.xz/(y+0.14)*1.5; float f=n2(q+t*.004)*.5+n2(q*2.3)*.28+n2(q*5.1)*.15+n2(q*11.0)*.07; float cl=smoothstep(.46,.8,f)*smoothstep(.0,.16,y); col=mix(col,mix(c*mix(1.0,.72,night),vec3(1.0),.25*(1.0-night)),cl*mix(.6,.55,night)*exp(-y*1.6));
          vec3 s=normalize(vec3(-0.93,sunY,0.18)); float m=max(dot(d,s),0.0);
          if(dusk>.5){ // 黄昏：靠近太阳的地平线是暖金色，往两侧转为灰紫，往上依次是浅灰蓝、青蓝、深蓝；两层云，朝太阳的一侧被照亮
            float az=max(dot(normalize(d.xz+1e-4),normalize(s.xz)),0.0), sd=pow(az,7.0); vec3 hz=mix(c*.92,warm,sd); col=mix(hz,mix(b,warm*.72+b*.2,.42*sd),smoothstep(.0,.13,y)); col=mix(col,b*.86,smoothstep(.07,.27,y)); col=mix(col,a*1.05,smoothstep(.2,.62,y)); col=mix(col,a*.6,smoothstep(.6,1.,y));
            vec2 L=normalize(s.xz), w1=d.xz/(y+.085); vec2 e1=vec2(dot(w1,L)*1.15,dot(w1,vec2(-L.y,L.x))*.34)+vec2(t*.003,1.7);
            float g1=n2(e1)*.5+n2(e1*2.1+3.1)*.27+n2(e1*4.3+7.7)*.15+n2(e1*8.9)*.08, g2=n2(e1-vec2(.32,.0))*.5+n2((e1-vec2(.32,.0))*2.1+3.1)*.27+n2((e1-vec2(.2,.0))*4.3+7.7)*.15+n2((e1-vec2(.1,0.))*8.9)*.08;
            float cv=smoothstep(.47,.68,g1)*smoothstep(.015,.1,y)*(1.0-smoothstep(.45,.85,y)*.6), li=clamp(.42+(g1-g2)*4.2,0.,1.); vec3 body=mix(b*.62,a*1.5,.35), rim=mix(warm*1.12+.05,vec3(.86,.58,.55),smoothstep(.06,.34,y)); col=mix(col,mix(body,rim,li*(.35+.65*sd)),cv*.86);
            vec2 e2=vec2(dot(w1,L)*.42,dot(w1,vec2(-L.y,L.x))*1.3)+4.0; float ci=n2(e2*1.7+n2(e2*.8)*2.2)*.6+n2(e2*6.1)*.4; col=mix(col,mix(b*1.25,warm,.45*sd+.12),smoothstep(.56,.86,ci)*smoothstep(.12,.35,y)*.4*(1.0-cv)); } col+=sunC*(pow(m,1800.0)*mix(12.0,5.0,dusk)+pow(m,40.0)*mix(.5,.34,dusk)+pow(m,9.0)*.10*dusk)*(1.0-night);
          vec2 g=floor(vec2(atan(d.z,d.x),asin(d.y))*260.0); float st=step(.9991,h3(vec3(g,3.0)))*night*smoothstep(.25,.6,y)*(1.0-cl); col+=st*h3(vec3(g,7.0))*.35; gl_FragColor=vec4(col+(h3(vec3(gl_FragCoord.xy,1.0))-.5)/255.0,1.0); }`,
    }))
    sky.name = 'sky'; sky.renderOrder = -10; sky.frustumCulled = false; G.add(sky)
    if (kind === 'garden') this.garden(r); else this.towers(r)
    this.setTime(time)
    G.traverse((o) => { o.userData.noCast = true })
  }

  /** 楼体。kind：0 砖石 / 混凝土立面（取扫描贴图） 1 玻璃幕墙 2 屋顶设备与构件 3 阳台 */
  private wallMat() {
    return new THREE.ShaderMaterial({
      uniforms: this.u, toneMapped: false,
      vertexShader: `attribute vec4 inf; varying vec3 vP, vN, vW, vS; varying vec4 vI; varying float vA; ${PROJ}
        void main() { vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vS = sc; vP = (position + vec3(0.5)) * sc; vI = inf; vA = uv.x * (sc.x + sc.z) * 1.57; vN = normalize(mat3(instanceMatrix) * (normal / sc)); vW = (instanceMatrix * vec4(position, 1.0)).xyz; gl_Position = far(vW); }`,
      fragmentShader: `precision highp sampler2DArray; uniform sampler2DArray tC, tE; uniform vec2 fac[11]; uniform float lit, neon; varying vec3 vP, vN, vW, vS; varying vec4 vI; varying float vA; ${HASH} ${AIR}
        vec3 sky(vec3 r) { return mix(haze, amb * 1.6, smoothstep(0.0, 0.5, r.y)); }
        void main() {
          vec3 n = normalize(vN), e = cameraPosition * 0.1, v = normalize(vW - e); float seed = vI.y, k = vI.x, up = step(0.5, abs(n.y)), H = vW.y + 160.0;
          vec3 day = sunC * max(dot(n, normalize(sunD)), 0.0) + amb * (0.55 + 0.45 * n.y), st = glow * (1.6 * exp(-H / 16.0) + 0.45 * exp(-H / 70.0)) * (1.0 - 0.5 * n.y); vec3 c;
          if (k > 1.5 || up > 0.5) { // 屋顶与设备
            float g = 0.75 + 0.35 * n2(vP.xz * 0.35 + seed * 9.0) - 0.18 * step(0.94, max(abs(fract(vP.x / 6.0) - 0.5), abs(fract(vP.z / 6.0) - 0.5)) * 2.0); vec3 b = mix(vec3(0.2, 0.2, 0.21), vec3(0.34, 0.32, 0.29), h1(seed * 77.0)) * g; if (k > 2.5) b = vec3(0.42, 0.4, 0.38) * (vP.y < 0.35 ? 1.0 : 0.45); c = b * (day + st);
            if (k < 2.5 && up > 0.5 && n.y > 0.0) { vec2 q = abs(vP.xz / vS.xz - 0.5) * vS.xz; float ed = min(vS.x * 0.5 - q.x, vS.z * 0.5 - q.y); c *= 0.7 + 0.3 * smoothstep(0.0, 1.5, ed); vec2 lp = (vec2(h1(seed * 5.0), h1(seed * 9.0)) * 0.7 + 0.15) * vS.xz; c += b * vec3(1.0, 0.86, 0.66) * night * 9.0 * step(0.45, h1(seed * 31.0)) / (3.0 + dot(vP.xz - lp, vP.xz - lp)); }
          } else {
            float su = vA > 0.0 ? vA : abs(n.x) > abs(n.z) ? vP.z : vP.x; int L = int(vI.z + 0.5); vec2 rc = fac[L]; vec2 cell = vec2(su / 3.5, vP.y / 3.3), id = floor(cell), f = fract(cell); vec2 gx = dFdx(cell) / rc.yx, gy = dFdy(cell) / rc.yx; float w = max(length(gx * rc.yx), length(gy * rc.yx)), fine = 1.0 - smoothstep(0.55, 1.3, w);
            // 每层取贴图中不同的一行，再整格错位；远处窗户小于一个像素时退回平均值
            float side = floor(n.x * 2.0 + n.z * 5.0), rw = h3(vec3(id.y, seed * 91.0, side)), cx = floor(h3(vec3(id.y, seed * 37.0, side + 3.0)) * rc.y); vec2 uv = fine > 0.02 ? vec2((id.x + cx + f.x) / rc.y, (floor(rw * rc.x) + f.y) / rc.x) : cell / rc.yx;
            vec3 col = textureGrad(tC, vec3(uv, float(L)), gx, gy).rgb, em = textureGrad(tE, vec3(uv, float(L)), gx, gy).rgb;
            float a = h3(vec3(id, seed * 53.0 + side)), b = h3(vec3(id.yx, seed * 17.0 + side)), fl = h3(vec3(id.y, seed * 11.0, 5.0)), on = step(1.0 - clamp(vI.w * lit * 2.0 * (0.55 + 0.9 * fl), 0.0, 1.0), a);
            vec3 tone = b < 0.46 ? vec3(1.0, 0.62, 0.31) : b < 0.76 ? vec3(1.0, 0.77, 0.5) : b < 0.94 ? vec3(0.98, 0.93, 0.82) : vec3(0.5, 0.7, 1.0); if (neon > 0.5) tone = mix(tone, h1(seed * 3.0) < 0.4 ? vec3(1.0, 0.5, 0.42) : h1(seed * 3.0) < 0.7 ? vec3(0.35, 0.8, 1.0) : vec3(0.5, 0.55, 1.0), 0.42);
            float lum = max(em.r, max(em.g, em.b)); vec3 win = mix(em, tone * lum, 0.78) * mix(0.1, 0.95, a * a) * (h3(vec3(id, 21.0)) < 0.3 ? 0.35 + 0.65 * smoothstep(0.0, 0.06, abs(f.x - h3(vec3(id, 23.0)))) * step(f.x, h3(vec3(id, 25.0)) * 0.7 + 0.3) : 1.0); vec3 avgE = em * mix(vec3(1.0, 0.8, 0.55), tone, 0.2) * vI.w * lit * 1.15; vec3 light = mix(avgE, win * on, fine);
            if (k > 0.5) { // 玻璃幕墙：竖挺与层间板，玻璃反射天空与对面的楼
              vec2 aw = fwidth(cell) + 0.001; float mu = 1.0 - smoothstep(0.03, 0.03 + aw.x, min(f.x, 1.0 - f.x)), sp = 1.0 - smoothstep(0.2, 0.2 + aw.y, f.y); vec3 r = reflect(v, n + (vec3(h3(vec3(id, 1.0)), h3(vec3(id, 2.0)), h3(vec3(id, 3.0))) - 0.5) * 0.02 * fine); float fr = 0.07 + 0.93 * pow(1.0 - abs(dot(v, n)), 5.0);
              vec3 city = textureLod(tE, vec3(r.xz * 1.6 / max(abs(r.y) + 0.35, 0.2) * 0.4 + seed, 1.0), 2.5).rgb * exp(-abs(r.y) * 5.0); vec3 g = mix(vec3(0.02, 0.028, 0.035), vec3(0.035, 0.045, 0.045), h1(seed * 13.0)); c = g * (day + st) + sky(r) * (fr + 0.12) + city * night * 0.5 * (fr + 0.25);
              light = mix(vec3(1.0, 0.72, 0.45), vec3(0.88, 0.94, 0.98), step(0.68, h1(seed * 7.0 + id.y * 0.01))) * mix(vI.w * lit * 0.55, step(1.0 - vI.w * lit * 1.5 * (0.3 + 1.2 * fl), h3(vec3(floor(id.x / 3.0), id.y, seed * 5.0))) * (0.35 + 0.65 * a) * (0.55 + 0.45 * f.y) * (1.0 - sp) * (1.0 - mu) * (0.45 + 0.55 * n2(vec2(id.x * 7.3 + f.x * 3.0, id.y * 3.1 + f.y * 2.0))) * (0.5 + 0.5 * step(0.74, f.y)), fine) * 0.44; c = mix(c, vec3(0.1, 0.1, 0.11) * (day + st), max(mu * 0.8, sp * 0.55) * fine);
            } else { vec3 tn = mix(vec3(0.85, 0.82, 0.78), vec3(1.12, 1.06, 0.98), h1(seed * 19.0)); c = max(col - em * 0.8, col * 0.15) * tn * 1.15 * (day + st); }
            c += light * mix(0.06, 1.0, night) * 1.05;
            float top = vS.y - vP.y; if (vS.y > 120.0 && h1(seed * 47.0) > 0.55) { vec3 lc = neon > 0.5 ? (h1(seed * 3.0) < 0.5 ? vec3(1.0, 0.42, 0.3) : vec3(0.2, 0.62, 1.0)) : h1(seed * 5.0) < 0.6 ? vec3(1.0, 0.8, 0.52) : vec3(0.72, 0.86, 1.0); c += lc * night * (0.55 * exp(-top / 7.0) + 0.0); }
            if (neon > 0.5 && h1(seed * 29.0) > 0.6) { float ed = min(abs(su), abs((abs(n.x) > abs(n.z) ? vS.z : vS.x) - su)); c += tone * night * 0.9 * step(0.8, h1(seed * 59.0)) * (1.0 - smoothstep(0.5, 1.1, ed)); }
          }
          gl_FragColor = vec4(air(c, vW, e), 1.0); }`,
    })
  }
  private inst(geo: THREE.BufferGeometry, mat: THREE.Material, list: Box[], r: () => number) {
    const m = new THREE.InstancedMesh(geo, mat, list.length), d = new THREE.Object3D(), inf = new Float32Array(list.length * 4)
    list.forEach((o, i) => { d.position.set(o.p[0], o.p[1], o.p[2]); d.scale.set(o.s[0], o.s[1], o.s[2]); d.rotation.y = o.ry ?? 0; d.updateMatrix(); m.setMatrixAt(i, d.matrix); inf.set([o.k ?? 0, r(), o.f ?? 0, o.lit ?? 0.5], i * 4) })
    geo.setAttribute('inf', new THREE.InstancedBufferAttribute(inf, 4)); m.frustumCulled = false; this.group.add(m); return m
  }
  private points(list: number[][], size: number, vert = '', frag = 'smoothstep(.5,.08,d)') { // [x,y,z, r,g,b, 随机]
    const n = list.length, p = new Float32Array(n * 3), c = new Float32Array(n * 4); list.forEach((q, i) => { p.set(q.slice(0, 3), i * 3); c.set([q[3], q[4], q[5], q[6] ?? 0], i * 4) })
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('c', new THREE.BufferAttribute(c, 4))
    const m = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, vertexShader: `attribute vec4 c; uniform float px, night, t; varying vec3 k; ${PROJ} void main(){ vec3 p = position; float a = 1.0; ${vert} vec4 q = far(p); gl_Position = q; float s = px * ${size.toFixed(2)} * projectionMatrix[1][1] * 0.5 / q.w; float d = distance(p, eye()); k = c.rgb * a * night * exp(-d * 0.00022) * min(1.0, s * s / 2.2 + 0.12); gl_PointSize = clamp(s, 1.5, 22.0); }`, fragmentShader: `varying vec3 k; void main(){ float d = length(gl_PointCoord - .5); gl_FragColor = vec4(k * ${frag}, 0.0); }` }))
    m.frustumCulled = false; this.group.add(m); return m
  }

  private towers(r: () => number) {
    const F = facades(); if (F) { this.u.tC.value = F.c; this.u.tE.value = F.e }
    const neon = this.kind === 'neon', B: Box[] = [], C: Box[] = [], tank: Box[] = [], mast: number[][] = [], sea: number[][] = []
    const river = (z: number) => -760 - 190 * Math.sin(z * 0.0019 + 0.6), road = (z: number) => -236 - 46 * Math.sin(z * 0.0046 + 0.9), snap = (v: number, q: number) => Math.max(1, Math.round(v / q)) * q
    /** 一栋楼：裙房 + 主体 +（高楼）退台、屋顶机房、水箱、天线 */
    const tower = (x: number, z: number, w: number, d: number, h: number, ry: number, near: boolean) => {
      const glass = h > 90 && r() < 0.42, f = glass ? 8 : h < 45 ? [3, 4, 5, 2, 9][Math.floor(r() * 5)] : [0, 1, 2, 6, 7, 8, 9, 10, 10, 7][Math.floor(r() * 10)], lit = glass ? 0.2 + r() * 0.5 : 0.28 + r() * 0.55, k = glass ? 1 : 0; w = snap(w, 3.5); d = snap(d, 3.5); h = snap(h, 3.3)
      const co = Math.cos(ry), si = Math.sin(ry), at = (a: number, b: number) => [x + a * co + b * si, z - a * si + b * co], round = glass && r() < 0.3, put = (a: number, y0: number, b: number, sw: number, sh: number, sd: number, kk = k, ff = f, ll = lit) => { const [X, Z] = at(a, b); (round && kk === 1 ? C : B).push({ p: [X, y0 + sh / 2, Z], s: [sw, sh, sd], ry, f: ff, k: kk, lit: ll }) }
      let top = GY + h, tw = w, td = d
      if (h > 100 && r() < 0.6) { const ph = snap(12 + r() * 16, 3.3); put(0, GY, 0, snap(w * 1.7, 3.5), ph, snap(d * 1.6, 3.5), 0, 5, 0.7) }
      if (h > 120 && r() < 0.55) { const a = snap(h * (0.62 + r() * 0.2), 3.3); put(0, GY, 0, w, a, d); tw = snap(w * 0.72, 3.5); td = snap(d * 0.72, 3.5); put(0, GY + a, 0, tw, h - a, td) } else if (!glass && h > 50 && r() < 0.35) { put(-w * 0.18, GY, 0, snap(w * 0.62, 3.5), h, d); put(w * 0.3, GY, d * 0.12, snap(w * 0.45, 3.5), snap(h * (0.78 + r() * 0.16), 3.3), snap(d * 0.7, 3.5)) } else put(0, GY, 0, w, h, d)
      if (h > 26) { // 屋顶：女儿墙、电梯机房、冷却塔、水箱
        const pw = 0.5; if (near) for (const [a, b, sw, sd] of [[0, td / 2, tw, pw], [0, -td / 2, tw, pw], [tw / 2, 0, pw, td], [-tw / 2, 0, pw, td]] as const) put(a, top, b, sw, 1.3, sd, 2)
        put((r() - 0.5) * tw * 0.3, top, (r() - 0.5) * td * 0.3, tw * (0.25 + r() * 0.25), 4 + r() * 4, td * (0.25 + r() * 0.25), 2); const n = near ? 5 : h > 80 ? 2 : 0; for (let i = 0; i < n; i++) put((r() - 0.5) * tw * 0.8, top, (r() - 0.5) * td * 0.8, 1.6 + r() * 3, 1.4 + r() * 2, 1.6 + r() * 3, 2); if (near && r() < 0.6) { const [X, Z] = at((r() - 0.5) * tw * 0.6, (r() - 0.5) * td * 0.6); tank.push({ p: [X, top + 2, Z], s: [3.4, 4, 3.4], k: 2 }) }
      }
      if (h > 150) { const mh = 14 + r() * 34; if (r() < 0.6) { put(0, top + 5, 0, 0.9, mh, 0.9, 2); mast.push([...[at(0, 0)].flatMap(([X, Z]) => [X, top + 5 + mh, Z]), 1.6, 0.1, 0.06, r()]) } else mast.push([...[at(tw * 0.4, td * 0.4)].flatMap(([X, Z]) => [X, top + 2, Z]), 1.6, 0.1, 0.06, r()]) }
      if (near && !glass && h > 30) { // 住宅阳台
        const bays = Math.floor(w / 7), fl = Math.floor(h / 3.3), g = r() < 0.75; if (g) for (const sd of [1, -1]) for (let i = 0; i < bays; i++) { if (r() < 0.2) continue; for (let y = 2; y < fl; y++) put(-w / 2 + (i + 0.5) * (w / bays), GY + y * 3.3 - 0.15, sd * (d / 2 + 0.75), 3.1, 1.25, 1.5, 3) }
      }
    }
    for (let i = 0; i < 46; i++) for (let j = -30; j <= 30; j++) { // 近处街区密而低，中远处成片的高楼
      const x = -58 - i * 47 - r() * 20, D = -x, z = j * (40 + i * 1.5) + (r() - 0.5) * 18; if (Math.abs(z) > 170 + D * 1.15) continue; if (!neon && Math.abs(x - river(z)) < 128) continue; if (Math.abs(x - road(z)) < 26) continue
      const cl = Math.max(0, Math.sin(x * 0.0051 + 1.7) * Math.cos(z * 0.0043 - 0.5)), a = r(); if (r() < 0.12) continue
      let h = 10 + 26 * a; if (r() < 0.24 + cl * 0.45) h = 50 + 110 * r() * (0.5 + cl); if (D > 260 && r() < 0.05 + cl * 0.2) h = 150 + Math.pow(r(), 1.7) * 150; if (D < 230) h = Math.min(h, 116); if (neon) h *= 1.25
      const s = h > 100 ? 26 + r() * 18 : h > 45 ? 18 + r() * 14 : 14 + r() * 22; tower(x, z, s, (s * (0.6 + r() * 0.6)), h, (r() < 0.75 ? 0.12 : r() * 1.5) + Math.sin(z * 0.002) * 0.25, D < 420)
    }
    // 画面边缘的两栋近邻高楼：给出强烈的远近层次
    tower(-118, -142, 32, 27, 262, 0.2, true); tower(-176, 172, 36, 28, 228, -0.24, true); tower(-342, -44, 34, 34, 292, 0.5, false); tower(-520, 96, 38, 32, 318, 0.1, false)
    for (let i = 0; i < 620; i++) { const D = 2300 + r() * 4600, z = (r() - 0.5) * 2 * D * 1.05, c2 = Math.max(0, Math.sin(z * 0.0021 + D * 0.0007)), h = 24 + r() * 60 + (r() < 0.3 + c2 * 0.3 ? 60 + r() * 170 : 0); B.push({ p: [-D, GY + h / 2, z], s: [30 + r() * 44, h, 30 + r() * 40], ry: r(), f: Math.floor(r() * 3), lit: 0.3 + r() * 0.5 }) }
    if (!neon) { // 像素化螺旋缺口的高塔（虚构造型）
      const X = -640, Z = -262, q = 10.5; for (let k = 0; k < 26; k++) for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) { const ang = Math.atan2(b - 1.5, a - 1.5), e = Math.hypot(a - 1.5, b - 1.5), cut = ((ang + Math.PI) / (Math.PI * 2) + k / 22 + 0.1 * r()) % 1; if (e < 1 || (e > 1.4 && cut < 0.24 && r() < 0.86)) { if (e >= 1) continue } B.push({ p: [X + (a - 1.5) * q, GY + 6 + k * 13.2, Z + (b - 1.5) * q], s: [q, 13.2, q], f: 8, k: 1, lit: 0.55 }) }
    }
    const M = this.wallMat(), box = new THREE.BoxGeometry(1, 1, 1); { const u = box.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, 0, 0) } this.inst(box, M, B, r)
    const cy = new THREE.CylinderGeometry(0.5, 0.5, 1, 40, 1); this.inst(cy, M, C, r); this.inst(new THREE.CylinderGeometry(0.5, 0.5, 1, 14, 1), M, tank, r)

    // 地面：街区、道路、树木与河
    const gm = new THREE.ShaderMaterial({ uniforms: this.u, toneMapped: false, vertexShader: `varying vec3 w; ${PROJ} void main(){ w=position; gl_Position=far(w); }`, fragmentShader: `uniform float neon; varying vec3 w; ${HASH} ${AIR}
      void main(){ vec3 e=cameraPosition*.1; float rv=neon>.5?0.0:1.0-smoothstep(96.0,104.0,abs(w.x+760.0+190.0*sin(w.z*.0019+.6)));
        vec2 b=w.xz/vec2(94.0,86.0), f=abs(fract(b)-.5), fw=fwidth(b); float rd=max(smoothstep(.43-fw.x,.44,f.x),smoothstep(.43-fw.y,.44,f.y)); float ex=1.0-smoothstep(9.0,10.5,abs(w.x+236.0+46.0*sin(w.z*.0046+.9)));
        float lot=h3(vec3(floor(b),2.0)), nn=n2(w.xz*.12)*.6+n2(w.xz*.45)*.4; vec3 g=mix(vec3(.16,.155,.15),mix(vec3(.05,.09,.03),vec3(.2,.19,.17),step(.35,lot)),.8)*(.6+.8*nn); g=mix(g,vec3(.065,.066,.07),max(rd,ex));
        vec2 lp=fract(w.xz/31.0)-.5; float lamp=exp(-dot(lp,lp)*14.0)*max(rd,ex*1.2); vec3 lc=mix(vec3(1.0,.62,.28),vec3(1.0,.86,.66),h3(vec3(floor(w.xz/310.0),4.0)));
        vec3 c=g*(sunC*max(normalize(sunD).y,0.0)+amb)+g*glow*2.2+(g+.02)*lc*night*(lamp*7.0+rd*1.1); vec3 v=normalize(w-e);
        if(rv>0.0){ float s=n2(w.xz*vec2(.09,.05)+t*vec2(.12,.05))-.5+.5*(n2(w.xz*.31-t*.2)-.5); vec3 n=normalize(vec3(s*.13,1.0,s*.09)); vec3 rr=reflect(v,n); float fr=.03+.97*pow(1.0-max(-dot(v,n),0.0),5.0); float col=n2(vec2(w.z*.055,floor(w.x*.004))); vec3 wt=vec3(.012,.018,.018)*(sunC+amb)+mix(haze,amb*1.6,smoothstep(0.0,.4,rr.y))*fr*1.4+vec3(1.0,.72,.4)*night*pow(col,5.0)*(.4+1.4*smoothstep(.0,.35,s+.18))*.7; c=mix(c,wt,rv); }
        gl_FragColor=vec4(air(c,w,e),1.0); }` })
    const gg = new THREE.PlaneGeometry(9000, 15000, 24, 32).rotateX(-Math.PI / 2).translate(-4480, GY, 0), ground = new THREE.Mesh(gg, gm); ground.frustumCulled = false; this.group.add(ground)

    // 高架快速路：桥面、护栏、桥墩与灯杆
    const deck: Box[] = []; for (let i = 0; i < 90; i++) { const z = -1500 + i * 33, a = road(z), b = road(z + 33), ry = Math.atan2(b - a, 33), L = Math.hypot(b - a, 33) + 0.6, X = (a + b) / 2, Z = z + 16.5; deck.push({ p: [X, GY + 14, Z], s: [19, 1.5, L], ry, k: 2 }); for (const s of [-9.4, 9.4]) deck.push({ p: [X + Math.cos(ry) * s, GY + 15.3, Z - Math.sin(ry) * s], s: [0.4, 1.1, L], ry, k: 2 }); deck.push({ p: [X, GY + 6.7, Z], s: [2.6, 13.4, 2.2], ry, k: 2 }) } this.inst(box.clone(), M, deck, r)
    const lampP: number[][] = []; for (let z = -1500; z < 1470; z += 27) for (const s of [-8.6, 8.6]) lampP.push([road(z) + s, GY + 24, z, 2.6, 1.75, 0.95, r()]); for (let i = 0; i < 2600; i++) { const D = 60 + Math.pow(r(), 1.4) * 1900, al = r() < 0.5, gx = Math.round(-D / 94) * 94 + (al ? 47 : (r() - 0.5) * 80), gz = Math.round(((r() - 0.5) * 2 * (170 + D)) / 31) * 31, X = al ? gx : -Math.round(D / 31) * 31, Z = al ? gz : Math.round(gz / 86) * 86 + 43; if (!neon && Math.abs(X - river(Z)) < 104) continue; const w = r() < 0.62; lampP.push([X, GY + 9, Z, ...(w ? [2.1, 1.25, 0.55] : [1.7, 1.6, 1.4]), r()]) } this.points(lampP, 1.5)
    // 远处灯海
    for (let i = 0; i < 9000; i++) { const D = 1500 + Math.pow(r(), 0.8) * 6500, z = (r() - 0.5) * 2 * D * 1.1, w = r(); if (!neon && Math.abs(-D - river(z)) < 104) continue; const b = 0.5 + Math.pow(r(), 4) * 3; sea.push([-D, GY + 4 + r() * r() * 60, z, ...(neon && w > 0.6 ? [b, b * 0.35, b * 0.9] : w < 0.6 ? [b, b * 0.66, b * 0.34] : w < 0.9 ? [b, b * 0.9, b * 0.74] : [b * 0.7, b * 0.9, b]), r()]) } this.points(sea, 3.4, 'a = 0.8 + 0.2 * sin(t * (0.6 + c.w) + c.w * 90.0);')
    this.points(mast, 3.2, 'a = smoothstep(0.55, 0.9, sin(t * 2.2 + c.w * 6.28));')
    // 车流：快速路与主街，前灯白、尾灯红，按车道缓慢移动
    const cars: number[][] = []; for (let i = 0; i < 900; i++) { const s = r() < 0.5 ? 1 : -1; for (const o of [-0.7, 0.7]) cars.push([i < 420 ? 0 : 1 + Math.floor(r() * 7), s * (1 + Math.floor(r() * 3)), r() * 3000 + o * 0.0001, ...(s > 0 ? [2.3, 2.1, 1.7] : [2.0, 0.14, 0.06]), 0.7 + r() * 0.6 + o * 0.0001]) }
    this.points(cars, 1.35, `float l = p.x, dr = sign(p.y), ln = abs(p.y), z = mod(p.z + t * 15.0 * dr * c.w, 3000.0) - 1500.0; if (l < 0.5) { p = vec3(-236.0 - 46.0 * sin(z * 0.0046 + 0.9) + dr * (1.2 + ln * 2.4), ${(GY + 15.6).toFixed(1)}, z); } else { p = vec3(-l * 94.0 - 47.0 + dr * (1.0 + ln * 1.7), ${(GY + 1).toFixed(1)}, z); }`)
    if (!neon) { // 河畔灯火佛塔（泰式塔形轮廓）与斜拉桥
      const pro = [[0, 40], [0.4, 34], [1, 30], [1.4, 26], [2.2, 22], [2.6, 17], [3.6, 13], [4, 9], [6, 7], [6.4, 4.5], [9, 4], [9.4, 1.6], [12, 1.2], [12, 0]].reverse().map(([a, b]) => new THREE.Vector2(a, b)), Zp = -60, Xp = river(Zp) + 150
      const pm = new THREE.ShaderMaterial({ uniforms: this.u, toneMapped: false, vertexShader: `varying vec3 n,p,w; ${PROJ} void main(){ p=position; n=normalize(normal); w=(instanceMatrix*vec4(position,1.0)).xyz; gl_Position=far(w); }`, fragmentShader: `varying vec3 n,p,w; ${AIR} void main(){ vec3 e=cameraPosition*.1; float r=.72+.28*sin(p.y*7.0); vec3 day=vec3(.72,.66,.56)*(sunC*max(dot(n,normalize(sunD)),0.0)+amb)*r; vec3 ni=vec3(1.0,.62,.24)*(1.1-.6*p.y/40.0)*r*(.35+.65*max(dot(n,normalize(vec3(.6,-.3,.5))),0.0)); gl_FragColor=vec4(air(day+ni*night,w,e),1.0); }` })
      const g = new THREE.LatheGeometry(pro, 20), m = new THREE.InstancedMesh(g, pm, 5), d = new THREE.Object3D(); ([[0, 0, 2.1], [30, -34, 1], [-30, -34, 1], [30, 34, 1], [-30, 34, 1]] as const).forEach(([x, z, k], i) => { d.position.set(Xp + x, GY, Zp + z); d.scale.setScalar(k); d.updateMatrix(); m.setMatrixAt(i, d.matrix) }); m.frustumCulled = false; this.group.add(m)
      const br: Box[] = [], bz = 330, bx = river(bz), lp: number[][] = []; br.push({ p: [bx, GY + 22, bz], s: [430, 2.4, 24], k: 2 }); for (const x of [bx - 92, bx + 92]) { for (const s of [-13, 13]) br.push({ p: [x, GY + 46, bz + s], s: [5, 92, 4], k: 2 }); br.push({ p: [x, GY + 90, bz], s: [5, 5, 28], k: 2 }) } this.inst(box.clone(), M, br, r)
      for (const x of [bx - 92, bx + 92]) for (const s of [-1, 1]) for (let i = 1; i <= 9; i++) for (let k = 0; k < 16; k++) lp.push([lerp(x, x + s * i * 9.6, k / 15), lerp(GY + 88, GY + 24, k / 15), bz + 12, 0.9, 0.72, 0.42, 0]); for (let i = 0; i < 40; i++) lp.push([bx - 210 + i * 10.8, GY + 30, bz + 12, 2.4, 1.7, 0.9, 0]); this.points(lp, 1.2)
    }
    void clamp
  }

  /** 庭院：成片的树，每棵由上百片叶簇面片组成 */
  private garden(r: () => number) {
    const leaf = T.label('leafcluster', 256, 256, (g) => { const q = rng(5); for (let i = 0; i < 46; i++) { const a = q() * 6.28, d = Math.sqrt(q()) * 92, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d; g.save(); g.translate(x, y); g.rotate(q() * 6.28); const v = 105 + q() * 120; g.fillStyle = `rgb(${v * 0.82},${v},${v * 0.6})`; g.beginPath(); g.ellipse(0, 0, 22 + q() * 8, 8 + q() * 4, 0, 0, 7); g.fill(); g.strokeStyle = 'rgba(30,50,20,.35)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(-22, 0); g.lineTo(22, 0); g.stroke(); g.restore() } })
    leaf.generateMipmaps = true; const card: { p: number[]; s: number; n: number[]; k: number }[] = [], trunk: { p: number[]; h: number; r: number }[] = []
    const tree = (x: number, z: number, h: number, w: number, y0 = -14) => { trunk.push({ p: [x, y0, z], h: h * 0.55, r: 0.06 * w + 0.1 }); const n = Math.round(46 + w * 9), col = r(); for (let i = 0; i < n; i++) { const a = r() * 6.28, v = r() * 2 - 1, q = Math.sqrt(1 - v * v), rad = 0.72 + 0.28 * r(), lob = 1 + 0.25 * Math.sin(a * 3 + x), nx = Math.cos(a) * q, nz = Math.sin(a) * q; card.push({ p: [x + nx * w * rad * lob, y0 + h * 0.66 + v * h * 0.36 * rad, z + nz * w * rad * lob], s: w * (0.42 + r() * 0.3), n: [nx, v * 0.8 + 0.35, nz], k: col * 0.6 + r() * 0.4 }) } }
    for (let i = 0; i < 130; i++) { const D = 24 + Math.pow(r(), 1.3) * 230; tree(-D - 14, (r() - 0.5) * 2 * (34 + D * 0.9), 12 + r() * 13, 4 + r() * 3.4) } for (let i = 0; i < 70; i++) { const w = 1.1 + r() * 1.3; tree(-36 - r() * 14, lerp(-46, 48, r()), 3 + r() * 3, w, -4.5) }
    const lm = new THREE.ShaderMaterial({ uniforms: { ...this.u, map: { value: leaf } }, toneMapped: false, side: THREE.DoubleSide, vertexShader: `attribute vec4 a, b; varying vec2 u; varying vec3 n, w; varying float k; uniform float t; void main(){ u = uv; n = normalize(b.xyz); k = b.w; vec3 z = normalize(n + vec3(fract(a.x * 3.1) - .5, fract(a.y * 5.3) - .5, fract(a.z * 7.7) - .5) * 1.5), x = normalize(cross(vec3(0., 1., .01), z)), y = cross(z, x); w = a.xyz + (x * position.x + y * position.y) * a.w * 2.0 + vec3(.0, .0, .06) * sin(t * .9 + a.x) * a.w; vec4 q = projectionMatrix * viewMatrix * vec4(w, 1.0); gl_Position = q; }`, fragmentShader: `uniform sampler2D map; varying vec2 u; varying vec3 n, w; varying float k; ${AIR} void main(){ vec4 m = texture2D(map, u); if (m.a < .45) discard; vec3 b = m.rgb / max(m.a, .01) * mix(vec3(.12, .24, .05), vec3(.26, .34, .08), k); vec3 s = normalize(sunD); float l = max(dot(n, s), 0.0) + .35 * max(dot(-n, s), 0.0); vec3 c = b * (sunC * l + amb * (.4 + .6 * clamp(n.y * .5 + .5, 0., 1.))) + b * vec3(1., .74, .46) * night * .62 * (.25 + .75 * max(n.x, 0.)) * exp(-max(-w.x - 36., 0.) * .075); c = mix(c, vec3(dot(c, vec3(.3, .59, .11))), night * .35); gl_FragColor = vec4(mix(c, haze * mix(.8, .5, night), 1. - exp(-distance(cameraPosition, w) * .0035)), 1.0); }` })
    const g = new THREE.InstancedBufferGeometry(); const pl = new THREE.PlaneGeometry(1, 1); g.index = pl.index; g.attributes.position = pl.attributes.position; g.attributes.uv = pl.attributes.uv; g.attributes.normal = pl.attributes.normal; g.setAttribute('a', new THREE.InstancedBufferAttribute(Float32Array.from(card.flatMap((c) => [...c.p, c.s])), 4)); g.setAttribute('b', new THREE.InstancedBufferAttribute(Float32Array.from(card.flatMap((c) => [...c.n, c.k])), 4)); g.instanceCount = card.length; const lv = new THREE.Mesh(g, lm); lv.frustumCulled = false; this.group.add(lv)
    const tm = new THREE.ShaderMaterial({ uniforms: this.u, toneMapped: false, vertexShader: 'varying vec3 n,w; void main(){ n=normalize(normal); w=(instanceMatrix*vec4(position,1.0)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.0); }', fragmentShader: `varying vec3 n,w; ${HASH} ${AIR} void main(){ vec3 b=vec3(.13,.095,.065)*(.6+.8*n2(w.xy*vec2(6.0,1.2))); gl_FragColor=vec4(b*(sunC*max(dot(n,normalize(sunD)),0.0)+amb*.7),1.0); }` }), ti = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.6, 1, 1, 9).translate(0, 0.5, 0), tm, trunk.length), d = new THREE.Object3D(); trunk.forEach((o, i) => { d.position.set(...o.p as [number, number, number]); d.scale.set(o.r * 2, o.h, o.r * 2); d.updateMatrix(); ti.setMatrixAt(i, d.matrix) }); ti.frustumCulled = false; this.group.add(ti)
    const gd = new THREE.Mesh(new THREE.PlaneGeometry(900, 900, 40, 40).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: this.u, toneMapped: false, vertexShader: 'varying vec3 w; void main(){ w=(modelMatrix*vec4(position,1.0)).xyz; w.y+=max(0.0,(-w.x-60.0))*.03; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.0); }', fragmentShader: `varying vec3 w; ${HASH} ${AIR} void main(){ float a=n2(w.xz*.35)*.5+n2(w.xz*1.7)*.3+n2(w.xz*7.0)*.2; vec3 g=mix(vec3(.045,.085,.022),vec3(.12,.16,.05),a); float pt=1.0-smoothstep(2.2,2.7,abs(w.z-6.0-6.0*sin(w.x*.05))); g=mix(g,vec3(.26,.24,.21)*(.7+.5*n2(w.xz*3.0)),pt); vec3 c=g*(sunC*max(normalize(sunD).y,0.0)+amb)+g*vec3(1.0,.7,.38)*night*1.6*exp(-max(-w.x-34.0,0.0)*.045); gl_FragColor=vec4(mix(c,haze*.6,1.0-exp(-distance(cameraPosition,w)*.004)),1.0); }` })); gd.position.set(-480, -5, 0); gd.frustumCulled = false; this.group.add(gd)
    // 庭院灯串
    const n = 90, p = new Float32Array(n * 3), cg = new THREE.BufferGeometry(); for (let i = 0; i < n; i++) { const s = Math.floor(i / 18), k = (i % 18) / 17; p.set([-46 - s * 9, 21 - Math.sin(k * Math.PI) * 4.5 + s, lerp(-34, 34, k)], i * 3) }
    cg.setAttribute('position', new THREE.BufferAttribute(p, 3))
    const l = new THREE.Points(cg, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, vertexShader: 'uniform float px,night,t; varying float k; void main(){ vec4 m=viewMatrix*vec4(position,1.0); k=(.25+.75*night)*(.9+.1*sin(t*1.7+position.z)); gl_PointSize=clamp(px*1.6/-m.z,2.0,20.0); gl_Position=projectionMatrix*m; }', fragmentShader: 'varying float k; void main(){ float d=length(gl_PointCoord-.5)*2.0; gl_FragColor=vec4(vec3(1.0,.72,.36)*(smoothstep(.35,.1,d)*2.4+pow(max(1.0-d,0.0),2.2)*.4)*k,0.0); }' })); l.frustumCulled = false; this.group.add(l)
  }
  setTime(t: DayTime) {
    const [a, b, c] = SKY[this.kind][t], N = t === 'night', D = t === 'day', S = this.skyU, U = this.u, neon = this.kind === 'neon'
    S.a.value.set(a); S.b.value.set(b); S.c.value.set(c); S.night.value = N ? 1 : t === 'dusk' ? 0.35 : 0; S.sunY.value = D ? 0.62 : t === 'dusk' ? 0.055 : 0.42; S.sunC.value.set(t === 'dusk' ? '#ffb070' : '#fff3d6'); S.dusk.value = t === 'dusk' ? 1 : 0; S.warm.value.set(neon ? '#ffae88' : '#ffbe85')
    U.haze.value.set(c); if (D) U.haze.value.lerp(new THREE.Color(b), 0.5); if (t === 'dusk') U.haze.value.lerp(new THREE.Color(b), 0.42).multiplyScalar(0.86); U.hazeS.value.copy(U.haze.value); if (t === 'dusk') U.hazeS.value.lerp(S.warm.value, 0.62); U.night.value = N ? 1 : t === 'dusk' ? 0.42 : 0; U.lit.value = N ? 0.5 : t === 'dusk' ? 0.3 : 0.05; U.neon.value = neon ? 1 : 0
    U.glow.value.set(neon ? '#5a4c94' : '#a8672f').multiplyScalar(N ? 0.3 : t === 'dusk' ? 0.05 : 0)
    U.sunC.value.set(D ? '#fff0da' : t === 'dusk' ? '#ffb48a' : '#26345a').multiplyScalar(D ? 1.9 : t === 'dusk' ? 0.8 : 0.03); U.sunD.value.set(t === 'dusk' ? -0.9 : 0.5, t === 'dusk' ? 0.15 : 0.7, 0.35); U.amb.value.set(D ? '#a9c6e6' : t === 'dusk' ? '#7f8fb2' : neon ? '#1e2340' : '#1c2436').multiplyScalar(D ? 0.85 : t === 'dusk' ? 0.62 : 1.05)
  }
  update(t: number, px: number) { this.u.t.value = t; this.u.px.value = px }
  dispose() { this.group.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material)?.dispose?.() }) }
}
