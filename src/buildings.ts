// The town and every farm in the valley: 7,500 measured house volumes dressed as Alpine houses, plus the two churches.
import { THREE, U, material, imageArray } from './gfx'
import * as D from './data'
import { groundY } from './data'
import { REG } from './place'
import { folU } from './trees'
import { depthMat } from './shadow'
import type { Engine, Part } from './engine'

export const KIND = ['house', 'church', 'chapel', 'garage', 'barn', 'boathouse', 'hotel', 'shop', 'station', 'public', 'industrial', 'hut', 'roof', 'castle'] as const
export interface Vol { x: number; z: number; ca: number; sa: number; w: number; d: number; base: number; eave: number; ridge: number; h0: number; h1: number; kind: number; rgb: [number, number, number]; id: number; flat: boolean }
export interface House { name?: string; kind: string; levels?: number; osm: number; area: number; vols: Vol[]; x: number; z: number; top: number; door?: [number, number, number] }
export const bldU = { uWallC: { value: null as any }, uWallN: { value: null as any }, uWM: { value: Array.from({ length: 12 }, () => new THREE.Vector4()) }, uLit: { value: new THREE.Vector4(.3, .3, 0, 0) }, uClock: { value: new THREE.Vector2() }, uBloom: { value: 1 } }
const h01 = (a: number, b = 0) => { let t = Math.imul((a * 374761393 + b * 668265263) | 0, 1274126177); t ^= t >>> 13; t = Math.imul(t, 1103515245); return ((t ^ (t >>> 16)) >>> 0) / 4294967296 }
type V3 = [number, number, number]

