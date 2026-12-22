// Forest and garden trees. Every laser-measured tree of the village, and forests rebuilt from the measured canopy height:
// real branch meshes close by, multi-angle pictures of them (baked at start) further out.
import { THREE, U, Pass, material, renderer, gl, rt, imageArray, reversed } from './gfx'
import * as D from './data'
import { REG } from './place'
import { pixels, terrU, type Terrain } from './terrain'
import { depthMat, type Shadows } from './shadow'
import type { Engine, Part, Quality } from './engine'

export const folU = { uFol: { value: null as any }, uFolN: { value: null as any } }
const TW = 2048, SLOT = 2048, SLOTS = 768, CH = 256
type V3 = [number, number, number]
const rng = (s: number) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }

// ---- meshes: x, z in crown radii, y in tree heights; every card knows its layer, a random number, sway and shade
class Build {
  p: number[] = []; n: number[] = []; u: number[] = []; a: number[] = []; i: number[] = []
  v(p: V3, n: V3, u: number, v: number, layer: number, rnd: number, sway: number, ao: number) { const l = Math.hypot(...n) || 1; this.p.push(...p); this.n.push(n[0] / l, n[1] / l, n[2] / l); this.u.push(u, v); this.a.push(layer, rnd, sway, ao); return this.p.length / 3 - 1 }
  q(a: number, b: number, c: number, d: number) { this.i.push(a, b, c, b, d, c) }
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('aCard', new THREE.Float32BufferAttribute(this.a, 4)); g.setIndex(this.i); return g }
}
function trunk(b: Build, H: number, R: number, path: V3[], r0: number, r1: number, seg: number) {
  let prev: number[] = []; path.forEach((c, k) => { const t = k / (path.length - 1), r = r0 + (r1 - r0) * t, ring: number[] = []; for (let i = 0; i <= seg; i++) { const a = i / seg * 2 * Math.PI, x = Math.cos(a), z = Math.sin(a); ring.push(b.v([(c[0] + x * r) / R, c[1] / H, (c[2] + z * r) / R], [x, .1, z], i / seg, c[1] * .5, 20, .5, c[1] / H * .3, .75)) } if (k) for (let i = 0; i < seg; i++) b.q(prev[i], prev[i + 1], ring[i], ring[i + 1]); prev = ring })
}
/** Conifer: whorls of drooping boughs. `lod` -1 builds every bough from three smaller sprays, for trees one can touch and for the pictures. */
function spruce(seed: number, lod: number, larch = false) {
  const fine = lod < 0; lod = Math.max(0, lod)
  const H = 25, R = 3.4, r = rng(seed), b = new Build(), low = .05 + .06 * r(); trunk(b, H, R, [[0, -1.5, 0], [0, H * .3, 0], [0, H * .65, 0], [0, H * .97, 0]], .26, .03, lod ? 4 : 7)
  const levels = lod ? 13 : 30, per = lod ? 5 : 6
  for (let l = 0; l < levels; l++) {
    const t0 = ((l + .5) / levels) ** .93, n = Math.max(3, Math.round(per * (1 - t0 * .35)))
    for (let k = 0; k < n; k++) {
      const t = Math.min(.985, Math.max(0, t0 + (r() - .5) * 1.5 / levels)), y = H * (low + (.985 - low) * t), shape = (1 - t) ** .82 * Math.min(1, .62 + t * 2.4)
      const a = (k + r() * .7) / n * 2 * Math.PI + l * 2.4, L = R * (shape * (.62 + .62 * r()) + .085), dx = Math.cos(a), dz = Math.sin(a), rnd = r(), drop = (.42 - .5 * t) * L + .1 * r(), layer = larch ? 15 : r() < .5 ? 0 : 1, tilt = (r() - .5) * .7, bend = (f: number) => y - drop * Math.sin(f * Math.PI * .62) * 1.05 + (t > .55 ? L * f * (t - .55) * 2.2 : 0)
      // a spray starts at `from` along the bough, turned by `turn`, `len` long and `w` to each side
      const spray = (from: number, turn: number, len: number, w: number, S: number, lay: number, rn: number, hang = .24) => {
        const ca = Math.cos(a + turn), sa = Math.sin(a + turn), sx = -sa, sz = ca; let pa = -1, pb = -1
        for (let s = 0; s <= S; s++) { const f = s / S, g = from + (1 - from) * f * (turn ? .55 : 1), x = dx * L * from + ca * len * f, z = dz * L * from + sa * len * f, yy = bend(g) - (turn ? .06 * len * f * f : 0), ao = (.34 + .66 * Math.min(1, (turn ? .35 + from * .4 + f * .5 : g) * 1.15)) * (.62 + .38 * t); const q = (e: number) => b.v([(x + sx * w * e) / R, (yy - Math.abs(e) * w * hang + e * tilt * w * .4 * (hang < .5 ? 1 : 0)) / H, (z + sz * w * e) / R], [ca * .75 + sx * e * .5, .72, sa * .75 + sz * e * .5], e * .5 + .5, 1 - f, lay, rn, .25 + t * .5 + g * .35, ao); const A = q(-1), B = q(1); if (s) b.q(pa, pb, A, B); pa = A; pb = B }
      }
      if (fine && L > .7) { spray(.3, 0, L * .7, L * .3 + .14, 2, layer, rnd); if (!larch) { spray(.02, 0, L * .62, L * .15 + .16, 2, 1 - layer, (rnd + .45) % 1, 1.7); spray(.4, 0, L * .58, L * .13 + .13, 2, layer, (rnd + .15) % 1, 1.6) } for (const e of [-1, 1]) { spray(.1 + .12 * r(), e * (.62 + .2 * r()), L * (.5 + .14 * r()), L * .24 + .12, 1, layer, (rnd + .3 + e * .2) % 1); spray(.42 + .12 * r(), e * (.5 + .2 * r()), L * (.4 + .1 * r()), L * .2 + .1, 1, 1 - Math.min(layer, 1) || (larch ? 15 : 0), (rnd + .6 + e * .15) % 1) } }
      else spray(0, 0, L, L * (lod ? .62 : .5) + .22, lod ? 1 : 2, layer, rnd)
      if (!larch && !fine && t < .9) { const sx = -dz, sz = dx, parts = 1; for (let j = 0; j < parts; j++) { const f0 = j / parts, h = ((lod ? 1.5 : 1.15) * (.4 + .75 * shape) + .2) , at = (f: number) => .1 + .88 * (f0 + f / parts), v = (f: number, dn: number, u: number, w: number) => { const g = at(f); return b.v([dx * L * g / R, (y - drop * Math.sin(g * Math.PI * .62) - dn) / H, dz * L * g / R], [dx * .8 + sx * .6 * (rnd - .5), .3, dz * .8 + sz * .6 * (rnd - .5)], u, w, 3, rnd, .3 + g * .4, (.42 + .5 * g) * (.65 + .35 * t)) }; const A = v(0, j ? 0 : -.06, 0, 0), B = v(1, 0, 1, 0), C = v(0, h, 0, 1), D = v(1, h * .8, 1, 1); b.q(A, B, C, D) } }
    }
  }
  return b.geo()
}
/** Broadleaved crown: separate leaf masses on boughs, so light and gaps are irregular. `lod` -1 is the fine version for the pictures. */
function broad(seed: number, lod: number, kind: number) { // 0 beech, 1 maple, 2 small garden tree, 3 tall ash, 4 broad lime
  const small = kind === 2, H = small ? 8 : 20, R = small ? 2.7 : 4.6, r = rng(seed), b = new Build(), lobes: { c: V3; r: number; f: number }[] = [], base = [.2, .17, .12, .26, .13][kind]
  const n = small ? 13 : [34, 30, 0, 27, 36][kind], cy = H * (base + (1 - base) * .5), hy = H * (1 - base) * .5
  for (let i = 0; i < n; i++) {
    const u = 1 - (i + .3 + .5 * r()) / n * 1.8, a = i * 2.39996 + (r() - .5) * 1.7, s = Math.sqrt(Math.max(0, 1 - u * u)), k = .46 + .42 * r() ** .7, wide = kind === 3 ? .82 + .3 * u : kind === 0 ? 1 - .22 * Math.max(0, u) : kind === 4 ? 1.04 - .3 * Math.max(0, u) : 1
    lobes.push({ c: [Math.cos(a) * s * R * k * wide, cy + u * hy * (.74 + .17 * r()), Math.sin(a) * s * R * k * wide], r: R * (.15 + .2 * r() ** 1.3) * (small ? 1.35 : 1.08), f: .55 + .6 * r() })
  }
  trunk(b, H, R, [[0, -1.2, 0], [.1, H * base, .05], [0, H * .5, .1], [.05, H * .82, 0]], small ? .11 : .27, .04, lod > 0 ? 5 : 8)
  lobes.forEach((o, i) => { if (lod > 0 && i % 4) return; const s = H * (base * .8 + .45 * (o.c[1] / H - base)); trunk(b, H, R, [[0, s, 0], [o.c[0] * .45, s + (o.c[1] - s) * .6, o.c[2] * .45], [o.c[0], o.c[1] + o.r * .3, o.c[2]]], small ? .04 : .085, .015, lod > 0 ? 3 : 5) })
  const N = lod < 0 ? (small ? 620 : 1900) : lod ? (small ? 44 : 84) : (small ? 150 : 430), size = (small ? .74 : 1.12) * (lod < 0 ? .5 : lod ? 1.8 : 1), W: number[] = []; let sum = 0; for (const o of lobes) W.push(sum += o.r * o.r * o.f)
  for (let i = 0; i < N; i++) {
    const pick = r() * sum, o = lobes[W.findIndex(w => w >= pick)], u = r() * 1.85 - .85, a = r() * 2 * Math.PI, s = Math.sqrt(1 - u * u), d: V3 = [Math.cos(a) * s, u, Math.sin(a) * s], k = .5 + .62 * r() ** .7, c: V3 = [o.c[0] + d[0] * o.r * k, o.c[1] + d[1] * o.r * k * .8, o.c[2] + d[2] * o.r * k], ct = [c[0] / R, (c[1] - cy) / hy, c[2] / R] as V3
    // leaf sprays hang outward and a little down
    const f: V3 = [d[0] * .75 + (r() - .5) * 1.2, d[1] * .65 + .4 + (r() - .5) * 1.1, d[2] * .75 + (r() - .5) * 1.2], ax: V3 = [r() - .5, r() * .5 - .1, r() - .5]; let x: V3 = [ax[1] * f[2] - ax[2] * f[1], ax[2] * f[0] - ax[0] * f[2], ax[0] * f[1] - ax[1] * f[0]]; const l = Math.hypot(...x) || 1; x = [x[0] / l, x[1] / l, x[2] / l]; let y: V3 = [f[1] * x[2] - f[2] * x[1], f[2] * x[0] - f[0] * x[2], f[0] * x[1] - f[1] * x[0]]; const m = Math.hypot(...y) || 1; y = [y[0] / m, y[1] / m, y[2] / m]; const fl = Math.hypot(...f) || 1
    const sz = size * (.6 + .7 * r()), rnd = r(), layer = kind === 0 || kind === 4 ? 5 : kind === 3 ? 6 : r() < .7 ? 4 : 6, out = Math.min(1, Math.hypot(ct[0], ct[1] * .9, ct[2])), ao = (.16 + .84 * out ** 1.8) * (.34 + .66 * Math.min(1, (d[1] + .8) / 1.35)) * (.45 + .55 * Math.min(1, k)) * (.66 + .34 * Math.max(0, Math.min(1, ct[1] * .6 + .55)))
    // half of the facing comes from the crown, half from how the spray itself happens to hang
    const nn: V3 = [d[0] * .5 + ct[0] * .38 + f[0] / fl * .5, d[1] * .5 + ct[1] * .22 + .22 + f[1] / fl * .4, d[2] * .5 + ct[2] * .38 + f[2] / fl * .5], q = (e: number, g: number) => b.v([(c[0] + (x[0] * e - y[0] * g + d[0] * .2 * (1 - e * e)) * sz) / R, (c[1] + (x[1] * e - y[1] * g) * sz) / H, (c[2] + (x[2] * e - y[2] * g + d[2] * .2 * (1 - e * e)) * sz) / R], [nn[0] + x[0] * e * .3, nn[1] + x[1] * e * .3, nn[2] + x[2] * e * .3], e * .5 + .5, g * .5 + .5, layer, rnd, .5 + .5 * c[1] / H, ao); const A = q(-1, -1), B = q(1, -1), C = q(-1, 1), E = q(1, 1); b.q(A, B, C, E)
  }
  return b.geo()
}
export const SPECIES = ['Norway spruce', 'Norway spruce', 'Norway spruce', 'Larch', 'Beech', 'Sycamore maple', 'Garden tree', 'Ash', 'Lime']
const make = (s: number, lod: number) => s < 3 ? spruce(11 + s * 7, lod) : s === 3 ? spruce(91, lod, true) : broad(31 + s * 5, lod, s - 4)
const DIM = [[25, 3.4], [25, 3.4], [25, 3.4], [25, 3.4], [20, 4.6], [20, 4.6], [8, 2.7], [20, 4.6], [20, 4.6]]

