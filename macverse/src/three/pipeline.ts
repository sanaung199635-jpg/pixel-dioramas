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

export interface FxOpts { dof: number; /** 焦点前后保持清晰的范围（相对焦距） */ dead?: number; focus: number; bloom: number; vignette: number; grain: number; time: number; exposure: number }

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
      float hash(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(0.06711056,0.00583715)))); }
      void main(){
        vec2 c0=(floor(vUv/px)+0.5)*px; // 半分辨率采样要对齐到像素中心，否则法线会在个别行出错
        float d0=texture2D(tDepth,c0).x; if(d0>=0.99999){ gl_FragColor=vec4(1.0); return; }
        vec3 p=viewPos(c0);
        vec3 r=viewPos(c0+vec2(px.x,0.0)), l=viewPos(c0-vec2(px.x,0.0)), u=viewPos(c0+vec2(0.0,px.y)), d=viewPos(c0-vec2(0.0,px.y));
        vec3 dx=abs(r.z-p.z)<abs(p.z-l.z)?r-p:p-l; vec3 dy=abs(u.z-p.z)<abs(p.z-d.z)?u-p:p-d;
        vec3 n=normalize(cross(dx,dy));
        float ph=hash(gl_FragCoord.xy)*6.2831, occ=0.0;
        float rs=radius*uProj[1][1]*0.5/max(-p.z,0.1);
        rs=clamp(rs,0.003,0.12);
        for(int i=0;i<12;i++){
          float a=ph+float(i)*2.39996, q=(float(i)+0.5)/12.0; vec2 o=vec2(cos(a),sin(a))*rs*sqrt(q); o.x*=uProj[0][0]/uProj[1][1];
          vec3 v=viewPos(c0+o)-p; float dd=dot(v,v), vn=dot(v,n);
          float f=max(radius*radius-dd,0.0)/(radius*radius);
          occ+=f*f*max((vn-0.0035*(-p.z)*0.25)/(sqrt(dd)+1e-4),0.0);
        }
        gl_FragColor=vec4(vec3(pow(clamp(1.0-occ*2.1/12.0*1.6,0.0,1.0),1.35)),1.0);
      }`, { ...D(), uProj: { value: new THREE.Matrix4() }, px: { value: new THREE.Vector2() }, radius: { value: 0.16 } })
    this.mBlur = pass(DEPTH_FN + /* glsl */ `
      uniform sampler2D t; uniform vec2 dir;
      void main(){ float z=viewZ(vUv), s=0.0,w=0.0;
        for(int i=-3;i<=3;i++){ vec2 u=vUv+dir*float(i); float k=exp(-float(i*i)*0.16)*exp(-abs(viewZ(u)-z)*14.0); s+=texture2D(t,u).r*k; w+=k; }
        gl_FragColor=vec4(vec3(s/w),1.0); }`, { ...D(), t: { value: null }, dir: { value: new THREE.Vector2() } })
    this.mDof = pass(DEPTH_FN + /* glsl */ `
      uniform sampler2D t; uniform vec2 px; uniform float focus, amount, dead;
      float coc(float z){ return clamp(max(abs(1.0/focus-1.0/z)*focus-dead,0.0)*2.6*amount,0.0,1.0); }
      void main(){ float z=viewZ(vUv), c=coc(z)*15.0; vec4 col=texture2D(t,vUv); float tot=1.0;
        float a=0.0, r=0.7;
        for(int i=0;i<44;i++){ a+=2.39996; vec2 u=vUv+vec2(cos(a),sin(a))*px*r; float sz=viewZ(u), sc=coc(sz)*15.0;
          if(sz>z) sc=clamp(sc,0.0,c*2.0); float m=smoothstep(r-0.6,r+0.6,sc); col+=mix(col/tot,min(textureLod(t,u,0.0),vec4(14.0)),m); tot+=1.0; r+=0.62/r*1.4; }
        gl_FragColor=col/tot; }`, { ...D(), t: { value: null }, px: { value: new THREE.Vector2() }, focus: { value: 5 }, amount: { value: 0 }, dead: { value: 0 } })
    this.mOut = pass(/* glsl */ `
      uniform sampler2D t, tBloom, tAo, tDof; uniform float dof,bloom,vig,grain,time,exposure,useAo; uniform vec2 res;
      float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*0.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      vec3 neutral(vec3 c){ float s=0.8-0.04, d=0.15; float x=min(c.r,min(c.g,c.b)); float o=x<0.08?x-6.25*x*x:0.04; c-=o; float p=max(c.r,max(c.g,c.b)); if(p<s) return c; float dd=1.0-s; float np=1.0-dd*dd/(p+dd-s); c*=np/p; float g=1.0-1.0/(d*(p-np)+1.0); return mix(c,vec3(np),g); }
      void main(){
        vec4 c=texture2D(t,vUv); if(!(dot(c.rgb,c.rgb)<1e8)) c.rgb=vec3(0.0);
        if(dof>0.004) c=mix(c,texture2D(tDof,vUv),smoothstep(0.0,0.08,dof));
        if(useAo>0.5) c.rgb*=texture2D(tAo,vUv).r;
        c.rgb+=texture2D(tBloom,vUv).rgb*bloom;
        vec2 q=(vUv-0.5)*vec2(min(res.x/res.y,1.9)/1.6,1.0); float v=1.0-vig*smoothstep(0.22,0.95,length(q)*1.25);
        c.rgb*=v*exposure;
        c.rgb=neutral(max(c.rgb,0.0));
        c.rgb=mix(c.rgb*12.92,1.055*pow(max(c.rgb,vec3(1e-5)),vec3(1.0/2.4))-0.055,step(0.0031308,c.rgb));
        float n=h(gl_FragCoord.xy+fract(time)*719.0)-0.5;
        c.rgb+=n*(grain*(0.25+0.75*(1.0-c.rgb))+1.0/255.0)*c.a;
        gl_FragColor=vec4(max(c.rgb,0.0),c.a);
      }`, {
      t: { value: null }, tBloom: { value: this.white }, tAo: { value: this.white }, tDof: { value: null }, dof: { value: 0 }, bloom: { value: 0 }, vig: { value: 0 }, grain: { value: 0 }, time: { value: 0 }, exposure: { value: 1 }, useAo: { value: 0 }, res: { value: new THREE.Vector2() },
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
    this.quad.material = this.mOut; jobs.push(gl.compileAsync(this.qs, this.cam))
    gl.setRenderTarget(prev)
    await Promise.race([Promise.all(jobs), new Promise((r) => setTimeout(r, 8000))])
  }

  /** 切换场景前先在后台编译新物体的材质，避免切换瞬间卡住 */
  async prepare(group: THREE.Object3D, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const { gl } = this, prev = gl.getRenderTarget()
    gl.toneMapping = THREE.NoToneMapping
    gl.setRenderTarget(this.scene)
    const job = gl.compileAsync(group, camera, scene)
    gl.setRenderTarget(prev)
    await job
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, o: FxOpts, target: THREE.WebGLRenderTarget | null = null) {
    const { gl, cfg } = this
    const ac = gl.autoClear, info = gl.info
    gl.toneMapping = THREE.NoToneMapping
    info.autoReset = false
    info.reset()
    gl.setRenderTarget(this.scene)
    gl.autoClear = true
    gl.setClearColor(0x000000, 1)
    gl.render(scene, camera)
    const stats = { calls: info.render.calls, tris: info.render.triangles }
    const shadowAuto = gl.shadowMap.autoUpdate
    gl.shadowMap.autoUpdate = false
    const dep = (m: THREE.ShaderMaterial) => { const u = m.uniforms; u.tDepth.value = this.scene.depthTexture; u.uInvProj.value.copy(camera.projectionMatrixInverse); u.uNear.value = camera.near; u.uFar.value = camera.far }
    const U = this.mOut.uniforms
    U.useAo.value = 0
    if (cfg.ao) {
      dep(this.mAo); this.mAo.uniforms.uProj.value.copy(camera.projectionMatrix); this.mAo.uniforms.px.value.set(1 / this.w, 1 / this.h)
      this.draw(this.mAo, this.ao)
      dep(this.mBlur)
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
      u.t.value = this.scene.texture; u.px.value.set((this.h / 1080) / this.w, (this.h / 1080) / this.h); u.focus.value = o.focus; u.amount.value = o.dof; u.dead.value = o.dead ?? 0
      this.draw(this.mDof, this.dofT); U.tDof.value = this.dofT.texture
    }
    U.t.value = this.scene.texture; U.dof.value = useDof ? o.dof : 0; U.vig.value = o.vignette; U.grain.value = o.grain; U.time.value = o.time; U.exposure.value = o.exposure; U.res.value.set(this.w, this.h)
    this.draw(this.mOut, target)
    gl.shadowMap.autoUpdate = shadowAuto
    gl.autoClear = ac
    return stats
  }

  private freeTargets() {
    this.scene?.depthTexture?.dispose(); this.scene?.dispose(); this.mips.forEach((m) => m.dispose()); this.mips = []
    this.ao?.dispose(); this.aoB?.dispose(); this.dofT?.dispose()
  }
  dispose() {
    this.freeTargets(); this.quad.geometry.dispose(); this.white.dispose()
    ;[this.mDown, this.mUp, this.mAo, this.mBlur, this.mDof, this.mOut].forEach((m) => m.dispose())
  }
}
