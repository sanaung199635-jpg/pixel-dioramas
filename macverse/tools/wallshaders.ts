// 壁纸与封面的着色器源文件。由 bake-walls.mjs 烘焙成图片，不会进入运行时代码。
const HEAD = `#version 300 es
precision highp float; out vec4 o; uniform vec2 R;
float h1(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.); return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p,int n){ float a=.5,s=0.; for(int i=0;i<n;i++){ s+=a*n2(p); p=mat2(1.6,1.2,-1.2,1.6)*p+7.3; a*=.5; } return s; }
vec3 lin(vec3 c){ return pow(c,vec3(2.2)); }
vec3 film(vec3 c){ c=max(c,0.); return c*(2.51*c+.03)/(c*(2.43*c+.59)+.14); }
void done(vec3 c,vec2 u){ c=pow(film(c),vec3(1./2.2)); vec2 q=u-.5; c*=1.-.32*dot(q,q)*1.6; c+=(h1(gl_FragCoord.xy)-.5)*.012; o=vec4(c,1); }
`
/** 绸缎褶皱：高度场求法线，配合柔和的侧逆光与掠射高光 */
const satin = (a: string, b: string, c: string, d: string, rot: number, seed: number, gain = 1) => HEAD + `
float H(vec2 p){ p=mat2(cos(${rot}),sin(${rot}),-sin(${rot}),cos(${rot}))*p; vec2 w=vec2(n2(p*.62+${seed}.),n2(p*.62+${seed}.+9.)); p+=(w-.5)*vec2(1.1,2.2); float y=p.y*1.35+n2(vec2(p.x*.45,p.y*.35)+${seed}.)*1.5; float k=0.; k+=pow(.5+.5*sin(y*3.1),1.6)*.62; k+=pow(.5+.5*sin(y*6.7+p.x*.9+1.7),2.2)*.16; k+=pow(.5+.5*sin(y*1.45-p.x*.5),1.3)*.75; return k; }
void main(){ vec2 u=gl_FragCoord.xy/R, p=(gl_FragCoord.xy-.5*R)/R.y*2.6; float e=.004; float h=H(p); vec3 n=normalize(vec3(h-H(p+vec2(e,0)),h-H(p+vec2(0,e)),e*1.35));
 vec3 L=normalize(vec3(-.55,.62,.52)), L2=normalize(vec3(.8,-.25,.35)), V=vec3(0,0,1); float df=max(dot(n,L),0.), b2=max(dot(n,L2),0.); float sp=pow(max(dot(reflect(-L,n),V),0.),9.), sp2=pow(max(dot(reflect(-L2,n),V),0.),14.);
 float occ=smoothstep(-.1,1.25,h); float g=clamp(u.x*.55+(1.-u.y)*.6+(fbm(p*.5+${seed}.,3)-.5)*.5,0.,1.);
 vec3 A=lin(vec3(${a})),B=lin(vec3(${b})),C=lin(vec3(${c})),D=lin(vec3(${d})); vec3 base=mix(mix(A,B,smoothstep(0.,.42,g)),C,smoothstep(.36,.95,g));
 vec3 c=base*(.06+.95*df*df+.22*b2)*mix(.18,1.,occ)+mix(base,D,.55)*sp*.55*occ+D*sp2*.12*occ; done(c*${gain.toFixed(2)},u); }`

