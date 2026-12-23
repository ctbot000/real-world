// Everything between the raw picture and the screen: occlusion, air and clouds, temporal anti-aliasing with upscaling,
// bloom, automatic exposure, film-like tone curve.
import { THREE, U, Pass, rt, swap, readback, renderer } from './gfx'

/** Bodies inside the box that `Post.carry` is told about, and limbs of each: where a limb is, how far it reaches, how it lay one picture ago. */
export const BODIES = 10, LIMBS = 8
class Moves {
  at = Array.from({ length: BODIES }, () => new THREE.Vector4()); data = new Float32Array(LIMBS * 4 * BODIES * 4); tex = new THREE.DataTexture(this.data, LIMBS * 4, BODIES, THREE.RGBAFormat, THREE.FloatType)
  constructor() { this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter; this.tex.needsUpdate = true }
  private a = new THREE.Matrix3(); private b = new THREE.Matrix3(); private p = new THREE.Vector3(); private q = new THREE.Vector3()
  /** Limb k of body g: `rest` is its middle in the frame of the two matrices, given as three rows of four numbers. */
  set(g: number, k: number, rest: THREE.Vector3, r: number, now: Float32Array, was: Float32Array, o: number) {
    const at = (m: Float32Array, v: THREE.Vector3) => v.set(...[0, 4, 8].map(i => m[o + i] * rest.x + m[o + i + 1] * rest.y + m[o + i + 2] * rest.z + m[o + i + 3]) as [number, number, number]), lin = (m: Float32Array, t: THREE.Matrix3) => t.set(m[o], m[o + 1], m[o + 2], m[o + 4], m[o + 5], m[o + 6], m[o + 8], m[o + 9], m[o + 10]), p = at(now, this.p), q = at(was, this.q), e = lin(was, this.a).multiply(lin(now, this.b).invert()).elements
    this.data.set([p.x, p.y, p.z, r > 0 ? 1 / (r * r) : 0, e[0], e[3], e[6], q.x, e[1], e[4], e[7], q.y, e[2], e[5], e[8], q.z], (g * LIMBS + k) * 16); return p
  }
}