const TREE = /* glsl */`
uniform highp sampler2D uTrees; uniform vec4 uTR; // near end, far end, -, -
struct Tree{ vec3 p; float h; float r; float sp; float rot; float tint; float rnd; };
Tree tree(float id){ int i=int(id)*2; vec4 a=texelFetch(uTrees,ivec2(i%${TW},i/${TW}),0),b=texelFetch(uTrees,ivec2(i%${TW}+1,i/${TW}),0); Tree t; t.p=a.xyz; t.h=a.w; t.r=b.x; t.sp=floor(b.y); t.rnd=fract(b.y); t.rot=b.z; t.tint=b.w; return t; }
mat2 rotm(float a){ float c=cos(a),s=sin(a); return mat2(c,s,-s,c); }
`
// leaf light: soft wrap, light through the leaves, snow on top, colours of the season
const LEAF = /* glsl */`
vec3 leafTint(float sp,float rnd,float tint,vec3 photo,vec3 c,out float cover){ bool con=sp<3.; bool larch=sp==3.; cover=1.; float L=lum(c); vec3 base=con?c*vec3(.86,1.,.80):c*vec3(.70,.86,.62); float pl=max(lum(photo),.008);
  vec3 pt=clamp(photo/pl,.3,1.7); vec3 ref=con?vec3(.80,1.08,.64):mix(vec3(.92,1.09,.48),vec3(.80,1.12,.55),fract(rnd*9.7)); vec3 ch=mix(ref,pt,.5); ch/=lum(ch); vec3 own=base/max(lum(base),1e-4); base=mix(ch,own,.22)*L*(con?.62:.47)*mix(1.,clamp(pl/.062,.6,1.6),.55)*mix(.82,1.18,rnd); base*=1.+tint*.35;
  if(!con){ float a=sat(uSeason.y*1.5-.5*fract(rnd*7.1)); vec3 au=larch?vec3(.62,.38,.045):mix(mix(vec3(.58,.40,.07),vec3(.50,.20,.05),sq(fract(rnd*3.3))),vec3(.36,.24,.10),fract(rnd*5.7)*.75); base=mix(base,au*(L*2.6+.02),a*.95); base=mix(base,base*vec3(1.25,1.32,.55),uSeason.z*.8); }
  else base=mix(base,base*vec3(1.1,1.18,.75),uSeason.z*.25); return base; }
vec4 leafShade(vec3 alb,vec3 p,vec3 n,vec3 v,float ao,float thick,vec3 key,float sv,float snow){
  float nl=dot(n,uKeyDir); float vl=pow(sat(dot(-v,uKeyDir)),3.); vec3 tr=alb*vec3(1.25,1.35,.6)*thick*(sat(-nl*.7+.45)*.55+vl*1.1); float w=sat((nl+.28)/1.28); vec3 d=key/PI*(alb*w*w*1.18+tr*(1.-snow)*.85); vec3 am=ambient(p,n,sv)*mix(ao,1.,.22)*1.15; vec3 c=alb*am*1.08+tr*am*.3+alb*lampLight(p)*ao; float f=pow(1.-sat(dot(n,v)),4.); c+=shIrr(reflect(-v,n))*.025*f*ao; vec3 h=normalize(v+uKeyDir); d+=key*pow(sat(dot(n,h)),24.)*lum(alb)*.3*ao*(1.+uWet.x*3.); return vec4(c+d,lum(c)/max(lum(c+d),1e-7)); }
`
const NEARV = TREE + /* glsl */`
in vec3 position; in vec3 normal; in vec2 uv; in vec4 aCard; in float aId; uniform sampler2DArray uPhoto; uniform sampler2D uPhotoF; uniform vec2 uFade; out vec3 vP; out vec3 vN; out vec2 vU; flat out vec4 vC; out float vAo; flat out vec4 vT; flat out vec3 vPh; flat out float vTd;
void main(){ Tree t=tree(aId); vTd=distance(uCam,t.p+vec3(0,t.h*.5,0)); mat2 R=rotm(t.rot); vec3 q=position*vec3(t.r,t.h,t.r); q.xz=R*q.xz; vec3 p=t.p+q; float w=aCard.z,ph=uTime.x*(1.1+.5*t.rnd)+t.p.x*.07+t.p.z*.05; float g=uWind.z*(.55+.45*sin(uTime.x*.31+t.p.x*.004-t.p.z*.006)); p.xz+=uWind.xy*g*(position.y*position.y)*t.h*.022*(1.+.7*sin(ph)); p+=vec3(sin(ph*3.1+aCard.y*40.),sin(ph*2.7+aCard.y*61.),cos(ph*3.4+aCard.y*23.))*w*g*.07*step(aCard.x,19.);
  vP=p; vN=vec3(R*normal.xz,normal.y).xzy; vU=uv; vC=aCard; vAo=aCard.w; vT=vec4(t.sp,t.rnd,t.tint,t.h);
  #ifndef DEPTH
  vec2 a=(t.p.xz-uReg[0].xy)/uReg[0].z; vPh=inside(a,.01)>0.?textureLod(uPhoto,vec3(a,0.),3.).rgb:textureLod(uPhoto,vec3(valleyUv(t.p.xz),1.),.5).rgb;
  #endif
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`
const CUT = /* glsl */`uniform sampler2DArray uFol,uFolN; in vec2 vU; flat in vec4 vC; flat in vec4 vT;
bool bare(){ return vC.x<19.&&vT.x>2.5&&vC.y*.92+.04>uSeason.x; }
float leafA(out vec4 c){ if(vC.x>19.){ c=vec4(.42,.37,.33,1.); return 1.; } float l=vC.x; if(bare()) l=vT.x>3.5?7.:15.; c=texture(uFol,vec3(vU,l)); vec2 d=vU*512.; float m=max(0.,.5*log2(max(dot(dFdx(d),dFdx(d)),dot(dFdy(d),dFdy(d))))); if(bare()&&vT.x<3.5) c.a*=.25; return c.a*(1.+m*.28); }
`
const NEARF = CUT + LEAF + /* glsl */`in vec3 vP; in vec3 vN; in float vAo; flat in vec3 vPh; flat in float vTd; uniform vec2 uFade; uniform vec4 uBand; out vec4 o; void main(){ float dist=distance(uCam,vP); float dz=ign(gl_FragCoord.xy); if(uClip>.5&&vP.y<0.) discard; if(dz<smoothstep(uFade.x,uFade.y,dist)) discard; if(dz<smoothstep(uBand.z,uBand.w,vTd)||dz>=smoothstep(uBand.x,uBand.y,vTd)) discard; vec4 c; float a=leafA(c); if(a<.42) discard; vec3 v=(uCam-vP)/dist; vec3 n=normalize(vN); bool bark=vC.x>19.; vec3 alb; float cov;
  if(bark){ float k=vnoise(vec2(vU.x*22.,vP.y*2.5))*.6+vnoise(vec2(vU.x*60.,vP.y*9.))*.4; alb=mix(vec3(.06,.048,.04),vec3(.165,.143,.125),k)*(vT.x>3.5&&vT.x<4.5?1.3:1.); }
  else { vec3 x=texture(uFolN,vec3(vU,bare()?7.:vC.x)).xyz*2.-1.; vec3 q0=dFdx(vP),q1=dFdy(vP); vec2 s0=dFdx(vU),s1=dFdy(vU); float dt=sign(s0.x*s1.y-s1.x*s0.y); vec3 T=normalize((q0*s1.y-q1*s0.y)*dt+1e-6),B=normalize((q1*s0.x-q0*s1.x)*dt+1e-6); n=normalize(n+(T*x.x+B*x.y)*.75); vec3 col=c.rgb*c.rgb; alb=bare()?vec3(.16,.135,.115)*(.6+col.r*3.):leafTint(vT.x,vT.y,vT.z,vPh,col,cov)*(.78+.4*vC.y); }
  float fz=uSnow.w*.5; float sn=bark?0.:sat(max(uSnow.z,fz)*(smoothstep(-.1,.75,n.y+vAo*.35-.2+(vnoise(vU*24.)-.5)*.6)*1.25)); sn*=mix(1.,.22,smoothstep(-.02,.30,-v.y)); alb=mix(alb,vec3(.86,.89,.93),sn); vec3 key=keyLight(vP,n,dz); float sv=skyVis(vP.xz); o=bark?shade(alb,vP,n,v,.95,.03,vAo,sv*.7,key,lampLight(vP)):leafShade(alb,vP,n,v,mix(vAo,1.,sn*.5),bare()?0.:.75,key,sv,sn); }`

