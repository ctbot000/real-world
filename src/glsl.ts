// GLSL shared by every material: light, shadow, snow, noise, fog lookup.
export const LIB = /* glsl */`
#define PI 3.14159265359
#define sat(x) clamp(x,0.,1.)
uniform vec4 uTime; uniform vec2 uRes; uniform mat4 uVP,uPrevVP,uInvVP; uniform vec3 uCam,uCamDir; uniform float uExpo;
uniform vec3 uKeyDir,uKeyLow,uKeyHigh,uSunDir,uMoonDir; uniform float uSunE,uMoonE; uniform vec3 uSH[9]; uniform samplerCube uEnv;
uniform vec4 uAir,uMist; uniform sampler2DShadow uShadow; uniform mat4 uShadowM[4]; uniform vec4 uShadowT; uniform float uShadowOn;
uniform sampler2D uTShadow,uCShadow; uniform vec4 uCShadowT; uniform sampler2D uFogA,uFogB; uniform vec4 uFogP;
uniform sampler2D uH0,uH1,uH2; uniform vec4 uReg[3]; uniform sampler2D uGeo,uCanopy;
uniform vec4 uSeason,uSnow,uWet,uWind; uniform vec4 uWan[2]; uniform vec3 uWanC[2]; uniform float uNight,uLampE,uClip,uFlash; uniform sampler2D uLamp; uniform sampler3D uNoise3;

#ifdef REV
#define ndcz(z) (z)
#define isSky(z) ((z)<=0.)
#else
#define ndcz(z) ((z)*2.-1.)
#define isSky(z) ((z)>=1.)
#endif
vec3 worldAt(vec2 uv,float z){ vec4 q=uInvVP*vec4(uv*2.-1.,ndcz(z),1.); return q.xyz/q.w; }
float sq(float x){ return x*x; }
float lum(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }
float h11(float p){ p=fract(p*.1031); p*=p+33.33; return fract(p*(p+p)); }
float h12(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
vec3 h32(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yxz+33.33); return fract((q.xxy+q.yzz)*q.zyx); }
float vnoise(vec2 p){ vec2 i=floor(p),f=p-i; f=f*f*(3.-2.*f); return mix(mix(h12(i),h12(i+vec2(1,0)),f.x),mix(h12(i+vec2(0,1)),h12(i+vec2(1,1)),f.x),f.y); }
/** Value noise with its slope. */
vec3 nd(vec2 p){ vec2 i=floor(p),f=p-i,u=f*f*(3.-2.*f),d=6.*f*(1.-f); float a=h12(i),b=h12(i+vec2(1,0)),c=h12(i+vec2(0,1)),e=a-b-c+h12(i+1.); return vec3(a+(b-a)*u.x+(c-a)*u.y+e*u.x*u.y,d*(vec2(b-a,c-a)+e*u.yx)); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=mat2(1.6,1.2,-1.2,1.6)*p+7.3; a*=.5; } return s/.9375; }
// interleaved gradient noise, shifted every frame so TAA averages it
float ign(vec2 p){ p+=5.588238*mod(uTime.y,64.); return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }

vec3 octDec(vec2 e){ vec3 n=vec3(e,1.-abs(e.x)-abs(e.y)); float t=max(-n.z,0.); n.x+=n.x>=0.?-t:t; n.y+=n.y>=0.?-t:t; return normalize(n); }

vec3 shIrr(vec3 n){ // mean sky radiance seen by a matte surface facing n (already /PI)
  return max(vec3(0.),uSH[0]+uSH[1]*n.y+uSH[2]*n.z+uSH[3]*n.x+uSH[4]*(n.x*n.y)+uSH[5]*(n.y*n.z)+uSH[6]*(3.*n.z*n.z-1.)+uSH[7]*(n.x*n.z)+uSH[8]*(n.x*n.x-n.y*n.y)); }

vec2 valleyUv(vec2 p){ return (p-uReg[1].xy)/uReg[1].z; }
float inside(vec2 uv,float m){ vec2 d=min(uv,1.-uv); return sat(min(d.x,d.y)/m); }

float terrainSun(vec3 p){ vec2 uv=valleyUv(p.xz); vec2 s=texture(uTShadow,uv).rg; float k=smoothstep(s.x-1.,s.y+3.,p.y+2.); return mix(1.,k,inside(uv,.01)); }
float cloudSun(vec3 p){ vec2 q=p.xz-uKeyDir.xz/max(uKeyDir.y,.1)*p.y; vec2 uv=(q-uCShadowT.xy)*uCShadowT.z+.5; float s=texture(uCShadow,uv).r; s=mix(1.,s,inside(uv,.06)); return mix(s,1.,smoothstep(uCShadowT.w*.9,uCShadowT.w*1.3,p.y)); }

const vec2 PD[8]=vec2[](vec2(-.326,-.406),vec2(-.840,-.074),vec2(-.696,.457),vec2(-.203,.621),vec2(.962,-.195),vec2(.473,-.480),vec2(.519,.767),vec2(.185,-.893));
float csm(vec3 p,vec3 n,float dz){
  if(uShadowOn<.5) return 1.;
  for(int i=0;i<4;i++){
    float tx=uShadowT[i],nl=dot(n,uKeyDir); vec3 q=(uShadowM[i]*vec4(p+n*tx*(i==3?1.6:.5+2.8*sqrt(max(0.,1.-nl*nl)))+uKeyDir*tx*.8,1.)).xyz; // atlas uv in 0..1 of the tile, depth
    vec2 m=min(q.xy,1.-q.xy); if(min(m.x,m.y)<.012||q.z<0.||q.z>1.) continue;
    float a=dz*6.2832,s=0.,c=cos(a),r=sin(a); vec2 o=vec2(i&1,i>>1)*.5; float w=(i==0?1.7:1.35)/2048.;
    for(int k=0;k<5;k++){ vec2 d=mat2(c,r,-r,c)*PD[k]*w; s+=texture(uShadow,vec3((q.xy+d)*.5+o,q.z)); }
    s*=.2; if(i==3) s=mix(1.,s,smoothstep(.012,.08,min(m.x,m.y))); return s;
  }
  return 1.;
}
vec3 keyColor(float y){ return mix(uKeyLow,uKeyHigh,sat(y/2500.)); }
vec3 keyLight(vec3 p,vec3 n,float dz){ float s=terrainSun(p); if(s>.003) s*=csm(p,n,dz); if(s>.003) s*=cloudSun(p); return keyColor(p.y)*s; }
vec3 keyLightFar(vec3 p){ return keyColor(p.y)*terrainSun(p)*cloudSun(p); }

vec4 geo(vec2 p){ return texture(uGeo,valleyUv(p)); }
float skyVis(vec2 p){ vec2 uv=valleyUv(p); return mix(.9,texture(uGeo,uv).z,inside(uv,.02)); }
vec3 lampMap(vec3 p){ vec2 uv=(p.xz-uReg[0].xy)/uReg[0].z; vec3 c=texture(uLamp,uv).rgb; return c*uLampE*inside(uv,.004)*exp2(-max(0.,p.y-geo(p.xz).x-3.)*.22); }
// lamps that travel: falls off with the square of the distance, ends at their reach
vec3 wander(vec3 p){ vec3 e=vec3(0.); for(int i=0;i<2;i++){ float w=uWan[i].w; if(w<=0.) continue; vec3 d=uWan[i].xyz-p; float r=dot(d,d); if(r<w*w) e+=uWanC[i]*sq(1.-r/(w*w))/(r+.4); } return e*uLampE; }
vec3 lampLight(vec3 p){ if(uLampE<=0.) return vec3(0.); return lampMap(p)+wander(p); }

// sky and bounced light arriving at a point: sky seen through the valley opening plus light from the slopes around
vec3 ambient(vec3 p,vec3 n,float sv){ vec3 up=shIrr(vec3(0,1,0)); vec3 e=shIrr(n)*mix(sv,1.,.12); float g=.5-.5*n.y; vec3 key=keyColor(p.y)*max(uKeyDir.y,0.)/PI;
  vec3 bounce=(up+key*.55)*mix(vec3(.10,.105,.075),vec3(.7,.74,.8),sat(uSnow.x*6.)*.8); return e+bounce*(g*.8+(1.-sv)*.5)+uFlash; }

float snowDepth(float y){ return mix(uSnow.x,uSnow.y,sat(y/1600.)); }
// how white a surface is: settles on level ground, thins out with patches, slides off cliffs
float snowCover(vec3 p,vec3 n,float rough){ float d=snowDepth(p.y); if(d<=.0005) return 0.; float nz=fbm(p.xz*.05)*.6+fbm(p.xz*.9)*.4; float a=smoothstep(.0,1.,d*18.-nz*1.1+.18*rough+.15); return a*smoothstep(.45-.12*sat(d*2.),.78-.18*sat(d*2.),n.y+(nz-.5)*.25); }

vec3 fresnel(vec3 f0,float c){ return f0+(1.-f0)*pow(sat(1.-c),5.); }
float ggx(float nh,float a){ float a2=a*a,d=nh*nh*(a2-1.)+1.; return a2/(PI*d*d+1e-6); }
float smithV(float nv,float nl,float a){ float k=a*.5; return .25/((nv*(1.-k)+k)*(nl*(1.-k)+k)+1e-4); }
// standard surface: returns radiance, alpha = share that is ambient (for screen-space AO)
vec4 shade(vec3 alb,vec3 p,vec3 n,vec3 v,float ro,float f0,float ao,float sv,vec3 key,vec3 extra){
  float nl=sat(dot(n,uKeyDir)),nv=max(dot(n,v),.02); vec3 amb=ambient(p,n,sv)*ao; vec3 c=alb*amb+alb*extra*ao; vec3 d=alb*key*nl/PI;
  if(ro<.95){ vec3 h=normalize(v+uKeyDir); float a=max(ro*ro,.02); d+=key*nl*min(ggx(sat(dot(n,h)),a),40.)*smithV(nv,nl,a)*fresnel(vec3(f0),dot(v,h));
    vec3 r=reflect(-v,n); vec3 e=textureLod(uEnv,r,ro*5.).rgb*mix(1.,sv,.6); c+=e*(f0+(max(1.-ro,f0)-f0)*pow(1.-nv,5.))*ao*(1.-.5*ro); }
  return vec4(c+d,lum(c)/max(lum(c+d),1e-7));
}

// ---- froxel fog lookup: atlas of depth slices, exponential in distance
#define FOG_FAR 45000.
#define FOG_NEAR 2.
float fogSlice(float d){ return log(max(d,FOG_NEAR)/FOG_NEAR)/log(FOG_FAR/FOG_NEAR); }
vec4 fogTex(sampler2D t,vec2 uv,float d){
  float n=uFogP.z*uFogP.w,s=clamp(fogSlice(d)*n-.5,0.,n-1.001),k=floor(s); vec2 tile=vec2(1./uFogP.z,1./uFogP.w),px=.5/(uFogP.xy*uFogP.zw); uv=clamp(uv*tile,px,tile-px);
  vec2 a=vec2(mod(k,uFogP.z),floor(k/uFogP.z))*tile,b=vec2(mod(k+1.,uFogP.z),floor((k+1.)/uFogP.z))*tile;
  vec4 r=mix(texture(t,a+uv),texture(t,b+uv),s-k); float near=sat(d/FOG_NEAR); return mix(vec4(0,0,0,1),r,near); }
// clear-air extinction between two heights along d metres
const vec3 BETA_R=vec3(5.802,13.558,33.1)*1e-6;
vec3 airT(float y0,float y1,float d){ float a=(y0+508.)/8000.,b=(y1+508.)/8000.,c=(y0+508.)/1200.,e=(y1+508.)/1200.; float dr=abs(b-a)<1e-3?exp(-a):(exp(-a)-exp(-b))/(b-a),dm=abs(e-c)<1e-3?exp(-c):(exp(-c)-exp(-e))/(e-c); return exp(-(BETA_R*dr+4.44e-6*uAir.x*dm)*d); }
vec3 applyFog(vec3 c,vec2 uv,vec3 p){ float d=distance(p,uCam); vec4 f=fogTex(uFogA,uv,d); return c*airT(uCam.y,p.y,d)*f.a+f.rgb; }
`

