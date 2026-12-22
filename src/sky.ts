// Physically based atmosphere (after Hillaire 2020): transmittance, multiple scattering and sky-view tables,
// sun and moon as two lights, stars, cirrus, and the ambient light the sky gives to the ground.
import { THREE, U, Pass, rt, material, renderer, readback } from './gfx'
import { STARS } from './stars'

export const ATMO = /* glsl */`
#define RG 6371.
#define RT 6471.
const vec3 bR=vec3(5.802,13.558,33.1)*1e-3,bO=vec3(2.35,1.881,.19)*1e-3;
uniform sampler2D uTrans,uMulti,uSkyV; uniform vec4 uCirrus; uniform vec3 uGlow; uniform vec4 uMoonL;
void medium(float h,out vec3 sR,out float sM,out vec3 ext){ float r=exp(-h/8.),m=exp(-h/1.2)*uAir.x; sR=bR*r; sM=3.996e-3*m; ext=sR+4.44e-3*m+bO*max(0.,1.-abs(h-25.)/15.); }
float topD(float r,float mu){ return max(0.,-r*mu+sqrt(max(0.,r*r*(mu*mu-1.)+RT*RT))); }
bool hitsGround(float r,float mu){ return mu<0.&&r*r*(mu*mu-1.)+RG*RG>=0.; }
float groundD(float r,float mu){ return max(0.,-r*mu-sqrt(max(0.,r*r*(mu*mu-1.)+RG*RG))); }
vec3 transTo(float r,float mu){ float H=sqrt(RT*RT-RG*RG),rho=sqrt(max(0.,r*r-RG*RG)),d=topD(r,mu); float a=RT-r,b=rho+H; float s=smoothstep(-.012,.004,mu+sqrt(max(0.,1.-sq(RG/r)))); return texture(uTrans,vec2((d-a)/(b-a),rho/H)).rgb*s; }
vec3 multi(float r,float mu){ return texture(uMulti,vec2(mu*.5+.5,(r-RG)/(RT-RG))).rgb; }
float phR(float c){ return 3./(16.*PI)*(1.+c*c); }
float phM(float c){ const float g=.8; float a=(1.-g*g)/(4.*PI*pow(1.+g*g-2.*g*c,1.5)); const float k=.35; float b=(1.-k*k)/(4.*PI*pow(1.+k*k-2.*k*c,1.5)); return mix(a,b,.35); }
vec3 marchSky(float r,vec3 rd,int N){ // light from the whole atmosphere along rd, scaled by sun and moon
  float mu=rd.y; float T=hitsGround(r,mu)?groundD(r,mu):topD(r,mu); vec3 L=vec3(0.),th=vec3(1.); float t0=0.; float cs=dot(rd,uSunDir),cm=dot(rd,uMoonDir);
  for(int i=0;i<N;i++){ float a=float(i+1)/float(N); float t1=T*a*a,dt=t1-t0,t=t0+dt*.45; t0=t1; float rr=sqrt(r*r+t*t+2.*r*mu*t),h=rr-RG; vec3 up=vec3(rd.x*t,r+rd.y*t,rd.z*t)/rr; vec3 sR,ex; float sM; medium(h,sR,sM,ex);
    float ms=dot(up,uSunDir),mm=dot(up,uMoonDir); vec3 S=uSunE*(transTo(rr,ms)*(sR*phR(cs)+sM*phM(cs))+multi(rr,ms)*(sR+sM)); if(uMoonE>0.) S+=uMoonE*(transTo(rr,mm)*(sR*phR(cm)+sM*phM(cm))+multi(rr,mm)*(sR+sM));
    vec3 st=exp(-ex*dt); L+=th*(S-S*st)/max(ex,1e-7); th*=st; }
  return L; }
float hz(float r){ return -acos(min(1.,RG/r)); }
vec3 skyDir(vec2 uv,float r){ float a=uv.x*2.*PI,z=hz(r),v=uv.y*2.-1.,e=v>=0.?z+v*v*(PI*.5-z):z-v*v*(PI*.5+z); return vec3(cos(e)*cos(a),sin(e),cos(e)*sin(a)); }
vec2 skyUv(vec3 d,float r){ float z=hz(r),e=asin(clamp(d.y,-1.,1.))-z,v=e>=0.?.5+.5*sqrt(e/(PI*.5-z)):.5-.5*sqrt(-e/(PI*.5+z)); return vec2(fract(atan(d.z,d.x)/(2.*PI)),clamp(v,.5/144.,1.-.5/144.)); }
vec3 skyLut(vec3 d){ vec2 uv=skyUv(d,RG+.508+max(uCam.y,1.)*.001); vec2 s=vec2(256.,144.); // wrap in azimuth by hand
  float x=uv.x*s.x-.5,f=fract(x),i=floor(x); vec3 a=texture(uSkyV,vec2((mod(i,s.x)+.5)/s.x,uv.y)).rgb,b=texture(uSkyV,vec2((mod(i+1.,s.x)+.5)/s.x,uv.y)).rgb; return mix(a,b,f)+uGlow*(1.+.6*(1.-abs(d.y))); }
float cirrusD(vec2 p){ vec2 q=p*.00011+uCirrus.yz; float w=fbm(q*.55+3.),a=fbm(vec2(q.x*.7+q.y*.5,q.y*2.6-q.x*.9)+w*1.8),b=fbm(vec2(q.x*2.2+q.y,q.y*7.-q.x*3.)+a*2.); return sat((a*.72+b*.38-1.+uCirrus.x*.62))*2.2*smoothstep(.2,.75,w+uCirrus.x*.45); }
vec3 skyFull(vec3 d,bool disc){ // everything behind the clouds
  vec3 c=skyLut(d); float up=smoothstep(-.02,.0,d.y-hz(RG+.508+uCam.y*.001)); vec3 T=transTo(RG+.508+uCam.y*.001,d.y);
  if(disc){ float cs=dot(d,uSunDir); float a=acos(min(cs,1.)); float r=.00467; if(a<r*1.3){ float k=sqrt(max(0.,1.-sq(a/r))); c+=min(uSunE*T*14000.*(.4+.6*k)*smoothstep(r,r*.93,a),vec3(6e3)); }
    float cm=dot(d,uMoonDir); float mr=uMoonL.w; if(cm>cos(mr*1.2)){ vec3 x=normalize(cross(vec3(0,1,0),uMoonDir)),y=cross(uMoonDir,x); vec2 q=vec2(dot(d,x),dot(d,y))/mr; float rr=dot(q,q); if(rr<1.){ vec3 n=normalize(q.x*x+q.y*y-uMoonDir*sqrt(1.-rr)); float lit=smoothstep(-.02,.12,dot(n,uMoonL.xyz)); float m=.55+.45*smoothstep(.32,.62,fbm(q*2.1+11.)+.22*fbm(q*7.)); c=mix(c,c*.6+T*m*(lit*.9+.012)*uMoonE*2600.,smoothstep(1.,.93,rr)); } } }
  if(d.y>.02&&uCirrus.x>0.){ float t=(9200.-uCam.y)/d.y; if(t<150000.){ float k=cirrusD(uCam.xz+d.xz*t)*smoothstep(.02,.12,d.y); float cs=dot(d,uKeyDir); vec3 l=keyColor(9000.)*(.055+.5*phM(cs))+shIrr(vec3(0,1,0))*.9; c=mix(c,l,sat(1.-exp(-k*1.15))*.85); } }
  return c*up+c*(1.-up)*.6; }
`