// ---- pictures of trees from 8 sides and 8 heights
const NA = 8, NE = 8
const FRAME = /* glsl */`
#define E0 -.14
#define E1 1.5708
vec2 fsize(float h,float r,float el){ float R=r*1.12; return vec2(R,h*.5*abs(cos(el))*1.03+R*abs(sin(el))); }
`
const IMPV = TREE + FRAME + /* glsl */`
in vec3 position; in float aId; uniform sampler2DArray uPhoto; uniform vec3 uFrom; uniform vec2 uFade; out vec3 vP; out vec2 vQ; flat out vec4 vT; flat out vec3 vPh; flat out vec3 vF; flat out vec2 vCS; flat out vec3 vC0;
void main(){ Tree t=tree(aId); vec3 c=t.p+vec3(0,t.h*.5,0);
  #ifdef SUNVIEW
  vec3 d=uKeyDir; float far=0.;
  #else
  vec3 d=normalize(uCam-c); float far=smoothstep(uTR.x,uTR.y,distance(uCam.xz,c.xz)+(t.rnd-.5)*160.);
  #endif
  float el=clamp(asin(clamp(d.y,-1.,1.)),E0,E1); d=normalize(vec3(d.x,0.,d.z)+vec3(1e-5,0,0)); float az=atan(d.z,d.x)-t.rot; vec3 rt=vec3(-d.z,0.,d.x)*-1.,dd=vec3(d.x*cos(el),sin(el),d.z*cos(el)),up=cross(rt,dd)*-1.; if(up.y<0.) up=-up; float s=1.-far; vec2 f=fsize(t.h,t.r,el)*vec2(1.,1.); vec2 q=position.xy; c=t.p+vec3(0,t.h*.5*s,0); vP=c+(rt*q.x*f.x+up*q.y*f.y)*s; vP.xz+=uWind.xy*uWind.z*sq(max(0.,q.y*.5+.5))*t.h*.016*(1.+.6*sin(uTime.x*1.3+t.p.x*.05)); vQ=q*.5+.5; vT=vec4(t.sp,t.rnd,t.tint,t.h); vC0=c; vCS=vec2(cos(t.rot),sin(t.rot)); vF=vec3(fract(az/6.28318530718+1.)*${NA}.,(el-(E0))/(E1-(E0))*${NE - 1}.,t.r); 
  #ifndef DEPTH
  vec2 a=(t.p.xz-uReg[0].xy)/uReg[0].z; vPh=inside(a,.01)>0.?textureLod(uPhoto,vec3(a,0.),3.5).rgb:textureLod(uPhoto,vec3(valleyUv(t.p.xz),1.),.7).rgb;
  #endif
  gl_Position=s<=.02?vec4(0,0,-9.,1.):projectionMatrix*viewMatrix*vec4(vP,1.); }`
