// Volumetric clouds, their shadows on the ground, and the air between the camera and the scenery (haze, mist, light shafts).
import { THREE, U, Pass, rt, swap } from './gfx'
import { ATMO, skyU } from './sky'

export const cloudU = {
  uCl: { value: new THREE.Vector4(1900, 3300, .4, 1) },   // base, top (m above lake), coverage, density
  uClO: { value: new THREE.Vector4(0, 0, 0, 0) },         // drift x, z, slow change, 0 = heaps .. 1 = sheet
  uClS: { value: 40 },                                    // view steps
}
export const CLOUD = /* glsl */`
uniform vec4 uCl,uClO; uniform float uClS;
float rm(float v,float a,float b,float c,float d){ return c+(v-a)/(b-a)*(d-c); }
float cloudD(vec3 p,float fine){
  float h=(p.y-uCl.x)/(uCl.y-uCl.x); if(h<=0.||h>=1.) return 0.;
  vec3 q=vec3(p.x+uClO.x,p.y*1.15+uClO.z,p.z+uClO.y); float big=texture(uNoise3,vec3(q.xz/46000.,.31+uClO.z*.00003)).r;
  float cov=sat(uCl.z*1.12+(big-.5)*1.15*(1.-uCl.z*.8)); if(cov<=.01) return 0.;
  vec4 n=texture(uNoise3,q/9600.); float w=n.g*.625+n.b*.25+n.a*.125; float s=rm(n.r,w-1.,1.,0.,1.);
  float heap=smoothstep(0.,.1,h)*(1.-smoothstep(.25+.5*cov,1.,h+.12*(big-.5))),sheet=smoothstep(0.,.25,h)*smoothstep(1.,.6,h); s*=mix(heap,sheet,uClO.w);
  float d=sat(rm(s,1.-cov,1.,0.,1.)); if(d<=0.) return 0.; d*=mix(.6,1.,cov);
  if(fine>0.){ vec4 e=texture(uNoise3,q/1500.+vec3(0,uClO.z*.0002,0)); float f=e.g*.6+e.b*.28+e.a*.12; f=mix(f,1.-f,sat(h*4.)); d=sat(rm(d,f*.42*fine,1.,0.,1.)); } else d=sat(rm(d,.21,1.,0.,1.)); // on average the fine detail eats away the thin edges
  return d*uCl.w*mix(.45,1.35,h); }
float cloudPh(float c,float k){ float g=.82*k,a=(1.-g*g)/pow(1.+g*g-2.*g*c,1.5); g=-.25*k; float b=(1.-g*g)/pow(1.+g*g-2.*g*c,1.5); return mix(a,b,.32)/(4.*PI); }
float cloudOD(vec3 p){ float s=0.,t=0.; float L=60.; for(int i=0;i<5;i++){ t+=L*.5; vec3 q=p+uKeyDir*t; s+=cloudD(q,0.)*L; t+=L*.5; L*=1.9; } return s*.026; }
vec3 cloudLight(vec3 p,float od,float c,float h){ vec3 k=keyColor(p.y); float e=0.,a=1.,b=1.,g=1.; for(int i=0;i<3;i++){ e+=a*cloudPh(c,g)*exp(-od*b); a*=.56; b*=.42; g*=.55; } vec3 up=shIrr(vec3(0,1,0)); float ov=smoothstep(.2,.4,uCl.z); // under a closed deck the light that seeps through is nearly white
  vec3 thru=vec3(0.);
  #ifdef RG
  if(ov>0.) thru=(lum(uKeyHigh)*vec3(.985,1.,1.035)*max(0.,uKeyDir.y-.01)/PI*1.03+skyLut(vec3(0,1,0))*.8)*ov*.30/(.45+.55*uCl.w)*mix(.75,1.5,h);
  #endif
  k=mix(k,vec3(lum(k)),ov*.75); return k*e*1.15*mix(1.,.6,ov)+up*mix(.30,.92,h)*mix(1.,.45,ov)*mix(1.,.62,uCl.z)+thru+uFlash*2.; }
// few steps, no fine detail: for reflections and ambient light
vec4 cloudLite(vec3 ro,vec3 rd){ vec3 S=vec3(0.); float T=1.; if(uCl.z<=-.5||rd.y<.005) return vec4(0,0,0,1); float a=max(0.,(uCl.x-ro.y)/rd.y),b=max(0.,(uCl.y-ro.y)/rd.y); b=min(b,a+16000.); if(a>60000.) return vec4(0,0,0,1); float dt=(b-a)/10.; float c=dot(rd,uKeyDir);
  for(int i=0;i<10;i++){ vec3 p=ro+rd*(a+(float(i)+.5)*dt); float d=cloudD(p,0.); if(d>0.){ float s=d*.026*dt,h=(p.y-uCl.x)/(uCl.y-uCl.x),e=exp(-s); S+=T*(1.-e)*cloudLight(p,cloudOD(p),c,h); T*=e; } } float f=exp(-a/26000.); return vec4(S*f,mix(1.,T,f)); }
`

