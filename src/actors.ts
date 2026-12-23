// People and animals. All poses of all clips are turned into bone matrices once and live in a texture; an actor is then
// just a place, a heading and two rows of that table to blend between.
import { THREE, U, material, imageArray, floatTex } from './gfx'
import * as D from './data'
import { depthMat } from './shadow'
import { frustum, sphereOut } from './trees'
import type { Engine, Part } from './engine'

export interface Rig { name: string; kind: string; sex?: 'f' | 'm'; child?: boolean; layer: number; n: number; pos: number; nor: number; uv: number; ji: number; jw: number; lods: [number, number][]; names: string[]; parent: number[]; rest: number[] }
export interface Clip { name: string; set: string; frames: number; duration: number; speed: number; o: number; joints: number }
export interface Anim { base: number; frames: number; duration: number; speed: number; step: number }
type C3 = [number, number, number]
export interface Look { rig: number; top: C3; leg: C3; topK: number; legK: number; hair: number; scale: number }

const VS = /* glsl */`in vec4 position; in vec4 normal; in vec2 uv; in uvec4 aJ; in vec4 aW; in vec4 aP,aQ,aT,aL; uniform highp sampler2D uBones; uniform float uLegs[41]; uniform float uNeck; out vec3 vP; out vec3 vN; out vec3 vU; flat out vec4 vT; flat out vec4 vL; out float vR; flat out float vH; out float vY;
void add(inout vec4 a,inout vec4 b,inout vec4 c,float base,float w){ for(int k=0;k<WEI;k++){ float q=aW[k]*w; if(q<=0.) continue; int i=int(base)+int(aJ[k])*3; ivec2 t=ivec2(i%2048,i/2048); a+=q*texelFetch(uBones,t,0); b+=q*texelFetch(uBones,t+ivec2(1,0),0); c+=q*texelFetch(uBones,t+ivec2(2,0),0); } }
void main(){ vec4 a=vec4(0),b=vec4(0),c=vec4(0); add(a,b,c,aQ.x,1.-aQ.z); if(aQ.z>.001) add(a,b,c,aQ.y,aQ.z); float s=1./(a.w>-1e8?1.:1.); vec4 p=vec4(position.xyz*(32767./4000.),1.); vec3 e=normal.xyz; vec2 o=e.xy; vec3 n=octDec(o); vec3 q=vec3(dot(a,p),dot(b,p),dot(c,p))*aQ.w,m=vec3(dot(a.xyz,n),dot(b.xyz,n),dot(c.xyz,n)); if(uNeck>0.) q.y+=uNeck*(clamp(q.y,.42,.72)-.42); float cy=cos(aP.w),sy=sin(aP.w); q=vec3(cy*q.x+sy*q.z,q.y,-sy*q.x+cy*q.z); m=vec3(cy*m.x+sy*m.z,m.y,-sy*m.x+cy*m.z);
  vP=aP.xyz+q; vN=m; vU=vec3(uv,aL.w); vT=aT; vL=aL; vR=uLegs[aJ.x]; vH=position.w*32767.; vY=q.y; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`
const CUT = `uniform sampler2DArray uTex; in vec3 vU; flat in float vH; //MAIN if(vH>1.5&&texture(uTex,vU).a<.45) discard;`
const FS = /* glsl */`uniform sampler2DArray uTex; uniform float uHuman; in vec3 vP; in vec3 vN; in vec3 vU; flat in vec4 vT; flat in vec4 vL; in float vR; flat in float vH; out vec4 o;
void main(){ if(uClip>.5&&vP.y<0.) discard; vec4 c=texture(uTex,vU); if(vH>1.5&&c.a<.45) discard; vec3 v=normalize(uCam-vP),n=normalize(vN); if(dot(n,v)<0.) n=-n; float dz=ign(gl_FragCoord.xy); vec3 col=c.rgb; float ro=.88,skin=0.;
  if(uHuman>.5){ float L=lum(col); vec3 q=col/max(max(col.r,col.g),1e-3); skin=smoothstep(.10,.03,distance(q,vec3(1.,.55,.36)))*smoothstep(.10,.2,L); skin=max(skin,smoothstep(.22,.08,distance(q,vec3(1.,.55,.36)))*smoothstep(.16,.3,L)); if(vH>.5) skin=1.; else { float k=mix(vT.w,floor(vL.z)/100.,step(.5,vR)); vec3 t=vR>.5?vec3(fract(vL.x),fract(vL.y),fract(vL.z)):vT.rgb; vec3 w=t*(.25+min(L,.6)*3.2); col=mix(col,w,k*(1.-skin)); } ro=mix(.9,.55,skin); if(vH>1.5) ro=.6; }
  float ao=mix(.55,1.,sat((n.y*.5+.5)+.25)); vec3 key=keyLight(vP,n,dz); float sn=uSnow.w*.0; vec4 r=shade(col,vP,n,v,ro,.035,ao,skyVis(vP.xz),key,lampLight(vP)); float w=sat((dot(n,uKeyDir)+.35)/1.35); r.rgb+=skin*col*vec3(1.,.42,.25)*key/PI*max(0.,w*w-sat(dot(n,uKeyDir)))*.8; o=r; }`

