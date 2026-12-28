// 自研渲染管线：HDR 场景 → 环境遮蔽 → 泛光金字塔 → 景深 → 合成。
// 全程保留 alpha，使屏幕“打孔”区域能透出画布后面的实时 DOM 操作系统。
import * as THREE from 'three'
import type { TIERS } from '../core/quality'

type TierCfg = (typeof TIERS)[keyof typeof TIERS]

const VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`
const pass = (frag: string, uniforms: Record<string, THREE.IUniform>, o: THREE.ShaderMaterialParameters = {}) =>
  new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: 'varying vec2 vUv;\n' + frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending, ...o })

const DEPTH_FN = /* glsl */ `
uniform sampler2D tDepth; uniform mat4 uInvProj; uniform float uNear, uFar;
float viewZ(vec2 uv){ float d = textureLod(tDepth, uv, 0.0).x; float n = d*2.0-1.0; return 2.0*uNear*uFar/(uFar+uNear-n*(uFar-uNear)); }
vec3 viewPos(vec2 uv){ float d = textureLod(tDepth, uv, 0.0).x; vec4 p = uInvProj*vec4(uv*2.0-1.0, d*2.0-1.0, 1.0); return p.xyz/p.w; }
`

export interface FxOpts { dof: number; focus: number; bloom: number; vignette: number; grain: number; time: number; exposure: number; aoR?: number; /** 白平衡（线性 RGB 增益），像相机一样抵消一部分室内暖光 */ wb?: [number, number, number]; /** 静止累积时平均的帧数上限 */ avg?: number }

export class Pipeline {
  scene!: THREE.WebGLRenderTarget
  private mips: THREE.WebGLRenderTarget[] = []
  private ao!: THREE.WebGLRenderTarget
  private aoB!: THREE.WebGLRenderTarget
  private dofT!: THREE.WebGLRenderTarget
  private quad: THREE.Mesh
  private qs = new THREE.Scene()
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private w = 0
  private h = 0
  private cfg!: TierCfg
  private mDown: THREE.ShaderMaterial
  private mUp: THREE.ShaderMaterial
  private mAo: THREE.ShaderMaterial
  private mBlur: THREE.ShaderMaterial
  private mDof: THREE.ShaderMaterial
  private mOut: THREE.ShaderMaterial
  private white: THREE.DataTexture
  /** 清屏透明度：制作透明底缩略图时设为 0 */
  clearA = 1
  /** 静止画面逐帧累积：亚像素抖动 + 面光源采样，停下来约半秒后得到离线级画质 */
  private one: THREE.WebGLRenderTarget | null = null
  private acc: THREE.WebGLRenderTarget | null = null
  private mAcc: THREE.ShaderMaterial
  private mCopy: THREE.ShaderMaterial
  /** 实时画面：先合成到 8 位目标，再做一次边缘平滑（FXAA）并去掉孤立亮点。极细的灯条亮度远超 1，单靠多重采样压不住 */
  private ldr: THREE.WebGLRenderTarget | null = null
  private mAa: THREE.ShaderMaterial

  constructor(private gl: THREE.WebGLRenderer) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2))
    this.quad = new THREE.Mesh(g)
    this.quad.frustumCulled = false
    this.qs.add(this.quad)
    this.white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)
    this.white.needsUpdate = true
    const D = () => ({ tDepth: { value: null }, uInvProj: { value: new THREE.Matrix4() }, uNear: { value: 0.1 }, uFar: { value: 100 } })

    this.mDown = pass(/* glsl */ `
      uniform sampler2D t; uniform vec2 px; uniform float first;
      vec3 s(vec2 o){ vec3 c = texture2D(t, vUv+o*px).rgb; if(!(dot(c,c)<1e5)) c=vec3(0.0); c=min(c, vec3(24.0)); if(first>0.5){ float l=max(c.r,max(c.g,c.b)); c*= smoothstep(0.85,1.9,l); } return c; }
      void main(){
        vec3 a=s(vec2(-2,2)),b=s(vec2(0,2)),c=s(vec2(2,2)),d=s(vec2(-2,0)),e=s(vec2(0)),f=s(vec2(2,0)),g=s(vec2(-2,-2)),h=s(vec2(0,-2)),i=s(vec2(2,-2));
        vec3 j=s(vec2(-1,1)),k=s(vec2(1,1)),l=s(vec2(-1,-1)),m=s(vec2(1,-1));
        gl_FragColor=vec4(e*.125+(a+c+g+i)*.03125+(b+d+f+h)*.0625+(j+k+l+m)*.125,1.0);
      }`, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } })
    this.mUp = pass(/* glsl */ `
      uniform sampler2D t; uniform vec2 px;
      void main(){ vec3 c=vec3(0.0);
        c+=texture2D(t,vUv+px*vec2(-1,1)).rgb+texture2D(t,vUv+px*vec2(1,1)).rgb+texture2D(t,vUv+px*vec2(-1,-1)).rgb+texture2D(t,vUv+px*vec2(1,-1)).rgb;
        c+=2.0*(texture2D(t,vUv+px*vec2(0,1)).rgb+texture2D(t,vUv+px*vec2(0,-1)).rgb+texture2D(t,vUv+px*vec2(1,0)).rgb+texture2D(t,vUv+px*vec2(-1,0)).rgb);
        c+=4.0*texture2D(t,vUv).rgb; gl_FragColor=vec4(c/16.0*0.85,1.0); }`, { t: { value: null }, px: { value: new THREE.Vector2() } }, { blending: THREE.AdditiveBlending, transparent: true })
    this.mAo = pass(DEPTH_FN + /* glsl */ `
      uniform mat4 uProj; uniform vec2 px; uniform float radius;
      // 半分辨率像素中心正好落在全分辨率像素交界处，先对齐到确定的像素，避免取样左右摇摆产生条纹
      vec2 snap(vec2 u){ return (floor(u/px+0.01)+0.5)*px; }
      void main(){
        vec2 uv=snap(vUv); float d0=texture2D(tDepth,uv).x; if(d0>=0.99999){ gl_FragColor=vec4(1.0); return; }
        vec3 p=viewPos(uv);
        vec3 r=viewPos(uv+vec2(px.x,0.0)), l=viewPos(uv-vec2(px.x,0.0)), u=viewPos(uv+vec2(0.0,px.y)), d=viewPos(uv-vec2(0.0,px.y));
        vec3 dx=abs(r.z-p.z)<abs(p.z-l.z)?r-p:p-l; vec3 dy=abs(u.z-p.z)<abs(p.z-d.z)?u-p:p-d;
        vec3 n=normalize(cross(dx,dy));
        // 4×4 交错旋转，配合 4×4 平均刚好把噪点抵消
        ivec2 c4=ivec2(gl_FragCoord.xy)&3; float k4=float((c4.x*4+c4.y*7+((c4.x^c4.y)&1)*2)&15)/16.0, ph=k4*6.2831853;
        float rs=clamp(radius*uProj[1][1]*0.5/max(-p.z,0.1),0.003,0.14), occ=0.0, near=0.0;
        for(int i=0;i<16;i++){
          float a=ph+float(i)*2.39996, q=(float(i)+0.35+k4*0.5)/16.0; vec2 o=vec2(cos(a),sin(a))*rs*q; o.x*=uProj[0][0]/uProj[1][1];
          vec3 v=viewPos(snap(uv+o))-p; float dd=dot(v,v), vn=dot(v,n);
          float f=max(radius*radius-dd,0.0)/(radius*radius), h=max((vn-0.0007*(-p.z)-radius*0.02)/(sqrt(dd)+1e-4),0.0);
          occ+=f*f*h; near+=f*h*(1.0-q);
        }
        gl_FragColor=vec4(vec3(pow(clamp(1.0-(occ*0.2+near*0.075),0.0,1.0),1.3)),1.0);
      }`, { ...D(), uProj: { value: new THREE.Matrix4() }, px: { value: new THREE.Vector2() }, radius: { value: 0.16 } })
    this.mBlur = pass(DEPTH_FN + /* glsl */ `
      uniform sampler2D t; uniform vec2 dir; uniform float sharp;
      void main(){ float z=viewZ(vUv), s=0.0,w=0.0;
        for(int i=-2;i<=1;i++){ vec2 u=vUv+dir*float(i); float k=exp(-abs(viewZ(u)-z)*sharp)+1e-4; s+=texture2D(t,u).r*k; w+=k; }
        gl_FragColor=vec4(vec3(s/w),1.0); }`, { ...D(), t: { value: null }, dir: { value: new THREE.Vector2() }, sharp: { value: 14 } })
    this.mDof = pass(DEPTH_FN + /* glsl */ `
      uniform sampler2D t; uniform vec2 px; uniform float focus, amount;
      float coc(float z){ return clamp(abs(1.0/focus-1.0/z)*focus*2.6*amount,0.0,1.0); }
      void main(){ float z=viewZ(vUv), c=coc(z)*15.0; vec4 col=texture2D(t,vUv); float tot=1.0;
        float a=0.0, r=0.7;
        for(int i=0;i<44;i++){ a+=2.39996; vec2 u=vUv+vec2(cos(a),sin(a))*px*r; float sz=viewZ(u), sc=coc(sz)*15.0;
          if(sz>z) sc=clamp(sc,0.0,c*2.0); float m=smoothstep(r-0.6,r+0.6,sc); col+=mix(col/tot,min(textureLod(t,u,0.0),vec4(14.0)),m); tot+=1.0; r+=0.62/r*1.4; }
        gl_FragColor=col/tot; }`, { ...D(), t: { value: null }, px: { value: new THREE.Vector2() }, focus: { value: 5 }, amount: { value: 0 } })
    this.mAcc = pass('uniform sampler2D t; void main(){ gl_FragColor=texture2D(t,vUv); }', { t: { value: null } }, { blending: THREE.CustomBlending, blendSrc: THREE.ConstantAlphaFactor, blendDst: THREE.OneMinusConstantAlphaFactor, blendEquation: THREE.AddEquation, transparent: true })
    this.mCopy = pass('uniform sampler2D t; void main(){ vec3 q=fract(vec3(gl_FragCoord.xyx)*0.1031); q+=dot(q,q.yzx+33.33); vec4 c=texture2D(t,vUv); c.rgb=max(c.rgb+(fract((q.x+q.y)*q.z)-0.5)/255.0*c.a,0.0); gl_FragColor=vec4(c.rgb,max(c.a,max(c.r,max(c.g,c.b)))); }', { t: { value: null } })
    this.mAa = pass(/* glsl */ `
      uniform sampler2D t; uniform vec2 px;
      float Y(vec4 c){ return dot(c.rgb,vec3(.299,.587,.114))+(1.0-c.a)*.5; }
      #define S(x,y) textureLod(t,vUv+vec2(x,y)*px,0.0)
      void main(){
        vec4 m=S(0.,0.), nw=S(-1.,1.), ne=S(1.,1.), sw=S(-1.,-1.), se=S(1.,-1.), n=S(0.,1.), s=S(0.,-1.), w=S(-1.,0.), e=S(1.,0.);
        float a=Y(nw), b=Y(ne), c=Y(sw), d=Y(se), M=Y(m), hi4=max(max(Y(n),Y(s)),max(Y(w),Y(e))), hi=max(max(max(a,b),max(c,d)),hi4);
        if(M>hi+.10){ m=(n+s+w+e+nw+ne+sw+se)*.125; gl_FragColor=m; return; } // 孤立亮点
        float lo=min(M,min(min(a,b),min(c,d))), top=max(M,max(max(a,b),max(c,d)));
        if(top-lo<max(.05,top*.14)){ gl_FragColor=m; return; }
        vec2 q=vec2((a+b)-(c+d),(a+c)-(b+d));
        float red=max((a+b+c+d)*.25*.125,1./128.), k=1./(min(abs(q.x),abs(q.y))+red); q=clamp(q*k,-6.,6.)*px;
        vec4 A=.5*(textureLod(t,vUv+q*(1./3.-.5),0.)+textureLod(t,vUv+q*(2./3.-.5),0.)), B=A*.5+.25*(textureLod(t,vUv-q*.5,0.)+textureLod(t,vUv+q*.5,0.));
        float l=Y(B); gl_FragColor=(l<lo||l>top)?A:B;
      }`, { t: { value: null }, px: { value: new THREE.Vector2() } })
    this.mOut = pass(/* glsl */ `
      uniform sampler2D t, tBloom, tAo, tDof; uniform float dof,bloom,vig,grain,time,exposure,useAo; uniform vec2 res; uniform vec3 wb;
      float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*0.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      vec3 aces(vec3 c){ c=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*(c/0.6); c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081); return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*c,0.0,1.0); } // ACES Filmic
      void main(){
        vec4 c=texture2D(t,vUv); if(!(dot(c.rgb,c.rgb)<1e8)) c.rgb=vec3(0.0);
        if(dof>0.004) c=mix(c,texture2D(tDof,vUv),smoothstep(0.0,0.08,dof));
        if(useAo>0.5) c.rgb*=texture2D(tAo,vUv).r;
        c.rgb+=texture2D(tBloom,vUv).rgb*bloom;
        vec2 q=(vUv-0.5)*vec2(min(res.x/res.y,1.9)/1.6,1.0); float v=1.0-vig*smoothstep(0.22,0.95,length(q)*1.25);
        c.rgb*=v*exposure*wb;
        c.rgb=aces(max(c.rgb,0.0));
        c.rgb=mix(c.rgb*12.92,1.055*pow(max(c.rgb,vec3(1e-5)),vec3(1.0/2.4))-0.055,step(0.0031308,c.rgb));
        float n=h(gl_FragCoord.xy+fract(time)*719.0)-0.5;
        c.rgb+=n*(grain*(0.25+0.75*(1.0-c.rgb))+1.0/255.0)*c.a;
        c.rgb=clamp(c.rgb,0.0,1.0); gl_FragColor=vec4(c.rgb,max(c.a,max(c.r,max(c.g,c.b)))); // 预乘透明度：编码后的颜色不能大于 alpha，否则屏幕玻璃上的反射会被浏览器截掉
      }`, {
      t: { value: null }, tBloom: { value: this.white }, tAo: { value: this.white }, tDof: { value: null }, dof: { value: 0 }, bloom: { value: 0 }, vig: { value: 0 }, grain: { value: 0 }, time: { value: 0 }, exposure: { value: 1 }, wb: { value: new THREE.Vector3(1, 1, 1) }, useAo: { value: 0 }, res: { value: new THREE.Vector2() },
    })
  }

  configure(w: number, h: number, cfg: TierCfg) {
    w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h))
    if (w === this.w && h === this.h && cfg === this.cfg) return
    this.freeTargets()
    this.w = w; this.h = h; this.cfg = cfg
    const half = (ww: number, hh: number, o: THREE.RenderTargetOptions = {}) => new THREE.WebGLRenderTarget(Math.max(1, ww | 0), Math.max(1, hh | 0), { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...o })
    this.scene = half(w, h, { samples: Math.min(cfg.samples, this.gl.capabilities.maxSamples), depthBuffer: true })
    if (cfg.ao || cfg.dof) {
      this.scene.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType)
      this.scene.depthTexture.minFilter = this.scene.depthTexture.magFilter = THREE.NearestFilter
    }
    if (cfg.bloom) for (let i = 1; i <= 6; i++) this.mips.push(half(w >> i, h >> i))
    if (cfg.ao) { const o = { type: THREE.UnsignedByteType } as const; this.ao = half(w / 2, h / 2, o); this.aoB = half(w / 2, h / 2, o) }
    if (cfg.dof) this.dofT = half(w, h)
  }

  private draw(m: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null, clear = true) {
    this.quad.material = m
    this.gl.setRenderTarget(target)
    this.gl.autoClear = clear
    this.gl.render(this.qs, this.cam)
  }

  get sized() { return !!this.scene }
  /** 首帧前并行编译着色器，避免首帧同步等待造成卡顿。最多等 8 秒，超时则照常渲染 */
  async warm(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const { gl, cfg } = this, prev = gl.getRenderTarget(), jobs: Promise<unknown>[] = []
    gl.toneMapping = THREE.NoToneMapping
    gl.setRenderTarget(this.scene)
    jobs.push(gl.compileAsync(scene, camera))
    for (const m of [cfg.bloom && this.mDown, cfg.bloom && this.mUp, cfg.ao && this.mAo, cfg.ao && this.mBlur, cfg.dof && this.mDof]) if (m) { this.quad.material = m; jobs.push(gl.compileAsync(this.qs, this.cam)) }
    gl.setRenderTarget(null)
    for (const m of [this.mOut, this.mAa]) { this.quad.material = m; jobs.push(gl.compileAsync(this.qs, this.cam)) }
    gl.setRenderTarget(prev)
    await Promise.race([Promise.all(jobs), new Promise((r) => setTimeout(r, 8000))])
  }

  /** 载入阶段把全部几何体与贴图提前传到显卡：关闭视锥裁剪，向小尺寸目标画一次 */
  touch(scene: THREE.Scene, camera: THREE.Camera) {
    const { gl } = this, prev = gl.getRenderTarget(), tm = gl.toneMapping, rt = new THREE.WebGLRenderTarget(64, 36, { type: THREE.HalfFloatType }), off: THREE.Object3D[] = []
    scene.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; off.push(o) } })
    gl.toneMapping = THREE.NoToneMapping; gl.setRenderTarget(rt)
    try { gl.render(scene, camera) } finally { off.forEach((o) => { o.frustumCulled = true }); gl.setRenderTarget(prev); gl.toneMapping = tm; rt.dispose() }
  }
  /** 后台编译一组物体；期间继续渲染旧画面。env 为即将换上的环境反射：它的尺寸写在着色器里，换尺寸等于全部重新编译。
   *  一次提交几十个着色器会让浏览器的显卡进程停住，所以默认最多同时进行 6 个，中间留出时间画旧画面。
   *  most = Infinity 时在返回前全部提交：载入阶段用，因为调用方随后就会把临时换上的配色改回去 */
  async prep(obj: THREE.Object3D, scene: THREE.Scene, camera: THREE.Camera, env: THREE.Texture | null = null, wait = 6000, most = 6) {
    const { gl } = this, seen = new Set<string>(), queue: THREE.Mesh[] = [], t = performance.now(), nap = () => new Promise((r) => setTimeout(r, 12))
    obj.traverse((o) => { const m = o as THREE.Mesh; if (!m.material || (o as THREE.Light).isLight) return; for (const x of [m.material].flat()) { const k = [x.uuid, (o as THREE.InstancedMesh).isInstancedMesh, (o as THREE.SkinnedMesh).isSkinnedMesh, (o as THREE.InstancedMesh).instanceColor && 1, Object.keys(m.geometry?.attributes ?? {}).sort().join('.'), m.receiveShadow].join(); if (!seen.has(k)) { seen.add(k); queue.push(m) } } })
    // 自己记下每个程序再等待：渲染旧画面会把材质的当前程序换回旧的，compileAsync 会因此提前返回
    let busy: { isReady(): boolean }[] = []
    while ((queue.length || busy.length) && performance.now() - t < wait) {
      busy = busy.filter((p) => !p.isReady())
      while (queue.length && busy.length < most) {
        const m = queue.shift()!, prev = gl.getRenderTarget(), tm = gl.toneMapping, old = scene.environment, kids = m.children
        gl.toneMapping = THREE.NoToneMapping; gl.setRenderTarget(this.scene); if (env) scene.environment = env; m.children = []
        try { gl.compile(m, camera, scene); for (const x of [m.material].flat()) { const p = (gl.properties.get(x) as { currentProgram?: { isReady(): boolean } }).currentProgram; if (p && !p.isReady()) busy.push(p) } } finally { m.children = kids; gl.setRenderTarget(prev); gl.toneMapping = tm; scene.environment = old }
      }
      if (busy.length) await nap()
    }
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, o: FxOpts, target: THREE.WebGLRenderTarget | null = null, still = 0) {
    const { gl, cfg } = this
    if (still > 0) { const n = still % 64, h = (i: number, b: number) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b) } return r }; camera.setViewOffset(this.w, this.h, h(n + 1, 2) - 0.5, h(n + 1, 3) - 0.5, this.w, this.h) }
    const ac = gl.autoClear, info = gl.info
    gl.toneMapping = THREE.NoToneMapping
    info.autoReset = false
    info.reset()
    gl.setRenderTarget(this.scene)
    gl.autoClear = true
    gl.setClearColor(0x000000, this.clearA)
    gl.render(scene, camera)
    const stats = { calls: info.render.calls, tris: info.render.triangles }
    const shadowAuto = gl.shadowMap.autoUpdate
    gl.shadowMap.autoUpdate = false
    const dep = (m: THREE.ShaderMaterial) => { const u = m.uniforms; u.tDepth.value = this.scene.depthTexture; u.uInvProj.value.copy(camera.projectionMatrixInverse); u.uNear.value = camera.near; u.uFar.value = camera.far }
    const U = this.mOut.uniforms
    U.useAo.value = 0
    if (cfg.ao) {
      dep(this.mAo); this.mAo.uniforms.uProj.value.copy(camera.projectionMatrix); this.mAo.uniforms.px.value.set(1 / this.w, 1 / this.h); this.mAo.uniforms.radius.value = o.aoR ?? 0.16
      this.draw(this.mAo, this.ao)
      dep(this.mBlur); this.mBlur.uniforms.sharp.value = 2.2 / (o.aoR ?? 0.16)
      this.mBlur.uniforms.t.value = this.ao.texture; this.mBlur.uniforms.dir.value.set(2 / this.w, 0); this.draw(this.mBlur, this.aoB)
      this.mBlur.uniforms.t.value = this.aoB.texture; this.mBlur.uniforms.dir.value.set(0, 2 / this.h); this.draw(this.mBlur, this.ao)
      U.tAo.value = this.ao.texture; U.useAo.value = 1
    }
    U.bloom.value = 0
    if (cfg.bloom && o.bloom > 0) {
      let src = this.scene
      this.mips.forEach((m, i) => { const u = this.mDown.uniforms; u.t.value = src.texture; u.px.value.set(1 / src.width, 1 / src.height); u.first.value = i === 0 ? 1 : 0; this.draw(this.mDown, m); src = m })
      for (let i = this.mips.length - 1; i > 0; i--) { const u = this.mUp.uniforms, s = this.mips[i]; u.t.value = s.texture; u.px.value.set(1 / s.width, 1 / s.height); this.draw(this.mUp, this.mips[i - 1], false) }
      U.tBloom.value = this.mips[0].texture; U.bloom.value = o.bloom
    }
    const useDof = cfg.dof && o.dof > 0.004
    if (useDof) {
      dep(this.mDof); const u = this.mDof.uniforms
      u.t.value = this.scene.texture; u.px.value.set((this.h / 1080) / this.w, (this.h / 1080) / this.h); u.focus.value = o.focus; u.amount.value = o.dof
      this.draw(this.mDof, this.dofT); U.tDof.value = this.dofT.texture
    }
    U.t.value = this.scene.texture; U.dof.value = useDof ? o.dof : 0; U.vig.value = o.vignette; U.grain.value = o.grain; U.time.value = o.time; U.exposure.value = o.exposure; U.wb.value.set(...(o.wb ?? [1, 1, 1] as const)); U.res.value.set(this.w, this.h)
    if (still > 0) {
      const rt = () => new THREE.WebGLRenderTarget(this.w, this.h, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })
      this.one ??= rt(); this.acc ??= rt(); this.draw(this.mOut, this.one); this.mAcc.uniforms.t.value = this.one.texture; this.mAcc.blendAlpha = 1 / Math.min(still, o.avg ?? 40)
      this.draw(this.mAcc, this.acc, false); this.mCopy.uniforms.t.value = this.acc.texture; this.draw(this.mCopy, target); camera.clearViewOffset()
    } else {
      this.ldr ??= new THREE.WebGLRenderTarget(this.w, this.h, { type: THREE.UnsignedByteType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter })
      this.draw(this.mOut, this.ldr); this.mAa.uniforms.t.value = this.ldr.texture; this.mAa.uniforms.px.value.set(1 / this.w, 1 / this.h); this.draw(this.mAa, target)
    }
    gl.shadowMap.autoUpdate = shadowAuto
    gl.autoClear = ac
    return stats
  }

  private freeTargets() {
    this.scene?.depthTexture?.dispose(); this.scene?.dispose(); this.mips.forEach((m) => m.dispose()); this.mips = []
    this.ao?.dispose(); this.aoB?.dispose(); this.dofT?.dispose(); this.one?.dispose(); this.acc?.dispose(); this.ldr?.dispose(); this.one = this.acc = this.ldr = null
  }
  dispose() {
    this.freeTargets(); this.quad.geometry.dispose(); this.white.dispose()
    ;[this.mDown, this.mUp, this.mAo, this.mBlur, this.mDof, this.mOut, this.mAcc, this.mCopy, this.mAa].forEach((m) => m.dispose())
  }
}
