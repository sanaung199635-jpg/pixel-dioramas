// 封面用的路径追踪器：同一套摄影棚灯光（左上柔光箱 + 右后轮廓光 + 环境穹顶），薄透镜景深，胶片调色。
import * as THREE from 'three'
import { BVHShaderGLSL, FloatVertexAttributeTexture, MeshBVH, MeshBVHUniformStruct, SAH } from 'three-mesh-bvh'

export interface Light { p: number[]; to?: number[]; w: number; h: number; c: string; i: number }
export interface Shot { eye: THREE.Vector3; to: THREE.Vector3; fov: number; /** 主体在画面中的位置（0–1，左下为原点） */ u: number; v: number; ap: number; focus: number }
export interface Look { key: Light; rim: Light; sky: [string, string, string]; skyI: number; exposure: number; bloom: number; grain: number; vig: number; sat: number }

const FRAG = /* glsl */ `
precision highp float; precision highp int; precision highp isampler2D; precision highp usampler2D;
layout(location=0) out vec4 o0;
${BVHShaderGLSL.common_functions}
${BVHShaderGLSL.bvh_struct_definitions}
${BVHShaderGLSL.bvh_ray_functions}
#define PI 3.14159265
uniform BVH bvh; uniform sampler2D tAlb,tEmi,tNor; uniform mat4 cam; uniform vec2 res, tanF, shift; uniform float ap, focus; uniform uint frame;
uniform vec3 Lp[2],Lu[2],Lv[2],Lc[2]; uniform vec3 skyT,skyH,skyB;
uint st; float rnd(){ st=st*747796405u+2891336453u; uint w=((st>>((st>>28u)+4u))^st)*277803737u; w=(w>>22u)^w; return float(w)/4294967296.; }
mat3 frameOf(vec3 n){ float s=n.z>=0.?1.:-1., a=-1./(s+n.z), b=n.x*n.y*a; return mat3(vec3(1.+s*n.x*n.x*a,s*b,-s*n.x),vec3(b,s+n.y*n.y*a,-n.y),n); }
vec3 sky(vec3 d){ return d.y>0.?mix(skyH,skyT,pow(d.y,.6)):mix(skyH,skyB,min(1.,-d.y*3.)); }
float hash(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z); }
float relief(vec3 p){ return noise(p*26.)*.5+noise(p*61.)*.32+noise(p*7.)*.6; }
// 光源矩形求交
float hitL(int k, vec3 o, vec3 d){ vec3 n=cross(Lu[k],Lv[k]); float dn=dot(d,n); if(dn>=0.) return -1.; float t=dot(Lp[k]-o,n)/dn; if(t<=0.) return -1.; vec3 q=o+d*t-Lp[k]; float a=dot(q,Lu[k])/dot(Lu[k],Lu[k]), b=dot(q,Lv[k])/dot(Lv[k],Lv[k]); return abs(a)<1.&&abs(b)<1.?t:-1.; }
float areaL(int k){ return 4.*length(cross(Lu[k],Lv[k])); }
vec3 bsdf(vec3 n,vec3 v,vec3 l,vec3 alb,float a,bool mt,out float pdf){
  float nl=dot(n,l), nv=max(dot(n,v),1e-3); pdf=0.; if(nl<=0.) return vec3(0.); vec3 h=normalize(v+l); float nh=max(dot(n,h),0.), vh=max(dot(v,h),1e-4), a2=a*a, dd=nh*nh*(a2-1.)+1., D=a2/(PI*dd*dd);
  float gv=2.*nv/(nv+sqrt(a2+(1.-a2)*nv*nv)), gl=2.*nl/(nl+sqrt(a2+(1.-a2)*nl*nl)); vec3 F0=mt?alb:vec3(.04), F=F0+(1.-F0)*pow(1.-vh,5.), sp=D*gv*gl*F/(4.*nv*nl);
  float pS=mt?1.:mix(.14,.6,pow(1.-nv,5.)); pdf=pS*D*nh/(4.*vh)+(1.-pS)*nl/PI; return (mt?vec3(0.):alb*(1.-F)/PI)+sp; }
void main(){
  uvec2 px=uvec2(gl_FragCoord.xy); st=px.x*1973u+px.y*9277u+frame*26699u|1u; st^=st<<13u; rnd(); rnd();
  float r1=rnd(), r2=rnd(); vec2 j=vec2(r1<.5?sqrt(2.*r1)-1.:1.-sqrt(2.-2.*r1), r2<.5?sqrt(2.*r2)-1.:1.-sqrt(2.-2.*r2))*.75;
  vec2 uv=((gl_FragCoord.xy+j)/res-shift)*2.*tanF; vec3 fp=vec3(uv*focus,-focus); float la=rnd()*2.*PI, lr=sqrt(rnd())*ap; vec3 lo=vec3(cos(la)*lr,sin(la)*lr,0.);
  vec3 o=(cam*vec4(lo,1.)).xyz, d=normalize(mat3(cam)*(fp-lo)), thr=vec3(1.), acc=vec3(0.); float pPrev=0.; bool prim=true;
  for(int b=0;b<7;b++){
    uvec4 fi=uvec4(0u); vec3 fn=vec3(0.), bc=vec3(0.); float sd=1., t=1e9; bool hit=bvhIntersectFirstHit(bvh,o,d,fi,fn,bc,sd,t);
    if(!prim) for(int k=0;k<2;k++){ float tl=hitL(k,o,d); if(tl>0.&&(!hit||tl<t)){ vec3 ln=normalize(cross(Lu[k],Lv[k])); float pl=.5*tl*tl/(areaL(k)*max(-dot(d,ln),1e-4)), w=pPrev*pPrev/(pPrev*pPrev+pl*pl); acc+=min(thr*Lc[k]*w,vec3(9.)); } }
    if(!hit){ acc+=thr*sky(d); break; }
    vec4 A=textureSampleBarycoord(tAlb,bc,fi.xyz), E=textureSampleBarycoord(tEmi,bc,fi.xyz); vec3 n=normalize(textureSampleBarycoord(tNor,bc,fi.xyz).xyz); if(dot(fn,d)>0.) fn=-fn; if(dot(n,fn)<0.) n=-n;
    vec3 p=o+d*t; if(dot(E.rgb,vec3(1.))>0.) { acc+=prim?thr*E.rgb:min(thr*E.rgb,vec3(5.)); if(max(E.r,max(E.g,E.b))>.9) break; }
    if(E.w>0.&&b<2){ float e=.012, r0=relief(p); vec3 g=vec3(relief(p+vec3(e,0,0))-r0,relief(p+vec3(0,e,0))-r0,relief(p+vec3(0,0,e))-r0)/e; n=normalize(n-(g-n*dot(g,n))*.0062*E.w); }
    vec3 v=-d; if(dot(n,v)<.02) n=normalize(n+v*(.03-dot(n,v))); bool mt=A.w>1.5; float rg=mt?A.w-2.:A.w, a=max(rg*rg,.004); vec3 alb=A.rgb; o=p+fn*.0025; prim=false;
    { int k=rnd()<.5?0:1; vec3 q=Lp[k]+Lu[k]*(rnd()*2.-1.)+Lv[k]*(rnd()*2.-1.), l=q-o; float dl=length(l); l/=dl; vec3 ln=normalize(cross(Lu[k],Lv[k])); float cl=-dot(l,ln);
      if(cl>0.&&dot(n,l)>0.&&dot(fn,l)>0.){ float pdf; vec3 f=bsdf(n,v,l,alb,a,mt,pdf); uvec4 f2=uvec4(0u); vec3 n2=vec3(0.), c2=vec3(0.); float s2=1., t2=0.; if(!(bvhIntersectFirstHit(bvh,o,l,f2,n2,c2,s2,t2)&&t2<dl-.01)){ float pl=.5*dl*dl/(areaL(k)*cl), w=pl*pl/(pl*pl+pdf*pdf); vec3 c=thr*f*dot(n,l)*Lc[k]*w/pl; acc+=b==0?c:min(c,vec3(9.)); } } }
    float nv=max(dot(n,v),1e-3), pS=mt?1.:mix(.14,.6,pow(1.-nv,5.)); vec3 l; mat3 T=frameOf(n); float u1=rnd(), u2=rnd()*2.*PI;
    if(rnd()<pS){ float ct=sqrt((1.-u1)/(1.+(a*a-1.)*u1)), sn=sqrt(max(0.,1.-ct*ct)); vec3 h=T*vec3(sn*cos(u2),sn*sin(u2),ct); l=reflect(d,h); } else { float s=sqrt(u1); l=T*vec3(s*cos(u2),s*sin(u2),sqrt(1.-u1)); }
    if(dot(l,fn)<=0.) break; float pdf; vec3 f=bsdf(n,v,l,alb,a,mt,pdf); if(pdf<1e-6) break; thr*=f*max(dot(n,l),0.)/pdf; pPrev=pdf; d=normalize(l);
    if(b>2){ float q=clamp(max(thr.r,max(thr.g,thr.b)),.05,.97); if(rnd()>q) break; thr/=q; }
  }
  if(any(isnan(acc))||any(isinf(acc))) acc=vec3(0.); o0=vec4(acc,1.);
}`
const POST = /* glsl */ `
precision highp float; layout(location=0) out vec4 o0; uniform sampler2D t, tB; uniform vec2 res; uniform float ex, bloom, grain, vig, sat; uniform vec3 tint;
vec3 agx(vec3 c){ c=mat3(.856627,.137319,.11189824,.0951212,.761242,.0767994,.0482516,.10143900,.811302)*c; c=clamp((log2(max(c,1e-10))+12.47393)/(4.026069+12.47393),0.,1.); vec3 x2=c*c,x4=x2*x2; c=15.5*x4*x2-40.14*x4*c+31.96*x4-6.868*x2*c+.4298*x2+.1191*c-.00232; c=pow(max(vec3(0.),c),vec3(1.38)); float l=dot(c,vec3(.2126,.7152,.0722)); c=l+(c-l)*sat; c=mat3(1.1271006,-.1413297,-.14132977,-.1106066,1.157823,-.1106066,-.0164939,-.0164939,1.2519364)*c; return pow(clamp(c,0.,1.),vec3(2.2)); }
vec3 oetf(vec3 c){ return mix(c*12.92,1.055*pow(max(c,vec3(0.)),vec3(.41666))-.055,step(.0031308,c)); }
float h2(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
void main(){ vec2 uv=gl_FragCoord.xy/res; vec4 q=texelFetch(t,ivec2(gl_FragCoord.xy),0); vec3 c=q.rgb/q.a, b=vec3(0.); float W=0.; for(int k=2;k<8;k++){ float s=exp2(float(k))/res.y, w=1./float(k); for(int i=0;i<8;i++){ float a=float(i)*.7854+float(k); b+=textureLod(tB,uv+vec2(cos(a)*res.y/res.x,sin(a))*s*.8,float(k)).rgb*w; W+=w; } } b/=W;
  c=mix(c,b,bloom)*ex; vec2 e=(uv-.5)*vec2(1.,.9); c*=1.-vig*smoothstep(.1,.75,length(e)); c=oetf(agx(c)); float l=dot(c,vec3(.3,.6,.1)); c+=mix(vec3(-.004,.0,.010),vec3(.008,.002,-.008),l); c+=(h2(gl_FragCoord.xy)+h2(gl_FragCoord.xy+91.7)-1.)*grain*(1.-l*.45); o0=vec4(clamp(c,0.,1.),1.); }`

