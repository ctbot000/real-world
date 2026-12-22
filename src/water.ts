// The lake: mirrored scenery bent by wind waves, sun glitter, clear green depth near the shore, wakes and rain rings.
import { THREE, U, Pass, rt, material } from './gfx'

export const MAXB = 8
export const waterU = {
  uMir: { value: null as THREE.Texture | null }, uMirVP: { value: new THREE.Matrix4() }, uScene: { value: null as THREE.Texture | null }, uWave: { value: null as THREE.Texture | null },
  uTanF: { value: new THREE.Vector2(1, 1) }, uBoat: { value: Array.from({ length: MAXB }, () => new THREE.Vector4(0, 0, 1, 0)) }, uBoatS: { value: Array.from({ length: MAXB }, () => new THREE.Vector4()) }, uMirOn: { value: 1 },
}
export class Water {
  mesh: THREE.Mesh
  constructor(shore: number[][]) {
    const w = rt(512, 512, { mips: true, wrap: THREE.RepeatWrapping, aniso: 8 })
    new Pass(`out vec4 o; void main(){ vec2 s=vec2(0.); float h=0.; for(int i=0;i<72;i++){ float f=float(i); vec3 r=h32(vec2(f,3.7)); float k=2.+floor(pow(r.x,1.5)*30.); float a=(r.y-.5)*2.5+(r.z-.5)*.7; vec2 q=floor(vec2(cos(a),sin(a))*k+.5); float l=length(q); if(l<1.) continue; float A=pow(l,-1.35); float p=dot(q,vUv)*2.*PI+h11(f*7.3)*2.*PI; float c=cos(p); s+=q/l*A*l*c; h+=A*sin(p); } s*.105; s*=.105; o=vec4(s,dot(s,s),h*.2); }`.replace('s*.105; ', ''), { uWave: { value: null } }).render(w)
    waterU.uWave.value = w.texture
    let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const r of shore) for (let i = 0; i < r.length; i += 2) { a = Math.min(a, r[i] / 10); c = Math.max(c, r[i] / 10); b = Math.min(b, r[i + 1] / 10); d = Math.max(d, r[i + 1] / 10) }
    const g = new THREE.PlaneGeometry(c - a + 40, d - b + 40, 24, 48); g.rotateX(-Math.PI / 2); g.translate((a + c) / 2, 0, (b + d) / 2)
    this.mesh = new THREE.Mesh(g, material({
      vs: `in vec3 position; out vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
      fs: /* glsl */`uniform sampler2D uMir,uScene,uWave; uniform mat4 uMirVP; uniform vec2 uTanF; uniform vec4 uBoat[${MAXB}],uBoatS[${MAXB}]; uniform float uMirOn; in vec3 vP; out vec4 o;
      vec4 W(vec2 p,float s,vec2 v,float a){ float c=cos(a),r=sin(a); vec2 q=mat2(c,r,-r,c)*(p-v*uTime.x)/s; vec4 w=texture(uWave,q); w.xy=mat2(c,-r,r,c)*w.xy; return w; }
      vec2 rings(vec2 p){ vec2 s=vec2(0.); for(int k=0;k<2;k++){ vec2 q=p*(k==0?1.3:2.1)+float(k)*17.; vec2 c=floor(q); for(int i=0;i<4;i++){ vec2 g=c+vec2(i&1,i>>1); vec3 h=h32(g+float(k)*31.); float t=fract(uTime.x*(.7+h.z*.5)+h.x*7.); vec3 h2=h32(g+floor(uTime.x*(.7+h.z*.5)+h.x*7.)*1.7); vec2 d=q-g-h2.xy*.8-.1; float r=length(d); float e=r-t*.7; s+=d/max(r,1e-3)*sin(e*34.)*exp(-e*e*90.)*(1.-t)*step(h2.z,uWet.y*1.4); } } return s; }
      void main(){ vec3 p=vP; float dist=distance(uCam,p); vec3 v=(uCam-p)/dist; float dz=ign(gl_FragCoord.xy); vec2 wd=uWind.xy; float wa=atan(wd.y,wd.x);
        float patchy=smoothstep(.3,.75,fbm(p.xz/170.+wd*uTime.x*.006)*.65+fbm(p.xz/47.-wd*uTime.x*.012)*.35); float amp=mix(.12,1.,uWind.z)*mix(.18,1.25,patchy);
        vec2 wq=vec2(fbm(p.xz/190.),fbm(p.xz/230.+37.))-.5; vec4 a=W(p.xz+wq*9.,6.3,wd*.9,-wa),b=W(p.xz+31.+wq.yx*30.,17.,wd*1.5,-wa+.5),c=W(p.xz+77.+wq*90.,53.,wd*2.3,-wa-.35),d=W(p.xz+9.,2.3,wd*.5,-wa+1.1); vec4 k=vec4(.55,.5,.38,.32)*amp; vec2 s=a.xy*k.x+b.xy*k.y+c.xy*k.z+d.xy*k.w; float var=max(0.,a.z-dot(a.xy,a.xy))*k.x*k.x+max(0.,b.z-dot(b.xy,b.xy))*k.y*k.y+max(0.,c.z-dot(c.xy,c.xy))*k.z*k.z+max(0.,d.z-dot(d.xy,d.xy))*k.w*k.w+2e-5;
        float foam=0.,calm=0.; for(int i=0;i<${MAXB};i++){ vec4 B=uBoat[i],S=uBoatS[i]; if(S.x<.2) continue; vec2 r=p.xz-B.xy; float al=-dot(r,B.zw),ac=dot(r,vec2(-B.w,B.z)); if(al<-S.y||al>420.) continue; float e=al*.34+S.z*.4,lam=max(1.2,S.x*S.x*.43),ff=exp(-max(al,0.)/(60.+S.y*7.))*smoothstep(-S.y*.55,S.y*.2,al)*min(1.,S.x*.28); float g=exp(-sq((abs(ac)-e)/(1.2+max(al,0.)*.055))); vec2 dir=normalize(-B.zw*.8+vec2(-B.w,B.z)*sign(ac)*.6); s+=dir*cos((dot(r,dir))*6.2832/lam)*g*ff*.21*S.w; float in1=smoothstep(e,e*.6,abs(ac)); s+=B.zw*cos(al*6.2832/(lam*1.5))*in1*ff*.05*S.w; float tr=smoothstep(S.z*.75+al*.03,S.z*.25,abs(ac))*step(-S.y*.4,al); calm=max(calm,tr*exp(-max(al,0.)/150.)); foam+=tr*exp(-max(al,0.)/(4.+S.x*5.))*S.w*(.35+.65*vnoise(p.xz*2.7+uTime.x*.6))*smoothstep(.8,3.5,S.x); foam+=smoothstep(.5,0.,abs(abs(ac)-S.z*.55))*smoothstep(-S.y*.5,-S.y*.1,al)*smoothstep(S.y*.3,-S.y*.3,al)*.5*smoothstep(1.,4.,S.x); }
        s*=1.-.6*calm; if(uWet.y>0.&&dist<90.) s+=rings(p.xz)*.16*smoothstep(90.,20.,dist)*sat(uWet.y*2.); var+=uWet.y*.0012;
        // what lies under the surface
        vec2 uv=gl_FragCoord.xy/uRes; float near=1./(1.+dist*.03); vec2 ru=uv+s*vec2(.35,.5)*near; vec4 bg=texture(uScene,ru); if(bg.a<dist){ ru=uv; bg=texture(uScene,uv); } float L=max(0.,bg.a-dist),dep=L*abs(v.y); vec3 n=normalize(vec3(-s.x,1.,-s.y));
        float cl=cloudSun(p),ts=terrainSun(p); vec3 kc=keyColor(0.)*ts*cl; float sh=dist<900.?csm(p,vec3(0,1,0),dz):1.; vec3 amb=shIrr(vec3(0,1,0))*skyVis(p.xz)+uFlash; vec3 abso=vec3(.40,.085,.075); vec3 T=exp(-abso*(L+dep)*.8); vec3 body=(amb*.9+kc*mix(1.,sh,.7)*max(uKeyDir.y,0.)/PI*1.1)*vec3(.0062,.0290,.0300);
        vec3 under=bg.rgb*T+body*(1.-exp(-.11*L));
        // mirrored world: tilt along the view moves the image up and down, tilt across it hardly at all at low angles
        vec2 f=normalize(uCam.xz-p.xz+1e-4); float sa=dot(s,f),sp=dot(s,vec2(-f.y,f.x)); float el=asin(sat(v.y)); vec2 g2=vec2(fract(dz*7.31+.17),fract(dz*3.77+.61)); float rn=sqrt(-2.*log(max(g2.x,1e-3))); sa+=sqrt(var*.5)*rn*cos(6.2832*g2.y)*.85; sp+=sqrt(var*.5)*rn*sin(6.2832*g2.y)*.85; float e2=el-2.*sa; e2=abs(e2)+.002; float de=e2-el; vec4 m=uMirVP*vec4(p,1.); vec2 mu=m.xy/m.w; mu.y-=de/uTanF.y*.92; mu.x+=2.*sp*max(v.y,.03)/uTanF.x; mu=mu*.5+.5; vec3 rd=reflect(-v,n); rd.y=abs(rd.y)+.01;
        vec3 rf=uMirOn>.5?texture(uMir,clamp(mu,.002,.998)).rgb:textureLod(uEnv,rd,1.).rgb*(.35+.65*skyVis(p.xz)); float nv=sat(dot(v,normalize(vec3(-s.x*.6,1.,-s.y*.6)))); float F=.02+.98*pow(1.-nv,5.)/(1.+22.*sqrt(var)); F=mix(F,.02+.98*pow(1.-max(v.y,.02),5.)*.8,.35);
        // sun glitter
        vec3 h=normalize(v+uKeyDir); float nh=sat(dot(n,h)),al=clamp(sqrt(var*2.+.00012),.012,.6); float D=ggx(nh,al)*smithV(max(v.y,.02),max(uKeyDir.y,.02),al); vec3 sp2=kc*sh*min(D*(.02+.98*pow(1.-sat(dot(v,h)),5.))*max(uKeyDir.y,0.),180.);
        vec3 c0=mix(under,rf,F)+sp2; float edge=smoothstep(0.,.10,dep+.02*vnoise(p.xz*3.)); c0=mix(bg.rgb,c0,edge); float shoreF=smoothstep(.35,.0,dep)*smoothstep(.55,.8,vnoise(p.xz*1.7+uTime.x*.25))*.12*uWind.z; foam=sat(foam+shoreF); c0=mix(c0,(amb+kc*sh*max(uKeyDir.y,0.)/PI)*.75,foam*.8); o=vec4(c0,0.); }`, u: waterU, depthWrite: true, side: THREE.DoubleSide
    })); this.mesh.frustumCulled = false
  }
}