const sky: Record<string, { value: any }> = { uTrans: { value: null }, uMulti: { value: null }, uSkyV: { value: null }, uCirrus: { value: new THREE.Vector4(0, 0, 0, 0) }, uGlow: { value: new THREE.Vector3() }, uMoonL: { value: new THREE.Vector4(0, 0, 1, .0062) } }
export const skyU = sky

// the same clear-air model on the CPU, for the colour of direct light
export function transmittance(altKm: number, mu: number, haze: number, out = new THREE.Vector3()) {
  const RG = 6371, RT = 6471, r = RG + altKm; if (mu < 0 && r * r * (mu * mu - 1) + RG * RG >= 0) return out.set(0, 0, 0)
  const T = -r * mu + Math.sqrt(Math.max(0, r * r * (mu * mu - 1) + RT * RT)), N = 48; let a = 0, b = 0, c = 0, t0 = 0
  for (let i = 1; i <= N; i++) { const q = i / N, t1 = T * q * q, dt = t1 - t0, t = t0 + dt / 2; t0 = t1; const h = Math.sqrt(r * r + t * t + 2 * r * mu * t) - RG, R = Math.exp(-h / 8), M = 4.44e-3 * haze * Math.exp(-h / 1.2), O = Math.max(0, 1 - Math.abs(h - 25) / 15); a += dt * (5.802e-3 * R + M + 2.35e-3 * O); b += dt * (13.558e-3 * R + M + 1.881e-3 * O); c += dt * (33.1e-3 * R + M + .19e-3 * O) }
  return out.set(Math.exp(-a), Math.exp(-b), Math.exp(-c))
}