interface Bin { g: THREE.InstancedBufferGeometry; p: THREE.InstancedBufferAttribute; q: THREE.InstancedBufferAttribute; t: THREE.InstancedBufferAttribute; l: THREE.InstancedBufferAttribute; n: number; cap: number; mesh: THREE.Mesh }
const REACH = [6, 22, 80, 420]
export class Actors implements Part {
  rigs: Rig[] = []; clips = new Map<string, Anim>(); main: THREE.Object3D[] = []; bins: Bin[][] = []; sh: Bin[] = []; mir: Bin[] = []; mirror: THREE.Object3D[] = []; F: number[] = []; people: { f: number[]; m: number[]; fc: number[]; mc: number[] } = { f: [], m: [], fc: [], mc: [] }; byKind: Record<string, number> = {}; count = 0; bin!: ArrayBuffer; raw: Clip[] = []; skins!: { person: THREE.Texture; animal: THREE.Texture }
  constructor(public E: Engine) {}
  async load() {
    const [bin, js, pe, an] = await Promise.all([D.bin('rigs.bin'), D.json<{ rigs: Rig[]; clips: Clip[] }>('rigs.json'), D.image('people.avif'), D.image('animals.avif')]); this.rigs = js.rigs
    const small = this.E.q.name === 'low', RAW: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }, cut = async (im: ImageBitmap) => Promise.all(Array.from({ length: im.height / 1024 }, (_, i) => createImageBitmap(im, 0, i * 1024, 1024, 1024, small ? { ...RAW, resizeWidth: 512, resizeHeight: 512 } : RAW)))
    const [a, b] = await Promise.all([cut(pe), cut(an)]), tp = imageArray(a, { srgb: true, aniso: 4 }), ta = imageArray(b, { srgb: true, aniso: 4 }); for (const i of [...a, ...b, pe, an]) i.close()
    this.table(bin, js.clips); this.bin = bin; this.raw = js.clips; this.skins = { person: tp, animal: ta }
    this.rigs.forEach((r, i) => {
      if (r.kind === 'person') (r.child ? (r.sex === 'f' ? this.people.fc : this.people.mc) : (r.sex === 'f' ? this.people.f : this.people.m)).push(i); else if (!(r.kind in this.byKind) || r.name.includes('Female')) this.byKind[r.name.includes('Female') ? 'duckf' : r.kind] = i
      const base = new THREE.BufferGeometry(); base.setAttribute('position', new THREE.BufferAttribute(new Int16Array(bin, r.pos, r.n * 4), 4, true)); base.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(bin, r.nor, r.n * 4), 4, true)); base.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(bin, r.uv, r.n * 2), 2, true)); const j = new THREE.BufferAttribute(new Uint8Array(bin, r.ji, r.n * 4), 4); j.gpuType = THREE.IntType; base.setAttribute('aJ', j); base.setAttribute('aW', new THREE.BufferAttribute(new Uint8Array(bin, r.jw, r.n * 4), 4, true))
      const legs = Array.from({ length: 41 }, (_, k) => /Thigh|Calf|Foot|Toe|Pelvis/.test(r.names[k] || '') ? 1 : 0), u = { uTex: { value: r.kind === 'person' ? tp : ta }, uBones: this.uBones, uLegs: { value: legs }, uHuman: { value: r.kind === 'person' ? 1 : 0 }, uNeck: { value: r.kind === 'goose' ? .45 : 0 } }
      const mk = (lod: number, cap: number, m: THREE.Material): Bin => { const g = new THREE.InstancedBufferGeometry(); for (const k in base.attributes) g.setAttribute(k, base.attributes[k]); const [o, n] = r.lods[lod]; g.setIndex(new THREE.BufferAttribute(new Uint16Array(bin, o, n), 1)); const at = () => new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute, B = { g, p: at(), q: at(), t: at(), l: at(), n: 0, cap, mesh: new THREE.Mesh(g, m) }; g.setAttribute('aP', B.p); g.setAttribute('aQ', B.q); g.setAttribute('aT', B.t); g.setAttribute('aL', B.l); g.instanceCount = 0; B.mesh.frustumCulled = false; B.mesh.visible = false; return B }
      const mat = [4, 2].map(w => material({ vs: VS, fs: FS, u, def: { WEI: w }, side: THREE.DoubleSide })); this.bins.push([0, 1, 2, 3].map(l => { const B = mk(l, [24, 64, 160, 400][l], mat[l ? 1 : 0]); this.main.push(B.mesh); return B }))
      const s = mk(2, 200, depthMat(VS, CUT, u, { defines: {} })); (s.mesh.material as THREE.RawShaderMaterial).vertexShader = (s.mesh.material as THREE.RawShaderMaterial).vertexShader.replace(/WEI/g, '2'); this.E.shadows.add(s.mesh, 0, 1); this.sh.push(s); const mi = mk(3, 200, mat[1]); this.mir.push(mi); this.mirror.push(mi.mesh)
    })
  }
  uBones = { value: null as any }
  /** Forward kinematics for every frame of every clip on every rig that uses it. */
  private table(bin: ArrayBuffer, clips: Clip[]) {
    const jobs: [Rig, Clip, string][] = []; for (const r of this.rigs) { const set = r.kind === 'person' ? r.sex! : r.name.includes('Female') ? 'duckf' : r.kind; for (const c of clips) if (c.set === set) jobs.push([r, c, `${this.rigs.indexOf(r)}/${c.name}`]) }
    const step = (r: Rig) => r.names.length * 3; let n = 0; const at: number[] = []; for (const [r, c] of jobs) { at.push(n); n += (c.frames + 0) * step(r) } const H = Math.ceil((n + 2048) / 2048), out = new Float32Array(2048 * H * 4)
    const M = THREE.Matrix4, v = new THREE.Vector3(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), W = Array.from({ length: 41 }, () => new M()), m = new M(), ref = { f: .92329, m: .895 } as Record<string, number>
    jobs.forEach(([r, c, key], k) => {
      const J = r.names.length, K = 3 + c.joints * 4, a = new Int16Array(bin, c.o, c.frames * K), inv: THREE.Matrix4[] = [], R = r.rest, order: number[] = []; const visit = (i: number) => { order.push(i); for (let j = 0; j < J; j++) if (r.parent[j] === i) visit(j) }; for (let i = 0; i < J; i++) if (r.parent[i] < 0) visit(i)
      for (const i of order) { const o = i * 7; W[i].compose(v.set(R[o], R[o + 1], R[o + 2]), q.set(R[o + 3], R[o + 4], R[o + 5], R[o + 6]).normalize(), one); if (r.parent[i] >= 0) W[i].premultiply(W[r.parent[i]]); inv[i] = W[i].clone().invert() }
      const ratio = r.kind === 'person' ? R[1] / ref[r.sex!] : 1, speed = c.speed * ratio, root = order[0]; let mx = 0, mz = 0; for (let f = 0; f < c.frames; f++) { mx += a[f * K] / 8000 / c.frames; mz += a[f * K + 2] / 8000 / c.frames } if (r.kind !== 'person') { mx = 0; mz = R[2] - (R[2] - 0) }
      for (let f = 0; f < c.frames; f++) for (const i of order) {
        const o = i * 7, b = f * K; q.set(a[b + 3 + i * 4], a[b + 4 + i * 4], a[b + 5 + i * 4], a[b + 6 + i * 4]).normalize(); if (i === root) { r.kind === 'person' ? v.set((a[b] / 8000 - mx) * ratio, a[b + 1] / 8000 * ratio, (a[b + 2] / 8000 - mz) * ratio) : v.set(R[0] + a[b] / 8000, a[b + 1] / 8000, a[b + 2] / 8000) } else v.set(R[o], R[o + 1], R[o + 2])
        W[i].compose(v, q, one); if (r.parent[i] >= 0) W[i].premultiply(W[r.parent[i]]); const e = m.multiplyMatrices(W[i], inv[i]).elements, t = (at[k] + f * step(r) + i * 3) * 4; for (let w = 0; w < 3; w++) for (let h = 0; h < 4; h++) out[t + w * 4 + h] = e[h * 4 + w]
      }
      this.clips.set(key, { base: at[k], frames: c.frames, duration: c.duration, speed, step: step(r) })
    })
    this.uBones.value = floatTex(out, 2048, H, THREE.RGBAFormat)
  }
  clip(rig: number, name: string) { return this.clips.get(`${rig}/${name}`) || this.clips.get(`${rig}/stand`)! }
  speed(rig: number, name: string) { return this.clip(rig, name).speed }
  begin(vp: THREE.Matrix4) { this.F = frustum(vp); this.count = 0; for (const b of this.bins) for (const l of b) l.n = 0; for (const s of this.sh) s.n = 0; for (const s of this.mir) s.n = 0 }
  /** Draw one actor this frame. `phase` is seconds into the clip; mix blends towards a second clip. */
  put(L: Look, x: number, y: number, z: number, yaw: number, name: string, phase: number, name2?: string, phase2 = 0, mix = 0) {
    const c = U.uCam.value, d = Math.hypot(x - c.x, y - c.y, z - c.z); if (d > REACH[3] || Math.abs(d) < .35) return false; const r = this.rigs[L.rig], A = this.clip(L.rig, name), f = ((phase / A.duration) % 1 + 1) % 1 * A.frames, i = Math.floor(f); let a = A.base + i * A.step, b = A.base + (i + 1) % A.frames * A.step, m = f - i; if (name2 && mix > 0) { const B = this.clip(L.rig, name2), g = ((phase2 / B.duration) % 1 + 1) % 1 * B.frames; if (m > .5) a = b; b = B.base + Math.floor(g) * B.step; m = mix }
    const w = (B: Bin) => { if (B.n >= B.cap) return; const o = B.n++ * 4; const p = B.p.array as Float32Array, q = B.q.array as Float32Array, t = B.t.array as Float32Array, l = B.l.array as Float32Array; p[o] = x; p[o + 1] = y; p[o + 2] = z; p[o + 3] = yaw; q[o] = a; q[o + 1] = b; q[o + 2] = m; q[o + 3] = L.scale; t[o] = L.top[0]; t[o + 1] = L.top[1]; t[o + 2] = L.top[2]; t[o + 3] = L.topK; l[o] = Math.min(.999, L.leg[0]); l[o + 1] = Math.min(.999, L.leg[1]); l[o + 2] = Math.floor(L.legK * 100) + Math.min(.999, L.leg[2]); l[o + 3] = r.layer }
    if (d < 95) w(this.sh[L.rig]); if (d < 160 && y < 6) w(this.mir[L.rig]); if (sphereOut(this.F, x, y + .9, z, 1.5)) return false; const k = d < REACH[0] ? 0 : d < REACH[1] ? 1 : d < REACH[2] ? 2 : 3; this.count++; w(this.bins[L.rig][k]); return true
  }
  end() { const go = (b: Bin) => { b.g.instanceCount = b.n; b.mesh.visible = b.n > 0; if (b.n) for (const a of [b.p, b.q, b.t, b.l]) { a.clearUpdateRanges(); a.addUpdateRange(0, b.n * 4); a.needsUpdate = true } }; for (const b of this.bins) b.forEach(go); this.sh.forEach(go); this.mir.forEach(go) }
}
const TOPS: C3[] = [[.62, .62, .60], [.05, .06, .09], [.03, .03, .035], [.10, .16, .28], [.36, .05, .05], [.08, .17, .11], [.45, .38, .26], [.55, .42, .10], [.30, .33, .36], [.12, .30, .40], [.42, .16, .10], [.60, .46, .44], [.20, .10, .22], [.70, .68, .62]], LEGS: C3[] = [[.05, .07, .13], [.03, .03, .04], [.09, .13, .22], [.24, .20, .14], [.10, .10, .11], [.35, .30, .22], [.14, .17, .13]]
/** A person's looks from a seed. */
export function look(A: Actors, r: () => number, sex: 'f' | 'm', child: boolean): Look { const L = child ? (sex === 'f' ? A.people.fc : A.people.mc) : sex === 'f' ? A.people.f : A.people.m, dye = r(), rig = L[Math.floor(r() * L.length)], coat = /Female_Adult_(09|14)|Male_Adult_03/.test(A.rigs[rig].name); return { rig, top: TOPS[Math.floor(r() * TOPS.length)], leg: LEGS[Math.floor(r() * LEGS.length)], topK: coat || dye < .3 ? 0 : .88, legK: r() < .35 || coat ? 0 : .85, hair: r(), scale: child ? .72 + .3 * r() : .95 + .09 * r() } }
