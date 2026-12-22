// The ground: a 44 km quadtree of survey heights, dressed with aerial photo colour far away and close-up materials nearby.
import { THREE, U, Pass, rt, material, renderer, floatTex, imageArray, image2D } from './gfx'
import * as D from './data'
import { REG } from './place'
import { buildQuays, type Quay } from './quay'

export const terrU = {
  uPhoto: { value: null as any }, uPhotoF: { value: null as any }, uNrm: { value: null as any }, uSplat: { value: null as any }, uDetC: { value: null as any }, uDetN: { value: null as any },
  uDet: { value: Array.from({ length: 10 }, () => new THREE.Vector4()) }, uTreeR: { value: 2200 }, uLodK: { value: 3.2 },
}

/** Colour, normal and roughness of the ground; shared with anything that must match it (grass, banks). */
export const GROUND = /* glsl */`
uniform sampler2DArray uPhoto,uNrm,uSplat,uDetC,uDetN; uniform sampler2D uPhotoF; uniform vec4 uDet[10]; uniform float uTreeR;
vec3 photoAt(vec2 p,float bias){ vec2 a=(p-uReg[0].xy)/uReg[0].z,b=valleyUv(p); float wa=inside(a,.012),wb=inside(b,.015); vec3 c=wa>=1.?vec3(0.):texture(uPhoto,vec3(b,1.),max(bias-3.,0.)).rgb; if(wb<1.) c=mix(texture(uPhotoF,(p-uReg[2].xy)/uReg[2].z).rgb,c,wb); c=mix(lum(c)*vec3(1.05,1.,.90),c,.74); return wa>0.?mix(c,texture(uPhoto,vec3(a,0.),bias).rgb,wa):c; }
vec4 nrmAt(vec2 p){ vec2 a=(p-uReg[0].xy)/uReg[0].z,b=valleyUv(p); float wa=inside(a,.02),wb=inside(b,.015); vec4 c=wa>=1.?vec4(.5):texture(uNrm,vec3(b,1.)); if(wb<1.) c=mix(texture(uNrm,vec3((p-uReg[2].xy)/uReg[2].z,2.)),c,wb); return wa>0.?mix(c,texture(uNrm,vec3(a,0.)),wa):c; }
struct Gnd{ vec3 alb; vec3 n; float ro; float ao; float wet; };
vec2 dgx,dgy;
vec2 plane(vec3 p,vec3 n,float dz){ vec3 w=pow(abs(n),vec3(6.)); w.y*=3.; w/=w.x+w.y+w.z; vec3 a=dFdx(p),b=dFdy(p); if(dz<w.x){ dgx=a.zy; dgy=b.zy; return p.zy; } if(dz<w.x+w.z){ dgx=a.xy; dgy=b.xy; return p.xy; } dgx=a.xz; dgy=b.xz; return p.xz; }
vec3 detail(int l,vec2 p,float far,out vec3 dn){ vec4 s=uDet[l]; float k=1./s.w; vec2 u=p*k; vec3 a=textureGrad(uDetC,vec3(u,l),dgx*k,dgy*k).rgb/s.rgb; dn=textureGrad(uDetN,vec3(u,l),dgx*k,dgy*k).xyz*2.-1.; mat2 m=mat2(.8,.6,-.6,.8)*(k/5.3); vec3 b=textureGrad(uDetC,vec3(m*p,l),m*dgx,m*dgy).rgb/s.rgb; dn.xy+=(textureGrad(uDetN,vec3(m*p,l),m*dgx,m*dgy).xy*2.-1.)*.7; return mix(a,vec3(1.),far*.6)*mix(vec3(1.),b,.45); }
`
const FS = GROUND + /* glsl */`
in vec3 vP; in float vCan; out vec4 o;
vec3 cliff(vec3 p,vec3 n,float s,out vec3 dn){ vec3 w=pow(abs(n),vec3(4.)); w.y*=.4; w/=w.x+w.y+w.z; vec3 a=vec3(0.); dn=vec3(0.); // three-way projection
  if(w.x>.02){ vec2 u=p.zy/s; a+=w.x*texture(uDetC,vec3(u,3.)).rgb; vec2 q=texture(uDetN,vec3(u,3.)).xy*2.-1.; dn+=w.x*vec3(0.,q.y,q.x); }
  if(w.z>.02){ vec2 u=p.xy/s; a+=w.z*texture(uDetC,vec3(u,3.)).rgb; vec2 q=texture(uDetN,vec3(u,3.)).xy*2.-1.; dn+=w.z*vec3(q.x,q.y,0.); }
  if(w.y>.02){ vec2 u=p.xz/s; a+=w.y*texture(uDetC,vec3(u,3.)).rgb; vec2 q=texture(uDetN,vec3(u,3.)).xy*2.-1.; dn+=w.y*vec3(q.x,0.,q.y); } return a/uDet[3].rgb; }
void main(){
  vec3 p=vP;
  #ifdef CLIP
  if(p.y<-.05) discard;
  #endif
  float dist=distance(uCam,p); vec3 v=(uCam-p)/dist; float dz=ign(gl_FragCoord.xy);
  vec4 nt=nrmAt(p.xz); vec3 n=vec3(nt.x*2.-1.,0.,nt.y*2.-1.); n.y=sqrt(max(.02,1.-dot(n.xz,n.xz))); vec3 ng=n;
  vec2 u0=(p.xz-uReg[0].xy)/uReg[0].z,u1=valleyUv(p.xz); float w0=inside(u0,.01),w1=inside(u1,.01);
  vec4 g=texture(uGeo,u1); float sv=mix(.9,g.z,w1); float can=texture(uCanopy,u1).r*42.*w1; float fwp=length(fwidth(p.xz));
  vec3 ph=photoAt(p.xz,0.),lo=photoAt(p.xz,3.); float steep=1.-ng.y;
  // what the ground is made of
  float gray=1.-sat((max(lo.r,max(lo.g,lo.b))-min(lo.r,min(lo.g,lo.b)))/max(lum(lo),.02)*1.6),high=smoothstep(900.,1500.,p.y);
  float asp=0.,set=0.,gvl=0.,grs,fst,rck,peb=0.; rck=max(smoothstep(.3,.5,steep),smoothstep(.10,.2,lum(lo))*smoothstep(.45,.75,gray)*high); fst=smoothstep(1.5,5.,can)*(1.-rck); grs=1.-max(rck,fst);
  if(w0>0.){ vec3 a=texture(uSplat,vec3(u0,0.)).rgb,b=texture(uSplat,vec3(u0,1.)).rgb; float r=max(0.,1.-a.r-a.g-a.b-b.r-b.g-b.b); asp=a.r*w0; set=a.g*w0; gvl=a.b*w0; grs=mix(grs,b.r,w0); fst=mix(fst,b.g,w0); rck=mix(rck,b.b,w0); rck=max(rck,smoothstep(.42,.62,steep)); peb=r*w0; }
  float under=smoothstep(.15,-.25,p.y); peb=mix(peb,1.,under); asp*=1.-under; set*=1.-under; grs*=1.-under; fst*=1.-under;
  float near=smoothstep(170.,25.,dist),mid=smoothstep(1500.,120.,dist); float wood=fst*smoothstep(uTreeR,uTreeR*.8,dist)*smoothstep(3.,9.,can); ph=mix(ph,mix(vec3(.052,.043,.026),ph,.3),wood); lo=mix(lo,mix(vec3(.052,.043,.026),lo,.3),wood); sv*=1.-.55*wood; vec3 alb=ph; vec3 dn=vec3(0.); float ro=.95,ao=1.,relief=0.;
  if(mid>0.){ vec3 c=vec3(0.),d; float W=1e-4; vec2 q=plane(p,ng,fract(dz*2.31+.4));
    #define LAYER(l,w,tint,rg,str) if(w>.02){ vec3 k=detail(l,q,1.-near,d)*(tint); float h=d.z*.5+.5; float e=w*w*(.15+h); c+=k*e; dn+=d*e*str; relief+=h*e; ro=mix(ro,rg,w); W+=e; }
    vec3 lt=mix(lo,ph,.35);
    LAYER(0,grs*.55,lt,.92,.8) LAYER(1,grs*.75,lt*vec3(.95,1.,.9),.92,.9) LAYER(2,fst,mix(lt*.8,uDet[2].rgb*.30,.45),.95,.9) LAYER(4,rck*smoothstep(.55,.3,steep),mix(lt,uDet[4].rgb*1.2,.3),.85,1.)
    LAYER(5,gvl,mix(lt*.8,uDet[5].rgb*.55,.6),.9,.8) LAYER(6,asp,mix(min(lum(lt),.24)*.72*vec3(1.02,1.,.97),uDet[6].rgb*.42,.45),.86,.6) LAYER(7,set,mix(lum(lt)*vec3(1.08,1.,.90),uDet[7].rgb*.62,.5),.78,1.) LAYER(8,peb,mix(uDet[8].rgb*.75,vec3(.10,.115,.075),sat(-p.y*.22)*.8),.7,1.)
    float cw=rck*smoothstep(.28,.5,steep); if(cw>.02){ vec3 e,f; vec3 k=cliff(p,ng,9.,e)*mix(vec3(1.),cliff(p,ng,47.,f),.75); float a=cw*cw*.8; c+=k*mix(lt,vec3(.30,.285,.26),.25)*a; dn+=vec3(0.); W+=a; n=normalize(n+(e*.55+f*.7)*cw*mid); }
    c/=W; dn/=W; relief/=W; alb=mix(ph,c,mid*.94); float s=near*(1.-smoothstep(.4,.6,steep)); n=normalize(vec3(n.x+dn.x*.75*s,n.y,n.z-dn.y*.75*s)); ao=mix(1.,.55+.45*relief,near); }
  if(rck>.02&&mid<1.){ vec3 e,f; vec3 k=cliff(p,ng,47.,e)*cliff(p,ng,210.,f); float a=rck*smoothstep(.2,.45,steep)*(1.-mid); alb=mix(alb,alb*mix(vec3(1.),k,.8),a); n=normalize(n+(e*.6+f*.6)*a); }
  // far off the picture from the air runs out: walls get beds and ledges, open slopes get dwarf pine
  float cr=smoothstep(.37,.57,steep)*(1.-mid),op=(1.-mid)*(1.-cr)*sat(smoothstep(.07,.16,steep)+smoothstep(380.,640.,p.y))*smoothstep(1500.,1150.,p.y); if(cr+op>.02){
    float fw=length(fwidth(p)),aa=smoothstep(8.,2.5,fw); vec3 wide=photoAt(p.xz,7.); float gn=sat((lo.g-max(lo.r,lo.b)*.97)/max(lum(lo),.02)*6.);
    if(cr>.01){ vec2 w2=ng.xz*ng.xz; float s=fract(dz*3.7+.13)*(w2.x+w2.y)<w2.x?p.z:p.x; float wp=fbm(vec2(s/150.,p.y/100.)),fl=vnoise(vec2(s/47.,p.y/190.)),y=(p.y+62.*wp+s*.06)/17.+1.9*vnoise(vec2(p.y/43.,3.))+1.3*smoothstep(.45,.55,fl),id=floor(y),b=y-id,hh=h11(id+300.);
      float shelf=smoothstep(0.,.08,b)*smoothstep(.12+.34*hh,.05+.12*hh,b)*smoothstep(.42,.70,vnoise(vec2(s/24.+id*7.3,id*3.1))*.7+.3*fl),ck=vnoise(vec2(s/5.5,p.y/30.)),st=vnoise(vec2(s/8.+40.,p.y/160.)),gr=vnoise(vec2(s,p.y)/3.3);
      vec3 rock=vec3(.335,.322,.295)*(.70+.45*wp)*mix(1.,.60+.60*ck,.35+.5*aa)*mix(1.,.78+.40*gr,aa*.7)*mix(.72,1.05,smoothstep(.28,.60,st))*mix(1.,mix(.84,1.08,smoothstep(0.,1.,b)),smoothstep(.35,.7,vnoise(vec2(s/31.+id*2.7,id*1.3))))*mix(.74,1.1,smoothstep(.2,.5,fl)); float veg=sat(shelf*1.15+smoothstep(.60,.38,steep)*smoothstep(.34,.60,vnoise(vec2(s,p.y)/21.+9.)+gn*.22-.05));
      vec3 gv=mix(vec3(.024,.038,.017),vec3(.055,.078,.028),vnoise(vec2(s,p.y)/6.5)); gv=mix(gv,lum(gv)*vec3(1.9,1.15,.5),uSeason.y*.5); alb=mix(alb,mix(rock,gv,veg)*mix(.72,1.25,sat(lum(wide)*5.)),cr*.92); vec3 tg=normalize(vec3(-ng.z,0.,ng.x)+1e-4); n=normalize(n+cr*(vec3(0.,1.,0.)*(shelf*.6-.08)+tg*((ck-.5)*.8*(.4+.6*aa)+(fl-.5)*.7))); }
    if(op>.01){ vec3 a=nd(p.xz/27.),b=nd(p.xz/9.+17.); float cl=a.x*.58+b.x*.42,pine=smoothstep(.45,.58,cl+gn*.05)*mix(.35,1.,gn)*(1.-rck*.5); vec3 gv=mix(vec3(.022,.036,.016),vec3(.048,.070,.026),b.x); alb=mix(alb,mix(ph*1.12,gv*mix(.8,1.3,sat(lum(wide)*5.)),pine*.78*mix(.6,1.,aa)),op*(1.-smoothstep(1.,4.,can))); n=normalize(n-vec3(a.y/27.*.58+b.y/9.*.42,0.,a.z/27.*.58+b.z/9.*.42)*op*6.*smoothstep(12.,3.,fw)); } }
  // seasons on open ground
  float dry=uSeason.w*grs; alb=mix(alb,lum(alb)*vec3(1.35,1.06,.62),dry*.62); alb=mix(alb,lum(alb)*vec3(1.16,1.,.80),uSeason.w*.55*(1.-asp-set)); alb=mix(alb,alb*vec3(.86,1.12,.62)+vec3(.0,.008,.0),uSeason.z*grs*.55);
  float far=smoothstep(uTreeR*.8,uTreeR,dist)*smoothstep(1.,4.,can); if(far>0.){ // distant forest: crowns from the laser canopy
    vec2 e=vec2(1./4096.,0.); float ll=max(0.,log2(fwp/4.)); float cx=textureLod(uCanopy,u1+e.xy,ll).r-textureLod(uCanopy,u1-e.xy,ll).r,cy=textureLod(uCanopy,u1+e.yx,ll).r-textureLod(uCanopy,u1-e.yx,ll).r,cm=textureLod(uCanopy,u1,ll+2.5).r*42.;
    vec3 nn=normalize(vec3(ng.x-cx*42./8.*.55,ng.y,ng.z-cy*42./8.*.55)+(h32(floor(p.xz/3.3))-.5)*.35*smoothstep(9.,2.,fwp)); n=normalize(mix(n,nn,far)); float con=g.w; float crown=sat((can-cm)/9.+.55); ao=mix(ao,.32+.62*crown,far);
    vec3 fc=ph*mix(.95,.8,con); float lf=(1.-con)*uSeason.x; vec3 aut=mix(vec3(.30,.13,.03),vec3(.36,.24,.05),h12(floor(p.xz/9.))); fc=mix(fc,aut*lum(ph)*9.,uSeason.y*(1.-con)*.8); fc=mix(fc,fc*vec3(1.05,1.25,.6)*1.15,uSeason.z*(1.-con)*.7); fc=mix(fc,vec3(.085,.07,.058)*(.6+lum(ph)*5.),(1.-con)*(1.-uSeason.x)*.85); alb=mix(alb,fc,far); }
  float wet=uWet.x*(1.-under)*(1.-far*.5); float bank=smoothstep(.5,.05,p.y)*step(0.,p.y+.3); wet=max(wet,bank*.8); alb*=mix(1.,.62,wet*(1.-.4*rck)); ro=mix(ro,ro*.62,wet);
  float pud=0.; if(uWet.x>.3&&near>0.&&w0>0.){ pud=(asp+set*.7+gvl*.5)*smoothstep(.55,.72,fbm(p.xz*.35)+uWet.x*.16-relief*.12)*sat(uWet.x*1.6-.5)*smoothstep(.97,.995,ng.y)*near; ro=mix(ro,.06,pud); n=normalize(mix(n,vec3(0,1,0),pud*.95)); alb*=1.-.45*pud; }
  float sn=snowCover(p,mix(ng,n,.35),relief)*(1.-under); sn*=1.-.85*far*(1.-uSnow.z); float path=(asp+set)*smoothstep(1.2,.2,snowDepth(p.y)*2.); sn*=mix(1.,mix(.45,smoothstep(.30,.62,fbm(p.xz*.31)*.75+fbm(p.xz*2.3)*.25-relief*.10+.10),near),path); vec3 key=keyLight(p,ng,dz)*(1.-.72*wood);
  if(sn>0.){ alb=mix(alb,vec3(.86,.885,.92)*(.93+.07*relief),sn); vec3 sd; if(near>0.){ dgx=dFdx(p.xz); dgy=dFdy(p.xz); detail(9,p.xz,0.,sd); n=normalize(mix(n,normalize(vec3(ng.x+sd.x*.35,ng.y,ng.z-sd.y*.35)),sn)); } else n=normalize(mix(n,ng,sn*.6)); ro=mix(ro,.72,sn); ao=mix(ao,1.,sn*.8); }
  float f0=mix(.03,.02,sat(wet+pud)); if(vCan>0.) key*=mix(1.,.55+.45*ao,far); if(under>0.&&p.y>-6.){ vec2 c=p.xz*.55; float t=uTime.x*.6; float a=1.-abs(vnoise(c+vec2(t,t*.7))*2.-1.),b=1.-abs(vnoise(c*1.3-vec2(t*.8,t))*2.-1.); key*=1.+pow(sat(a*b),5.)*3.*exp(p.y*.5)*under; }
  vec4 r=shade(alb,p,n,v,ro,f0,ao,sv,key,lampLight(p)); if(sn>.3&&near>0.) { float gl=h12(floor(p.xz*70.)); r.rgb+=key*sn*near*step(.9965,gl)*pow(sat(dot(reflect(-v,normalize(n+(h32(floor(p.xz*70.))-.5)*.8)),uKeyDir)),18.)*1.5; }
  o=r;
}`
const VS = /* glsl */`
in vec3 position; in vec4 aNode; uniform float uLodK,uTreeR; uniform vec3 uEye; out vec3 vP; out float vCan;
void main(){ float s=aNode.z,N=GRID; vec2 g=position.xy; vec2 w=aNode.xy+g*s; float h=hAt(w); float d=distance(vec3(w.x,h,w.y),uEye),R=uLodK*s; float m=smoothstep(R*.72,R*.97,d); vec2 f=fract(g*N*.5)*2./N; g-=f*m; w=aNode.xy+g*s; h=hAt(w);
  float far=smoothstep(uTreeR*.8,uTreeR,d); float can=0.; if(far>0.&&h>.3){ can=textureLod(uCanopy,valleyUv(w),max(0.,log2(s/N/4.)-.5)).r*42.*inside(valleyUv(w),.01)*far; } vCan=can; vP=vec3(w.x,h+can*.86,w.y); vec3 q=vP; q.y-=position.z*s*.045; gl_Position=projectionMatrix*viewMatrix*vec4(q,1.); }`