const IMPS = /* glsl */`uniform sampler2DArray uIC,uIN; in vec2 vQ; flat in vec4 vT; flat in vec3 vF; vec2 gX,gY; vec3 frame(float dz){ float a=mod(floor(vF.x+dz),${NA}.),e=min(floor(vF.y+fract(dz*5.3+.21)),${NE - 1}.); vec2 g=vec2(${NA}.,${NE}.); gX=dFdx(vQ)/g; gY=dFdy(vQ)/g; return vec3((vec2(a,e)+clamp(vQ,.01,.99))/g,vT.x); }
float impA(vec4 c){ vec2 d=vQ*FRAMEPX; float m=max(0.,.5*log2(max(dot(dFdx(d),dFdx(d)),dot(dFdy(d),dFdy(d))))); return c.a*(1.+m*.3); }
`
const IMPF = IMPS + LEAF + /* glsl */`in vec3 vP; flat in vec3 vPh; flat in vec2 vCS; flat in vec3 vC0; uniform vec2 uFade; out vec4 o; void main(){ float dist=distance(uCam,vP),dz=ign(gl_FragCoord.xy); if(uClip>.5&&vP.y<0.) discard; if(dz>=smoothstep(uFade.x,uFade.y,dist)) discard; vec3 f=frame(fract(dz*3.7+vT.y)); vec4 c=textureGrad(uIC,f,gX,gY); if(impA(c)<.4) discard; vec4 k=textureGrad(uIN,f,gX,gY); vec3 n=k.xyz*2.-1.; n.xz=mat2(vCS.x,vCS.y,-vCS.y,vCS.x)*n.xz; n=normalize(n); float ao=k.w; vec3 v=(uCam-vP)/dist; float cov; vec3 col=c.rgb*c.rgb; bool br=vT.x>2.5&&uSeason.x<.5; vec3 alb=br?mix(vec3(.15,.128,.11),vec3(.2,.175,.155),vT.y)*(.55+lum(col)*4.):mix(leafTint(vT.x,vT.y,vT.z,vPh,col,cov),vec3(.105,.088,.074),smoothstep(.0,.035,c.r-c.g)); ao=pow(ao,1.25);
  float sn=sat(max(uSnow.z,uSnow.w*.5)*smoothstep(-.05,.7,n.y+ao*.35-.2+(h12(floor(vQ*40.))-.5)*.16)*1.15); alb=mix(alb,vec3(.78,.81,.86),sn*.86); vec3 q=vP+uKeyDir*vF.z*.55; vec3 key=keyColor(vP.y)*terrainSun(vP)*cloudSun(vP); if(dist<1450.) key*=mix(csm(q,n,dz),1.,.12); float sv=skyVis(vP.xz); o=leafShade(alb,vP,n,v,mix(ao,1.,sn*.5),br?0.:.6,key,sv,sn); }`