export const SHADERS: Record<string, string> = {
  verse: satin('.07,.09,.17', '.36,.36,.52', '.93,.60,.47', '1.,.86,.74', 0.52, 3, 1.75),
  ember: satin('.10,.04,.05', '.52,.12,.12', '.95,.46,.24', '1.,.80,.58', -0.5, 14, 1.7),
  graphite: satin('.13,.14,.15', '.34,.35,.37', '.62,.63,.65', '.95,.96,1.', 0.38, 27, 1.5),
  // 沙丘：低角度落日，阴影面偏冷，近处有风纹
  dunes: HEAD + `
float D(vec2 p){ vec2 q=p+vec2(n2(p*.10)*5.,n2(p*.08+4.)*4.); float a=q.x*.34+q.y*.21; float r=abs(fract(a+.25*n2(p*.17+3.))-.5)*2.; float s=1.-r; s=s*s*(3.-2.*s); float big=n2(p*.045+1.7); return s*1.9*mix(.45,1.35,big)+big*2.6; }
float F(vec2 p,float d){ float h=D(p); return h; }
void main(){ vec2 u=gl_FragCoord.xy/R, s=(gl_FragCoord.xy-.5*R)/R.y; vec3 ro=vec3(2.,6.1,0.), rd=normalize(vec3(s.x,s.y-.16,1.35)); vec3 L=normalize(vec3(-.93,.30,.10));
 float t=.5; bool hit=false; for(int i=0;i<260;i++){ vec3 p=ro+rd*t; float d=p.y-F(p.xz,t); if(d<.0012*t){ hit=true; break; } t+=max(d*.36,.004*t); if(t>130.) break; }
 float up=max(rd.y,0.); vec3 sky=mix(lin(vec3(.96,.80,.68)),lin(vec3(.55,.62,.72)),smoothstep(0.,.34,up)); float sd=max(dot(rd,normalize(vec3(-.5,.1,1.))),0.); sky+=lin(vec3(1.,.82,.62))*pow(sd,18.)*.5; vec3 c=sky;
 if(hit){ for(int i=0;i<10;i++){ vec3 a=ro+rd*t; t+=(a.y-F(a.xz,t))*.45; } vec3 p=ro+rd*t; float e=.012*max(1.,t*.12); vec3 n=normalize(vec3(F(p.xz-vec2(e,0),t)-F(p.xz+vec2(e,0),t),2.*e,F(p.xz-vec2(0,e),t)-F(p.xz+vec2(0,e),t)));
  float rp=sin((p.x*2.2+p.z*5.4+n2(p.xz*.8)*5.)*3.2)*exp(-t*.075); float d0=max(dot(n,L),0.); n=normalize(n+vec3(.05,0,.08)*rp*smoothstep(.12,.42,d0));
  float bi=.03+.004*t, sh=1.,q=.12; for(int i=0;i<56;i++){ vec3 a=p+L*q+n*bi; float d=a.y-F(a.xz,t); sh=min(sh,14.*d/q); if(sh<.01) break; q+=max(d*.5,.06); if(q>14.) break; } sh=smoothstep(0.,1.,clamp(sh,0.,1.));
  float df=max(dot(n,L),0.); vec3 al=lin(vec3(.86,.64,.52)); al*=.93+.14*h1(floor(p.xz*160.)); c=al*(lin(vec3(1.,.80,.63))*df*sh*3.4+lin(vec3(.52,.52,.68))*(.26+.30*n.y)); c=mix(c,sky*.96,1.-exp(-t*t*.00033)); }
 done(c*.88,u); }`,
  // 群山：晨雾里的层叠山脊
  peaks: HEAD + `
float ridge(float x,float s,float f){ float a=.5,r=0.; vec2 p=vec2(x*f+s*13.7,s*5.1); for(int i=0;i<8;i++){ r+=a*(1.-abs(2.*n2(p)-1.)); p=p*2.03+3.1; a*=.47; } return r; }
void main(){ vec2 u=gl_FragCoord.xy/R; float x=u.x*R.x/R.y; vec3 top=lin(vec3(.33,.42,.58)),mid=lin(vec3(.80,.76,.78)),warm=lin(vec3(1.,.84,.70)); vec2 S=vec2(1.12,.60); float ds=length(vec2(x,u.y)-S);
 vec3 c=mix(mid,top,smoothstep(.5,1.02,u.y)); c=mix(c,warm,exp(-ds*ds*7.)*.75); c+=lin(vec3(1.,.9,.78))*exp(-ds*ds*420.)*1.6; c+=(fbm(vec2(x*1.4,u.y*5.),5)-.5)*.10*smoothstep(.5,.9,u.y);
 for(int i=0;i<7;i++){ float k=float(i)/6., b=mix(.545,.0,pow(k,.85)), amp=mix(.16,.34,k), hh=b+(ridge(x,float(i)+2.,mix(1.5,.95,k))-.52)*amp; float aa=1.6/R.y; float m=smoothstep(hh+aa,hh-aa,u.y); vec3 rock=mix(lin(vec3(.60,.64,.74)),lin(vec3(.055,.08,.12)),pow(k,.75)); float dep=clamp((hh-u.y)/mix(.10,.32,k),0.,1.); float mist=dep*mix(.95,.35,k)*(.72+.5*fbm(vec2(x*2.2+k*9.,u.y*7.),4)); vec3 fog=mix(mix(mid,warm,exp(-ds*ds*3.)*.7),lin(vec3(.40,.47,.58)),k*.75); float lit=smoothstep(.0,.03,hh-ridge(x+.012,float(i)+2.,mix(1.5,.95,k))*amp-b+.52*amp)*.10*(1.-k); c=mix(c,mix(rock+lit*warm,fog,clamp(mist,0.,1.)),m); }
 done(c*1.02,u); }`,
  // 泻湖：俯瞰的浅滩，沙岸、泡沫线与渐深的海水
  lagoon: HEAD + `
void main(){ vec2 u=gl_FragCoord.xy/R, p=(gl_FragCoord.xy-.5*R)/R.y; float w=fbm(p*1.3+2.,5); float d=dot(p,normalize(vec2(.72,-.52)))+.30+(w-.5)*.62; float bed=fbm(p*5.+11.,6);
 vec3 sand=lin(vec3(.93,.86,.76))*(.90+.2*fbm(p*vec2(18.,26.),5)); vec3 a=lin(vec3(.68,.88,.84)),b=lin(vec3(.17,.63,.68)),c2=lin(vec3(.03,.33,.47)),e=lin(vec3(.015,.13,.25)); float z=d+(bed-.5)*.10;
 vec3 c=mix(a,b,smoothstep(.02,.22,z)); c=mix(c,c2,smoothstep(.18,.62,z)); c=mix(c,e,smoothstep(.55,1.15,z)); c*=1.-.45*smoothstep(.56,.72,bed)*smoothstep(.05,.3,z)*(1.-smoothstep(.5,.9,z));
 vec2 q=p*13.+vec2(fbm(p*6.,4),fbm(p*6.+5.,4))*3.; float ca=0.; for(int i=0;i<3;i++){ q=mat2(.8,.6,-.6,.8)*q*1.25+2.7; ca+=pow(1.-abs(2.*n2(q)-1.),7.); } c+=ca*.055*(1.-smoothstep(.05,.55,z))*vec3(.9,1.,.95);
 float sw=pow(.5+.5*sin(d*46.-fbm(p*4.+3.,4)*9.),6.)*smoothstep(.08,.3,d)*(1.-smoothstep(.4,1.,d)); c+=sw*.035;
 c=mix(sand,c,smoothstep(-.012,.045,d)); c=mix(c,sand*.72,(smoothstep(-.09,-.006,d)-smoothstep(-.006,.012,d))*.55);
 float f1=exp(-pow((d-.006-(bed-.5)*.03)/.0075,2.)), f2=exp(-pow((d-.075-(w-.5)*.05-(bed-.5)*.05)/.011,2.))*smoothstep(.42,.66,fbm(p*22.,4)); c=mix(c,vec3(.93,.96,.96),clamp(f1*(.55+.6*fbm(p*40.,3))+f2*.8,0.,1.)); done(c*.98,u); }`,
  // 极光：雪山剪影与平静湖面
  aurora: HEAD + `
float rd(float x,float s){ float a=.5,r=0.; vec2 p=vec2(x*1.25+s*13.7,s*5.1); for(int i=0;i<8;i++){ r+=a*(1.-abs(2.*n2(p)-1.)); p=p*2.05+3.1; a*=.47; } return r; }
vec3 sky(vec2 q){ vec3 c=mix(lin(vec3(.09,.17,.22)),lin(vec3(.018,.03,.07)),smoothstep(.22,.95,q.y)); vec2 g=floor(q*460.); float st=step(.9984,h1(g)); vec2 f=fract(q*460.)-.5; c+=st*exp(-dot(f,f)*16.)*(.15+.7*h1(g+3.))*smoothstep(.36,.75,q.y);
 for(int i=0;i<2;i++){ float k=float(i); float x=q.x+k*.35; float y0=mix(.42,.60,k)+(q.x-.8)*mix(.16,.10,k)+.055*sin(x*2.3+k*2.4)+.03*sin(x*5.6+k*1.3)+.012*sin(x*13.+k); float dy=q.y-y0; float ray=.35+.65*n2(vec2(x*34.+k*7.,q.y*.6))*.7+.5*pow(n2(vec2(x*6.+k*3.,2.)),1.6); float a=smoothstep(-.02,.035,dy)*exp(-max(dy,0.)*mix(8.5,6.,k))*ray*smoothstep(-.1,.45,n2(vec2(x*1.4+k*5.,8.))); vec3 cc=mix(lin(vec3(.45,.92,.72)),lin(vec3(.46,.44,.80)),smoothstep(.03,.24,dy)); c+=cc*a*mix(.62,.30,k); } return c; }
void main(){ vec2 u=gl_FragCoord.xy/R; float x=u.x*R.x/R.y; float hz=.235; vec2 q=vec2(x,u.y); float refl=0.; if(u.y<hz){ float dd=hz-u.y; q.y=hz+dd*1.15; q.x+=(n2(vec2(x*6.,u.y*130.))-.5)*.05*dd; q.y+=(n2(vec2(x*9.,u.y*210.))-.5)*.10*dd; refl=1.; }
 vec3 c=sky(q); vec3 hazeC=lin(vec3(.13,.24,.27)); for(int i=0;i<3;i++){ float k=float(i); float hh=hz-.03+(rd(q.x,k+6.)-.34)*mix(.46,.15,k/2.); float m=smoothstep(hh+.0009,hh-.0009,q.y); float up=clamp((q.y-hz)/.2,0.,1.); vec3 rock=mix(lin(vec3(.10,.17,.20)),lin(vec3(.03,.055,.07)),k/2.); float snow=smoothstep(.46,.60,fbm(vec2(q.x*9.+(hh-q.y)*9.,(hh-q.y)*30.+k*4.),6)+.22*up)*(1.-k/2.2); rock=mix(rock,lin(vec3(.30,.42,.45)),snow*.55); rock=mix(rock,hazeC,(1.-smoothstep(0.,.10,q.y-hz))*.55*(1.-k*.35)); c=mix(c,rock,m); }
 if(refl>.5) c=c*.58+lin(vec3(.02,.045,.06))*.35; c=mix(c,hazeC*1.15,exp(-pow((u.y-hz)/.010,2.))*.5); done(c*1.45,u); }`,
  // 曼谷黄昏：湄南河、郑王庙与薄雾里的天际线
  bangkok: HEAD + `
float prang(vec2 p,float s){ p/=s; float y=p.y,x=abs(p.x); if(y<0.||y>.62) return 0.; float w=y<.06?.175-.25*y:y<.13?.135-.35*(y-.06):y<.22?.092-.20*(y-.13):y<.40?.066-.12*(y-.22):y<.50?.044*sqrt(max(0.,1.-(y-.40)/.105)):.0035*(1.-(y-.5)/.12); w+=.004*step(.5,fract(y*58.))*step(y,.4); return smoothstep(w+.0016,w-.0016,x); }
vec3 sky(vec2 q){ float y=q.y; vec3 c=mix(lin(vec3(.98,.76,.58)),lin(vec3(.80,.52,.52)),smoothstep(.30,.50,y)); c=mix(c,lin(vec3(.47,.40,.54)),smoothstep(.44,.72,y)); c=mix(c,lin(vec3(.20,.24,.40)),smoothstep(.66,1.02,y)); float d=length((q-vec2(1.10,.335))*vec2(1.,1.5)); c+=lin(vec3(1.,.78,.50))*exp(-d*d*16.)*.55; c+=lin(vec3(1.,.9,.72))*smoothstep(.0385,.0365,length(q-vec2(1.10,.352)))*1.1;
 float cl=fbm(vec2(q.x*1.7+3.,y*8.5),7), c2=fbm(vec2(q.x*1.7+3.02,y*8.5-.16),7); float m=smoothstep(.47,.74,cl)*smoothstep(.40,.56,y)*(1.-smoothstep(.86,1.05,y)*.5); vec3 lit=mix(lin(vec3(1.,.68,.52)),lin(vec3(.62,.44,.56)),smoothstep(.5,.9,y)); c=mix(c,lit*(.75+2.6*clamp(cl-c2+.06,0.,.3)),m*.62); return c; }
float bld(float x,float s,float sc,out float id){ float k=x*sc+s*7.3, i=floor(k), f=fract(k); id=h1(vec2(i,s)); float w=.32+.18*h1(vec2(i,s+2.)); float in_=step(abs(f-.5),w); float h=pow(h1(vec2(i,s+5.)),2.4); float top=h; if(h1(vec2(i,s+9.))>.6) top+=step(abs(f-.5),w*.55)*.10; if(h1(vec2(i,s+11.))>.72) top+=step(abs(f-.5),.012*sc*.12)*.24; return in_*top; }
vec3 scene(vec2 q,float hz){ vec3 c=sky(q); vec3 haze=lin(vec3(.86,.60,.54)); for(int j=0;j<4;j++){ float k=float(j)/3.; float id; float sc=mix(26.,11.,k); float b=bld(q.x,float(j)+1.,sc,id); float env=.35+.65*smoothstep(.2,.85,n2(vec2(q.x*2.1+k*4.,k*3.))); float hh=hz+.012+b*mix(.13,.25,k)*env*(1.-.55*smoothstep(.28,.0,abs(q.x-.52))*k); float m=step(q.y,hh); vec3 col=mix(lin(vec3(.70,.50,.54)),lin(vec3(.20,.17,.27)),pow(k,.8)); col=mix(haze,col,clamp(.35+(q.y-hz)*5.+k*.35,0.,1.)); vec2 g=vec2(q.x*mix(420.,240.,k),q.y*mix(420.,240.,k)); vec2 gi=floor(g),gf=fract(g); float on=step(mix(.95,.86,k),h1(gi+k*31.))*step(.25,gf.x)*step(.3,gf.y); col+=lin(vec3(1.,.80,.52))*on*mix(.10,.62,k); c=mix(c,col,m); }
 vec3 dk=lin(vec3(.105,.085,.14)); float pr=0.; pr=max(pr,prang(q-vec2(.52,hz),.62)); pr=max(pr,prang(q-vec2(.385,hz),.27)); pr=max(pr,prang(q-vec2(.655,hz),.27)); pr=max(pr,prang(q-vec2(.445,hz),.21)); pr=max(pr,prang(q-vec2(.595,hz),.21)); vec3 pc=mix(dk*1.5+lin(vec3(.5,.32,.3))*.35*smoothstep(.12,.0,q.y-hz),dk,.45); pc+=lin(vec3(1.,.72,.42))*.35*smoothstep(.10,.0,q.y-hz)*fbm(q*90.,3); c=mix(c,pc,pr);
 float tr=hz+.010+.016*fbm(vec2(q.x*24.,1.),5); c=mix(c,dk*.8,step(q.y,tr)); return c; }
void main(){ vec2 u=gl_FragCoord.xy/R; float x=u.x*R.x/R.y, hz=.30; vec2 q=vec2(x,u.y); vec3 c; if(u.y>=hz) c=scene(q,hz); else { float d=hz-u.y; vec3 a=vec3(0.); for(int i=0;i<6;i++){ float k=(float(i)+h1(gl_FragCoord.xy))/6.-.5; vec2 r=vec2(x+(n2(vec2(x*16.,u.y*190.))-.5)*.05*d*4.+k*.01,hz+d*1.05+(n2(vec2(x*7.+k*.4,u.y*240./(1.+d*7.)))-.5)*.34*d+k*.10*d); r.y=max(r.y,hz+.0005); a+=scene(r,hz); } c=a/6.; c=c*mix(.86,.42,smoothstep(0.,.3,d))+lin(vec3(.16,.14,.24))*.10; }
 done(c*1.12,u); }`,
}