export class Tracer {
  gl = new THREE.WebGLRenderer({ canvas: document.getElementById('c') as HTMLCanvasElement, powerPreference: 'high-performance', preserveDrawingBuffer: true })
  cam = new THREE.Camera(); quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))); sc = new THREE.Scene().add(this.quad)
  mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, vertexShader: 'void main(){ gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: FRAG, uniforms: { bvh: { value: new MeshBVHUniformStruct() }, tAlb: { value: null }, tEmi: { value: null }, tNor: { value: null }, cam: { value: new THREE.Matrix4() }, res: { value: new THREE.Vector2() }, tanF: { value: new THREE.Vector2() }, shift: { value: new THREE.Vector2() }, ap: { value: 0 }, focus: { value: 1 }, frame: { value: 0 }, Lp: { value: [0, 1].map(() => new THREE.Vector3()) }, Lu: { value: [0, 1].map(() => new THREE.Vector3()) }, Lv: { value: [0, 1].map(() => new THREE.Vector3()) }, Lc: { value: [0, 1].map(() => new THREE.Vector3()) }, skyT: { value: new THREE.Vector3() }, skyH: { value: new THREE.Vector3() }, skyB: { value: new THREE.Vector3() } } })
  post = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, vertexShader: 'void main(){ gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: POST, uniforms: { t: { value: null }, tB: { value: null }, res: { value: new THREE.Vector2() }, ex: { value: 1 }, bloom: { value: 0 }, grain: { value: 0 }, vig: { value: 0 }, sat: { value: 1 }, tint: { value: new THREE.Vector3(1, 1, 1) } } })
  constructor() { this.quad.frustumCulled = false; this.gl.autoClear = false; this.gl.outputColorSpace = THREE.LinearSRGBColorSpace; for (const e of ['EXT_color_buffer_float', 'EXT_float_blend', 'OES_texture_float_linear']) if (!this.gl.extensions.has(e)) throw new Error('缺少 ' + e) }
  load(g: THREE.BufferGeometry) {
    const bvh = new MeshBVH(g, { strategy: SAH, maxLeafSize: 4 } as any), U = this.mat.uniforms; U.bvh.value.updateFrom(bvh); for (const [k, a] of [['tAlb', 'alb'], ['tEmi', 'emi'], ['tNor', 'normal']]) { U[k].value?.dispose(); const t = new FloatVertexAttributeTexture(); t.updateFrom(g.attributes[a] as THREE.BufferAttribute); U[k].value = t }
  }
  look(l: Look) {
    const U = this.mat.uniforms; [l.key, l.rim].forEach((x, i) => { const p = new THREE.Vector3(...x.p), n = new THREE.Vector3(...(x.to ?? [0, 2, 0])).sub(p).normalize(), u = new THREE.Vector3(0, 1, 0).cross(n).normalize(), v = n.clone().cross(u); U.Lp.value[i].copy(p); U.Lu.value[i].copy(u).multiplyScalar(x.w / 2); U.Lv.value[i].copy(v).multiplyScalar(x.h / 2); const c = new THREE.Color(x.c).multiplyScalar(x.i); U.Lc.value[i].set(c.r, c.g, c.b) })
    ;(['skyT', 'skyH', 'skyB'] as const).forEach((k, i) => { const c = new THREE.Color(l.sky[i]).multiplyScalar(l.skyI); U[k].value.set(c.r, c.g, c.b) }); const P = this.post.uniforms; P.ex.value = l.exposure; P.bloom.value = l.bloom; P.grain.value = l.grain; P.vig.value = l.vig; P.sat.value = l.sat
  }
  async render(s: Shot, w: number, h: number, spp: number, rest: number) {
    const gl = this.gl, g2 = gl.getContext() as WebGL2RenderingContext, U = this.mat.uniforms, m = new THREE.Matrix4().lookAt(s.eye, s.to, new THREE.Vector3(0, 1, 0)).setPosition(s.eye), th = Math.tan((s.fov * Math.PI) / 360)
    gl.setPixelRatio(1); gl.setSize(w, h); U.cam.value.copy(m); U.res.value.set(w, h); U.tanF.value.set((th * w) / h, th); U.shift.value.set(s.u, s.v); U.ap.value = s.ap; U.focus.value = s.focus
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); gl.setRenderTarget(rt); gl.setClearColor(0, 0); gl.clear(); this.quad.material = this.mat
    const N = Math.max(1, Math.round((w * h) / 520000)); rt.scissorTest = true // 分条渲染：每次只占显卡几毫秒，不影响正在运行的游戏
    for (let i = 0; i < spp; i++) { U.frame.value = i + 1; for (let k = 0; k < N; k++) { const t0 = performance.now(), y0 = Math.floor((h * k) / N), y1 = Math.floor((h * (k + 1)) / N); rt.scissor.set(0, y0, w, y1 - y0); gl.setRenderTarget(rt); gl.render(this.sc, this.cam); const f = g2.fenceSync(g2.SYNC_GPU_COMMANDS_COMPLETE, 0)!; g2.flush(); while (g2.clientWaitSync(f, 0, 0) === g2.TIMEOUT_EXPIRED) await new Promise((r) => setTimeout(r, 0)); g2.deleteSync(f); if (rest) await new Promise((r) => setTimeout(r, (performance.now() - t0) * rest)) } }
    rt.scissorTest = false; const half = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }), cp = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, vertexShader: 'void main(){ gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'precision highp float; layout(location=0) out vec4 o; uniform sampler2D t; void main(){ vec4 q=texelFetch(t,ivec2(gl_FragCoord.xy),0); o=vec4(min(q.rgb/q.a,vec3(30.)),1.); }', uniforms: { t: { value: rt.texture } } })
    this.quad.material = cp; gl.setRenderTarget(half); gl.render(this.sc, this.cam); this.post.uniforms.t.value = rt.texture; this.post.uniforms.tB.value = half.texture; this.post.uniforms.res.value.set(w, h); this.quad.material = this.post; gl.setRenderTarget(null); gl.render(this.sc, this.cam)
    const b = await new Promise<Blob | null>((ok) => gl.domElement.toBlob(ok, 'image/webp', 0.88)); rt.dispose(); half.dispose(); cp.dispose(); return new Uint8Array(await b!.arrayBuffer())
  }
}
