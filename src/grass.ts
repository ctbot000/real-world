// Grass, meadow flowers and ferns around the viewer. Patches follow the camera; every blade tuft reads the ground below it.
import { THREE, U, material } from './gfx'
import { groundY } from './data'
import { terrU } from './terrain'
import { folU, frustum, inFrustum } from './trees'
import type { Engine, Part } from './engine'

const VS = /* glsl */`uniform sampler2DArray uPhoto,uSplat;
in vec3 position; in vec2 uv; in vec3 aCell; uniform vec2 uRange; uniform float uCell; out vec3 vP; out vec3 vU; out vec3 vG; flat out vec4 vI; out float vH;
void main(){ vec2 c=aCell.xy+position.xy*uCell; vec3 h=h32(floor(c/uCell+.5)*1.37+11.); vec3 h2=h32(floor(c/uCell+.5)*2.11+57.); vec2 w=c+(h.xy-.5)*uCell*1.3; float d=distance(w,uCam.xz); gl_Position=vec4(0,0,-9,1);
  float inn=smoothstep(uRange.x*.75,uRange.x,d),out_=1.-smoothstep(uRange.y*.7,uRange.y,d); if(min(uRange.x>0.?inn:1.,out_)<h2.z+.001) return;
  vec2 u0=(w-uReg[0].xy)/uReg[0].z; float w0=inside(u0,.01); vec4 g=texture(uGeo,valleyUv(w)); vec3 lo=textureLod(uPhoto,w0>.5?vec3(u0,0.):vec3(valleyUv(w),1.),w0>.5?2.:0.).rgb; vec3 a=vec3(0.),b=vec3(0.); float can=textureLod(uCanopy,valleyUv(w),0.).r*42.;
  float urb=0.; if(w0>0.){ urb=smoothstep(.015,.12,dot(textureLod(uSplat,vec3(u0,0.),5.).rgb,vec3(1.))); a=textureLod(uSplat,vec3(u0,0.),0.).rgb; b=textureLod(uSplat,vec3(u0,1.),0.).rgb; } else { float gr=smoothstep(-.002,.02,lo.g-max(lo.r,lo.b)*.96); b=vec3(gr*step(can,3.),smoothstep(2.,6.,can),0.); }
  float grass=b.r*smoothstep(.45,.8,b.r+.2),wood=b.g; float y=hAt(w); if(y<.12) return; float hx=hAt(w+vec2(.8,0))-y,hz=hAt(w+vec2(0,.8))-y; float steep=length(vec2(hx,hz))/.8; if(steep>1.4) return;
  float road=a.r+a.g+a.b*.7; if(road>.32) return; float k=h2.x; float layer,s; float lush=fbm(w*.09)*.7+fbm(w*.7)*.3; float sn=snowDepth(y);
  if(k<grass*.96){ bool fl=h2.y<.085*smoothstep(.45,.62,fbm(w*.045+3.))*uSeason.x*2.2&&uSeason.y<.5; layer=fl?8.:h2.y>.86-.25*lush?10.:9.; s=(fl?.42:layer>9.5?.50:.27)*(.6+.9*lush)*(.75+.5*h.z); s*=mix(1.,1.45,step(.01,uRange.x))*mix(.92,.40,urb); if(fl) s=max(s,.13); }
  else if(k<grass+wood*.34){ layer=h2.y<.45?6.:9.; if(layer<6.5&&uSeason.x<.3) return; s=(layer<6.5?.34:.17)*(.5+.9*h.z*h.z); }
  else return;
  s*=1.-sat(sn*2.4)*.6; if(h.y<sn*7.) return; float ang=h.z*6.2832+position.z*2.0944; vec2 dr=vec2(cos(ang),sin(ang)); float wd=s*(layer==6.?1.15:layer==9.?1.5:1.1); vec3 p=vec3(w.x+dr.x*uv.x*wd,y+(1.-uv.y)*s-(layer==6.?.42:.03)*s,w.y+dr.y*uv.x*wd); p.y+=(hx*dr.x+hz*dr.y)/.8*uv.x*wd; float top=1.-uv.y; float gust=uWind.z*(.5+.5*sin(uTime.x*1.7+dot(w,uWind.xy)*.35))+.12; p.xz+=(uWind.xy*gust*.42+vec2(sin(uTime.x*3.1+h.x*30.),cos(uTime.x*2.7+h.y*30.))*.05*uWind.z)*s*top*top; p.y-=gust*gust*.1*s*top;
  vP=p; vU=vec3(uv.x+.5,uv.y,layer); vG=lo; vI=vec4(h.x,h2.y,steep,wood); vH=top; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); vec3 nn=normalize(vec3(-hx,.8,-hz)); vI.z=nn.y; }`