/** 示例专辑的封面，构图按正方形裁切 */
export const COVERS = [
  SHADERS.peaks.replace('S=vec2(1.12,.60)', 'S=vec2(.70,.66)'),
  SHADERS.bangkok.replaceAll('vec2(1.10,.335)', 'vec2(.80,.335)').replaceAll('vec2(1.10,.352)', 'vec2(.80,.352)'),
  // 轨道：侧光下的行星与细环
  HEAD + `
float ell(vec2 p,float a,float b){ float k=length(p/vec2(a,b)); float g=length(p/(vec2(a,b)*vec2(a,b)))/max(k,1e-4); return abs(k-1.)/max(g,1e-4); }
void main(){ vec2 u=gl_FragCoord.xy/R, p=(gl_FragCoord.xy-.5*R)/R.y; vec3 c=mix(lin(vec3(.055,.065,.10)),lin(vec3(.12,.11,.16)),smoothstep(-.5,.6,p.x-p.y*.5)); vec2 g=floor(p*150.); vec2 f=fract(p*150.)-.5; c+=step(.994,h1(g+9.))*exp(-dot(f,f)*20.)*.35;
 float r=.255, d=length(p); vec3 L=normalize(vec3(-.72,.52,.42)); float an=-.36; vec2 q=mat2(cos(an),sin(an),-sin(an),cos(an))*p; float px=1.5/R.y;
 vec3 rings=vec3(0.); for(int i=0;i<5;i++){ float k=float(i); float a=.33+k*.052+.012*k; float e=ell(q,a,a*.26); rings+=lin(vec3(1.,.86,.72))*smoothstep(px*1.4,0.,e)*mix(.62,.16,k/4.)*(.35+.65*smoothstep(.5,-.5,q.x)); }
 if(d<r){ vec3 n=vec3(p,sqrt(r*r-d*d))/r; float df=max(dot(n,L),0.); float band=fbm(vec2(q.x*2.+4.,q.y*15.),6); vec3 al=mix(lin(vec3(.93,.60,.44)),lin(vec3(.99,.86,.72)),smoothstep(.3,.7,band)); vec3 s=al*(pow(df,.85)*1.5+.015)+lin(vec3(.95,.62,.5))*pow(1.-n.z,3.)*max(dot(n,L)+.35,0.)*.5; float shd=ell(q-vec2(.0,-.045),.40,.104); s*=1.-.35*smoothstep(.012,.0,shd)*step(q.y,.0); c=mix(c,s,smoothstep(r,r-px*1.5,d)); if(q.y<0.) c+=rings; } else c+=rings;
 float gl=length(p-vec2(-.03,.02)); c+=lin(vec3(.9,.5,.4))*exp(-gl*gl*13.)*.05; vec2 m=p-vec2(.335,.255); float mr=.026; if(length(m)<mr){ vec3 n=vec3(m,sqrt(mr*mr-dot(m,m)))/mr; c=lin(vec3(.86,.80,.78))*max(dot(n,L),0.)*1.2+.004; } done(c*1.25,u); }`,
]