export const VERT_LIB = /* glsl */`
uniform mat4 viewMatrix,projectionMatrix,modelMatrix; uniform vec3 cameraPosition;
float hTex(sampler2D t,vec2 uv,float n){ vec2 p=uv*n-.5; ivec2 i=ivec2(floor(p)),m=ivec2(int(n)-1),o=ivec2(0); vec2 f=p-vec2(i);
  float a=texelFetch(t,clamp(i,o,m),0).r,b=texelFetch(t,clamp(i+ivec2(1,0),o,m),0).r,c=texelFetch(t,clamp(i+ivec2(0,1),o,m),0).r,d=texelFetch(t,clamp(i+1,o,m),0).r; return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
float hAt(vec2 p){ vec2 a=(p-uReg[0].xy)/uReg[0].z,b=(p-uReg[1].xy)/uReg[1].z; float wa=inside(a,.03),wb=inside(b,.02);
  if(wa>=1.) return hTex(uH0,a,uReg[0].w); float h=wb>0.?hTex(uH1,b,uReg[1].w):0.; if(wb<1.) h=mix(hTex(uH2,(p-uReg[2].xy)/uReg[2].z,uReg[2].w),h,wb); return wa>0.?mix(h,hTex(uH0,a,uReg[0].w),wa):h; }
`