const ROOT = 44032, LV = 10
export class Terrain {
  mesh!: THREE.Mesh; twin!: THREE.Mesh; geo!: THREE.InstancedBufferGeometry; nodes = new Float32Array(4 * 4096); attr!: THREE.InstancedBufferAttribute
  sh!: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget]; pS0!: Pass; pS1!: Pass; lastKey = new THREE.Vector3(); lo!: Float32Array; hi!: Float32Array; grid: number
  constructor(grid = 64, public shadowN = 2048) { this.grid = grid }
  quays: Quay[][] = []; paved = (_x: number, _z: number) => 0
  async load(q: { photo: number; detail: number; shadow: number }, shore: number[][]) {
    const info = await D.json('terrain.json'), mats = await D.json('materials.json'), R = info.regions
    const [h0, h1, h2, pc, pv, pf, sa, sb, can, con, dc, dn, hs] = await Promise.all([D.heights('core', R.core), D.heights('valley', R.valley), D.heights('far', R.far), D.image('photo_core.avif'), D.image('photo_valley.avif'), D.image('photo_far.avif'), D.image('splat_a.webp'), D.image('splat_b.webp'), D.image('canopy.webp'), D.image('conifer.webp'), D.strip('ground_c.avif', q.detail), D.strip('ground_n.avif', q.detail), D.bin('buildings.bin')])
    { const n = 1024, c = new OffscreenCanvas(n, n), x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(sa, 0, 0, n, n); const d = x.getImageData(0, 0, n, n).data, C = REG.core; const g = new Uint8Array(n * n); for (let i = 0; i < g.length; i++) g[i] = Math.min(255, d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]); this.paved = (X, Z) => { const i = Math.floor((X - C.x) / C.extent * n), j = Math.floor((Z - C.z) / C.extent * n); return i < 0 || j < 0 || i >= n || j >= n ? 0 : g[j * n + i] / 255 }; this.quays = buildQuays(h0, R.core.size, shore[0], this.paved, hs) }
    D.setFields([['core', h0], ['valley', h1], ['far', h2]].map(([k, d]: any) => ({ ...(REG as any)[k], size: R[k].size, data: d })))
    ;(['core', 'valley', 'far'] as const).forEach((k, i) => U.uReg.value[i].set(REG[k].x, REG[k].z, REG[k].extent, R[k].size))
    U.uH0.value = floatTex(h0, 2048, 2048); U.uH1.value = floatTex(h1, 2048, 2048); U.uH2.value = floatTex(h2, 1024, 1024)
    const fit = async (im: ImageBitmap) => q.photo < im.width ? createImageBitmap(im, { resizeWidth: q.photo, resizeHeight: q.photo, resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }) : im
    terrU.uPhoto.value = imageArray([await fit(pc), await fit(pv)], { srgb: true, aniso: 8 }); terrU.uPhotoF.value = image2D(pf, { srgb: true, aniso: 4 }); terrU.uSplat.value = imageArray([sa, sb], { aniso: 8 })
    terrU.uDetC.value = imageArray(dc, { srgb: true, repeat: true, aniso: 4 }); terrU.uDetN.value = imageArray(dn, { repeat: true, aniso: 2 }); mats.ground.forEach((m: any, i: number) => terrU.uDet.value[i].set(m.mean[0], m.mean[1], m.mean[2], m.size))
    U.uCanopy.value = imageArray2(can); const conT = image2D(con)
    for (const b of [pc, pv, pf, sa, sb, con, ...dc, ...dn]) b.close()
    this.canopy = pixels(can, 2048); can.close()
    this.minmax(h1, h2)
    // normals of all three regions
    const nrm = new THREE.WebGLArrayRenderTarget(2048, 2048, 3, { type: THREE.UnsignedByteType, depthBuffer: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, anisotropy: 8 }); terrU.uNrm.value = nrm.texture
    const pn = new Pass(`uniform sampler2D uT; uniform float uN,uE; float H(ivec2 i){ return texelFetch(uT,clamp(i,ivec2(0),ivec2(int(uN)-1)),0).r; } float B(vec2 q){ vec2 p=q*uN-.5; ivec2 i=ivec2(floor(p)); vec2 f=p-vec2(i); return mix(mix(H(i),H(i+ivec2(1,0)),f.x),mix(H(i+ivec2(0,1)),H(i+1),f.x),f.y); } out vec4 o; void main(){ float e=1./uN,m=2.*uE/uN; float l=B(vUv-vec2(e,0)),r=B(vUv+vec2(e,0)),u=B(vUv-vec2(0,e)),d=B(vUv+vec2(0,e)); vec3 n=normalize(vec3(l-r,m,u-d)); float c=B(vUv); o=vec4(n.xz*.5+.5,sat(.5+(l+r+u+d-4.*c)/m*.5),1.); }`, { uT: { value: null }, uN: { value: 0 }, uE: { value: 0 } })
    ;([[U.uH0.value, 2048, 2048], [U.uH1.value, 2048, 16384], [U.uH2.value, 1024, 44032]] as any[]).forEach(([t, n, e], i) => { pn.u.uT.value = t; pn.u.uN.value = n; pn.u.uE.value = e; nrm.texture.generateMipmaps = i === 2; pn.render(nrm as any, i) })
    // valley summary map: height, canopy, sky visibility, conifers
    const g = rt(1024, 1024, { mips: false }); U.uGeo.value = null
    new Pass(`uniform sampler2D uCon; ${'' /* horizon search in 16 directions */}
      float h(vec2 uv){ return hAt2(uv); } out vec4 o; void main(){ float c=h(vUv),s=0.; const int A=16; for(int a=0;a<A;a++){ float t=(float(a)+.5)/float(A)*2.*PI; vec2 d=vec2(cos(t),sin(t)); float m=0.; float r=24.; for(int i=0;i<22;i++){ vec2 q=vUv+d*r/uReg[1].z; if(q.x<0.||q.y<0.||q.x>1.||q.y>1.) break; m=max(m,(h(q)-c-2.)/r); r*=1.33; } s+=1./(1.+m*m); } o=vec4(c,texture(uCanopy,vUv).r*42.,s/float(A),texture(uCon,vUv).r); }`.replace('float h(vec2 uv)', 'float hAt2(vec2 uv){ vec2 p=uv*uReg[1].w-.5; ivec2 i=ivec2(floor(p)),m=ivec2(int(uReg[1].w)-1),z=ivec2(0); vec2 f=p-vec2(i); float a=texelFetch(uH1,clamp(i,z,m),0).r,b=texelFetch(uH1,clamp(i+ivec2(1,0),z,m),0).r,c=texelFetch(uH1,clamp(i+ivec2(0,1),z,m),0).r,d=texelFetch(uH1,clamp(i+1,z,m),0).r; return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }\n float h(vec2 uv)'), { uCon: { value: conT }, uGeo: { value: null } }).render(g)
    U.uGeo.value = g.texture
    const n = q.shadow; this.shadowN = n; const o = { type: THREE.HalfFloatType, format: THREE.RGFormat }; this.sh = [rt(n, n, o), rt(n, n, o)]
    this.pS0 = new Pass(`out vec4 o; void main(){ vec2 p=vUv*uReg[1].w-.5; ivec2 i=ivec2(floor(p)),m=ivec2(int(uReg[1].w)-1),z=ivec2(0); vec2 f=p-vec2(i); float a=texelFetch(uH1,clamp(i,z,m),0).r,b=texelFetch(uH1,clamp(i+ivec2(1,0),z,m),0).r,c=texelFetch(uH1,clamp(i+ivec2(0,1),z,m),0).r,d=texelFetch(uH1,clamp(i+1,z,m),0).r; o=vec4(mix(mix(a,b,f.x),mix(c,d,f.x),f.y)-1.); }`, { uTShadow: { value: null } })
    this.pS1 = new Pass(`uniform sampler2D uS; uniform vec4 uSt; out vec4 o; void main(){ vec2 a=texture(uS,vUv).rg,q=vUv+uSt.xy; vec2 b=q.x<0.||q.y<0.||q.x>1.||q.y>1.?vec2(-999.):texture(uS,q).rg-uSt.zw; o=vec4(max(a,b),0,1); }`, { uS: { value: null }, uSt: { value: new THREE.Vector4() }, uTShadow: { value: null } })
    this.build()
  }
  canopy!: { n: number; data: Uint8Array }
  canopyAt(x: number, z: number) { const n = this.canopy.n, i = Math.floor((x - REG.valley.x) / REG.valley.extent * n), j = Math.floor((z - REG.valley.z) / REG.valley.extent * n); return i < 0 || j < 0 || i >= n || j >= n ? 0 : this.canopy.data[j * n + i] / 255 * 42 }
  /** Highest and lowest ground in every quadtree cell down to 172 m. */
  minmax(h1: Float32Array, h2: Float32Array) {
    const L = 8, n = 1 << L, off = [0]; for (let l = 0; l <= L; l++) off.push(off[l] + (1 << l) ** 2); this.lo = new Float32Array(off[L + 1]).fill(1e9); this.hi = new Float32Array(off[L + 1]).fill(-1e9); this.off = off
    const add = (d: Float32Array, m: number, r: any) => { for (let j = 0; j < m; j++) { const z = Math.floor((r.z + (j + .5) / m * r.extent - REG.far.z) / ROOT * n); for (let i = 0; i < m; i++) { const x = Math.floor((r.x + (i + .5) / m * r.extent - REG.far.x) / ROOT * n), o = off[L] + z * n + x, v = d[j * m + i]; if (v < this.lo[o]) this.lo[o] = v; if (v > this.hi[o]) this.hi[o] = v } } }
    add(h2, 1024, REG.far); add(h1, 2048, REG.valley)
    for (let l = L - 1; l >= 0; l--) { const m = 1 << l; for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const o = off[l] + j * m + i; for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const c = off[l + 1] + (j * 2 + b) * m * 2 + i * 2 + a; this.lo[o] = Math.min(this.lo[o], this.lo[c]); this.hi[o] = Math.max(this.hi[o], this.hi[c]) } } }
  }
  off: number[] = []
  build() {
    const N = this.grid, P: number[] = [], I: number[] = [], id = (i: number, j: number) => j * (N + 1) + i
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) P.push(i / N, j / N, 0)
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = id(i, j), b = id(i + 1, j), c = id(i, j + 1), d = id(i + 1, j + 1); (i + j) & 1 ? I.push(a, c, b, b, c, d) : I.push(a, c, d, a, d, b) }
    const skirt = (A: number[], flip: boolean) => { const s = P.length / 3; for (const k of A) P.push(P[k * 3], P[k * 3 + 1], 1); for (let k = 0; k < A.length - 1; k++) { const a = A[k], b = A[k + 1], c = s + k, d = s + k + 1; flip ? I.push(a, b, c, b, d, c) : I.push(a, c, b, b, c, d) } }
    const R = Array.from({ length: N + 1 }, (_, i) => i); skirt(R.map(i => id(i, 0)), true); skirt(R.map(i => id(i, N)), false); skirt(R.map(i => id(0, i)), false); skirt(R.map(i => id(N, i)), true)
    const g = this.geo = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setIndex(I); this.attr = new THREE.InstancedBufferAttribute(this.nodes, 4).setUsage(THREE.DynamicDrawUsage) as any; g.setAttribute('aNode', this.attr); g.instanceCount = 0
    const u = { ...terrU, uEye: { value: new THREE.Vector3() } }, mk = (def: Record<string, string>) => { const m = new THREE.Mesh(g, material({ vs: VS, fs: FS, u, def: { GRID: N + '.', ...def }, side: THREE.DoubleSide })); m.frustumCulled = false; m.renderOrder = 5; return m } // drawn after what stands on it, so hidden ground costs nothing
    this.mesh = mk({}); this.twin = mk({ CLIP: '1' })
  }
  /** Pick quadtree nodes for a viewpoint. */
  select(eye: THREE.Vector3, vp: THREE.Matrix4, k: number) {
    const e = vp.elements, pl: number[][] = []; for (const [a, s] of [[0, 1], [0, -1], [1, 1], [1, -1]]) { const p = [e[3] + s * e[a], e[7] + s * e[4 + a], e[11] + s * e[8 + a], e[15] + s * e[12 + a]]; const l = Math.hypot(p[0], p[1], p[2]); pl.push(p.map(v => v / l)) }
    pl.push([e[3], e[7], e[11], e[15]].map(v => v / Math.hypot(e[3], e[7], e[11])))
    let n = 0; const out = this.nodes, { lo, hi, off } = this
    const go = (l: number, i: number, j: number) => {
      const s = ROOT / (1 << l), x = REG.far.x + i * s, z = REG.far.z + j * s, q = Math.min(l, 8), d = l - q, o = off[q] + (j >> d) * (1 << q) + (i >> d), a = lo[o] - 2, b = hi[o] + 42
      for (const p of pl) if (p[0] * (p[0] > 0 ? x + s : x) + p[1] * (p[1] > 0 ? b : a) + p[2] * (p[2] > 0 ? z + s : z) + p[3] < 0) return
      const dx = Math.max(x - eye.x, 0, eye.x - x - s), dy = Math.max(a - eye.y, 0, eye.y - b), dz = Math.max(z - eye.z, 0, eye.z - z - s)
      if (l < LV && Math.hypot(dx, dy, dz) < k * s / 2) { go(l + 1, i * 2, j * 2); go(l + 1, i * 2 + 1, j * 2); go(l + 1, i * 2, j * 2 + 1); go(l + 1, i * 2 + 1, j * 2 + 1) } else if (n < 4096) { out[n * 4] = x; out[n * 4 + 1] = z; out[n * 4 + 2] = s; out[n * 4 + 3] = l; n++ }
    }
    go(0, 0, 0); this.geo.instanceCount = n; this.attr.clearUpdateRanges(); this.attr.addUpdateRange(0, n * 4); this.attr.needsUpdate = true; terrU.uLodK.value = k; (this.mesh.material as THREE.RawShaderMaterial).uniforms.uEye.value.copy(eye); return n
  }
  /** Mountain shadows: for every spot, the height above which the sun is visible, by doubling steps toward the light. */
  shadow(force = false) {
    const k = U.uKeyDir.value; if (!force && k.distanceTo(this.lastKey) < .0012) return; this.lastKey.copy(k)
    const n = this.shadowN, cell = REG.valley.extent / n, h = Math.hypot(k.x, k.z) || 1e-6, el = Math.atan2(k.y, h), a = Math.tan(Math.max(.002, el + .0055)), b = Math.tan(Math.max(.001, el - .0045)); this.pS0.render(this.sh[0])
    for (let s = 1, i = 0; i < Math.log2(n); i++, s *= 2) { const d = s * cell * .97; this.pS1.u.uS.value = this.sh[0].texture; this.pS1.u.uSt.value.set(k.x / h * d / REG.valley.extent, k.z / h * d / REG.valley.extent, d * a, d * b); this.pS1.render(this.sh[1]); const t = this.sh[0]; this.sh[0] = this.sh[1]; this.sh[1] = t }
    U.uTShadow.value = this.sh[0].texture
  }
}
function imageArray2(im: ImageBitmap) { return image2D(im) }
export function pixels(im: ImageBitmap, n: number) { const c = new OffscreenCanvas(n, n), x = c.getContext('2d', { willReadFrequently: true })!; x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, n, n); const d = x.getImageData(0, 0, n, n).data, o = new Uint8Array(n * n); for (let i = 0; i < o.length; i++) o[i] = d[i * 4]; return { n, data: o } }