/** 分 8 条绘制，避免一次占用显卡太久造成卡顿 */
export async function renderShader(src: string, w: number, h: number, q = 0.9): Promise<Blob | null> {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const gl = c.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false, alpha: false })
  if (!gl) return null
  try {
    const mk = (t: number, s: string) => { const x = gl.createShader(t)!; gl.shaderSource(x, s); gl.compileShader(x); return x }
    const p = gl.createProgram()!, f = mk(gl.FRAGMENT_SHADER, src)
    gl.attachShader(p, mk(gl.VERTEX_SHADER, '#version 300 es\nvoid main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); gl_Position=vec4(p*2.-1.,0,1); }')); gl.attachShader(p, f); gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.error('壁纸着色器错误', gl.getShaderInfoLog(f)); return null }
    gl.useProgram(p); gl.uniform2f(gl.getUniformLocation(p, 'R'), w, h); gl.viewport(0, 0, w, h); gl.enable(gl.SCISSOR_TEST)
    const n = 8
    for (let i = 0; i < n; i++) { gl.scissor(0, Math.floor((h * i) / n), w, Math.ceil(h / n) + 1); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.flush(); if (i < n - 1) await new Promise((r) => setTimeout(r, 8)) }
    return await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', q))
  } finally { gl.getExtension('WEBGL_lose_context')?.loseContext() }
}