export class Trees implements Part {
  tex!: THREE.Texture; raw!: WebGLTexture; main: THREE.Object3D[] = []; mirror: THREE.Object3D[] = []; count = new Int32Array(SLOTS); box = new Float32Array(SLOTS * 6); key: (string | null)[] = Array(SLOTS).fill(null); used = new Float64Array(SLOTS); map = new Map<string, number>(); data = new Float32Array(SLOTS * SLOT * 2 * 4)
  core = new Map<string, number[][]>(); near: { s: number; lod: number; g: THREE.InstancedBufferGeometry; a: THREE.InstancedBufferAttribute; n: number }[] = []; views: Record<string, { g: THREE.InstancedBufferGeometry; a: THREE.InstancedBufferAttribute; n: number }> = {}; q: Quality; atlas!: THREE.WebGLArrayRenderTarget[]; season = -9; uTrees = { value: null as any }; uTR = { value: new THREE.Vector4() }; fade = { value: new THREE.Vector2() }; con!: { n: number; data: Uint8Array }; avoid: (x: number, z: number) => boolean = () => false; clear: (x: number, z: number) => boolean = () => false; band: THREE.Vector4[] = []; free: (x: number, z: number) => boolean = () => true; queue: string[] = []; F: number
  constructor(public T: Terrain, public E: Engine) { this.q = E.q; this.F = this.q.name === 'high' ? 160 : this.q.name === 'medium' ? 128 : 96 }
  async load() {
    const [fc, fa, fn, bin, con, can] = await Promise.all([D.strip('foliage_c.avif'), D.strip('foliage_a.webp'), D.strip('foliage_n.avif'), D.bin('trees_core.bin'), D.image('conifer.webp'), D.image('canopy.webp')])
    // merge colour and cut-out into one array
    const A = imageArray(fc), B = imageArray(fa); folU.uFolN.value = imageArray(fn, { aniso: 4 })
    const F = new THREE.WebGLArrayRenderTarget(512, 512, 16, { type: THREE.UnsignedByteType, depthBuffer: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, anisotropy: 4 }), pm = new Pass(`uniform sampler2DArray uA,uB; uniform float uL; out vec4 o; void main(){ vec3 c=texture(uA,vec3(vUv,uL)).rgb; o=vec4(pow(c,vec3(1.1)),texture(uB,vec3(vUv,uL)).r); }`, { uA: { value: A }, uB: { value: B }, uL: { value: 0 } })
    for (let i = 0; i < 16; i++) { pm.u.uL.value = i; F.texture.generateMipmaps = i === 15; pm.render(F as any, i) } folU.uFol.value = F.texture
    this.con = pixels(con, 1024); this.can = pixels(can, 4096)
    const v = new DataView(bin), n = bin.byteLength / 8
    for (let i = 0; i < n; i++) { const o = i * 8, x = v.getUint16(o, true) / 31.9 + REG.core.x, z = v.getUint16(o + 2, true) / 31.9 + REG.core.z, h = v.getUint8(o + 4) / 5, r = v.getUint8(o + 5) / 30, c = v.getUint8(o + 6) / 255, t = (v.getUint8(o + 7) - 128) / 90, k = `${Math.floor(x / CH)},${Math.floor(z / CH)}`; let a = this.core.get(k); if (!a) this.core.set(k, a = []); a.push([x, z, h, r, c, t]) }
    this.raw = gl.createTexture()!; renderer.state.activeTexture(gl.TEXTURE0); renderer.state.bindTexture(gl.TEXTURE_2D, this.raw); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, TW, SLOTS * SLOT * 2 / TW); for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST); renderer.state.unbindTexture(); this.uTrees.value = new THREE.ExternalTexture(this.raw)
    this.uTR.value.set(this.q.tree * .82, this.q.tree, 0, 0); this.fade.value.set(this.q.treeNear * .82, this.q.treeNear)
    this.meshes()
  }
  can!: { n: number; data: Uint8Array }
  canopyAt(x: number, z: number) { const n = this.can.n, i = Math.floor((x - REG.valley.x) / REG.valley.extent * n), j = Math.floor((z - REG.valley.z) / REG.valley.extent * n); return i < 0 || j < 0 || i >= n || j >= n ? 0 : this.can.data[j * n + i] / 255 * 42 }
  private inst(base: THREE.BufferGeometry, cap: number) { const g = new THREE.InstancedBufferGeometry(); g.index = base.index; for (const k in base.attributes) g.setAttribute(k, base.attributes[k]); const a = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute; g.setAttribute('aId', a); g.instanceCount = 0; return { g, a, n: 0 } }
  geos: THREE.BufferGeometry[][] = []
  meshes() {
    const u = { ...folU, ...terrU, uTrees: this.uTrees, uTR: this.uTR, uFade: this.fade }, sh: Shadows = this.E.shadows
    const N = this.q.treeNear, F1 = N * .15, F2 = N * .2, M1 = N * .29, M2 = N * .37; this.band = [new THREE.Vector4(-2, -1, F1, F2), new THREE.Vector4(F1, F2, M1, M2), new THREE.Vector4(M1, M2, 1e5, 2e5)]; const nm = this.band.map(b => material({ vs: NEARV, fs: NEARF, u: { ...u, uBand: { value: b } }, side: THREE.DoubleSide })), nd = depthMat('#define DEPTH 1\n' + NEARV, CUT + '//MAIN vec4 c; if(leafA(c)<.42) discard;', u)
    this.geos = SPECIES.map((_, s) => [make(s, 0), make(s, 1), make(s, -1)]); const mk = (g: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; return o }
    SPECIES.forEach((_, s) => { for (let lod = 0; lod < 3; lod++) { const i = { s, lod, ...this.inst(this.geos[s][[2, 0, 1][lod]], [120, 320, 900][lod]) }; this.near.push(i); this.main.push(mk(i.g, nm[lod])) } const c = this.inst(this.geos[s][1], 900); (this as any)['c' + s] = c; sh.add(mk(c.g, nd), 0, 1) })
    // bake the pictures
    const F = this.F, o = { type: THREE.UnsignedByteType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, anisotropy: 2 } as const
    this.atlas = [new THREE.WebGLArrayRenderTarget(F * NA, F * NE, SPECIES.length, { ...o, depthBuffer: true }), new THREE.WebGLArrayRenderTarget(F * NA, F * NE, SPECIES.length, { ...o, depthBuffer: true })]
    const quad = new THREE.PlaneGeometry(2, 2), iu = { ...terrU, uTrees: this.uTrees, uTR: this.uTR, uFade: this.fade, uIC: { value: this.atlas[0].texture }, uIN: { value: this.atlas[1].texture } }, def = { FRAMEPX: F + '.' }
    const im = material({ vs: IMPV, fs: IMPF, u: iu, def, side: THREE.DoubleSide }), id = depthMat(`#define DEPTH 1\n#define SUNVIEW 1\n` + IMPV, IMPS + '//MAIN if(impA(textureGrad(uIC,frame(vT.y),gX,gY))<.4) discard;', iu, { def })
    const V = (n: string, cap: number) => this.views[n] = this.inst(quad, cap); this.main.push(mk(V('main', 420000).g, im)); this.mirror.push(mk(V('mirror', 260000).g, im)); sh.add(mk(V('s2', 60000).g, id), 2, 2); sh.add(mk(V('s3', 200000).g, id), 3, 3)
    this.bakeCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.bakeScene = new THREE.Scene(); this.bakeScene.matrixWorldAutoUpdate = false
    const bv = `in vec3 position; in vec3 normal; in vec2 uv; in vec4 aCard; uniform vec2 uDim; out vec3 vN; out vec2 vU; flat out vec4 vC; flat out vec4 vT; out float vAo; uniform float uSp; void main(){ vec3 p=position*uDim.yxy; vN=normal; vU=uv; vC=aCard; vAo=aCard.w; vT=vec4(uSp,0,0,0); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`
    const bf = (n: number) => CUT + `in vec3 vN; in float vAo; out vec4 o; void main(){ vec4 c; if(leafA(c)<.42) discard; vec3 n=normalize(vN); if(vC.x<19.){ vec3 x=texture(uFolN,vec3(vU,bare()?7.:vC.x)).xyz*2.-1.; n=normalize(n+vec3(x.x,x.y*.5,x.x*x.y)*.8); c.rgb*=.78+.4*vC.y; } ${n ? 'o=vec4(n*.5+.5,vAo);' : 'o=vec4(c.rgb,1.);'} }`
    const bu = { ...folU, uDim: { value: new THREE.Vector2() }, uSp: { value: 0 } }; this.bakeMat = [0, 1].map(n => material({ vs: bv, fs: bf(n), u: bu, side: THREE.DoubleSide })); this.bakeU = bu
  }
  bakeCam!: THREE.OrthographicCamera; bakeScene!: THREE.Scene; bakeMat!: THREE.RawShaderMaterial[]; bakeU: any
  /** Photograph every species from all sides; again when leaves come or go. */
  bake() {
    const F = this.F, c = this.bakeCam; (c as any)._reversedDepth = reversed()
    for (let k = 0; k < 2; k++) for (let s = 0; s < SPECIES.length; s++) {
      const [H, R] = DIM[s], t = this.atlas[k], m = new THREE.Mesh(this.geos[s][2], this.bakeMat[k]); m.frustumCulled = false; this.bakeScene.clear(); this.bakeScene.add(m); this.bakeU.uDim.value.set(H, R); this.bakeU.uSp.value = s; t.texture.generateMipmaps = false
      t.scissorTest = false; t.viewport.set(0, 0, F * NA, F * NE); renderer.setRenderTarget(t, s); renderer.setClearColor(k ? 0x80ff80 : s < 3 ? 0x4c5a34 : 0x5a6a2c, k ? .85 : 0); renderer.clear(true, true, false)
      for (let e = 0; e < NE; e++) for (let a = 0; a < NA; a++) {
        const el = -.14 + e / (NE - 1) * (Math.PI / 2 + .14), az = a / NA * 2 * Math.PI, d = new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)), rr = R * 1.12, hh = H * .5 * Math.abs(Math.cos(el)) * 1.03 + rr * Math.abs(Math.sin(el))
        c.left = -rr; c.right = rr; c.top = hh; c.bottom = -hh; c.near = 1; c.far = 80; c.position.set(0, H / 2, 0).addScaledVector(d, 40); c.up.set(0, 1, 0); if (el > 1.55) c.up.set(-Math.cos(az), 0, -Math.sin(az)); c.lookAt(0, H / 2, 0); c.updateProjectionMatrix(); c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert()
        t.viewport.set(a * F, e * F, F, F); renderer.setRenderTarget(t, s); if (s === SPECIES.length - 1 && e === NE - 1 && a === NA - 1) t.texture.generateMipmaps = true; renderer.render(this.bakeScene, c)
      }
    }
    renderer.setClearColor(0, 0); this.season = U.uSeason.value.x
  }
  prepare() { if (Math.abs(U.uSeason.value.x - this.season) > .12 || (U.uSeason.value.x !== this.season && (U.uSeason.value.x === 0 || U.uSeason.value.x === 1))) this.bake(); this.stream() }
  private gen(cx: number, cz: number) {
    const out: number[] = [], k = `${cx},${cz}`, C = REG.core, r = rng(cx * 73856093 ^ cz * 19349663), x0 = cx * CH, z0 = cz * CH, inCore = (x: number, z: number) => x > C.x && z > C.z && x < C.x + C.extent && z < C.z + C.extent; let lo = 1e9, hi = -1e9
    const put = (x: number, z: number, h: number, rad: number, con: number, tint: number) => { if (out.length >= SLOT * 8) return; const y = D.groundY(x, z); if (y < .15) return; let s: number; const q = r(); if (y > 850 && con > .3 && q < (y - 850) / 1500) s = 3; else if (con > r()) s = Math.floor(r() * 3); else { const k = r(); s = h < 9.5 ? 6 : k < .36 ? 4 : k < .58 ? 5 : k < .78 ? 7 : 8 } const R = s < 4 ? Math.max(rad * .82, h * .075 + .45) : Math.max(rad, h * .16 + .6); out.push(x, y - .15, z, h, Math.min(R, h * .5), s + .02 + r() * .96, r() * 6.283, tint); lo = Math.min(lo, y); hi = Math.max(hi, y + h) }
    const own = this.core.get(k) || [], occ = new Uint8Array(68 * 68)
    for (const t of own) { if (this.clear(t[0], t[1])) continue; put(t[0], t[1], t[2], t[3], t[4] > .5 ? 1 : 0, t[5]); const q = Math.max(1.6, t[3] * .85), i0 = Math.floor((t[0] - x0 - q) / 4) + 2, i1 = Math.floor((t[0] - x0 + q) / 4) + 2, j0 = Math.floor((t[1] - z0 - q) / 4) + 2, j1 = Math.floor((t[1] - z0 + q) / 4) + 2; for (let j = Math.max(0, j0); j <= Math.min(67, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(67, i1); i++) occ[j * 68 + i] = 1 }
    const V = REG.valley; if (x0 + CH > V.x && z0 + CH > V.z && x0 < V.x + V.extent && z0 < V.z + V.extent) {
      const g = 5.4, n = Math.floor(CH / g), o: [number, number][] = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) o.push([i, j]); for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)), t = o[i]; o[i] = o[j]; o[j] = t }
      for (const [i, j] of o) { const x = x0 + (i + .5 + (r() - .5) * .95) * g, z = z0 + (j + .5 + (r() - .5) * .95) * g; const q = r(); let c = this.canopyAt(x, z); if (c < 2.6) continue; if (inCore(x, z)) { if (c < 7 || occ[(Math.floor((z - z0) / 4) + 2) * 68 + Math.floor((x - x0) / 4) + 2] || this.avoid(x, z)) continue; c *= .62 + .3 * r() } const cp = this.con.data[Math.min(1023, Math.floor((z - V.z) / V.extent * 1024)) * 1024 + Math.min(1023, Math.floor((x - V.x) / V.extent * 1024))] / 255, con = cp > r() ? 1 : 0, rad = con ? .085 * c + .7 : .17 * c + .6; if (q > g * g * 1.15 / (rad * rad * 2) || this.clear(x, z)) continue; put(x, z, c * (.86 + .28 * r()), rad * (.85 + .3 * r()), con, (r() - .5) * .5) }
      // young trees and shrubs under and at the edge of the wood, where the village can see them
      if (x0 + CH > C.x && z0 + CH > C.z && x0 < C.x + C.extent && z0 < C.z + C.extent) for (let z = z0 + 3; z < z0 + CH; z += 6.4) for (let x = x0 + 3; x < x0 + CH; x += 6.4) { if (r() > .62) continue; const px = x + (r() - .5) * 6, pz = z + (r() - .5) * 6, c = this.canopyAt(px, pz); if (c < 5 || this.avoid(px, pz) || !this.free(px, pz) || this.clear(px, pz)) continue; const h = 1.7 + 3.4 * r() ** 1.6; put(px, pz, h, h * (.42 + .2 * r()), r() < .12 ? 1 : 0, (r() - .5) * .5 - .12) }
    }
    return { out, lo, hi }
  }
  /** Keep forest chunks loaded around the camera, nearest first. */
  stream(budget = 5) {
    const c = U.uCam.value, R = this.q.tree + CH, x = Math.floor(c.x / CH), z = Math.floor(c.z / CH), n = Math.ceil(R / CH), f = this.E.frame, want: [number, number, number][] = []
    for (let j = z - n; j <= z + n; j++) for (let i = x - n; i <= x + n; i++) { const d = Math.hypot((i + .5) * CH - c.x, (j + .5) * CH - c.z); if (d > R) continue; const s = this.map.get(`${i},${j}`); if (s !== undefined) this.used[s] = f; else want.push([d, i, j]) }
    want.sort((a, b) => a[0] - b[0]); this.pending = want.length
    const t0 = performance.now(); for (const [, i, j] of want.slice(0, budget)) {
      let s = -1, old = Infinity; for (let k = 0; k < SLOTS; k++) { if (this.key[k] === null) { s = k; break } if (this.used[k] < old) { old = this.used[k]; s = k } } if (this.key[s] !== null) this.map.delete(this.key[s]!)
      const k = `${i},${j}`, g = this.gen(i, j); this.key[s] = k; this.map.set(k, s); this.used[s] = f; this.count[s] = g.out.length / 8; this.box.set([i * CH - 4, g.lo - 2, j * CH - 4, i * CH + CH + 4, g.hi + 2, j * CH + CH + 4], s * 6)
      const o = s * SLOT * 8; this.data.set(g.out, o); const rows = Math.ceil(g.out.length / 4 / TW); if (rows) { renderer.state.activeTexture(gl.TEXTURE0); renderer.state.bindTexture(gl.TEXTURE_2D, this.raw); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, s * SLOT * 2 / TW, TW, rows, gl.RGBA, gl.FLOAT, this.data, o); renderer.state.unbindTexture() } this.version++
      if (performance.now() - t0 > 6 && budget < 100) break
    }
  }
  pending = 0; version = 0
  private commit(v: { g: THREE.InstancedBufferGeometry; a: THREE.InstancedBufferAttribute; n: number }, n: number) { v.g.instanceCount = n; v.n = n; if (n) { v.a.clearUpdateRanges(); v.a.addUpdateRange(0, n); v.a.needsUpdate = true } }
  view(cam: THREE.PerspectiveCamera, vp: THREE.Matrix4, pass: 'main' | 'mirror') {
    const F = frustum(vp), c = U.uCam.value, cy = Math.abs(c.y), V = this.views[pass], A = V.a.array as Float32Array, near = this.q.treeNear, far = this.q.tree * (pass === 'main' ? 1 : .8), thin = pass === 'main' ? 1 : .6; let n = 0; if (pass === 'main') for (const o of this.near) o.n = 0
    for (let s = 0; s < SLOTS; s++) {
      const m = this.count[s]; if (!m || this.key[s] === null) continue; const b = s * 6, B = this.box, dx = Math.max(B[b] - c.x, 0, c.x - B[b + 3]), dz = Math.max(B[b + 2] - c.z, 0, c.z - B[b + 5]), dy = Math.max(B[b + 1] - cy, 0, cy - B[b + 4]), d = Math.hypot(dx, dz); if (d > far + 100 || !inFrustum(F, B, b)) continue
      const o = s * SLOT, dd = Math.hypot(d, dy)
      if (pass === 'mirror' || dd > near) { const k = Math.min(m, Math.ceil(m * (d > 1300 ? thin * .85 : thin)), A.length - n); for (let i = 0; i < k; i++) A[n++] = o + i; continue }
      const T = this.data; for (let i = 0; i < m; i++) { const q = (o + i) * 8, x = T[q] - c.x, y = T[q + 1] + T[q + 3] * .5 - c.y, z = T[q + 2] - c.z, D2 = Math.sqrt(x * x + y * y + z * z), h = T[q + 3]; if (D2 < near + h) { if (sphereOut(F, T[q], T[q + 1] + h * .5, T[q + 2], h * .62)) continue; for (let l = 0; l < 3; l++) { const b = this.band[l]; if (D2 < b.x || D2 > b.w) continue; const N = this.near[Math.floor(T[q + 5]) * 3 + l]; if (N.n < N.a.array.length) (N.a.array as Float32Array)[N.n++] = o + i } } if (D2 > near * .8 - h && n < A.length) A[n++] = o + i }
    }
    this.commit(V, n); if (pass === 'main') for (const o of this.near) this.commit(o, o.n)
  }
  cast(i: number, c: THREE.OrthographicCamera) {
    const r = c.right, P = c.position, k = U.uKeyDir.value, mid = new THREE.Vector3().copy(P).addScaledVector(k, -(r + 880)), T = this.data, vp = new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse), F = frustum(vp, true)
    if (i < 2) { const L = SPECIES.map((_, s) => (this as any)['c' + s]); for (const l of L) l.n = 0; for (let s = 0; s < SLOTS; s++) { const m = this.count[s]; if (!m || this.key[s] === null || !inFrustum(F, this.box, s * 6)) continue; for (let j = 0; j < m; j++) { const o = (s * SLOT + j) * 8; if (sphereOut(F, T[o], T[o + 1] + T[o + 3] * .5, T[o + 2], T[o + 3] * .6)) continue; const l = L[Math.floor(T[o + 5])]; if (l.n < l.a.array.length) l.a.array[l.n++] = s * SLOT + j } } for (const l of L) this.commit(l, l.n); if (i === 0 || true) this.flush(L); return }
    const V = this.views['s' + i], A = V.a.array as Float32Array; let n = 0; void mid
    for (let s = 0; s < SLOTS; s++) { const m = this.count[s]; if (!m || this.key[s] === null || !inFrustum(F, this.box, s * 6)) continue; const q = Math.min(m, A.length - n); for (let j = 0; j < q; j++) A[n++] = s * SLOT + j } this.commit(V, n)
  }
  private flush(_: any[]) { /* three uploads attribute changes at the next draw, which follows at once */ }
}
export function frustum(vp: THREE.Matrix4, ortho = false) { const e = vp.elements, o: number[] = []; for (const [a, s] of [[0, 1], [0, -1], [1, 1], [1, -1]]) { const p = [e[3] + s * e[a], e[7] + s * e[4 + a], e[11] + s * e[8 + a], e[15] + s * e[12 + a]], l = Math.hypot(p[0], p[1], p[2]); o.push(p[0] / l, p[1] / l, p[2] / l, p[3] / l) } if (!ortho) { const l = Math.hypot(e[3], e[7], e[11]); o.push(e[3] / l, e[7] / l, e[11] / l, e[15] / l) } return o }
export function inFrustum(F: number[], B: ArrayLike<number>, b: number) { for (let i = 0; i < F.length; i += 4) if (F[i] * (F[i] > 0 ? B[b + 3] : B[b]) + F[i + 1] * (F[i + 1] > 0 ? B[b + 4] : B[b + 1]) + F[i + 2] * (F[i + 2] > 0 ? B[b + 5] : B[b + 2]) + F[i + 3] < 0) return false; return true }
export function sphereOut(F: number[], x: number, y: number, z: number, r: number) { for (let i = 0; i < F.length; i += 4) if (F[i] * x + F[i + 1] * y + F[i + 2] * z + F[i + 3] < -r) return true; return false }