export class Sky {
  night = { uEq: { value: new THREE.Matrix3() }, uStar: { value: 0 } }
  trans = rt(256, 64); multi = rt(32, 32); view = rt(256, 144)
  env = new THREE.WebGLCubeRenderTarget(64, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter })
  probe = rt(24, 12, { type: THREE.FloatType, filter: THREE.NearestFilter })
  pT: Pass; pM: Pass; pV: Pass; pE: Pass; pP: Pass; draw: THREE.Scene; stars: THREE.Points; haze = -1; face = 0; buf = new Float32Array(24 * 12 * 4); busy = false; ready = false; faces: THREE.Vector3[][]
  constructor(cloudLib: string, cloudU: any) {
    sky.uTrans.value = this.trans.texture; sky.uMulti.value = this.multi.texture; sky.uSkyV.value = this.view.texture; U.uEnv.value = this.env.texture
    const noT = { ...sky, uTrans: { value: null }, uMulti: { value: null } }
    this.pT = new Pass(ATMO + `out vec4 o; void main(){ float H=sqrt(RT*RT-RG*RG),rho=H*vUv.y,r=sqrt(rho*rho+RG*RG),a=RT-r,b=rho+H,d=a+vUv.x*(b-a),mu=d<=0.?1.:clamp((H*H-rho*rho-d*d)/(2.*r*d),-1.,1.); vec3 s=vec3(0.); const int N=48; for(int i=0;i<N;i++){ float t=(float(i)+.5)/float(N)*d,h=sqrt(r*r+t*t+2.*r*mu*t)-RG; vec3 q,e; float m; medium(h,q,m,e); s+=e; } o=vec4(exp(-s*d/float(N)),1.); }`, noT)
    this.pM = new Pass(ATMO + `out vec4 o; void main(){ float r=RG+.01+vUv.y*(RT-RG-.02),ms=vUv.x*2.-1.; vec3 sd=vec3(sqrt(max(0.,1.-ms*ms)),ms,0.); vec3 L=vec3(0.),F=vec3(0.); const int D=8;
      for(int i=0;i<D;i++)for(int j=0;j<D;j++){ float th=2.*PI*(float(i)+.5)/float(D),c=1.-2.*(float(j)+.5)/float(D),s=sqrt(1.-c*c); vec3 d=vec3(s*cos(th),c,s*sin(th)); bool g=hitsGround(r,c); float T=g?groundD(r,c):topD(r,c); vec3 tr=vec3(1.); float dt=T/20.;
        for(int k=0;k<20;k++){ float t=(float(k)+.5)*dt,rr=sqrt(r*r+t*t+2.*r*c*t); vec3 up=vec3(d.x*t,r+c*t,d.z*t)/rr; vec3 sR,ex; float sM; medium(rr-RG,sR,sM,ex); vec3 sc=sR+sM,st=exp(-ex*dt),I=(1.-st)/max(ex,1e-7); L+=tr*sc*transTo(rr,dot(up,sd))*I/(4.*PI); F+=tr*sc*I/(4.*PI)*4.*PI/(4.*PI); tr*=st; }
        if(g){ vec3 up=vec3(d.x*T,r+c*T,d.z*T)/RG; float m=dot(up,sd); L+=tr*transTo(RG+.01,m)*max(m,0.)*.25/PI; } }
      L/=float(D*D); F/=float(D*D); o=vec4(L/(1.-F*4.*PI/(4.*PI)),1.); }`, { ...sky, uMulti: { value: null } })
    this.pV = new Pass(ATMO + `out vec4 o; void main(){ float r=RG+.508+max(uCam.y,1.)*.001; o=vec4(marchSky(r,skyDir(vUv,r),32),1.); }`, { ...sky, uSkyV: { value: null } })
    const cu = { ...sky, ...cloudU, uF: { value: new THREE.Vector3() }, uR: { value: new THREE.Vector3() }, uUp: { value: new THREE.Vector3() } }
    this.pE = new Pass(ATMO + cloudLib + `uniform vec3 uF,uR,uUp; out vec4 o; void main(){ vec2 q=vUv*2.-1.; vec3 d=normalize(uF+uR*q.x+uUp*q.y); vec3 e=vec3(d.x,max(d.y,mix(.03,.24,smoothstep(1500.,300.,uCam.y))),d.z); e=normalize(e); vec3 c=skyFull(e,false); vec4 k=cloudLite(uCam,e); c=c*k.a+k.rgb;
      if(d.y<0.){ vec3 g=(shIrr(vec3(0,1,0))+keyColor(0.)*max(uKeyDir.y,0.)/PI*.6)*mix(vec3(.045,.055,.04),vec3(.45,.48,.52),sat(uSnow.x*6.)*.8); c=mix(c*.55,g,smoothstep(0.,-.12,d.y)); } o=vec4(min(c,vec3(200.)),1.); }`, { ...cu, uEnv: { value: null } })
    this.pP = new Pass(`out vec4 o; void main(){ float a=vUv.x*2.*PI,y=vUv.y,s=sqrt(1.-y*y); o=vec4(textureLod(uEnv,vec3(s*cos(a),y,s*sin(a)),2.).rgb,1.); }`)
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
    this.faces = [[V(1, 0, 0), V(0, 0, -1), V(0, -1, 0)], [V(-1, 0, 0), V(0, 0, 1), V(0, -1, 0)], [V(0, 1, 0), V(1, 0, 0), V(0, 0, 1)], [V(0, -1, 0), V(1, 0, 0), V(0, 0, -1)], [V(0, 0, 1), V(1, 0, 0), V(0, -1, 0)], [V(0, 0, -1), V(-1, 0, 0), V(0, -1, 0)]]
    // sky behind everything: depth 0 is the far end with reversed depth
    const far = renderer.capabilities.reversedDepthBuffer ? '0.' : '.9999999'
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
    const m = new THREE.Mesh(g, material({ vs: `in vec3 position; out vec3 vD; void main(){ gl_Position=vec4(position.xy,${far},1.); vec4 a=uInvVP*vec4(position.xy,.5,1.); vD=a.xyz/a.w-uCam; }`, fs: ATMO + `in vec3 vD; out vec4 o; uniform mat3 uEq; uniform float uStar;
      void main(){ vec3 d=normalize(vD),c=skyFull(d,true); if(uStar>1e-4&&d.y>0.){ // Milky Way: a clumpy band along the galactic plane, brighter towards its centre, split by dust
        vec3 e=d*uEq; const vec3 N=vec3(-.8676,-.1981,.4560),C=vec3(-.0549,-.8734,-.4839); float b=asin(clamp(dot(e,N),-1.,1.)); float l=atan(dot(e,cross(N,C)),dot(e,C)); b+=(fbm(vec2(l*2.7,7.))-.5)*.11; vec2 q=vec2(l,b*1.35)*7.; float n=fbm(q+3.),m=fbm(q*2.7+9.),w=.11+.075*exp(-l*l*1.2); float band=exp(-sq(b/w))*(.28+.72*exp(-l*l*.55))*smoothstep(.2,.8,n*.6+m*.4)*1.5; float dust=smoothstep(.40,.64,fbm(q*1.2+vec2(5.,1.))*.65+fbm(q*3.3+2.)*.35)*exp(-sq((b-.015)/.085)); band*=1.-.82*dust; c+=vec3(.80,.86,1.)*band*uStar*.085*exp(-.2/max(d.y,.05)); }
        o=vec4(c,0.); }`, u: { ...sky, ...this.night }, depthWrite: false, depthTest: true, depthFunc: THREE.LessEqualDepth })); m.frustumCulled = false; m.renderOrder = 1000
    this.stars = this.makeStars(far); this.stars.renderOrder = 1001; this.draw = new THREE.Scene(); this.draw.add(m, this.stars)
  }
  makeStars(far: string) {
    const S = STARS(), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(S.pos, 3)); g.setAttribute('aC', new THREE.BufferAttribute(S.col, 4))
    const p = new THREE.Points(g, material({
      vs: `in vec3 position; in vec4 aC; uniform mat3 uEq; uniform float uStar; out vec3 vC; void main(){ vec3 d=uEq*position; vec4 q=uVP*vec4(uCam+d*1000.,1.); q=projectionMatrix*viewMatrix*vec4(uCam+d*1000.,1.); gl_Position=vec4(q.xy/q.w,${far},1.); if(q.w<0.||d.y<-.02) gl_Position=vec4(9.); float a=aC.w; float px=uRes.y/900.; gl_PointSize=max(1.5,(1.1+1.5*sqrt(min(a,1.6)))*px); float ext=exp(-.22*min(1./max(d.y,.03),14.)); vC=aC.rgb*pow(a,.62)*2.6*uStar*ext*(1.+.35*sin(uTime.x*(6.+fract(a*91.)*9.)+a*400.)*(1.-d.y))*6./(gl_PointSize*gl_PointSize); }`,
      fs: `in vec3 vC; out vec4 o; void main(){ vec2 q=gl_PointCoord*2.-1.; o=vec4(vC*exp(-dot(q,q)*2.2),0.); }`, u: this.night, depthWrite: false, depthFunc: THREE.LessEqualDepth, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor
    })); p.frustumCulled = false; return p
  }
  /** Refresh the tables; the reflection cube takes one face per frame unless `all`. */
  update(all = false) {
    if (Math.abs(U.uAir.value.x - this.haze) > .01 || all) { this.haze = U.uAir.value.x; this.pT.render(this.trans); this.pM.render(this.multi) }
    this.pV.render(this.view)
    for (let k = 0; k < (all ? 6 : 1); k++) {
      const f = this.face, [a, b, c] = this.faces[f]; this.pE.u.uF.value = a; this.pE.u.uR.value = b; this.pE.u.uUp.value = c
      this.env.texture.generateMipmaps = f === 5; this.pE.render(this.env as any, f); this.face = (f + 1) % 6
      if (f === 5) this.ambient()
    }
  }
  ambient() {
    this.pP.render(this.probe); if (this.busy) return; this.busy = true
    const ex = U.uExpo.value
    readback(this.probe, this.buf).then(() => { this.busy = false; this.project(ex) }).catch(() => { this.busy = false })
  }
  project(ex: number) {
    const W = 24, H = 12, s = Array.from({ length: 9 }, () => [0, 0, 0]), w = 2 * Math.PI / (W * H), b = this.buf
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const a = (i + .5) / W * 2 * Math.PI, y = (j + .5) / H, r = Math.sqrt(1 - y * y), x = r * Math.cos(a), z = r * Math.sin(a), Y = [.282095, .488603 * y, .488603 * z, .488603 * x, 1.092548 * x * y, 1.092548 * y * z, .315392 * (3 * z * z - 1), 1.092548 * x * z, .546274 * (x * x - y * y)], o = (j * W + i) * 4
      for (let k = 0; k < 9; k++) for (let c = 0; c < 3; c++) s[k][c] += b[o + c] * Y[k] * w
    }
    const A = [1, 2 / 3, 2 / 3, 2 / 3, .25, .25, .25, .25, .25], C = [.282095, .488603, .488603, .488603, 1.092548, 1.092548, .315392, 1.092548, .546274], k = this.ready && !this.quick ? .5 : 1
    this.shBase = this.shBase || U.uSH.value.map(() => new THREE.Vector3()); s.forEach((v, i) => { const t = this.shBase![i]; t.lerp(new THREE.Vector3(v[0], v[1], v[2]).multiplyScalar(A[i] * C[i] / ex), k) }); this.ready = true; this.applyExposure()
  }
  shBase: THREE.Vector3[] | null = null; quick = true
  /** SH is kept in scene units; multiply by this frame's exposure. */
  applyExposure() { if (this.shBase) this.shBase.forEach((v, i) => U.uSH.value[i].copy(v).multiplyScalar(U.uExpo.value)) }
}
