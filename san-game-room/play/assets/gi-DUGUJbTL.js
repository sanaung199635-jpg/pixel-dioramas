import{$ as e,C as t,F as n,N as r,V as i,Z as a,_,gt as s,zt as c}from"./three-DDovTUg7.js";var l={n:[32,14,25],lo:[-31,1,-23],hi:[31,27,25]},[u,d,f]=l.n,p=u*d*f,m=[`A`,`W`,`R`,`T`],h=new Float32Array(p*3*4),g=new Float32Array(p*3*4),o=new r(h,u,d,f*3);o.format=s,o.type=i,o.minFilter=o.magFilter=a,o.generateMipmaps=!1,o.needsUpdate=!0;var v={giK:{value:0},giVol:{value:o},giW:{value:[0,1,2,3].map(()=>new c)},giEye:{value:new c(0,9,-4)}},y=e=>{Object.assign(e.uniforms,v)},b=e=>e.toFixed(4),x=e=>`vec3(${e.map(b).join(`,`)})`,S=`
uniform float giK; uniform highp sampler3D giVol; uniform vec3 giEye; varying vec4 vGi; varying vec3 vGiP;
float giEv(vec4 s, vec3 n) { float l = length(s.xyz); if (s.w < 1e-6) return 0.0; float k = min(l / s.w, 0.98), q = 0.5 + 0.5 * dot(s.xyz / max(l, 1e-7), n), p = 1.0 + 2.0 * k, a = (1.0 - k) / (1.0 + k); return s.w * (a + (1.0 - a) * (p + 1.0) * pow(max(q, 0.0), p)); }
vec4 giS0, giS1, giS2;
void giFetch(vec3 p) { vec3 u = clamp((p - ${x(l.lo)}) / ${x(l.hi.map((e,t)=>e-l.lo[t]))}, 0.0, 1.0); vec2 xy = (u.xy * vec2(${b(u-1)},${b(d-1)}) + 0.5) / vec2(${b(u)},${b(d)}); float z = u.z * ${b(f-1)} + 0.5;
  giS0 = textureLod(giVol, vec3(xy, z / ${b(f*3)}), 0.0); giS1 = textureLod(giVol, vec3(xy, (z + ${b(f)}) / ${b(f*3)}), 0.0); giS2 = textureLod(giVol, vec3(xy, (z + ${b(f*2)}) / ${b(f*3)}), 0.0); }
vec3 giE(vec3 n) { return vec3(giEv(giS0, n), giEv(giS1, n), giEv(giS2, n)); }
float giL(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
#ifdef GI_PLANAR
uniform sampler2D tRf; uniform float kRf, bRf; varying vec4 vRf;
#endif
vec3 giNg;
vec3 giRef(vec3 dirV, vec3 nV, float rough, float loc) {
  vec3 n = transformNormalByInverseViewMatrix(nV, viewMatrix), r = transformDirectionByInverseViewMatrix(normalize(mix(reflect(-dirV, nV), nV, pow4(rough))), viewMatrix);
  vec3 ir = 1.0 / (r + sign(r + 1e-9) * 1e-5), a = (vec3(32.0, 28.0, 26.0) - vGiP) * ir, b = (vec3(-32.0, 0.0, -24.0) - vGiP) * ir, m = max(a, b); float t = max(min(min(m.x, m.y), m.z), 0.0);
  vec3 c = textureLod(envMap, envMapRotation * normalize(vGiP + r * t - giEye), roughnessToMip(rough)).rgb;
  float k = loc / (PI * giL(textureLod(envMap, envMapRotation * n, ENVMAP_MAX_LOD).rgb) + 1e-4);
  c *= envMapIntensity * mix(0.25 + 0.75 * min(k * 1.5, 1.0), min(k, 1.5), smoothstep(0.2, 0.65, rough));
#ifdef GI_PLANAR
  // 平面镜：越粗糙取越模糊的一级，并沿竖直方向拉长（粗糙地面上的倒影都是竖向拖尾）
  if (kRf > 0.0) { vec2 u = vRf.xy / vRf.w + (nV.xy - giNg.xy) * vec2(0.05, 0.09); float l = bRf + rough * 5.0, w = 0.0015 + rough * 0.011; vec3 q = vec3(0.0);
    for (int i = -3; i <= 3; i++) { float t = float(i), g = exp(-t * t * 0.22); q += (textureLod(tRf, u + vec2(w * 0.55, w * t * 1.1), l).rgb + textureLod(tRf, u + vec2(-w * 0.55, w * (t + 0.5) * 1.1), l).rgb) * g; }
    c = mix(c, min(q / 7.42, vec3(9.0)), kRf); }
#endif
  return c; }`;{let t=_.physical,n=(e,t,n)=>{if(!e.includes(t))throw Error(`引擎着色器结构已变化：`+t);return e.replace(t,n)};t.vertexShader.includes(`vGiP`)||(t.vertexShader=n(n(t.vertexShader,`#include <common>`,`#include <common>
attribute vec4 gi0, gi1, gi2, gi3; uniform vec3 giW[4]; varying vec4 vGi; varying vec3 vGiP;
vec3 giDec(vec4 c) { return c.rgb * exp2(c.a * 255.0 - 128.0); }
#ifdef GI_PLANAR
uniform mat4 mRf; varying vec4 vRf;
#endif`),`#include <project_vertex>`,`#include <project_vertex>
{ vec4 giP = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  giP = instanceMatrix * giP;
#endif
  vGiP = (modelMatrix * giP).xyz; }
#ifdef GI_PLANAR
vRf = mRf * vec4(vGiP, 1.0);
#endif
vGi = gi0.w < 0.9985 ? vec4(giDec(gi0) * giW[0] + giDec(gi1) * giW[1] + giDec(gi2) * giW[2] + giDec(gi3) * giW[3], 1.0) : vec4(0.0);`),t.fragmentShader=n(n(t.fragmentShader,`#include <lights_physical_pars_fragment>`,`#include <lights_physical_pars_fragment>
// 电视的漫射光已经在烘焙里（含遮挡），实时面光源只负责高光
#ifdef RE_Direct_RectArea
void giRect(const in RectAreaLight l, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 cn, const in PhysicalMaterial m, inout ReflectedLight o) {
  #ifdef GI_NO_RECT
    if (giK > 0.5) return;
  #endif
  vec3 d = o.directDiffuse; RE_Direct_RectArea_Physical(l, p, n, v, cn, m, o); if (giK > 0.5) o.directDiffuse = d; }
#undef RE_Direct_RectArea
#define RE_Direct_RectArea giRect
#endif`),`#include <lights_fragment_maps>`,`
#if defined( RE_IndirectDiffuse ) && defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
if (giK > 0.5) {
  vec3 giN = transformNormalByInverseViewMatrix(geometryNormal, viewMatrix), giG = transformNormalByInverseViewMatrix(nonPerturbedNormal, viewMatrix);
  giFetch(vGiP + giG * 0.7); vec3 giI;
  if (vGi.w > 0.5) { giI = vGi.rgb;
    #if defined( USE_NORMALMAP_TANGENTSPACE ) || defined( USE_NORMALMAP_OBJECTSPACE ) || defined( USE_BUMPMAP )
      giI *= clamp(giL(giE(giN)) / (giL(giE(giG)) + 1e-4), 0.35, 1.9);
    #endif
  } else { giI = giE(giN); giI = mix(vec3(giL(giI)), giI, 0.58); } // 主机、手柄等产品：压低木墙反弹的染色，像相机对着产品校过白平衡，白色外壳才是白的
  #ifdef GI_THIN
    giI += giE(-giN) * GI_THIN;
  #endif
  irradiance += giI; float giLoc = giL(giI); giNg = nonPerturbedNormal;
  radiance += giRef(geometryViewDir, geometryNormal, material.roughness, giLoc);
  #ifdef USE_CLEARCOAT
    clearcoatRadiance += giRef(geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness, giLoc);
  #endif
} else {
#include <lights_fragment_maps>
}
#else
#include <lights_fragment_maps>
#endif`),t.fragmentShader=n(n(t.fragmentShader,`uniform vec3 diffuse;`,`uniform float giK;
uniform vec3 diffuse;`),`void main() {`,S.replace(`uniform float giK; `,``)+`
void main() {`)),e.prototype.onBeforeCompile=function(e){y(e)}}function C(e){let t=[],n=e=>{if(e.userData.noBake)return;let r=e.material;e.isMesh&&!Array.isArray(r)&&r.isMeshStandardMaterial&&!r.transparent&&(!e.isInstancedMesh||e.userData.shell)&&t.push(e),e.children.forEach(n)};return n(e),t}var w=e=>{e.updateWorldMatrix(!0,!1);let t=e.geometry.attributes.position,n=new c,r=t.count;for(let i=0;i<t.count;i+=Math.max(1,Math.floor(t.count/40)))n.fromBufferAttribute(t,i).applyMatrix4(e.matrixWorld),r=Math.imul(r,31)+Math.round(n.x*50)*7+Math.round(n.y*50)*13+Math.round(n.z*50)*17|0;return r},T=new Map;function E(e){let t=T.get(e);return t||(t=D(e).catch(e=>(console.warn(`间接光数据载入失败，改用普通环境光：`,e),null)),T.set(e,t)),t}async function D(e){let t=await fetch(`./gi/`+e+`.gi`);if(!t.ok)throw Error(e+` `+t.status);let r=await new Response(t.body.pipeThrough(new DecompressionStream(`gzip`))).arrayBuffer(),i=new DataView(r).getUint32(0,!0),a=JSON.parse(new TextDecoder().decode(new Uint8Array(r,4,i))),_=4+i,s=new Uint16Array(r,_,p*12*4),c={};return _+=s.byteLength,m.forEach((e,t)=>{let r=new Float32Array(p*12),i=t*p*12;for(let e=0;e<r.length;e++)r[e]=n.fromHalfFloat(s[i+e]);c[e]=r}),{env:e,meshes:a.meshes,vol:c,rgbe:new Uint8Array(r,_),total:a.total}}function O(e,n){if(!n)return{ok:0,bad:-1};let r=C(e.group),i=0,a=0,_=0;return r.length===n.meshes.length?(r.forEach((e,r)=>{let{n:s,h:c}=n.meshes[r],l=i;i+=s,s!==e.geometry.attributes.position.count||c!==w(e)?_++:(m.forEach((r,i)=>e.geometry.setAttribute(`gi`+i,new t(n.rgbe.subarray((i*n.total+l)*4,(i*n.total+l+s)*4),4,!0))),a++)}),_&&console.warn(`有 ${_} 个物体的间接光数据已过期，需要重新运行 npm run bake`),{ok:a,bad:_}):(console.warn(`间接光数据与房间不一致（${n.meshes.length} / ${r.length}），需要重新运行 npm run bake`),{ok:0,bad:r.length})}var k=null,A=``,j=[-1,-1,-1];function M(e,t){if(!e){v.giK.value=0;return}v.giK.value=1,m.forEach((e,n)=>v.giW.value[n].set(t[e].r,t[e].g,t[e].b));let n=[t.A,t.W,t.R].map(e=>`${e.r.toFixed(3)},${e.g.toFixed(3)},${e.b.toFixed(3)}`).join(`|`),r=[t.T.r,t.T.g,t.T.b],i=e!==k||n!==A;if(!i&&r.every((e,t)=>Math.abs(e-j[t])<.004+e*.012))return;let a=p*4;if(i)for(let n=0;n<3;n++){let r=t.A.toArray()[n],i=t.W.toArray()[n],_=t.R.toArray()[n],{A:s,W:c,R:l}=e.vol;for(let e=n*a,t=e+a;e<t;e++)g[e]=s[e]*r+c[e]*i+l[e]*_}for(let t=0;t<3;t++){let n=r[t],{T:i}=e.vol;for(let e=t*a,r=e+a;e<r;e++)h[e]=g[e]+i[e]*n}k=e,A=n,j=r,o.needsUpdate=!0}export{y as a,w as c,O as i,C as l,l as n,E as o,m as r,M as s,v as t};