/** Growable vertex store: position, normal, metric uv, kind bytes, colour, three extra numbers. */
export class MB {
  n = 0; m = 0; p: Float32Array; nr: Int8Array; uv: Float32Array; a: Uint8Array; c: Uint8Array; e: Float32Array; i: Uint32Array
  constructor(cap = 60000) { this.p = new Float32Array(cap * 3); this.nr = new Int8Array(cap * 4); this.uv = new Float32Array(cap * 2); this.a = new Uint8Array(cap * 4); this.c = new Uint8Array(cap * 4); this.e = new Float32Array(cap * 3); this.i = new Uint32Array(cap * 2) }
  private grow() { for (const k of ['p', 'nr', 'uv', 'a', 'c', 'e'] as const) { const o = this[k] as any, q = new o.constructor(o.length * 2); q.set(o); (this as any)[k] = q } }
  v(p: V3, n: V3, u: number, w: number, A: number[], C: number[], E: number[]) { if ((this.n + 1) * 3 > this.p.length) this.grow(); const k = this.n++; this.p.set(p, k * 3); this.nr[k * 4] = n[0] * 127; this.nr[k * 4 + 1] = n[1] * 127; this.nr[k * 4 + 2] = n[2] * 127; this.uv[k * 2] = u; this.uv[k * 2 + 1] = w; this.a.set(A, k * 4); this.c.set(C, k * 4); this.e.set(E, k * 3); return k }
  t(a: number, b: number, c: number) { if (this.m + 3 > this.i.length) { const q = new Uint32Array(this.i.length * 2); q.set(this.i); this.i = q } this.i[this.m++] = a; this.i[this.m++] = b; this.i[this.m++] = c }
  /** Flat convex polygon; the normal decides which side is out. */
  poly(P: V3[], n: V3, uv: [number, number][], A: number[], C: number[], E: number[] = [0, 0, 0]) { const k = P.map((p, i) => this.v(p, n, uv[i][0], uv[i][1], A, C, E)); const a = P[0], b = P[1], c = P[2], cx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), cy = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), cz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), f = cx * n[0] + cy * n[1] + cz * n[2] < 0; for (let i = 1; i < k.length - 1; i++) f ? this.t(k[0], k[i + 1], k[i]) : this.t(k[0], k[i], k[i + 1]) }
  geo() { const g = new THREE.BufferGeometry(), n = this.n; g.setAttribute('position', new THREE.BufferAttribute(this.p.slice(0, n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.nr.slice(0, n * 4), 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(this.uv.slice(0, n * 2), 2)); const ia = new THREE.BufferAttribute(this.a.slice(0, n * 4), 4); ia.gpuType = THREE.IntType; g.setAttribute('aA', ia); g.setAttribute('aC', new THREE.BufferAttribute(this.c.slice(0, n * 4), 4, true)); g.setAttribute('aE', new THREE.BufferAttribute(this.e.slice(0, n * 3), 3)); g.setIndex(new THREE.BufferAttribute(n < 65536 ? new Uint16Array(this.i.subarray(0, this.m)) : this.i.slice(0, this.m), 1)); g.computeBoundingSphere(); return g }
}
/** Local frame of a house: u along the ridge, v across, y up. */
export class Fr {
  constructor(public x: number, public z: number, public ca: number, public sa: number) {}
  P(u: number, y: number, v: number): V3 { return [this.x + this.ca * u - this.sa * v, y, this.z + this.sa * u + this.ca * v] }
  N(u: number, y: number, v: number): V3 { const l = Math.hypot(u, y, v); return [(this.ca * u - this.sa * v) / l, y / l, (this.sa * u + this.ca * v) / l] }
}
export function box(b: MB, f: Fr, u0: number, u1: number, y0: number, y1: number, v0: number, v1: number, A: number[], C: number[], E: number[] = [0, 0, 0], skip = '') {
  const w = u1 - u0, h = y1 - y0, d = v1 - v0
  if (!skip.includes('f')) b.poly([f.P(u0, y0, v1), f.P(u1, y0, v1), f.P(u1, y1, v1), f.P(u0, y1, v1)], f.N(0, 0, 1), [[0, 0], [w, 0], [w, h], [0, h]], A, C, E)
  if (!skip.includes('b')) b.poly([f.P(u0, y0, v0), f.P(u1, y0, v0), f.P(u1, y1, v0), f.P(u0, y1, v0)], f.N(0, 0, -1), [[0, 0], [w, 0], [w, h], [0, h]], A, C, E)
  if (!skip.includes('l')) b.poly([f.P(u0, y0, v0), f.P(u0, y0, v1), f.P(u0, y1, v1), f.P(u0, y1, v0)], f.N(-1, 0, 0), [[0, 0], [d, 0], [d, h], [0, h]], A, C, E)
  if (!skip.includes('r')) b.poly([f.P(u1, y0, v0), f.P(u1, y0, v1), f.P(u1, y1, v1), f.P(u1, y1, v0)], f.N(1, 0, 0), [[0, 0], [d, 0], [d, h], [0, h]], A, C, E)
  if (!skip.includes('t')) b.poly([f.P(u0, y1, v0), f.P(u1, y1, v0), f.P(u1, y1, v1), f.P(u0, y1, v1)], [0, 1, 0], [[0, 0], [w, 0], [w, d], [0, d]], A, C, E)
  if (!skip.includes('d')) b.poly([f.P(u0, y0, v0), f.P(u1, y0, v0), f.P(u1, y0, v1), f.P(u0, y0, v1)], [0, -1, 0], [[0, 0], [w, 0], [w, d], [0, d]], A, C, E)
}
/** Upright prism or cone of n sides. */
export function prism(b: MB, f: Fr, n: number, r0: number, r1: number, y0: number, y1: number, A: number[], C: number[], E: number[] = [0, 0, 0], turn = 0, sq = 1) {
  for (let i = 0; i < n; i++) { const a = (i + turn) / n * 2 * Math.PI, c = (i + 1 + turn) / n * 2 * Math.PI, m = (a + c) / 2, k = Math.cos(Math.PI / n), w = 2 * r0 * Math.sin(Math.PI / n), w1 = 2 * r1 * Math.sin(Math.PI / n), H = Math.hypot(y1 - y0, (r0 - r1) * k), P: V3[] = [f.P(Math.cos(a) * r0, y0, Math.sin(a) * r0 * sq), f.P(Math.cos(c) * r0, y0, Math.sin(c) * r0 * sq)], uv: [number, number][] = [[-w / 2, 0], [w / 2, 0]]; if (r1 > .001) { P.push(f.P(Math.cos(c) * r1, y1, Math.sin(c) * r1 * sq), f.P(Math.cos(a) * r1, y1, Math.sin(a) * r1 * sq)); uv.push([w1 / 2, H], [-w1 / 2, H]) } else { P.push(f.P(0, y1, 0)); uv.push([0, H]) } b.poly(P, f.N(Math.cos(m), (r0 - r1) * k / Math.max(.01, y1 - y0), Math.sin(m)), uv, A, C, E) }
}

export const VS = /* glsl */`in vec3 position; in vec4 normal; in vec2 uv; in uvec4 aA; in vec4 aC; in vec3 aE;
#ifdef INST
in vec4 aI,aK;
#endif
out vec3 vP; out vec3 vN; out vec2 vU; flat out uvec4 vA; flat out vec4 vC; flat out vec3 vE; void main(){
#ifdef MOVE
vP=(modelMatrix*vec4(position,1.)).xyz; vN=mat3(modelMatrix)*normal.xyz;
#elif defined(INST)
float cy=cos(aI.w),sy=sin(aI.w),cp=cos(aK.x),sp=sin(aK.x),cr=cos(aK.y),sr=sin(aK.y); mat3 IM=mat3(cy,0.,sy,0.,1.,0.,-sy,0.,cy)*mat3(cp,sp,0.,-sp,cp,0.,0.,0.,1.)*mat3(1.,0.,0.,0.,cr,sr,0.,-sr,cr); vec3 q0=position; if(aA.y==9u) q0.y+=abs(q0.z)*aK.w*(1.+.6*abs(q0.z)); vP=aI.xyz+IM*q0; vN=IM*normal.xyz;
#else
vP=position; vN=normal.xyz;
#endif
vU=uv; vA=aA; vC=aC; vE=aE;
#ifdef INST
if(aA.x==17u&&aC.a>.5) vC.rgb=vec3(floor(aK.z/65536.),floor(mod(aK.z/256.,256.)),mod(aK.z,256.))/255.; if(aA.x==16u||aA.x==15u) vC.a*=aK.w;
#endif
 gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`
export const MATS = /* glsl */`
uniform sampler2DArray uWallC,uWallN; uniform vec4 uWM[12]; uniform vec4 uLit; uniform vec2 uClock;
vec3 mtl(int l,vec2 uv,out vec3 n){ vec2 q=uv/uWM[l].w; vec3 c=texture(uWallC,vec3(q,l)).rgb; n=texture(uWallN,vec3(q,l)).xyz*2.-1.; return c; }
vec3 lin(vec3 c){ return c*c*(.3+.7*c)+.0*c; }
`
export const FS = MATS + /* glsl */`in vec3 vP; in vec3 vN; in vec2 vU; flat in uvec4 vA; flat in vec4 vC; flat in vec3 vE; out vec4 o;
float bx(vec2 p,vec2 b){ vec2 d=abs(p)-b; return max(d.x,d.y); }
void main(){
  if(uClip>.5&&vP.y<0.) discard; vec3 p=vP; float dist=distance(uCam,p),dz=ign(gl_FragCoord.xy); vec3 v=(uCam-p)/dist,ng=normalize(vN),n=ng; if(dot(ng,v)<0.&&vA.x!=3u) { } int k=int(vA.x); vec3 T=normalize(vec3(ng.z,0.,-ng.x)+vec3(1e-5,0,0)),B=cross(ng,T); if(B.y<0.) B=-B;
  vec3 col=lin(vC.rgb),alb=col; float ro=.9,f0=.04,ao=1.; vec3 em=vec3(0.),t=vec3(0.); float seed=float(vA.w)/255.; float fw=length(fwidth(vU)); vec3 mir=vec3(0.); float glass=0.;
  if(k==0||k==12){ int l=p.y<vE.x?int(vA.y):int(vA.z); float ab=p.y-vE.z; // wall: plaster or boards, stone foot
    if(ab<.0) l=8; if(l==0){ vec3 c=mtl(0,vU,t); alb=col*mix(vec3(1.),c/uWM[0].rgb,.6); float g=fbm(vU*vec2(.7,.25)+seed*40.),st=fbm(vec2(vU.x*3.1+seed*90.,vU.y*.18)); alb*=mix(1.,.80,smoothstep(.45,.8,g)*.7)*mix(1.,.82,smoothstep(.55,.85,st)*smoothstep(4.,0.,vE.y-p.y)); alb=mix(alb,alb*vec3(.62,.63,.55),smoothstep(1.3,0.,ab+g*.8)*.75); t.xy*=.5; ro=.95; }
    else if(l==8){ alb=mtl(8,vU,t)*1.05; ro=.92; }
    else { vec2 q=l==2?vU.yx:vU.yx; alb=mtl(l,q,t)*mix(vec3(1.),vec3(1.12,1.,.86),.5)*(.55+1.1*vC.a)*mix(1.,.72,smoothstep(.4,.8,fbm(vU*vec2(.5,.16)+seed*31.))); t=t.yxz; t.xy*=1.2; ro=.82; }
    if(k==12){ float fl=2.8; vec2 q=vec2(vU.x-floor(vU.x/2.7)*2.7-1.35,mod(p.y-vE.z-.2,fl)-1.55); float fy=p.y-vE.z; float w=step(bx(q,vec2(.48,.62)),0.)*step(.9,vU.x)*step(.4,fy)*step(fy,vE.y-vE.z-.4); if(w>.5){ float s=h12(floor(vec2(vU.x/2.7,fy/fl))+seed*77.); float fr=step(-.06,bx(q,vec2(.48,.62)))+step(abs(q.x),.035); alb=mix(vec3(.02),vec3(.7),sat(fr)); glass=1.-sat(fr); ro=mix(.6,.08,glass); em=vec3(1.,.66,.33)*glass*step(s,uLit.x)*.05*(.5+s); t=vec3(0.); } } }
  else if(k==1){ int l=int(vA.y); vec3 c=mtl(l,vU,t); vec3 r=c/uWM[l].rgb; float g=fbm(vU*.35+seed*50.),mo=smoothstep(.55,.85,fbm(vU*1.3+seed*20.)); float sk=fbm(vec2(vU.x*1.9+seed*70.,vU.y*.22)); alb=mix(col,lum(col)*mix(vec3(1.16,1.,.80),vec3(1.,1.,1.02),step(.55,seed)),.55)*mix(vec3(1.),r,1.)*mix(.62,1.05,g)*mix(1.12,.74,smoothstep(.35,.75,sk)); alb=mix(alb,vec3(.09,.105,.045),mo*.35*(l<6?1.:.4)); t.xy*=1.3; ro=.88; }
  else if(k==2){ alb=mtl(1,abs(ng.y)>.7?vU:vU,t)*(.5+1.2*vC.a)*mix(vec3(1.),col*3.,.35); ro=.8; }
  else if(k==4){ float bw=.125,x=vU.x/bw,f=fract(x)-.5; float h=vU.y/vE.x; bool top=h>.90||h<.09; if(!top){ float cut=abs(f)-.40; float e=fract(vU.y*2.2+.1)-.5; float hole=length(vec2(f*1.1,e*1.6)); if(cut>0.||(hole<.17&&seed>.45)) discard; } alb=mtl(1,vU.yx,t)*(.5+1.2*vC.a)*mix(vec3(1.),col*3.,.35); ro=.8; if(top) ao=.95; }
  else if(k==5){ alb=mtl(9,vU,t)*(.6+.8*vC.a)*mix(vec3(1.),col*1.6,.5); }
  else if(k==6){ alb=col; ro=.45; f0=.35; }
  else if(k==10){ float s=fract(vU.y*16.)-.5; vec2 q=abs(vU-vE.xy*.5); bool rim=q.x>vE.x*.5-.05||q.y>vE.y*.5-.06||abs(vU.y-vE.y*.5)<.03; alb=col*(rim?1.:.78+.3*s); if(!rim) t=vec3(0.,-.55*(s+.2),1.); ro=.6; alb*=.85+.3*fbm(vU*4.+seed*60.); }
  else if(k==11){ vec2 q=vU/vE.x; float r=length(q),a=atan(q.x,q.y); if(r>1.) discard; alb=vec3(.86,.84,.78); float tk=abs(fract(a/6.28318*12.+.5)-.5)/12.*6.28318*r; if(r>.74&&r<.92&&tk<.035) alb=vec3(.02); if(r>.955) alb=vec3(.32,.24,.08); vec2 d1=vec2(sin(uClock.x),cos(uClock.x)),d2=vec2(sin(uClock.y),cos(uClock.y)); float e1=dot(q,d1),e2=dot(q,d2); if(e1>-.12&&e1<.5&&abs(dot(q,vec2(d1.y,-d1.x)))<.05||e2>-.16&&e2<.8&&abs(dot(q,vec2(d2.y,-d2.x)))<.032) alb=vec3(.015); em=alb*.012*uNight; }
  else if(k==13){ alb=col; ro=.3; em=vec3(1.,.70,.40)*.05*step(1e-7,uLampE); } // lantern glass
  else if(k==14){ alb=col*(.9+.1*sin(vU.x*60.)*sin(vU.y*60.)); ro=1.; em=col*keyLight(p,-ng,dz)*sat(-dot(ng,uKeyDir))*.1/max(uExpo,1e-9); } // cloth
  else if(k==15){ alb=vec3(0.); ro=.05; f0=.05; em=vC.a*vec3(1.,.80,.56)*.011*step(1e-7,uLampE); glass=.8; mir=shIrr(vec3(0,1,0))*vec3(.028,.034,.036)*(.6+.8*step(.5,fract(vU.x*.55))*step(vU.y,1.9)); } // vehicle windows
  else if(k==16){ alb=col*.6; ro=.3; em=col*vC.a*.4*step(1e-7,uLampE); } // head and tail lights
  else if(k==17){ alb=col; ro=.32; f0=.05; } // paint
  else if(k==18){ alb=col*mix(vec3(1.),mtl(0,vU,t)/uWM[0].rgb,.8)*mix(.72,1.08,fbm(p.xz*2.+p.y*1.7+seed*9.)); alb=mix(alb,vec3(.10,.12,.055),smoothstep(.55,.9,fbm(p.xz*3.+p.y*2.))*.5); ro=.9; } // carved stone
  else if(k==3||k==7||k==8||k==9){ // openings with real depth: reveal, frame, glass, room behind
    vec3 vd=vec3(dot(v,T),dot(v,vec3(0,1,0)),max(dot(v,ng),.05)); vec2 hs=vE.xy*.5; vec2 rim=k==9?vec2(.16):k==8?vec2(.1):vec2(.11,.1); vec2 in_=hs-rim; vec2 q=vU; float shape=bx(q,in_);
    if(k==9){ float sp=in_.y-in_.x*1.7; vec2 e=vec2(abs(q.x)+in_.x*.55,max(q.y-sp,0.)); shape=q.y>sp?length(vec2(e.x,e.y*.86))-in_.x*1.55:shape; float osh=q.y>sp?length(vec2(e.x,e.y*.86))-in_.x*1.55-.16:bx(q,hs); if(osh>0.) discard; }
    if(shape>0.){ alb=k==7?vec3(.22,.18,.15):seed>.35||k==9?vec3(.80,.78,.73):vec3(.15,.095,.06); n=normalize(ng+T*sign(q.x)*.12*smoothstep(-.03,0.,shape-.08)); ro=.85; if(q.y<-in_.y) { alb=vec3(.42,.41,.39); n=normalize(ng+vec3(0,.7,0)); } }
    else { float D=k==7?.12:.15; vec2 h=q-vd.xy/vd.z*D; float s2=bx(h,in_); if(k==9) s2=min(s2,0.);
      if(s2>0.){ vec2 u=max(abs(h)-in_,0.); alb=col*.9; n=u.x*vd.z/max(abs(vd.x),.01)>u.y*vd.z/max(abs(vd.y),.01)?-T*sign(h.x):vec3(0,-sign(h.y),0); ao=.62; ro=.95; if(n.y>.5) alb=vec3(.5,.49,.46); }
      else if(k==7){ vec2 g=vec2(abs(h.x),h.y); bool dbl=vE.x>1.5; float px=dbl?abs(g.x-in_.x*.5):g.x; float pw=dbl?in_.x*.5:in_.x; float f=max(abs(px)-pw+.12,abs(mod(h.y+in_.y,1.02)-.5)-.40); vec3 c=mtl(3,vU.yx,t); alb=c*mix(vec3(.75,.5,.32),vec3(.28,.36,.26),step(.6,seed))*(f>0.?1.15:.8); if(abs(f)<.018) alb*=.45; if(dbl&&g.x<.012) alb*=.2; ro=.55; bool gl=h.y>in_.y-.52&&f<0.; if(gl){ alb=vec3(.03); glass=.8; em=vec3(1.,.7,.4)*.03*step(seed,uLit.x*1.3); } }
      else { // window: casements with bars
        float bar=1e3; if(k==3){ bar=min(abs(h.x)-.045,min(in_.x-abs(h.x),in_.y-abs(h.y))-.055); if(vE.x>.7) bar=min(bar,abs(h.y-in_.y*.28)-.018); } else if(k==8){ float n8=max(1.,floor(vE.x/1.3+.5)),w8=in_.x*2./n8; bar=min(abs(mod(h.x+in_.x+w8*.5,w8)-w8*.5)-.035,min(in_.x-abs(h.x),in_.y-abs(h.y))-.05); } else { bar=min(abs(h.x)-.05,abs(mod(h.y,1.15)-.57)-.03); }
        if(bar<0.){ alb=k==9?vec3(.38,.36,.33):seed>.4?vec3(.82,.81,.78):vec3(.17,.1,.055); ro=.5; if(k==8) alb=vec3(.10,.08,.07); n=normalize(ng+T*.3*sign(h.x)*smoothstep(-.03,0.,bar)); ao=.9; }
        else { glass=1.; ro=.05; alb=vec3(0.); vec2 sd=vec2(seed*91.7,vE.z*13.3); float r1=h12(sd),r2=h12(sd+3.1),r3=h12(sd+7.7); bool lit=k==8?r1<uLit.y:k==9?uLit.z>.5:r1<uLit.x; float wr=h11(seed*17.+vE.z);
          vec3 lc=k==9?vec3(1.,.62,.28):mix(vec3(1.,.60,.27),vec3(1.,.80,.55),r2); vec3 rd=-vd; float rmD=k==8?4.5:3.2; vec3 hp=vec3(h,0.); vec3 rb=vec3(k==8?in_.x+1.2:1.7,k==8?1.8:1.25,rmD); vec3 ct=vec3((r2-.5)*.8,-.05,0.); vec3 tb=(sign(rd)*vec3(rb.xy,rb.z)-vec3(hp.xy-ct.xy,0.))/(sign(rd)*max(abs(rd),1e-3)); tb.z=rmD/max(-rd.z,1e-3); float tt=min(tb.x,min(tb.y,tb.z)); vec3 e=vec3(h,0.)+rd*tt; float bk=tt==tb.z?1.:0.; vec3 wc=mix(vec3(.55,.45,.33),vec3(.62,.62,.58),r3); vec3 rc=tt==tb.y?(rd.y<0.?vec3(.2,.12,.07):vec3(.7)):wc; if(bk>.5){ vec2 fq=e.xy-ct.xy; float sh=step(abs(fq.x-(r2-.5)*1.6),.5)*step(fq.y,-.1+.5*r1); rc=mix(rc,vec3(.14,.08,.05)*(1.+step(.5,fract(fq.y*4.))*.6),sh); float pc=step(bx(fq-vec2(.7-r3*1.4,.35),vec2(.28,.2)),0.); rc=mix(rc,h32(sd+5.)*.5,pc); }
          if(k==8){ float gx=fract(e.x*1.7),gy=fract(e.y*2.6); rc=mix(rc,h32(floor(vec2(e.x*3.4,e.y*2.6))+sd)*.7+.1,step(.12,gx)*step(.2,gy)*step(.2,bk)*.9); }
          float dl=(lum(shIrr(ng))*.05); vec3 room=rc*(lit?lc*(.055+.05*wr)*(k==8?1.6:k==9?.5:1.)*(1.2-.5*sat(length(e.xy)*.35))*uExpo:vec3(dl)); em=vec3(0.);
          float cur=k==3?smoothstep(.0,.04,abs(h.x)-in_.x*(r3<.45?.25+.5*r2:1.2))+step(in_.y*(1.-.9*step(.8,r1)*r2)-.0,h.y)*0.:0.; if(k==9) cur=1.; vec3 cc=k==9?mix(vec3(.55,.45,.25),h32(floor(h*vec2(5.,4.))+seed*9.),.6):vec3(.72,.70,.65)*(.82+.18*sin(h.x*70.+r1*9.)); vec3 clit=cc*(lit?lc*(k==9?.05:.045)*uExpo:shIrr(ng)*.18+vec3(dl)); room=mix(room,clit,sat(cur)*.93); mir=room; } } } }
  if(k<=2||k==4||k==5||k==10||k==18||k==12||k==7&&glass<.5){ vec3 dn=normalize(T*t.x+B*t.y+ng*max(t.z,.25)); if(k==1){ vec3 tt=normalize(cross(vec3(0,1,0),ng)+vec3(1e-4,0,0)),bb=cross(ng,tt); dn=normalize(tt*t.x+bb*t.y+ng*max(t.z,.25)); } if(glass<.5) n=normalize(mix(ng,dn,smoothstep(.5,.02,fw)*.9)); }
  float wet=uWet.x*(ng.y>.3?1.:.25); alb*=1.-.4*wet; ro=mix(ro,ro*.45,wet*step(glass,.5));
  float sn=0.; if(ng.y>.35&&glass<.5){ sn=snowCover(p,vec3(n.x*.3,min(1.,ng.y+.28),n.z*.3),.5); alb=mix(alb,vec3(.86,.885,.92),sn); n=normalize(mix(n,ng,sn)); ro=mix(ro,.75,sn); }
  float sv=skyVis(p.xz)*mix(1.,.72,1.-sat(ng.y+.4)); vec3 key=keyLight(p,ng,dz); vec4 r=shade(alb,p,n,v,ro,f0,ao,sv,key,lampLight(p));
  if(glass>.5&&k!=12&&k!=7){ float nv=sat(dot(n,v)); float F=k==15?.13+.87*pow(1.-nv,4.):.05+.95*pow(1.-nv,5.); vec3 wob=n+T*(h12(floor(vU*1.1)+seed*50.)-.5)*.03+vec3(0,(seed-.5)*.03,0); vec3 rr=reflect(-v,normalize(wob)); vec3 e=textureLod(uEnv,rr,.5).rgb; e*=mix(.35,1.,smoothstep(.12,.5,rr.y)); vec3 h=normalize(v+uKeyDir); float sp=min(ggx(sat(dot(n,h)),.004),900.)*.05; r=vec4(mir*(1.-F)+e*F*mix(1.,sv,.5)+key*sat(dot(n,uKeyDir))*sp*.02,.3); }
  r.rgb+=em*uExpo; o=r;
}`

const WHITE = [231, 226, 214, 0], PLASTER = [[233, 228, 216], [238, 223, 188], [234, 211, 150], [221, 188, 132], [226, 194, 176], [205, 209, 188], [214, 213, 206], [199, 208, 212], [240, 234, 224], [230, 216, 176]], SHUT = [[58, 84, 58], [92, 58, 36], [226, 222, 210], [120, 44, 38], [70, 78, 84], [96, 116, 82]]
export class Town implements Part {
  main: THREE.Object3D[] = []; mirror: THREE.Object3D[] = []; houses: House[] = []; vols: Vol[] = []; grid = new Map<number, Vol[]>(); smoke: V3[] = []; flora: number[] = []; windows = 0; beds: { x: number; y: number; z: number }[] = []
  mat!: THREE.Material; dep!: THREE.Material; matM!: THREE.Material; depM!: THREE.Material; glow: number[] = []
  constructor(public E: Engine) {}
  async load() {
    const [bin, js, mats, wc, wn] = await Promise.all([D.bin('buildings.bin'), D.json<any[]>('buildings.json'), D.json('materials.json'), D.strip('walls_c.avif'), D.strip('walls_n.avif')])
    bldU.uWallC.value = imageArray(wc, { srgb: true, repeat: true, aniso: 8 }); bldU.uWallN.value = imageArray(wn, { repeat: true, aniso: 8 }); mats.walls.forEach((m: any, i: number) => bldU.uWM.value[i].set(m.mean[0], m.mean[1], m.mean[2], m.size)); for (const i of [...wc, ...wn]) i.close()
    this.houses = js.map(j => ({ name: j.n, kind: j.k || 'house', levels: j.l, osm: j.i, area: j.a, vols: [], x: 0, z: 0, top: 0 })); const v = new DataView(bin)
    for (let i = 0, o = 0; i < bin.byteLength / 44; i++, o += 44) { const f = (k: number) => v.getFloat32(o + k * 4, true), a = f(2), q: Vol = { x: f(0), z: f(1), ca: Math.cos(a), sa: Math.sin(a), w: f(3), d: f(4), base: f(5), eave: f(6), ridge: f(7), h0: v.getUint8(o + 32) / 255, h1: v.getUint8(o + 33) / 255, kind: v.getUint8(o + 34), rgb: [v.getUint8(o + 35), v.getUint8(o + 36), v.getUint8(o + 37)], id: v.getUint16(o + 38, true), flat: v.getUint16(o + 40, true) > 0 }; if ((q.kind === 3 || q.kind === 11 || q.kind === 12) && q.w * q.d < 90 && q.eave - q.base > 4.5) { let g = q.base; for (const u of [-.5, .5]) for (const v of [-.5, .5]) g = Math.max(g, groundY(q.x + q.ca * q.w * u - q.sa * q.d * v, q.z + q.sa * q.w * u + q.ca * q.d * v)); const rise = Math.min(q.ridge - q.eave, 1.8); q.eave = Math.min(q.eave, Math.max(q.base + 2.7, g + 1.9)); q.ridge = q.eave + rise } this.vols.push(q); const h = this.houses[q.id]; if (h) { h.vols.push(q); h.top = Math.max(h.top, q.ridge) } }
    for (const h of this.houses) { const b = h.vols.slice().sort((a, b) => b.w * b.d - a.w * a.d)[0]; if (b) { h.x = b.x; h.z = b.z } }
    for (const q of this.vols) { const r = Math.hypot(q.w, q.d) / 2 + 2; for (let j = Math.floor((q.z - r) / 32); j <= Math.floor((q.z + r) / 32); j++) for (let i = Math.floor((q.x - r) / 32); i <= Math.floor((q.x + r) / 32); i++) { const k = i * 4096 + j; let a = this.grid.get(k); if (!a) this.grid.set(k, a = []); a.push(q) } }
    await this.build()
  }
  /** The house volume over a point, if any. */
  at(x: number, z: number, m = 0, y?: number, not?: Vol) { for (const q of this.grid.get(Math.floor(x / 32) * 4096 + Math.floor(z / 32)) || []) { if (q === not) continue; const dx = x - q.x, dz = z - q.z; if (Math.abs(dx * q.ca + dz * q.sa) < q.w / 2 + m && Math.abs(-dx * q.sa + dz * q.ca) < q.d / 2 + m && (y === undefined || y < q.eave + (q.ridge - q.eave) * .5 && y > q.base - 2)) return q } return null }
  private async build() {
    const C = REG.core, tiles = new Map<string, Vol[]>(), isCore = (q: Vol) => q.x > C.x && q.z > C.z && q.x < C.x + C.extent && q.z < C.z + C.extent
    for (const q of this.vols) { const c = isCore(q), s = c ? 170 : 1400, k = `${c ? 'c' : 'v'}${Math.floor(q.x / s)},${Math.floor(q.z / s)}`; let a = tiles.get(k); if (!a) tiles.set(k, a = []); a.push(q) }
    const cut = `in vec2 vU; flat in uvec4 vA; flat in vec3 vE; //MAIN if(vA.x==4u){ float h=vU.y/vE.x; if(h<.9&&h>.09&&abs(fract(vU.x/.125)-.5)>.40) discard; }`, m = this.mat = material({ vs: VS, fs: FS, u: bldU, side: THREE.DoubleSide }), d = this.dep = depthMat(VS, cut); this.matM = material({ vs: VS, fs: FS, u: bldU, side: THREE.DoubleSide, def: { MOVE: 1 } }); this.depM = depthMat('#define MOVE 1\n' + VS, cut)
    const mk = (g: THREE.BufferGeometry, mt: THREE.Material) => { const o = new THREE.Mesh(g, mt); o.frustumCulled = true; return o }
    let t0 = performance.now(); for (const [k, L] of tiles) { const b = new MB(k[0] === 'c' ? 24000 : 8000); for (const q of L) k[0] === 'c' ? this.house(b, q) : this.simple(b, q); if (!b.n) continue; const g = b.geo(); this.main.push(mk(g, m)); this.mirror.push(mk(g, m)); const s = this.E.shadows.add(mk(g, d), 0, 3); s.frustumCulled = true; if (performance.now() - t0 > 14) { await new Promise(r => setTimeout(r)); t0 = performance.now() } }
    const b = new MB(30000); this.churches(b); const g = b.geo(); this.main.push(mk(g, m)); this.mirror.push(mk(g, m)); this.E.shadows.add(mk(g, d), 0, 3)
    // balcony flowers and wall-trained pears
    const F = this.flora.length / 13, fp = new Float32Array(F * 12), fn = new Int8Array(F * 16), fu = new Float32Array(F * 12), fi = new Uint32Array(F * 6)
    for (let i = 0; i < F; i++) { const o = i * 13, s = this.flora; for (let c = 0; c < 4; c++) { const e = c & 1, h = c >> 1; for (let a = 0; a < 3; a++) fp[(i * 4 + c) * 3 + a] = s[o + a] + (e ? s[o + 3 + a] : 0) + (h ? s[o + 6 + a] : 0); const l = Math.hypot(s[o + 3], s[o + 5]) || 1; fn[(i * 4 + c) * 4] = s[o + 5] / l * 110; fn[(i * 4 + c) * 4 + 1] = 60; fn[(i * 4 + c) * 4 + 2] = -s[o + 3] / l * 110; fu[(i * 4 + c) * 3] = s[o + 10] + e * s[o + 11]; fu[(i * 4 + c) * 3 + 1] = 1 - h * s[o + 12]; fu[(i * 4 + c) * 3 + 2] = s[o + 9] } fi.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2], i * 6) }
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(fp, 3)); fg.setAttribute('normal', new THREE.BufferAttribute(fn, 4, true)); fg.setAttribute('uv', new THREE.BufferAttribute(fu, 3)); fg.setIndex(new THREE.BufferAttribute(fi, 1)); fg.computeBoundingSphere()
    const fvs = `in vec3 position; in vec4 normal; in vec3 uv; uniform float uBloom; out vec3 vP; out vec3 vN; out vec3 vU; void main(){
#ifdef MOVE
vP=(modelMatrix*vec4(position,1.)).xyz; vN=mat3(modelMatrix)*normal.xyz;
#else
vP=position; vN=normal.xyz;
#endif
vU=uv; float k=uv.z<12.5?uBloom:smoothstep(.02,.3,uSeason.x); vP.xz+=sin(uTime.x*2.+position.x*3.+position.y*5.)*.012*uWind.z; gl_Position=k<.03?vec4(0,0,-9,1):projectionMatrix*viewMatrix*vec4(vP,1.); }`, fcut = `uniform sampler2DArray uFol,uFolN; in vec3 vU; //MAIN if(texture(uFol,vU).a<.45) discard;`
    const fm = material({ vs: fvs, fs: `uniform sampler2DArray uFol,uFolN; in vec3 vP; in vec3 vN; in vec3 vU; out vec4 o; void main(){ if(distance(uCam,vP)>420.) discard; vec4 c=texture(uFol,vU); if(c.a<.45) discard; vec3 t=texture(uFolN,vU).xyz*2.-1.; vec3 n=normalize(vN); vec3 T=vec3(n.z,0,-n.x); n=normalize(n+T*t.x*.8+vec3(0,1,0)*t.y*.8); vec3 a=c.rgb*c.rgb; float red=smoothstep(.0,.12,a.r-a.g*1.2); a=mix(a*vec3(.62,.72,.6),a*vec3(1.,.8,.85),red); if(vU.z>12.5) a=mix(a,lum(a)*vec3(3.,1.5,.4),uSeason.y*.8); vec3 v=normalize(uCam-vP); float dz=ign(gl_FragCoord.xy); vec3 k=keyLight(vP,n,dz); o=shade(a,vP,n,v,.8,.03,.5+.5*t.z,skyVis(vP.xz)*.8,k*mix(1.,1.2,red),lampLight(vP)); o.rgb+=a*k/PI*.25; }`, u: { ...folU, ...bldU }, side: THREE.DoubleSide })
    const fo = mk(fg, fm); this.main.push(fo); this.E.shadows.add(mk(fg, depthMat(fvs, fcut, { ...folU, ...bldU })), 0, 1)
  }
  private card(p: V3, x: V3, y: V3, layer: number, u0 = 0, us = 1, vs = 1) { this.flora.push(...p, ...x, ...y, layer, u0, us, vs) }
  /** Roof, walls and nothing else: far farms. */
  private simple(b: MB, q: Vol) { const s = q.id * 7 + (q.w * 10 | 0), P = PLASTER[Math.floor(h01(s) * PLASTER.length)], wood = [3, 4, 5, 11].includes(q.kind), l1 = wood ? 1 + Math.floor(h01(s, 3) * 2) : 0, l2 = wood || h01(s, 4) < .5 ? 1 : 0, sp = q.base + (q.eave - q.base) * (h01(s, 5) < .5 ? .55 : 1); this.shell(b, q, l1, l2, sp, [...P, 60 + h01(s, 6) * 90], wood || q.kind === 12 ? 0 : 12, .6, .55) }
  private shell(b: MB, q: Vol, l1: number, l2: number, split: number, C: number[], k: number, oe: number, og: number, open = false) {
    const f = new Fr(q.x, q.z, q.ca, q.sa), W = q.w / 2, D = q.d / 2, rise = Math.max(.02, q.ridge - q.eave), s = Math.floor(h01(q.id, q.w * 9 | 0) * 255), y0 = q.base - 2.5, A = [k, l1, l2, s], foot = q.base + .35, E = [split, q.eave, foot]
    const flat = rise < .45, h = [flat ? 1 : q.h0, flat ? 1 : q.h1].map(v => v > .82 ? 1 : v < .1 ? 0 : v), sl = rise / D
    if (!open) for (const e of [-1, 1]) {
      b.poly([f.P(-W, y0, e * D), f.P(W, y0, e * D), f.P(W, q.eave, e * D), f.P(-W, q.eave, e * D)], f.N(0, 0, e), [[0, y0], [q.w, y0], [q.w, q.eave], [0, q.eave]], A, C, E)
      const hh = h[e < 0 ? 0 : 1], y1 = q.ridge - hh * rise, P: V3[] = [f.P(e * W, y0, -D), f.P(e * W, y0, D), f.P(e * W, q.eave, D)], uv: [number, number][] = [[0, y0], [q.d, y0], [q.d, q.eave]]; if (hh < 1) { if (hh > 0) { P.push(f.P(e * W, y1, D * hh), f.P(e * W, y1, -D * hh)); uv.push([D + D * hh, y1], [D - D * hh, y1]) } else { P.push(f.P(e * W, q.ridge, 0)); uv.push([D, q.ridge]) } } P.push(f.P(e * W, q.eave, -D)); uv.push([0, q.eave]); b.poly(P, f.N(e, 0, 0), uv, A, C, [Math.min(split, k === 12 || l2 === 0 ? 1e4 : split), q.eave, foot])
    }
    // roof
    const c = q.rgb, mx = Math.max(...c), mn = Math.min(...c), red = c[0] - c[2], lay = red > 26 ? (s & 1 ? 6 : 7) : s % 3 === 0 ? 5 : 4, g = .42, RC = c.map(v => Math.max(52, Math.min(168, v * (1 - g * .35) + g * .35 * (mx + mn) / 2))), R = [1, lay, 0, s], CC = [...RC, 128], th = .17, up = th
    if (flat) { const o = .25; box(b, f, -W - o, W + o, q.eave, q.ridge + .3, -D - o, D + o, [6, 0, 0, s], [120, 118, 112, 0], [0, 0, 0], 't'); b.poly([f.P(-W - o, q.ridge + .3, -D - o), f.P(W + o, q.ridge + .3, -D - o), f.P(W + o, q.ridge + .3, D + o), f.P(-W - o, q.ridge + .3, D + o)], [0, 1, 0], [[0, 0], [q.w, 0], [q.w, q.d], [0, q.d]], [1, 5, 0, s], [128, 124, 116, 128]); return }
    const yE = q.eave - oe * sl, L = Math.hypot(1, sl), wood = [96, 70, 48, 120 + (s & 63)]
    const ends = [-1, 1].map((e, i) => { const hh = h[i]; return { e, hh, uE: e * (W + (hh >= 1 ? oe : og)), y1: q.ridge - hh * rise, uR: e * (hh > 0 ? W + (hh >= 1 ? 0 : og) - hh * D : W + og) } }); if (ends[0].uR > ends[1].uR) { const m = (ends[0].uR + ends[1].uR) / 2; ends[0].uR = ends[1].uR = m }
    for (const v of [-1, 1]) {
      const pt: [number, number, number][] = [[ends[0].uE, yE, D + oe], [ends[1].uE, yE, D + oe]]; const add = (o: typeof ends[0], first: boolean) => { const a: [number, number, number][] = []; if (o.hh > 0 && o.hh < 1) a.push([o.uE, o.y1, D * o.hh]); a.push([o.uR, q.ridge, 0]); if (!first) a.reverse(); pt.push(...a) }; add(ends[1], true); add(ends[0], false)
      const top = pt.map(p => f.P(p[0], p[1] + up, v * p[2])), uv = pt.map(p => [p[0] * 1, (D + oe - p[2]) * L] as [number, number]); b.poly(top, f.N(0, 1, v * sl), uv, R, CC); b.poly(pt.map(p => f.P(p[0], p[1] - .01, v * p[2])), f.N(0, -1, -v * sl), uv.map(p => [p[1], p[0]]), [2, 0, 0, s], wood)
      for (let i = 0; i < pt.length; i++) { const a = pt[i], c = pt[(i + 1) % pt.length]; if (a[2] === 0 && c[2] === 0) continue; const len = Math.hypot(a[0] - c[0], (a[1] - c[1]), a[2] - c[2]); if (len < .05) continue; const out = i === 0 ? f.N(0, 0, v) : a[2] !== 0 || c[2] !== 0 ? f.N(Math.sign(a[0] + c[0]), 0, .001) : [0, 1, 0] as V3; const inner = (a[2] === 0 || c[2] === 0) && ends.some(o => o.hh > 0 && Math.sign(o.e) === Math.sign(a[0] + c[0])); if (inner) continue; b.poly([f.P(a[0], a[1] - .06, v * a[2]), f.P(c[0], c[1] - .06, v * c[2]), f.P(c[0], c[1] + up, v * c[2]), f.P(a[0], a[1] + up, v * a[2])], out as V3, [[0, 0], [len, 0], [len, th], [0, th]], [2, 0, 0, s], wood) }
    }
    for (const o of ends) if (o.hh > 0) { const full = o.hh >= 1, z = full ? D + oe : D * o.hh, y = full ? yE : o.y1, run = Math.abs(o.uE - o.uR), H = Math.hypot(run, q.ridge - y), P: V3[] = [f.P(o.uE, y + up, -z), f.P(o.uE, y + up, z), f.P(o.uR, q.ridge + up, 0)]; b.poly(P, f.N(o.e * (q.ridge - y), run, 0), [[-z, 0], [z, 0], [0, H]], R, CC); b.poly(P.map(p => [p[0], p[1] - up - .01, p[2]] as V3), f.N(-o.e * (q.ridge - y), -run, 0), [[-z, 0], [z, 0], [0, H]], [2, 0, 0, s], wood); if (z > .2) b.poly([f.P(o.uE, y - .06, -z), f.P(o.uE, y - .06, z), f.P(o.uE, y + up, z), f.P(o.uE, y + up, -z)], f.N(o.e, 0, 0), [[0, 0], [2 * z, 0], [2 * z, th], [0, th]], [2, 0, 0, s], wood) }
    box(b, f, ends[0].uR, ends[1].uR, q.ridge + up - .05, q.ridge + up + .07, -.13, .13, [1, lay, 0, s], CC, [0, 0, 0], 'd') // ridge cap
    if (k === 0 && !open && q.w > 6) for (const v of [-1, 1]) box(b, f, ends[0].uE, ends[1].uE, yE - .02, yE + .1, v > 0 ? D + oe : -D - oe - .11, v > 0 ? D + oe + .11 : -D - oe, [6, 0, 0, s], [104, 78, 62, 0], [0, 0, 0], '')
  }
  /** A village house with windows, shutters, balconies, chimneys. */
  private house(b: MB, q: Vol) {
    const H = this.houses[q.id], name = H?.name || ''; if (q.kind === 1 && /Hallstatt|Berg/.test(name) && !/Kalvarien/.test(name)) return
    const s = q.id * 13 + 5, r = (k: number) => h01(s, k), big = q.w * q.d, tall = q.eave - q.base, old = q.x > -330 && q.z < 330, wood = q.kind === 4 || q.kind === 5 || q.kind === 11 && r(1) < .85 || q.kind === 3 && r(2) < .6, open = q.kind === 12
    const fl = Math.max(1, Math.min(6, Math.round(tall / 2.75))), fh = tall / fl, P = q.kind === 9 || q.kind === 8 ? PLASTER[[2, 1, 0][Math.floor(r(3) * 3)]] : q.kind === 13 ? WHITE : PLASTER[Math.floor(r(3) * PLASTER.length)], C = [P[0], P[1], P[2], 40 + r(4) * 130]
    const up = !wood && [0, 6, 7, 11].includes(q.kind) && r(5) < (old ? .58 : .5), gableWood = up || r(6) < .35, split = wood ? q.base : up ? q.base + fh * Math.max(1, fl - 1 - (r(7) < .3 && fl > 2 ? 1 : 0)) : gableWood ? q.eave + .05 : 1e4, L = 1 + Math.floor(r(8) * 3) as number, l1 = wood ? L : 0, l2 = split < 1e4 ? L : 0
    const oe = q.kind === 1 || q.kind === 2 ? .35 : big < 30 ? .4 : .75 + r(9) * .35, og = big < 30 ? .35 : .7 + r(10) * .5; this.shell(b, q, l1, l2, split, C, 0, oe, og, open)
    const f = new Fr(q.x, q.z, q.ca, q.sa), W = q.w / 2, D = q.d / 2
    if (open) { for (const u of [-W + .2, W - .2]) for (const v of [-D + .2, D - .2]) box(b, f, u - .1, u + .1, q.base - 1, q.eave, v - .1, v + .1, [2, 0, 0, 90], [100, 74, 50, 140]); return }
    if (big > 45 && q.kind !== 12 && !wood && q.ridge - q.eave > 1) { const n = big > 150 ? 2 : 1; for (let i = 0; i < n; i++) { const u = (r(20 + i) - .5) * q.w * .6, v = (r(22 + i) < .5 ? -1 : 1) * D * (.12 + .3 * r(24 + i)), y = q.ridge - Math.abs(v) / D * (q.ridge - q.eave), t = q.ridge + .75 + r(26) * .4; if (this.at(f.P(u, 0, v)[0], f.P(u, 0, v)[2], 0, t - .3, q)) continue; box(b, f, u - .3, u + .3, y - .4, t, v - .38, v + .38, [0, 0, 0, 10], [214, 206, 190, 60], [1e4, 1e4, -1e4], 'd'); box(b, f, u - .38, u + .38, t, t + .1, v - .46, v + .46, [5, 0, 0, 10], [120, 112, 104, 120]); const p = f.P(u, t + .2, v); this.smoke.push(p) } }
    if (q.kind === 2) { this.lancets(b, f, q, W, D); return }
    const shop = q.kind === 7 || q.kind === 6 && r(11) < .7, shut = !wood && r(12) < .62 ? SHUT[Math.floor(r(13) * SHUT.length)] : null, flowers = [0, 6, 7].includes(q.kind) && r(14) < .72, ws = r(15) < .8 ? 200 : 60, sp = 2.15 + r(16) * .7, ww = .96 + r(17) * .22, wh = Math.min(1.5, fh * .5), utility = q.kind === 3 || q.kind === 5 || q.kind === 4 || q.kind === 10 || big < 24; let door = false
    const sides = [[0, 0, 1, W], [0, 0, -1, W], [1, 0, 0, D], [-1, 0, 0, D]].map(([a, , c, half], i) => ({ i, nu: a, nv: c, half, off: a ? W : D }))
    for (const S of sides) {
      const N = f.N(S.nu, 0, S.nv), T: V3 = [N[2], 0, -N[0]], c0 = f.P(S.nu * W, 0, S.nv * D), at = (x: number, y: number, o: number): V3 => [c0[0] + T[0] * x + N[0] * o, y, c0[2] + T[2] * x + N[2] * o], len = S.half * 2, n = Math.floor((len - .7) / sp); if (n < 1) continue; const step = len / n, gable = S.nu !== 0, hh = gable ? (S.nu < 0 ? q.h0 : q.h1) : 1, rows = fl + (gable && hh < .4 && q.ridge - q.eave > 2.6 ? 1 : 0), twin = (x: number, y: number) => { // another volume of the house whose wall lies in front of this one, or in the same plane
        const p = at(x, y, -.3), o = this.at(p[0], p[2], 0, y, q); if (!o) return false; const nu = N[0] * o.ca + N[2] * o.sa, nv = -N[0] * o.sa + N[2] * o.ca, w = at(x, y, 0), dx = w[0] - o.x, dz = w[2] - o.z, u = dx * o.ca + dz * o.sa, v = -dx * o.sa + dz * o.ca, e = Math.abs(nu) > Math.abs(nv) ? o.w / 2 - u * Math.sign(nu) : o.d / 2 - v * Math.sign(nv); return e > .03 || e > -.03 && this.vols.indexOf(o) < this.vols.indexOf(q) }, blocked = (x: number, y: number, d = .5) => { const p = at(x, y, d); return twin(x, y) || !!this.at(p[0], p[2], .1, y, q) || D_ground(p) > y - .55 }, D_ground = (p: V3) => groundY(p[0], p[2])
      const ground = Math.max(q.base, D_ground(at(0, 0, .6)))
      const balc: boolean[] = []; for (let j = 0; j < rows; j++) balc.push(!utility && j > 0 && len > 5 && r(30 + S.i * 5 + j) < (gable ? .5 : .3) && !blocked(0, q.base + j * fh + .4, 1.5) && !blocked(-len * .3, q.base + j * fh + .4, 1.5) && !blocked(len * .3, q.base + j * fh + .4, 1.5))
      for (let j = 0; j < rows; j++) {
        const y = q.base + j * fh + (j ? .92 : .98) + wh / 2, attic = j >= fl, wide = attic ? D * (1 - (y + wh / 2 - q.eave) / (q.ridge - q.eave)) - .5 : 1e9, wd = y + wh / 2 > split || wood
        for (let i = 0; i < n; i++) {
          const x = -len / 2 + (i + .5) * step; if (Math.abs(x) + ww / 2 > Math.min(wide, len / 2 - .25)) continue; const seed = Math.floor(h01(s + j * 37 + i * 101, S.i + 50) * 255), rc = wd ? [96, 70, 48, 0] : [P[0], P[1], P[2], 0]
          if (j === 0 && !door && !utility && i === Math.floor(n * (.3 + .4 * r(40))) && D_ground(at(x, 0, .8)) < q.base + 1.3 && !this.at(at(x, 0, .9)[0], at(x, 0, .9)[2], 0, q.base + 1, q) && (H && !H.door)) { door = true; const g = Math.max(q.base - .3, D_ground(at(x, 0, .5)) + .12), dw = shop ? 1.7 : 1.15, p = at(x, 0, .8); H.door = [p[0], g, p[2]]; const y1 = g + 2.35; b.poly([at(x - dw / 2, g, .03), at(x + dw / 2, g, .03), at(x + dw / 2, y1, .03), at(x - dw / 2, y1, .03)], N, [[-dw / 2, -1.175], [dw / 2, -1.175], [dw / 2, 1.175], [-dw / 2, 1.175]], [7, 0, 0, seed], rc, [dw, 2.35, j]); this.slab(b, at, N, x, dw + .7, g - .5, g + .02, 0, .9, [5, 0, 0, 40], [150, 145, 138, 130]); if (r(41) < .6) this.slab(b, at, N, x, dw + .9, y1 + .22, y1 + .32, 0, 1.05, [2, 0, 0, 80], [96, 70, 48, 130]); continue }
          if (blocked(x, y - wh / 2)) continue; if (utility && (j > 0 || h01(s + i, S.i) < .55)) continue
          if (j === 0 && shop && old && fh > 2.6 && h01(s + i, 60 + S.i) < .75 && !blocked(x, q.base + .9)) { const W8 = Math.min(step - .35, 2.4), y8 = q.base + .55, h8 = Math.min(2.0, fh - .8); if (D_ground(at(x, 0, .5)) < y8 - .2) { b.poly([at(x - W8 / 2, y8, .03), at(x + W8 / 2, y8, .03), at(x + W8 / 2, y8 + h8, .03), at(x - W8 / 2, y8 + h8, .03)], N, [[-W8 / 2, -h8 / 2], [W8 / 2, -h8 / 2], [W8 / 2, h8 / 2], [-W8 / 2, h8 / 2]], [8, 0, 0, seed], rc, [W8, h8, i]); this.windows++; { const g = at(x, 0, 1.8); this.glow.push(g[0], g[2], 4.5, .5) } continue } }
          const w = ww + .22, h = wh + .2; b.poly([at(x - w / 2, y - h / 2, .025), at(x + w / 2, y - h / 2, .025), at(x + w / 2, y + h / 2, .025), at(x - w / 2, y + h / 2, .025)], N, [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], [3, 0, 0, Math.min(255, ws + seed % 55)], rc, [w, h, seed]); this.windows++
          if (shut && !attic && step > w + 1.05) for (const e of [-1, 1]) { const sw = .5, cx = x + e * (w / 2 + sw / 2 + .01); b.poly([at(cx - sw / 2, y - h / 2 + .06, .055), at(cx + sw / 2, y - h / 2 + .06, .055), at(cx + sw / 2, y + h / 2 - .06, .055), at(cx - sw / 2, y + h / 2 - .06, .055)], N, [[0, 0], [sw, 0], [sw, h - .12], [0, h - .12]], [10, 0, 0, seed], [...shut, 0], [sw, h - .12, 0]); for (const d of [-1, 1]) b.poly([at(cx + d * sw / 2, y - h / 2 + .06, 0), at(cx + d * sw / 2, y - h / 2 + .06, .055), at(cx + d * sw / 2, y + h / 2 - .06, .055), at(cx + d * sw / 2, y + h / 2 - .06, 0)], [T[0] * d, 0, T[2] * d], [[0, 0], [.05, 0], [.05, 1], [0, 1]], [6, 0, 0, seed], [...shut, 0]) }
          if (flowers && j > 0 && !balc[j] && h01(s + i * 7 + j, S.i + 70) < .8) { this.slab(b, at, N, x, w * .92, y - h / 2 - .2, y - h / 2 - .02, .05, .25, [2, 0, 0, seed], [92, 60, 38, 110]); const g = h01(i, seed) * .4; this.card(at(x - w * .55, y - h / 2 - .34, .29), [T[0] * w * 1.1, 0, T[2] * w * 1.1], [N[0] * .06, .62, N[2] * .06], 12, g, .55, .82); this.card(at(x - w * .5, y - h / 2 - .12, .14), [T[0] * w, 0, T[2] * w], [N[0] * .14, .44, N[2] * .14], 12, .4 - g, .5, .7) }
        }
        if (balc[j]) { const y0 = q.base + j * fh - .06, bw = Math.min(len + (gable ? 0 : -.6), attic ? Math.max(2.4, wide * 1.7) : 1e9), dp = 1.15, hr = .98, tone = [104, 76, 50, 90 + r(33) * 100], sd = Math.floor(r(34) * 255); this.slab(b, at, N, 0, bw, y0 - .14, y0, 0, dp, [2, 0, 0, sd], tone); const F = (x0: number, o0: number, x1: number, o1: number, n: V3) => { const l = Math.hypot(x1 - x0, o1 - o0); b.poly([at(x0, y0, o0), at(x1, y0, o1), at(x1, y0 + hr, o1), at(x0, y0 + hr, o0)], n, [[0, 0], [l, 0], [l, hr], [0, hr]], [4, 0, 0, sd], tone, [hr, 0, 0]) }; F(-bw / 2, dp - .05, bw / 2, dp - .05, N); F(-bw / 2, 0, -bw / 2, dp - .05, [-T[0], 0, -T[2]]); F(bw / 2, 0, bw / 2, dp - .05, T); this.slab(b, at, N, 0, bw + .06, y0 + hr, y0 + hr + .06, dp - .13, dp + .03, [2, 0, 0, sd], tone)
          for (let x = -bw / 2 + .15; x <= bw / 2; x += Math.max(1.5, (bw - .3) / Math.max(1, Math.round((bw - .3) / 2.6)))) this.slab(b, at, N, x, .13, y0 - .34, y0 - .14, 0, dp * .92, [2, 0, 0, sd], tone)
          if (flowers) for (let x = -bw / 2; x < bw / 2 - .4; x += 1.35) { const w = Math.min(1.4, bw / 2 - x), g = h01(x * 10 | 0, sd) * .4; this.card(at(x, y0 + hr - .55, dp + .1), [T[0] * w, 0, T[2] * w], [N[0] * .08, .74, N[2] * .08], 12, g, .55 * w / 1.4, .85); this.card(at(x, y0 + hr - .22, dp + .02), [T[0] * w, 0, T[2] * w], [-N[0] * .04, .5, -N[2] * .04], 12, .42 - g, .55 * w / 1.4, .72) } }
      }
      if (!utility && old && !wood && r(80 + S.i) < .12 && len > 6 && !blocked(0, q.base + 1.5, .8)) { const hw = Math.min(5, len * .7), hy = Math.min(tall * .8, 5.2); this.card(at(-hw / 2, ground, .09), [T[0] * hw, 0, T[2] * hw], [0, hy, 0], 13) }
      if (q.kind === 5 && S.i === (groundY(...xz(at(0, 0, 3))) < 0 ? S.i : -1) || q.kind === 3 && S.i === 2) { const dw = Math.min(2.6, len * .7), dh = Math.min(2.4, tall * .85), g = Math.max(.2, ground - .1); b.poly([at(-dw / 2, g, .03), at(dw / 2, g, .03), at(dw / 2, g + dh, .03), at(-dw / 2, g + dh, .03)], N, [[-dw / 2, -dh / 2], [dw / 2, -dh / 2], [dw / 2, dh / 2], [-dw / 2, dh / 2]], [7, 0, 0, 100], [96, 70, 48, 0], [dw, dh, 0]) }
    }
    if (q.kind === 13 && /Grub/.test(name) && q.h0 > .9) for (const [x, z, y] of [[1092.5, -14, 19.5], [1104.5, -19.5, 19], [1114.5, -2.5, 22], [1099, 6.5, 19]]) { const t = new Fr(x, z, 1, 0); prism(b, t, 12, 2.5, 2.4, 1, y, [0, 0, 0, 90], WHITE, [1e4, y, 3.9]); prism(b, t, 12, 2.95, 0, y, y + 5.4, [1, 4, 0, 30], [96, 72, 60, 128]) }
  }
  private slab(b: MB, at: (x: number, y: number, o: number) => V3, N: V3, x: number, w: number, y0: number, y1: number, o0: number, o1: number, A: number[], C: number[]) { const T: V3 = [N[2], 0, -N[0]], a = x - w / 2, c = x + w / 2, h = y1 - y0, d = o1 - o0; b.poly([at(a, y0, o1), at(c, y0, o1), at(c, y1, o1), at(a, y1, o1)], N, [[0, 0], [w, 0], [w, h], [0, h]], A, C); b.poly([at(a, y1, o0), at(c, y1, o0), at(c, y1, o1), at(a, y1, o1)], [0, 1, 0], [[0, 0], [w, 0], [w, d], [0, d]], A, C); b.poly([at(a, y0, o0), at(c, y0, o0), at(c, y0, o1), at(a, y0, o1)], [0, -1, 0], [[0, 0], [w, 0], [w, d], [0, d]], A, C); for (const e of [-1, 1]) { const q = e < 0 ? a : c; b.poly([at(q, y0, o0), at(q, y0, o1), at(q, y1, o1), at(q, y1, o0)], [T[0] * e, 0, T[2] * e], [[0, 0], [d, 0], [d, h], [0, h]], A, C) } }
  private lancets(b: MB, f: Fr, q: Vol, W: number, D: number, n = 0, wh = 0, y = 0) { const k = n || Math.max(1, Math.floor(q.w / 4)), h = wh || Math.min(3, (q.eave - q.base) * .55), w = Math.min(1.5, h * .36), yc = y || q.base + (q.eave - q.base) * .55; for (const e of [-1, 1]) for (let i = 0; i < k; i++) { const u = -W + (i + .5) / k * 2 * W, c = f.P(u, yc, e * (D + .03)), N = f.N(0, 0, e), T: V3 = [N[2], 0, -N[0]]; if (this.at(c[0] + N[0], c[2] + N[2], 0, yc, q)) continue; this.pane(b, c, N, T, w, h, 9, 200) } }
  private pane(b: MB, c: V3, N: V3, T: V3, w: number, h: number, k: number, seed: number, C = WHITE) { b.poly([[c[0] - T[0] * w / 2, c[1] - h / 2, c[2] - T[2] * w / 2], [c[0] + T[0] * w / 2, c[1] - h / 2, c[2] + T[2] * w / 2], [c[0] + T[0] * w / 2, c[1] + h / 2, c[2] + T[2] * w / 2], [c[0] - T[0] * w / 2, c[1] + h / 2, c[2] - T[2] * w / 2]], N, [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], [k, 0, 0, seed], C, [k === 11 ? w / 2 : w, h, 1]) }
  towers: { x: number; z: number; y: number; name: string }[] = []
  private churches(b: MB) {
    const wall = (c: number[]) => [c[0], c[1], c[2], 60], E = (y: number, g: number) => [1e4, y, g], cross = (f: Fr, y: number, s: number) => { const A = [6, 0, 0, 9], C = [190, 150, 60, 0]; box(b, f, -.05 * s, .05 * s, y, y + 1.6 * s, -.05 * s, .05 * s, A, C); box(b, f, -.42 * s, .42 * s, y + 1.0 * s, y + 1.12 * s, -.05 * s, .05 * s, A, C); prism(b, f, 8, .2 * s, .2 * s, y - .3 * s, y, A, C) }
    { // Lutheran church by the lake, 1863: pale nave, needle spire at its north-west corner
      const a = 1.3, f = new Fr(19.6, -55.5, Math.cos(a), Math.sin(a)), Q: Vol = { x: 19.6, z: -55.5, ca: f.ca, sa: f.sa, w: 22, d: 12.6, base: 2.7, eave: 14.2, ridge: 22.6, h0: .95, h1: 0, kind: 1, rgb: [92, 94, 98], id: 1355, flat: false }, C = [236, 224, 190]; this.shell(b, Q, 0, 0, 1e4, wall(C), 0, .4, .35); this.lancets(b, f, Q, 11, 6.3, 5, 6.2, 9)
      for (const e of [-1, 1]) for (let i = 0; i <= 5; i++) { const u = -11 + i * 4.4; box(b, f, u - .35, u + .35, 1, 11.2, e > 0 ? 6.3 : -7.1, e > 0 ? 7.1 : -6.3, [0, 0, 0, 40], wall(C), E(11, 3.2)); const y = 11.2; b.poly([f.P(u - .35, y, e * 7.1), f.P(u + .35, y, e * 7.1), f.P(u + .35, y + 1.3, e * 6.3), f.P(u - .35, y + 1.3, e * 6.3)], f.N(0, .8, e), [[0, 0], [.7, 0], [.7, 1.5], [0, 1.5]], [5, 0, 0, 40], [170, 160, 140, 130]) }
      const N = f.N(1, 0, 0), T: V3 = [N[2], 0, -N[0]], P = (y: number, v: number) => f.P(11.03, y, v); this.pane(b, P(10, 0), N, T, 2.2, 7, 9, 210); this.pane(b, P(4.4, 0), N, T, 2, 3.4, 7, 60)
      const t = new Fr(9.2, -64.6, f.ca, f.sa), h = 2.3, w = wall(C), y1 = 27; box(b, t, -h, h, 1, y1, -h, h, [0, 0, 0, 77], w, E(y1, 3.2), 't'); for (const y of [9, 16.5, 23]) box(b, t, -h - .16, h + .16, y, y + .3, -h - .16, h + .16, [5, 0, 0, 30], [214, 202, 172, 160])
      for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = t.N(u, 0, v), k: V3 = [n[2], 0, -n[0]], at = (y: number, o = .03) => t.P(u * (h + o), y, v * (h + o)); this.pane(b, at(12.8), n, k, .9, 3.6, 9, 180); this.pane(b, at(25.2), n, k, 1.5, 3.6, 9, 190); this.pane(b, at(20.6, .06), n, k, 2.1, 2.1, 11, 5); b.poly([t.P(u * (h + .1) - v * h, y1, v * (h + .1) - u * h), t.P(u * (h + .1) + v * h, y1, v * (h + .1) + u * h), t.P(u * (h + .1), y1 + 4.2, v * (h + .1))], n, [[-h, 0], [h, 0], [0, 4.2]], [0, 0, 0, 77], w, E(y1 + 4, 3)) }
      for (const u of [-1, 1]) for (const v of [-1, 1]) { const c = new Fr(...xz(t.P(u * h * .96, 0, v * h * .96)), f.ca, f.sa); prism(b, c, 6, .38, .34, 1, y1 + 1.6, [0, 0, 0, 60], w, E(1e4, 3)); prism(b, c, 6, .46, 0, y1 + 1.6, y1 + 5.2, [1, 5, 0, 30], [96, 100, 102, 128]) }
      prism(b, t, 8, 2.42, .05, y1 + .4, 50.5, [1, 5, 0, 20], [98, 104, 106, 128], [0, 0, 0], .5); cross(t, 50.6, .8); this.towers.push({ x: 9.2, z: -64.6, y: 24, name: 'Lutheran church' })
    }
    { // Maria am Berg on its rock terrace: Gothic hall under a huge shingle roof, square tower with a two-step pyramid
      const a = .2, f = new Fr(-37.5, -136.2, Math.cos(a), Math.sin(a)), Q: Vol = { x: -37.5, z: -136.2, ca: f.ca, sa: f.sa, w: 27, d: 15.8, base: 22, eave: 34.2, ridge: 45.4, h0: 0, h1: .55, kind: 1, rgb: [110, 98, 86], id: 1361, flat: false }, C = [226, 219, 203]; this.shell(b, Q, 0, 0, 1e4, wall(C), 0, .5, .4); this.lancets(b, f, Q, 13.5, 7.9, 5, 6.4, 29); box(b, f, -13.5, 13.5, 8, 22, -8.3, 8.3, [5, 0, 0, 90], [168, 160, 148, 130], [0, 0, 0], 'd')
      for (const e of [-1, 1]) for (let i = 0; i <= 5; i++) { const u = -13.5 + i * 5.4; box(b, f, u - .45, u + .45, 18, 31.5, e > 0 ? 7.9 : -9, e > 0 ? 9 : -7.9, [0, 0, 0, 40], wall(C), E(31, 22.5)) }
      const t = new Fr(-40, -126, f.ca, f.sa), h = 3.6, w = wall([222, 214, 196]), y1 = 48; box(b, t, -h, h, 14, y1, -h, h, [0, 0, 0, 33], w, E(y1, 23), 't'); for (const y of [31, 40]) box(b, t, -h - .14, h + .14, y, y + .28, -h - .14, h + .14, [5, 0, 0, 30], [190, 182, 166, 150])
      for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = t.N(u, 0, v), k: V3 = [n[2], 0, -n[0]], at = (y: number, x = 0, o = .03) => t.P(u * (h + o) - v * x, y, v * (h + o) + u * x); this.pane(b, at(45.4, -1.1), n, k, 1.2, 2.9, 9, 190); this.pane(b, at(45.4, 1.1), n, k, 1.2, 2.9, 9, 190); this.pane(b, at(42.1, 0, .06), n, k, 2.2, 2.2, 11, 5); this.pane(b, at(35), n, k, .7, 1.7, 9, 180) }
      const R = [1, 4, 0, 70], RC = [112, 98, 84, 128], q2 = Math.SQRT2; prism(b, t, 4, (h + .9) * q2, 2.5 * q2, y1 - .5, y1 + 4.4, R, RC, [0, 0, 0], .5); prism(b, t, 4, 1.95 * q2, 1.95 * q2, y1 + 4.2, y1 + 6.2, [2, 0, 0, 30], [96, 74, 54, 120], [0, 0, 0], .5); prism(b, t, 4, 2.75 * q2, .06, y1 + 5.9, y1 + 13.4, R, RC, [0, 0, 0], .5); cross(t, y1 + 13.5, .9); this.towers.push({ x: -40, z: -126, y: 45, name: 'Maria am Berg' })
    }
  }
}
const xz = (p: V3): [number, number] => [p[0], p[2]]