export class Air {
  noise!: THREE.WebGL3DRenderTarget; slice = 0; pN!: Pass
  shadow = rt(512, 512, { type: THREE.HalfFloatType }); pS: Pass
  scat: THREE.WebGLRenderTarget; fog: THREE.WebGLRenderTarget; pF: Pass; pI: Pass
  cloud!: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget]; raw!: THREE.WebGLRenderTarget; pC: Pass; pR: Pass; half!: THREE.WebGLRenderTarget; pH: Pass
  frame = 0; w = 0; h = 0
  constructor(fogScale = 1) {
    const N = 128, n3 = this.noise = new THREE.WebGL3DRenderTarget(N, N, N, { type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }); n3.texture.wrapS = n3.texture.wrapT = (n3.texture as any).wrapR = THREE.RepeatWrapping
    U.uNoise3.value = n3.texture
    this.pN = new Pass(`uniform float uZ; out vec4 o;
      vec3 h33(vec3 p,float n){ p=mod(p,n); uvec3 q=uvec3(p)*uvec3(1597334673u,3812015801u,2798796415u); uint k=q.x^q.y^q.z; q=uvec3(k)*uvec3(1597334673u,3812015801u,2798796415u); q^=q>>16; q*=uvec3(2246822519u); return vec3(q>>8)/16777216.; }
      float wor(vec3 p,float n){ p*=n; vec3 i=floor(p),f=p-i; float m=9.; for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){ vec3 c=vec3(x,y,z),r=c+h33(i+c,n)-f; m=min(m,dot(r,r)); } return 1.-min(1.,sqrt(m)); }
      float gn(vec3 p,float n){ p*=n; vec3 i=floor(p),f=p-i,u=f*f*f*(f*(f*6.-15.)+10.); float v[8]; for(int k=0;k<8;k++){ vec3 c=vec3(k&1,(k>>1)&1,k>>2); v[k]=dot(h33(i+c,n)*2.-1.,f-c); } return mix(mix(mix(v[0],v[1],u.x),mix(v[2],v[3],u.x),u.y),mix(mix(v[4],v[5],u.x),mix(v[6],v[7],u.x),u.y),u.z); }
      void main(){ vec3 p=vec3(vUv,uZ); float pf=0.,a=1.,n=4.; for(int i=0;i<4;i++){ pf+=gn(p,n)*a; a*=.52; n*=2.; } pf=sat(pf*.62+.5); float w0=wor(p,4.),w1=wor(p,8.),w2=wor(p,16.),w3=wor(p,32.); float w=w0*.625+w1*.25+w2*.125; o=vec4(sat((pf-(w-1.))/(2.-w)),w0*.625+w1*.25+w2*.125,w1*.625+w2*.25+w3*.125,w2*.7+w3*.3); }`, { uZ: { value: 0 }, uNoise3: { value: null } })
    U.uCShadow.value = this.shadow.texture
    this.pS = new Pass(CLOUD + `out vec4 o; void main(){ vec2 q=(vUv-.5)/uCShadowT.z+uCShadowT.xy; vec3 k=normalize(vec3(uKeyDir.x,max(uKeyDir.y,.1),uKeyDir.z)); float s=0.; if(uCl.z>-.5){ float a=uCl.x/k.y,b=uCl.y/k.y; for(int i=0;i<8;i++){ vec3 p=vec3(q.x,0.,q.y)+k*mix(a,b,(float(i)+.5)/8.); s+=cloudD(p,0.); } s*=(uCl.y-uCl.x)/8./max(k.y,.35)*.026; } o=vec4(exp(-s*.62)*.96+.04*exp(-s*.1)); }`, { ...cloudU, uCShadow: { value: null } })
    const F = U.uFogP.value.set(Math.round(160 * fogScale), Math.round(96 * fogScale), 8, 8), aw = F.x * F.z, ah = F.y * F.w
    this.scat = rt(aw, ah, { count: 2, filter: THREE.NearestFilter }); this.fog = rt(aw, ah, { count: 2 }); U.uFogA.value = this.fog.textures[0]; U.uFogB.value = this.fog.textures[1]
    const noFog = { uFogA: { value: null }, uFogB: { value: null } }
    // light scattered towards the camera and extinction, per froxel
    this.pF = new Pass(ATMO + `layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
      void main(){ vec2 g=vUv*uFogP.zw,tile=floor(g),uv=fract(g); float n=uFogP.z*uFogP.w,k=tile.y*uFogP.z+tile.x; float d=FOG_NEAR*exp((k+ign(gl_FragCoord.xy)*.9+.05)/n*log(FOG_FAR/FOG_NEAR));
        vec4 q=uInvVP*vec4(uv*2.-1.,.5,1.); vec3 rd=normalize(q.xyz/q.w-uCam),p=uCam+rd*d; float r=RG+.508+max(p.y,0.)*.001; vec3 sR,ex; float sM; medium(r-RG,sR,sM,ex); sR*=1e-3; sM*=1e-3; ex*=1e-3; vec3 up=normalize(vec3(p.x*.001,RG+.508+p.y*.001,p.z*.001));
        float cs=dot(rd,uSunDir),cm=dot(rd,uMoonDir),ck=dot(rd,uKeyDir),ms=dot(up,uSunDir),mm=dot(up,uMoonDir);
        float vis=terrainSun(p)*cloudSun(p); vec3 sun=uSunE*transTo(r,ms),moon=uMoonE*transTo(r,mm); float vs=uSunE>uMoonE*4.?vis:1.,vm=uSunE>uMoonE*4.?1.:vis;
        vec3 L=sun*vs*(sR*phR(cs)+sM*phM(cs))+moon*vm*(sR*phR(cm)+sM*phM(cm))+(uSunE*multi(r,ms)+uMoonE*multi(r,mm))*(sR+sM)*mix(1.,.22,smoothstep(.65,1.,uWet.w)*smoothstep(uCShadowT.w*1.3,uCShadowT.w*.7,p.y));
        // local haze and mist
        vec4 gh=texture(uGeo,valleyUv(p.xz)); float inV=inside(valleyUv(p.xz),.02),gr=gh.x*inV,ag=p.y-gr; float hz=uAir.y*1e-3*exp(-max(p.y,0.)/uAir.z); float m=0.;
        if(uAir.w>0.){ vec3 s=vec3(p.x+uMist.z,p.y*2.2,p.z+uMist.w); float a=texture(uNoise3,s/2300.).r,b=texture(uNoise3,s/620.+.3).r; float nz=smoothstep(.42,.78,a*.68+b*.42); float low=exp(-max(p.y,0.)/uMist.x*1.5)*smoothstep(uMist.x*2.2,uMist.x*.6,p.y); float cling=uMist.y*smoothstep(260.,40.,ag)*smoothstep(-20.,25.,ag)*smoothstep(1300.,300.,p.y)*smoothstep(.5,.72,a*.6+b*.45)*smoothstep(20.,160.,p.y); m=uAir.w*1e-3*(low*nz*(1.-uMist.y*.5)+cling*1.6)*inV; }
        float rn=(uWet.y*.22+uWet.z*.5)*1e-3*smoothstep(uCShadowT.w*1.2,uCShadowT.w*.6,p.y); float dn=hz+m+rn; vec3 amb=(shIrr(vec3(0,1,0))*.62+shIrr(rd)*.38)*mix(1.,.72,1.-gh.z); vec3 kc=keyColor(p.y)*vis; float ph=mix(phM(ck),.0796,.35); vec3 l2=dn*.96*(kc*ph+amb+kc*max(uKeyDir.y,0.)*.05+uFlash+lampLight(p)*.05);
        o0=vec4(L+l2,dn); o1=vec4(l2,0.); }`, { ...skyU, ...noFog })
    this.pI = new Pass(ATMO + `uniform sampler2D uS0,uS1; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
      void main(){ ivec2 px=ivec2(gl_FragCoord.xy),t=ivec2(uFogP.xy),g=ivec2(uFogP.zw),tile=px/t,l=px-tile*t; int k=tile.y*g.x+tile.x; vec2 uv=(vec2(l)+.5)/vec2(t); vec4 q=uInvVP*vec4(uv*2.-1.,.5,1.); vec3 rd=normalize(q.xyz/q.w-uCam); float n=uFogP.z*uFogP.w,lr=log(FOG_FAR/FOG_NEAR);
        vec3 S=vec3(0.),T=vec3(1.),M=vec3(0.); float Tm=1.,d0=0.; for(int i=0;i<=k;i++){ ivec2 c=ivec2(i%g.x,i/g.x)*t+l; vec4 a=texelFetch(uS0,c,0); vec3 b=texelFetch(uS1,c,0).rgb; float d1=FOG_NEAR*exp(float(i+1)/n*lr),dt=d1-d0; float dm=(d0+d1)*.5; d0=d1; if(uCam.y+rd.y*dm<-40.) break;
          vec3 sR,ex; float sM; medium(.508+max(uCam.y+rd.y*dm,0.)*.001,sR,sM,ex); ex=ex*1e-3+a.a; vec3 st=exp(-ex*dt),w=(1.-st)/max(ex,1e-9); S+=T*a.rgb*w; T*=st; float sm=exp(-a.a*dt); M+=Tm*b*(a.a>1e-9?(1.-sm)/a.a:dt); Tm*=sm; }
        o0=vec4(S,Tm); o1=vec4(M,Tm); }`, { ...skyU, ...noFog, uS0: { value: this.scat.textures[0] }, uS1: { value: this.scat.textures[1] } })
    this.pH = new Pass(`uniform sampler2D uD; out vec4 o; float ld(vec2 uv){ float z=texture(uD,uv).r; if(isSky(z)) return 1e6; return distance(worldAt(uv,z),uCam); } void main(){ vec2 e=1.2/vec2(textureSize(uD,0)); o=vec4(max(max(ld(vUv+e*vec2(-1,-1)),ld(vUv+e*vec2(1,-1))),max(ld(vUv+e*vec2(-1,1)),ld(vUv+e*vec2(1,1))))); }`, { uD: { value: null } })
    this.pC = new Pass(ATMO + CLOUD + `uniform sampler2D uZ; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
      void main(){ vec4 q=uInvVP*vec4(vUv*2.-1.,.5,1.); vec3 rd=normalize(q.xyz/q.w-uCam); float far=min(texture(uZ,vUv).r,70000.); o0=vec4(0,0,0,1); o1=vec4(1e6,1e6,0,0); if(uCl.z<=-.5) return;
        float a,b; if(abs(rd.y)<1e-4){ if(uCam.y<uCl.x||uCam.y>uCl.y) return; a=0.; b=far; } else { a=(uCl.x-uCam.y)/rd.y; b=(uCl.y-uCam.y)/rd.y; if(a>b){ float t=a; a=b; b=t; } } a=max(a,0.); b=min(b,far); if(b<=a||a>62000.) return; b=min(b,a+26000.);
        float N=uClS,j=ign(gl_FragCoord.xy),c=dot(rd,uKeyDir),T=1.,dw=0.,ws=0.,d0=1e6; vec3 S=vec3(0.); float len=b-a; float t0=a;
        for(float i=0.;i<N;i++){ float k=(i+1.)/N; float t1=a+len*mix(k,k*k,sat(len/9000.)*.6),dt=t1-t0,t=t0+dt*j; t0=t1; vec3 p=uCam+rd*t; float d=cloudD(p,smoothstep(30000.,6000.,t)); if(d<=0.) continue; float s=d*.026*dt,e=exp(-s),h=(p.y-uCl.x)/(uCl.y-uCl.x),w=T*(1.-e); S+=w*cloudLight(p,cloudOD(p),c,h); d0=min(d0,t); dw+=w*t; ws+=w; T*=e; if(T<.012) break; }
        if(ws<=0.) return; float dm=dw/ws; vec3 pm=uCam+rd*dm; vec4 f=fogTex(uFogA,vUv,dm); S=S*airT(uCam.y,pm.y,dm)*f.a+f.rgb*(1.-T); o0=vec4(S,T); o1=vec4(dm,d0,0,0); }`, { ...skyU, ...cloudU, uZ: { value: null } })
    this.pR = new Pass(`uniform sampler2D uN,uM,uP; uniform float uKeep; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
      void main(){ vec4 c=texture(uN,vUv),m=texture(uM,vUv); vec2 px=1./vec2(textureSize(uN,0)); vec4 lo=c,hi=c; float dm=m.r; for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){ vec4 q=texture(uN,vUv+vec2(x,y)*px); lo=min(lo,q); hi=max(hi,q); dm=min(dm,texture(uM,vUv+vec2(x,y)*px).r); }
        vec4 q=uInvVP*vec4(vUv*2.-1.,.5,1.); vec3 p=uCam+normalize(q.xyz/q.w-uCam)*min(dm,60000.); vec4 r=uPrevVP*vec4(p,1.); vec2 uv=r.xy/r.w*.5+.5; vec4 h=c; float k=0.; if(r.w>0.&&uv.x>0.&&uv.y>0.&&uv.x<1.&&uv.y<1.){ vec4 e=(hi-lo)*.25+vec4(vec3(lum(hi.rgb)*.03),.02); h=clamp(texture(uP,uv),lo-e,hi+e); k=uKeep; } o0=mix(c,h,k); o1=m; }`, { uN: { value: null }, uM: { value: null }, uP: { value: null }, uKeep: { value: .9 } })
  }
  /** Bake a few slices of the noise volume; true once finished. */
  bake(n = 128) { for (let i = 0; i < n && this.slice < 128; i++, this.slice++) { this.pN.u.uZ.value = (this.slice + .5) / 128; this.pN.render(this.noise as any, this.slice) } return this.slice >= 128 }
  resize(w: number, h: number, div = 3) {
    if (this.raw) [this.raw, this.half, ...this.cloud].forEach(t => t.dispose())
    this.w = Math.ceil(w / div); this.h = Math.ceil(h / div); this.raw = rt(this.w, this.h, { count: 2, filter: THREE.NearestFilter }); this.half = rt(this.w, this.h, { type: THREE.FloatType, format: THREE.RedFormat, filter: THREE.NearestFilter }); this.cloud = [rt(this.w, this.h, { count: 2 }), rt(this.w, this.h, { count: 2 })]; this.reset = true
  }
  reset = true
  shadows() { const c = U.uCam.value, s = 14000, q = 2 * s / 512, o = U.uCShadowT.value; o.set(Math.round(c.x * .5 / q) * q, Math.round(c.z * .5 / q) * q, 1 / (2 * s), cloudU.uCl.value.x); this.pS.render(this.shadow) }
  fogPass() { this.pF.render(this.scat); this.pI.render(this.fog) }
  clouds(depth: THREE.Texture) {
    this.pH.u.uD.value = depth; this.pH.render(this.half); this.pC.u.uZ.value = this.half.texture; this.pC.render(this.raw)
    this.pR.u.uN.value = this.raw.textures[0]; this.pR.u.uM.value = this.raw.textures[1]; this.pR.u.uP.value = this.cloud[0].textures[0]; this.pR.u.uKeep.value = this.reset ? 0 : .9; this.pR.render(this.cloud[1]); swap(this.cloud); this.reset = false
  }
}