const FS = /* glsl */`uniform sampler2DArray uFol,uFolN; in vec3 vP; in vec3 vU; in vec3 vG; flat in vec4 vI; in float vH; out vec4 o;
void main(){ vec4 c=texture(uFol,vU); vec2 d=vU.xy*512.; float m=max(0.,.5*log2(max(dot(dFdx(d),dFdx(d)),dot(dFdy(d),dFdy(d))))); if(c.a*(1.+m*.35)<.4) discard; vec3 v=normalize(uCam-vP); float dz=ign(gl_FragCoord.xy); vec3 col=c.rgb*c.rgb; float L=lum(col);
  vec3 g=vG/max(lum(vG),.01); vec3 gc=mix(vec3(.80,1.16,.42),g,.55*(1.-vI.w)); float gl=clamp(lum(vG),.03,.11); vec3 alb=gc*gl*(.35+L*7.5)*mix(.8,1.2,vI.x); if(vU.z<6.5) alb=mix(alb*.7,col*vec3(.44,.56,.32),.75); else if(vU.z<8.5||vU.z>9.5&&vU.z<10.5){ float s=smoothstep(.02,.16,max(abs(col.r-col.g),abs(col.b-col.g))); alb=mix(alb,col*1.25,s*step(vU.z,8.5)+.25*step(9.5,vU.z)); } alb=mix(alb,lum(alb)*vec3(1.5,1.12,.55),uSeason.w*.75*(.6+.4*vI.x)); alb=mix(alb,alb*vec3(.9,1.2,.6),uSeason.z*.5);
  float ao=mix(.32,1.,sqrt(vH))*mix(1.,.55,vI.w); vec3 n=normalize(vec3(0,1,0)+vec3(vI.x-.5,0.,vI.y-.5)*.5); float sn=sat(snowDepth(vP.y)*9.)*smoothstep(.55,.95,vH)+uSnow.w*.35*vH; alb=mix(alb,vec3(.86,.89,.93),sat(sn)*.85); vec3 key=keyLight(vP+vec3(0,.05,0),vec3(0,1,0),dz)*mix(.55,1.,vH)*mix(1.,.45,vI.w); float bl=pow(sat(dot(-v,uKeyDir)),4.); vec3 t=alb*vec3(1.2,1.3,.55)*bl*key*.35; vec4 r=shade(alb*.86,vP,n,v,.9,.02,ao,skyVis(vP.xz),key,lampLight(vP)); o=vec4(r.rgb+t,r.a); }`

const PN = 10
interface Ring { cell: number; r0: number; r1: number; g: THREE.InstancedBufferGeometry; a: THREE.InstancedBufferAttribute }
export class Grass implements Part {
  main: THREE.Object3D[] = []; rings: Ring[] = []
  constructor(public E: Engine) {
    const q = E.q.name, R = q === 'high' ? [[.34, 0, 34, 3], [.85, 26, 105, 2]] : q === 'medium' ? [[.42, 0, 28, 3], [1.05, 22, 80, 2]] : [[.55, 0, 24, 2]]
    for (const [cell, r0, r1, quads] of R) {
      const p: number[] = [], u: number[] = [], ix: number[] = []; for (let j = 0; j < PN; j++) for (let i = 0; i < PN; i++) for (let k = 0; k < quads; k++) { const o = p.length / 3; for (const [x, y] of [[-.5, 1], [.5, 1], [-.5, 0], [.5, 0]]) { p.push(i, j, k); u.push(x, y) } ix.push(o, o + 1, o + 2, o + 1, o + 3, o + 2) }
      const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix); const a = new THREE.InstancedBufferAttribute(new Float32Array(3 * 1200), 3).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute; g.setAttribute('aCell', a); g.instanceCount = 0
      const m = new THREE.Mesh(g, material({ vs: VS, fs: FS, u: { ...terrU, ...folU, uRange: { value: new THREE.Vector2(r0, r1) }, uCell: { value: cell } }, side: THREE.DoubleSide })); m.frustumCulled = false; this.main.push(m); this.rings.push({ cell, r0, r1, g, a })
    }
  }
  view(_: THREE.PerspectiveCamera, vp: THREE.Matrix4, pass: 'main' | 'mirror') {
    if (pass !== 'main') return; const F = frustum(vp), c = U.uCam.value, h = c.y - groundY(c.x, c.z), B = new Float32Array(6)
    for (const r of this.rings) { const s = r.cell * PN, A = r.a.array as Float32Array, R = r.r1; let n = 0; if (h < R) for (let j = Math.floor((c.z - R) / s); j <= Math.floor((c.z + R) / s); j++) for (let i = Math.floor((c.x - R) / s); i <= Math.floor((c.x + R) / s); i++) { const x = i * s, z = j * s, dx = Math.max(x - c.x, 0, c.x - x - s), dz = Math.max(z - c.z, 0, c.z - z - s), d = Math.hypot(dx, dz); if (d > R || Math.hypot(Math.max(Math.abs(x - c.x), Math.abs(x + s - c.x)), Math.max(Math.abs(z - c.z), Math.abs(z + s - c.z))) < r.r0 * .75) continue; const y = groundY(x + s / 2, z + s / 2); B[0] = x - .5; B[1] = y - s * .9 - .5; B[2] = z - .5; B[3] = x + s + .5; B[4] = y + s * .9 + 1.4; B[5] = z + s + .5; if (y < -3 || !inFrustum(F, B, 0) || n >= 1200) continue; A[n * 3] = x; A[n * 3 + 1] = z; A[n * 3 + 2] = 0; n++ } r.g.instanceCount = n; if (n) { r.a.clearUpdateRanges(); r.a.addUpdateRange(0, n * 3); r.a.needsUpdate = true } }
  }
}