export class Post {
  moves = new Moves()
  hdr!: THREE.WebGLRenderTarget; copy!: THREE.WebGLRenderTarget; ao!: THREE.WebGLRenderTarget; aoB!: THREE.WebGLRenderTarget; mixd!: THREE.WebGLRenderTarget; hist!: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget]; bloom: THREE.WebGLRenderTarget[] = []
  meter = rt(48, 27, { type: THREE.FloatType, filter: THREE.NearestFilter }); buf = new Float32Array(48 * 27 * 4); busy = false
  pAO: Pass; pBlur: Pass; pMix: Pass; pTAA: Pass; pDown: Pass; pUp: Pass; pMeter: Pass; pOut: Pass; pCopy: Pass; reset = true; lastExpo = 1; w = 0; h = 0; W = 0; H = 0
  target = 1; ev = 0; bias = 0; onMeter: ((l: number, hi: number) => void) | null = null
  constructor() {
    const L = (n: string) => ({ [n]: { value: null as any } })
    this.pCopy = new Pass(`uniform sampler2D uC,uD; out vec4 o; void main(){ float z=texture(uD,vUv).r; o=vec4(texture(uC,vUv).rgb,isSky(z)?6e4:min(distance(worldAt(vUv,z),uCam),6e4)); }`, { ...L('uC'), ...L('uD') })
    this.pAO = new Pass(`uniform sampler2D uD; uniform mat4 uV; uniform vec2 uPj; out vec4 o; vec3 P(vec2 uv){ vec2 z=vec2(textureSize(uD,0)); uv=(floor(clamp(uv,vec2(0.),vec2(.9999))*z+.25)+.5)/z; return worldAt(uv,texture(uD,uv).r); }
      void main(){ float z=texture(uD,vUv).r; if(isSky(z)){ o=vec4(1); return; } vec3 p=P(vUv); float d=distance(p,uCam); if(d>900.){ o=vec4(1,1,0,1); return; } vec2 px=1./vec2(textureSize(uD,0)); vec3 a=P(vUv+vec2(px.x,0))-p,b=p-P(vUv-vec2(px.x,0)),c=P(vUv+vec2(0,px.y))-p,e=p-P(vUv-vec2(0,px.y)); vec3 n=normalize(cross(dot(a,a)<dot(b,b)?a:b,dot(c,c)<dot(e,e)?c:e)); vec3 v=(uCam-p)/d; if(dot(n,v)<0.) n=-n;
        float R=clamp(d*.07,.55,9.),j=ign(gl_FragCoord.xy),j2=fract(j*7.13+.37); vec2 rs=uPj*R/d*.5; float s=0.; const int A=3,S=4; for(int i=0;i<A;i++){ float t=(float(i)+j)/float(A)*PI; vec2 dir=vec2(cos(t),sin(t)); for(int k=-1;k<=1;k+=2){ float m=0.; for(int q=0;q<S;q++){ float f=(float(q)+j2+.08)/float(S); vec2 uv=vUv+dir*float(k)*f*f*rs; vec3 w=P(uv)-p; float l=length(w); float h=dot(w,n)/max(l,1e-4)-.1-.004*d/max(l,.01); m=max(m,h*sat(1.-l*l/(R*R))); } s+=m; } }
        float ao=1.-s/float(A*2)*1.25; float sh=1.; if(uKeyDir.y>.02&&d<140.){ vec2 r=vec2(0); vec4 q0=uVP*vec4(p+n*.012*d*.2,1.),q1=uVP*vec4(p+uKeyDir*clamp(d*.03,.12,1.6),1.); vec3 a0=q0.xyz/q0.w,a1=q1.xyz/q1.w; for(int i=0;i<8;i++){ float f=(float(i)+j)/8.; vec3 c=mix(a0,a1,f); vec2 uv=c.xy*.5+.5; vec3 w=P(uv); vec3 g=p+uKeyDir*clamp(d*.03,.12,1.6)*f; float df=distance(g,uCam)-distance(w,uCam); if(df>.006*d*.2+.02&&df<.12+.02*d){ sh=mix(.15,1.,smoothstep(.55,1.,f)); break; } } sh=mix(sh,1.,smoothstep(80.,140.,d)); }
        o=vec4(sat(ao),sh,0,1); }`, { ...L('uD'), uV: { value: new THREE.Matrix4() }, uPj: { value: new THREE.Vector2() } })
    this.pBlur = new Pass(`uniform sampler2D uA,uD; out vec4 o; vec3 P(vec2 uv){ vec2 z=vec2(textureSize(uD,0)); uv=(floor(clamp(uv,vec2(0.),vec2(.9999))*z+.25)+.5)/z; return worldAt(uv,texture(uD,uv).r); } void main(){ vec2 px=1./vec2(textureSize(uA,0)); float z=texture(uD,vUv).r; if(isSky(z)){ o=vec4(1); return; } vec3 p=P(vUv); float d=distance(p,uCam); vec2 s=vec2(0.); float w=0.; for(int y=-2;y<2;y++)for(int x=-2;x<2;x++){ vec2 q=vUv+(vec2(x,y)+.5)*px; float e=abs(distance(P(q),uCam)-d); float a=1./(1e-2+e/(d*.02+.03)); s+=texture(uA,q).rg*a; w+=a; } o=vec4(s/w,0,1); }`, { ...L('uA'), ...L('uD') })
    this.pMix = new Pass(`uniform sampler2D uC,uD,uA,uK0,uK1; uniform float uAO; out vec4 o; void main(){ vec4 c=texelFetch(uC,ivec2(gl_FragCoord.xy),0); float z=texelFetch(uD,ivec2(gl_FragCoord.xy),0).r; vec3 p=worldAt(vUv,z); vec4 k=texture(uK0,vUv); vec2 kd=texture(uK1,vUv).rg; vec3 col=c.rgb;
        if(isSky(z)){ vec4 f=fogTex(uFogB,vUv,FOG_FAR); col=col*f.a+f.rgb; col=col*k.a+k.rgb; }
        else { float d=distance(p,uCam); if(uAO>.5){ vec2 px=1./vec2(textureSize(uA,0)); vec2 s=vec2(0.); float w=0.; for(int i=0;i<4;i++){ vec2 q=vUv+(vec2(i&1,i>>1)*2.-1.)*px*.75; float zz=texture(uD,q).r; float e=abs(distance(worldAt(q,zz),uCam)-d); float a=1./(1e-3+e/(d*.01+.05)); s+=texture(uA,q).rg*a; w+=a; } s/=w; col*=mix(1.,s.x,c.a)*mix(1.,s.y,(1.-c.a)*step(c.a,.9999)); }
          col=applyFog(col,vUv,p); float m=smoothstep(kd.g*.97,max(kd.r,kd.g*1.02)*1.08,d); col=col*mix(1.,k.a,m)+k.rgb*m; }
        o=vec4(max(col,vec3(0.)),1.); }`, { ...L('uC'), ...L('uD'), ...L('uA'), ...L('uK0'), ...L('uK1'), uAO: { value: 1 } })
    this.pTAA = new Pass(`#define GRP ${BODIES}
      #define LMB ${LIMBS}
      uniform sampler2D uC,uD,uH; uniform mat4 uInvU,uObjI,uObjP; uniform vec3 uObjA,uObjB; uniform vec2 uJ,uIn; uniform float uK,uRat,uObj; uniform highp sampler2D uMov; uniform vec4 uGrp[GRP]; out vec4 o;
      // a point of something that moves by itself: which body it belongs to, then which limb, then where that limb was one picture ago
      vec3 before(vec3 p,vec3 w){ float b=1.; int g=-1,k=-1; for(int i=0;i<GRP;i++){ vec3 d=p-uGrp[i].xyz; float e=dot(d,d)*uGrp[i].w; if(uGrp[i].w>0.&&e<b){ b=e; g=i; } } if(g<0) return w; vec3 u=p; b=1.; for(int i=0;i<LMB;i++){ vec4 a=texelFetch(uMov,ivec2(i*4,g),0); vec3 d=p-a.xyz; float e=dot(d,d)*a.w; if(a.w>0.&&e<b){ b=e; k=i*4; u=d; } } if(k<0) return w; vec4 q=vec4(u,1.); return vec3(dot(texelFetch(uMov,ivec2(k+1,g),0),q),dot(texelFetch(uMov,ivec2(k+2,g),0),q),dot(texelFetch(uMov,ivec2(k+3,g),0),q)); }
      vec3 yc(vec3 c){ return vec3(dot(c,vec3(.25,.5,.25)),dot(c,vec3(.5,0,-.5)),dot(c,vec3(-.25,.5,-.25))); } vec3 rg(vec3 c){ float t=c.x-c.z; return vec3(t+c.y,c.x+c.z,t-c.y); } vec3 tm(vec3 c){ return c/(1.+max(c.r,max(c.g,c.b))); } vec3 it(vec3 c){ return c/max(1e-4,1.-max(c.r,max(c.g,c.b))); }
      vec3 cr(vec2 uv){ vec2 sz=vec2(textureSize(uH,0)),p=uv*sz,c=floor(p-.5)+.5,f=p-c,w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f),w=w1+w2,a=(c-1.)/sz,b=(c+w2/w)/sz,d=(c+2.)/sz; vec3 r=texture(uH,vec2(b.x,a.y)).rgb*(w.x*w0.y)+texture(uH,vec2(a.x,b.y)).rgb*(w0.x*w.y)+texture(uH,b).rgb*(w.x*w.y)+texture(uH,vec2(d.x,b.y)).rgb*(w3.x*w.y)+texture(uH,vec2(b.x,d.y)).rgb*(w.x*w3.y); return max(r/(w.x*w0.y+w0.x*w.y+w.x*w.y+w3.x*w.y+w.x*w3.y),0.); }
      void main(){ vec2 ip=vUv*uIn,b=floor(ip); vec3 m1=vec3(0.),m2=vec3(0.),s=vec3(0.); float w=0.,conf=0.,zc=isSky(0.)?0.:1.; vec2 zu=vUv; vec3 mn=vec3(1e9),mx=vec3(-1e9);
        for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ ivec2 q=clamp(ivec2(b)+ivec2(x,y),ivec2(0),ivec2(uIn)-1); vec3 c=yc(tm(texelFetch(uC,q,0).rgb)); m1+=c; m2+=c*c; mn=min(mn,c); mx=max(mx,c); vec2 d=vec2(q)+.5-uJ-ip; float g=exp(-dot(d,d)*2.3); s+=c*g; w+=g; conf=max(conf,g); float z=texelFetch(uD,q,0).r;
          #ifdef REV
          if(z>zc){ zc=z; zu=(vec2(q)+.5)/uIn; }
          #else
          if(z<zc){ zc=z; zu=(vec2(q)+.5)/uIn; }
          #endif
        }
        s/=w; m1/=9.; m2/=9.; vec3 sd=sqrt(max(m2-m1*m1,0.)); vec4 pw=uInvU*vec4(vUv*2.-1.,isSky(zc)?.5:ndcz(zc),1.); vec3 p=pw.xyz/pw.w; if(isSky(zc)) p=uCam+normalize(p-uCam)*5e4; else if(uObj>.5){ vec3 q=(uObjI*vec4(p,1.)).xyz; if(all(greaterThan(q,uObjA))&&all(lessThan(q,uObjB))) p=before(p,(uObjP*vec4(q,1.)).xyz); } vec4 r=uPrevVP*vec4(p,1.); vec2 uv=r.xy/r.w*.5+.5; float k=uK; if(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.||r.w<=0.) k=0.;
        vec3 h=yc(tm(cr(uv)*uRat)); vec3 lo=max(mn,m1-sd*1.15),hi=min(mx,m1+sd*1.15); vec3 c=(lo+hi)*.5,e=(hi-lo)*.5+1e-5,v=h-c,a=abs(v/e); float t=max(a.x,max(a.y,a.z)); if(t>1.) h=c+v/t; vec2 mv=(uv-vUv)*uIn; float al=mix(.055,.16,sat(length(mv)*.12))*mix(.35,1.,conf)*mix(1.,1.8,sat(t-1.)); al=mix(1.,al,k); o=vec4(it(rg(mix(h,s,al))),1.); }`, { ...L('uC'), ...L('uD'), ...L('uH'), uJ: { value: new THREE.Vector2() }, uIn: { value: new THREE.Vector2() }, uK: { value: 1 }, uRat: { value: 1 }, uInvU: { value: new THREE.Matrix4() }, uObj: { value: 0 }, uObjI: { value: new THREE.Matrix4() }, uObjP: { value: new THREE.Matrix4() }, uObjA: { value: new THREE.Vector3() }, uObjB: { value: new THREE.Vector3() }, uMov: { value: this.moves.tex }, uGrp: { value: this.moves.at } })
    this.pDown = new Pass(`uniform sampler2D uC; uniform float uFirst; out vec4 o; vec3 t(vec2 d){ vec3 c=texture(uC,vUv+d/vec2(textureSize(uC,0))).rgb; return uFirst>.5?c/(1.+lum(c)*.06):c; } void main(){ vec3 a=t(vec2(-1,-1))+t(vec2(1,-1))+t(vec2(-1,1))+t(vec2(1,1)); vec3 b=t(vec2(-2,-2))+t(vec2(2,-2))+t(vec2(-2,2))+t(vec2(2,2)),c=t(vec2(0,-2))+t(vec2(-2,0))+t(vec2(2,0))+t(vec2(0,2)); o=vec4(min(a*.125+b*.03125+c*.0625+t(vec2(0))*.125,vec3(900.)),1.); }`, { ...L('uC'), uFirst: { value: 0 } })
    this.pUp = new Pass(`uniform sampler2D uC; uniform float uA; out vec4 o; void main(){ vec2 e=1./vec2(textureSize(uC,0)); vec3 s=vec3(0.); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++) s+=texture(uC,vUv+vec2(x,y)*e).rgb*float((2-abs(x))*(2-abs(y))); o=vec4(s/16.,uA); }`, { ...L('uC'), uA: { value: .6 } }, { transparent: true, blending: THREE.NormalBlending, premultipliedAlpha: false })
    this.pMeter = new Pass(`uniform sampler2D uC; out vec4 o; void main(){ vec3 c=vec3(0.); for(int i=0;i<4;i++) c+=texture(uC,vUv+(vec2(i&1,i>>1)-.5)*vec2(.5/48.,.5/27.)).rgb; o=vec4(log2(max(lum(c)*.25,1e-6)),0,0,1); }`, L('uC'))
    this.pOut = new Pass(`uniform sampler2D uC,uB; uniform vec4 uG; uniform vec3 uWB; uniform float uFade; out vec4 o;
      const mat3 A=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);
      const mat3 B=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116);
      vec3 agx(vec3 c){ c=A*c; c=clamp(log2(max(c,1e-10)),-12.47393,4.026069); c=(c+12.47393)/16.5; vec3 x=c,x2=x*x,x4=x2*x2; c=15.5*x4*x2-40.14*x4*x+31.96*x4-6.868*x2*x+.4298*x2+.1191*x-.00232; float l=lum(c); c=pow(max(c,0.),vec3(uG.x)); l=pow(max(l,0.),uG.x); c=l+(c-l)*uG.y; return clamp(B*c,0.,1.); }
      void main(){ vec2 e=1./vec2(textureSize(uC,0)); vec3 c=texture(uC,vUv).rgb; vec3 n=texture(uC,vUv+vec2(0,e.y)).rgb,s=texture(uC,vUv-vec2(0,e.y)).rgb,w=texture(uC,vUv-vec2(e.x,0)).rgb,a=texture(uC,vUv+vec2(e.x,0)).rgb; vec3 m=(n+s+w+a)*.25; vec3 q=(c-m)/(1.+abs(c-m)/(m*.35+1e-4)); c=max(c+q*uG.z,min(min(c,m),min(n,s))*.7);
        vec3 b=texture(uB,vUv).rgb; c=mix(c,b,.045); vec2 v=vUv-.5; c*=1.-dot(v,v)*.34; c=agx(c*uWB); float g=h12(gl_FragCoord.xy+fract(uTime.x)*719.)-.5; c+=g*uG.w*(1.-.6*lum(c)); c*=uFade; o=vec4(c,1.); }`, { ...L('uC'), ...L('uB'), uG: { value: new THREE.Vector4(1.52, 1.27, .4, .012) }, uFade: { value: 1 }, uWB: { value: new THREE.Vector3(1, 1, 1) } })
  }
  resize(W: number, H: number, scale: number) {
    const w = Math.max(16, Math.round(W * scale)), h = Math.max(16, Math.round(H * scale)); if (w === this.w && h === this.h && W === this.W && H === this.H) return false
    const d = (t?: THREE.WebGLRenderTarget) => t && t.dispose(); d(this.hdr); d(this.copy); d(this.ao); d(this.mixd)
    this.hdr = rt(w, h, { depth: true }); this.hdr.texture.minFilter = this.hdr.texture.magFilter = THREE.NearestFilter; this.copy = rt(w >> 1, h >> 1); this.ao = rt((w + 1) >> 1, (h + 1) >> 1, { type: THREE.UnsignedByteType }); this.aoB?.dispose(); this.aoB = rt((w + 1) >> 1, (h + 1) >> 1, { type: THREE.UnsignedByteType }); this.mixd = rt(w, h)
    if (W !== this.W || H !== this.H) { this.hist?.forEach(d); this.bloom.forEach(d); this.hist = [rt(W, H), rt(W, H)]; this.bloom = []; let a = W >> 1, b = H >> 1; for (let i = 0; i < 7 && a > 4 && b > 4; i++, a >>= 1, b >>= 1) this.bloom.push(rt(a, b)); this.reset = true }
    this.w = w; this.h = h; this.W = W; this.H = H; U.uRes.value.set(w, h); return true
  }
  copyOpaque() { this.pCopy.u.uC.value = this.hdr.texture; this.pCopy.u.uD.value = this.hdr.depthTexture; this.pCopy.render(this.copy) }
  occlusion(cam: THREE.PerspectiveCamera) { this.pAO.u.uD.value = this.hdr.depthTexture; const e = cam.projectionMatrix.elements; this.pAO.u.uPj.value.set(e[0], e[5]); this.pAO.render(this.ao); this.pBlur.u.uA.value = this.ao.texture; this.pBlur.u.uD.value = this.hdr.depthTexture; this.pBlur.render(this.aoB) }
  finish(cloud: THREE.WebGLRenderTarget, jitter: THREE.Vector2, ao: boolean, over?: (t: THREE.WebGLRenderTarget) => void) {
    const m = this.pMix.u; m.uC.value = this.hdr.texture; m.uD.value = this.hdr.depthTexture; m.uA.value = this.aoB.texture; m.uK0.value = cloud.textures[0]; m.uK1.value = cloud.textures[1]; m.uAO.value = ao ? 1 : 0; this.pMix.render(this.mixd)
    over?.(this.mixd)
    const t = this.pTAA.u; t.uC.value = this.mixd.texture; t.uD.value = this.hdr.depthTexture; t.uH.value = this.hist[0].texture; t.uJ.value.copy(jitter); t.uIn.value.set(this.w, this.h); t.uK.value = this.reset ? 0 : 1; t.uRat.value = U.uExpo.value / this.lastExpo; t.uInvU.value.copy(U.uVP.value).invert(); this.pTAA.render(this.hist[1]); swap(this.hist); this.reset = false; this.lastExpo = U.uExpo.value
    let s = this.hist[0].texture; this.bloom.forEach((b, i) => { this.pDown.u.uC.value = s; this.pDown.u.uFirst.value = i ? 0 : 1; this.pDown.render(b); s = b.texture })
    for (let i = this.bloom.length - 1; i > 0; i--) { this.pUp.u.uC.value = this.bloom[i].texture; this.pUp.u.uA.value = .62; this.pUp.render(this.bloom[i - 1]) }
    this.pMeter.u.uC.value = this.hist[0].texture; this.pMeter.render(this.meter)
    if (!this.busy) { this.busy = true; const e = U.uExpo.value; readback(this.meter, this.buf).then(() => { this.busy = false; this.measure(e) }).catch(() => { this.busy = false }) }
  }
  /** Tells the temporal filter that everything inside a box moves with it, so what is followed at speed stays as sharp as what stands still. Limbs in `moves` go their own way. */
  carry(now: THREE.Matrix4 | null, before?: THREE.Matrix4, lo?: THREE.Vector3, hi?: THREE.Vector3) { const t = this.pTAA.u; t.uObj.value = now ? 1 : 0; if (now) { t.uObjI.value.copy(now).invert(); t.uObjP.value.copy(before!); t.uObjA.value.copy(lo!); t.uObjB.value.copy(hi!) } }
  present(target: THREE.WebGLRenderTarget | null = null) { this.pOut.u.uC.value = this.hist[0].texture; this.pOut.u.uB.value = this.bloom[0].texture; renderer.setRenderTarget(target); if (!target) renderer.setViewport(0, 0, this.W / renderer.getPixelRatio(), this.H / renderer.getPixelRatio()); this.pOut.render(target) }
  measure(ex: number) { // mean of the middle brightness range, weighted to the centre
    const v: [number, number][] = []; let W = 0; for (let j = 0; j < 27; j++) for (let i = 0; i < 48; i++) { const w = 1 + 1.6 * Math.exp(-(((i - 23.5) / 17) ** 2) - ((j - 12) / 10) ** 2); v.push([this.buf[(j * 48 + i) * 4], w]); W += w }
    v.sort((a, b) => a[0] - b[0]); let s = 0, a = 0, k = 0, hi = 0, q = 0; for (const [l, w] of v) { const m = a + w / 2; a += w; if (m > W * .3 && m < W * .93) { s += l * w; k += w } if (m > W * .93 && m < W * .985) { hi += l * w; q += w } } this.onMeter?.(s / k - Math.log2(ex), q ? hi / q - Math.log2(ex) : -99)
  }
}
