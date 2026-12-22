// Draws one frame: light tables, shadows, air, mirror, scenery, water, clouds, film.
import { THREE, U, Pass, rt, material, renderer, gl, initGfx } from './gfx'
import { Sky, skyU, transmittance, ATMO } from './sky'
import { Air, CLOUD, cloudU } from './clouds'
import { groundY } from './data'
import { Terrain, terrU } from './terrain'
import { Shadows } from './shadow'
import { Water, waterU } from './water'
import { Post } from './post'
import type { Astro } from './sim/astro'

export interface Quality { name: string; scale: number; dpr: number; grid: number; lod: number; photo: number; detail: number; shadow: number; tshadow: number; tree: number; treeNear: number; mirror: number; cloudDiv: number; cloudSteps: number; fog: number; ao: boolean; people: number }
export const QUALITY: Record<string, Quality> = {
  low: { name: 'low', scale: .7, dpr: 1.6, grid: 32, lod: 2, photo: 2048, detail: 512, shadow: 2048, tshadow: 1024, tree: 1100, treeNear: 60, mirror: .33, cloudDiv: 4, cloudSteps: 20, fog: .6, ao: false, people: .5 },
  medium: { name: 'medium', scale: .75, dpr: 1.25, grid: 48, lod: 2.6, photo: 4096, detail: 512, shadow: 4096, tshadow: 1024, tree: 1700, treeNear: 100, mirror: .45, cloudDiv: 3, cloudSteps: 30, fog: .8, ao: true, people: .8 },
  high: { name: 'high', scale: 1, dpr: 1.5, grid: 64, lod: 3.2, photo: 4096, detail: 1024, shadow: 4096, tshadow: 2048, tree: 2400, treeNear: 140, mirror: .5, cloudDiv: 3, cloudSteps: 44, fog: 1, ao: true, people: 1 },
}
export interface Env { astro: Astro; haze: number; valley: number; valleyH: number; mist: number; mistTop: number; cling: number; cover: number; base: number; top: number; dens: number; sheet: number; cirrus: number; drift: [number, number]; flash: number }
/** Something that lives in the world. */
export interface Part { main?: THREE.Object3D[]; mirror?: THREE.Object3D[]; fx?: THREE.Object3D[]; view?(cam: THREE.PerspectiveCamera, vp: THREE.Matrix4, pass: 'main' | 'mirror'): void; cast?(i: number, c: THREE.OrthographicCamera): void; prepare?(): void }

export class Engine {
  cam = new THREE.PerspectiveCamera(50, 1, .25, 60000); mcam = new THREE.PerspectiveCamera(50, 1, .25, 60000)
  sky!: Sky; air!: Air; terrain!: Terrain; shadows!: Shadows; water!: Water; post!: Post; main = new THREE.Scene(); mirror = new THREE.Scene(); wet = new THREE.Scene(); fx = new THREE.Scene(); parts: Part[] = []
  mir!: THREE.WebGLRenderTarget; mirF!: THREE.WebGLRenderTarget; pMF!: Pass; mirSky!: THREE.Scene; jitter = new THREE.Vector2(); frame = 0; scale = 1; vp = new THREE.Matrix4(); jvp = new THREE.Matrix4(); mainVP = { value: new THREE.Matrix4() }; eye = { value: new THREE.Vector3() }
  high = -99; first = true; expoTarget = -1; expoLog = 0; snap = 3; metered = 0; bias = 0; stats: Record<string, number> = {}; lakeVisible = true; quickSky = false
  constructor(canvas: HTMLCanvasElement, public q: Quality) { initGfx(canvas); this.scale = q.scale }
  async load(onStage: (s: string) => void, shore: number[][]) {
    const q = this.q; this.air = new Air(q.fog); cloudU.uClS.value = q.cloudSteps; this.sky = new Sky(CLOUD, cloudU); this.post = new Post(); this.shadows = new Shadows(q.shadow); this.terrain = new Terrain(q.grid, q.tshadow)
    onStage('Reading the survey of the valley'); await this.terrain.load({ photo: q.photo, detail: q.detail, shadow: q.tshadow }, shore); this.air.bake()
    terrU.uTreeR.value = q.tree; this.water = new Water(shore); this.main.add(this.terrain.mesh); this.mirror.add(this.terrain.twin); this.wet.add(this.water.mesh)
    for (const s of [this.main, this.mirror, this.wet, this.fx]) s.matrixWorldAutoUpdate = false
    this.pMF = new Pass(`uniform sampler2D uC,uD; uniform mat4 uMain; uniform vec3 uEye2; out vec4 o; void main(){ vec3 c=texture(uC,vUv).rgb; float z=texture(uD,vUv).r; bool s=isSky(z); vec3 p=s?uCam+normalize(worldAt(vUv,.5)-uCam)*4e4:worldAt(vUv,z); vec3 e=vec3(uEye2.x,uEye2.y,uEye2.z); vec4 q=uMain*vec4(s?p+vec3(0,uEye2.y*2.,0):p,1.); vec2 uv=q.w>0.?clamp(q.xy/q.w*.5+.5,.01,.99):vec2(.5,.99); float d=distance(p,e); if(s){ vec4 f=fogTex(uFogB,uv,FOG_FAR); c=c*f.a+f.rgb; } else { vec4 f=fogTex(uFogA,uv,d); c=c*airT(e.y,p.y,d)*f.a+f.rgb; } o=vec4(min(c,vec3(400.)),1.); }`, { uC: { value: null }, uD: { value: null }, uMain: this.mainVP, uEye2: this.eye })
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
    const far = renderer.capabilities.reversedDepthBuffer ? '0.' : '.9999999'
    const m = new THREE.Mesh(g, material({ vs: `in vec3 position; out vec3 vD; void main(){ gl_Position=vec4(position.xy,${far},1.); vec4 a=uInvVP*vec4(position.xy,.5,1.); vD=a.xyz/a.w-uCam; }`, fs: ATMO + CLOUD + `in vec3 vD; out vec4 o; void main(){ vec3 d=normalize(vD); d.y=max(d.y,.002); vec3 c=skyFull(d,true); vec4 k=cloudLite(vec3(uCam.x,max(uCam.y,0.),uCam.z),d); o=vec4(min(c*k.a+k.rgb,vec3(400.)),0.); }`, u: { ...skyU, ...cloudU }, depthWrite: false, depthFunc: THREE.LessEqualDepth })); m.frustumCulled = false; m.renderOrder = 1000; this.mirror.add(m)
    this.post.onMeter = (l, hi) => { this.expoTarget = l; this.high = hi; this.metered++ }
  }
  add(p: Part) { this.parts.push(p); p.main?.forEach(o => this.main.add(o)); p.mirror?.forEach(o => this.mirror.add(o)); p.fx?.forEach(o => this.fx.add(o)); return p }
  resize(W: number, H: number) {
    if (W !== gl.drawingBufferWidth || H !== gl.drawingBufferHeight) { renderer.setPixelRatio(1); renderer.setSize(W, H, false) } this.cam.aspect = this.mcam.aspect = W / H
    if (this.post.resize(W, H, this.scale)) { this.air.resize(this.post.w, this.post.h, this.q.cloudDiv); this.mir?.dispose(); this.mirF?.dispose(); const w = Math.round(W * this.q.mirror * Math.min(1, this.scale + .2)), h = Math.round(H * this.q.mirror * Math.min(1, this.scale + .2)); this.mir = rt(w, h, { depth: true }); this.mirF = rt(w, h); this.reset() }
  }
  /** A small step in time, as when the clock is dragged: refresh the light, keep the picture. */
  nudge() { this.snap = Math.max(this.snap, 2); this.sky.quick = true }
  /** After a jump in time or place: settle light and exposure at once instead of easing. */
  jump() { this.reset(); this.snap = 7; this.sky.quick = true }
  reset() { this.post.reset = true; this.air.reset = true; this.shadows.dirty = true }
  /** Turn the state of the sky and air into light. */
  setEnv(e: Env) {
    const a = e.astro, S = U.uSunDir.value.set(...a.sun), M = U.uMoonDir.value.set(...a.moon); U.uAir.value.set(e.haze, e.valley, e.valleyH, e.mist); U.uMist.value.set(e.mistTop, e.cling, e.drift[0] * .35, e.drift[1] * .35)
    cloudU.uCl.value.set(e.base, e.top, coverage(e.cover), e.dens); cloudU.uClO.value.set(e.drift[0], e.drift[1], Math.hypot(e.drift[0], e.drift[1]) * .22, e.sheet); skyU.uCirrus.value.set(e.cirrus, e.drift[0] * .00016, e.drift[1] * .00016, 0); skyU.uMoonL.value.set(...a.moonLight, .0062)
    const al = 180 * (1 - a.moonLit), sun = 128, moon = .0044 * Math.pow(10, -.4 * (.026 * al + 4e-9 * al ** 4)) * Math.min(1, Math.max(0, (a.moonAlt + 1) / 3)); this.lux = { sun, moon }
    this.keySun = a.sunAlt > -3.2 || moon < 2e-6; const night = Math.min(1, Math.max(0, (-a.sunAlt - 1) / 9)); U.uNight.value = night; U.uLampE.value = 0; this.night = night; this.env = e
  }
  lux = { sun: 0, moon: 0 }; keySun = true; night = 0; env!: Env; lampOn = 0
  private light() {
    const x = U.uExpo.value, h = this.env.haze; U.uSunE.value = this.lux.sun * x; U.uMoonE.value = this.lux.moon * x; const k = this.keySun ? U.uSunDir.value : U.uMoonDir.value, E = (this.keySun ? this.lux.sun : this.lux.moon) * x; U.uKeyDir.value.copy(k); transmittance(.51, k.y, h, U.uKeyLow.value).multiplyScalar(E); transmittance(3.0, k.y + .012, h, U.uKeyHigh.value).multiplyScalar(E); if (!this.keySun) { U.uKeyLow.value.multiply(MOON); U.uKeyHigh.value.multiply(MOON) }
    skyU.uGlow.value.set(.50, .78, 1.2).multiplyScalar(1.05e-4 * x * (1 + this.env.cover * 2.2)); U.uLampE.value = this.lampOn * .032 * x; U.uFlash.value = this.env.flash * 6 * x; const st = this.sky.night; st.uStar.value = 2.2e-3 * x * Math.max(0, Math.min(1, this.night * 1.4 - .3)); st.uEq.value.fromArray(this.env.astro.eq); this.sky.applyExposure()
  }
  private lit = 1; private litAt = 0
  /** Share of the land in view that the sun reaches past the mountains. */
  private sunny(dt: number) {
    if ((this.litAt -= dt) > 0) return this.lit; this.litAt = .4; const c = this.cam.position, d = this.cam.getWorldDirection(new THREE.Vector3()), k = U.uKeyDir.value, h = Math.hypot(k.x, k.z) || 1; let n = 0, m = 0
    if (k.y > .01) for (const r of [40, 200, 500, 1000, 1800]) { const x = c.x + d.x * r, z = c.z + d.z * r, y = Math.max(0, groundY(x, z)) + 3; let clear = 1; for (let s = 25; s < 6500; s += 20 + s * .07) if (groundY(x + k.x / h * s, z + k.z / h * s) > y + s * k.y / h) { clear = 0; break } n += clear; m++ } return this.lit = m ? n / m : 1
  }
  /** Partial automatic white balance, as a camera does it: pulls the colour of the light part of the way to neutral. */
  balance(dt: number) {
    const s = U.uSH.value, k = U.uKeyLow.value, y = Math.max(0, U.uKeyDir.value.y) / Math.PI * this.sunny(dt), l = (a: number[]) => .2126 * a[0] + .7152 * a[1] + .0722 * a[2], e = (['x', 'y', 'z'] as const).map(c => Math.max(1e-9, s[0][c] + s[1][c] - s[6][c] - s[8][c] + k[c] * y)), L = l(e), p = .5 - .42 * this.night, g = e.map(v => Math.min(2, Math.max(.5, (L / v) ** p))), n = l(g), w = this.post.pOut.u.uWB.value as THREE.Vector3, t = this.sky.quick ? 1 : 1 - Math.exp(-dt * 1.2)
    w.set(w.x + (g[0] / n - w.x) * t, w.y + (g[1] / n - w.y) * t, w.z + (g[2] / n - w.z) * t)
  }
  expose(dt: number) {
    // dark scenes stay darker than daylight ones: only part of the difference is adapted away
    if (this.metered > 0 && this.expoTarget > -900) { this.first = false; const L = this.expoTarget, day = 1.6, key = -1.45 + this.bias + Math.max(-1.9, Math.min(0, (L - day) * .13)); const t = Math.min(8.8, key - L, key - L > 5 ? 99 : HI - this.high); const k = this.snap > 0 ? 1 : 1 - Math.exp(-dt * (t < this.expoLog ? 2.6 : 1.3)); this.expoLog += (t - this.expoLog) * k; if (this.snap > 0) { this.snap--; this.metered = 0; if (!this.snap) this.sky.quick = this.quickSky } } else if (!this.metered && this.first) { const s = this.env.astro.sunAlt; this.expoLog = s > 4 ? -5.2 : s > -6 ? -5.2 + (4 - s) * .75 : 3 }
    U.uExpo.value = 2 ** this.expoLog
  }
  render(dt: number, time: number) {
    const c = this.cam, W = this.post.w, H = this.post.h, f = this.frame++; renderer.info.reset(); this.expose(dt); this.light(); this.balance(dt)
    U.uTime.value.set(time, f, dt, 0); U.uCam.value.copy(c.position); c.getWorldDirection(U.uCamDir.value); (c as any)._reversedDepth = (this.mcam as any)._reversedDepth = !!renderer.capabilities.reversedDepthBuffer
    c.updateProjectionMatrix(); c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert(); U.uPrevVP.value.copy(this.vp); this.vp.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); if (f === 0) U.uPrevVP.value.copy(this.vp); U.uVP.value.copy(this.vp); this.mainVP.value.copy(this.vp); this.eye.value.copy(c.position)
    const n = this.scale < .95 ? 16 : 8, i = f % n + 1; this.jitter.set(halton(i, 2) - .5, halton(i, 3) - .5); const e = c.projectionMatrix.elements; e[8] -= this.jitter.x * 2 / W; e[9] -= this.jitter.y * 2 / H; c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); this.jvp.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); U.uInvVP.value.copy(this.jvp).invert()
    this.sky.update(f < 3 || this.sky.quick); if (f % 2 === 0 || f < 4) this.air.shadows(); this.terrain.shadow(); for (const p of this.parts) p.prepare?.()
    this.shadows.update(c, (i, q) => { for (const p of this.parts) p.cast?.(i, q) }); this.air.fogPass()
    waterU.uTanF.value.set(1 / Math.abs(e[0]), 1 / Math.abs(e[5])); waterU.uMirOn.value = this.lakeVisible ? 1 : 0; if (this.lakeVisible) this.mirrorPass()
    // scenery
    this.terrain.select(c.position, this.vp, this.q.lod); for (const p of this.parts) p.view?.(c, this.vp, 'main'); const hdr = this.post.hdr; renderer.setRenderTarget(hdr); renderer.clear(true, true, false); this.main.layers; renderer.render(this.main, c); renderer.render(this.sky.draw, c)
    this.post.copyOpaque(); if (this.q.ao) this.post.occlusion(c); waterU.uScene.value = this.post.copy.texture; renderer.setRenderTarget(hdr); renderer.render(this.wet, c)
    this.air.clouds(hdr.depthTexture!); this.post.finish(this.air.cloud[0], this.jitter, this.q.ao, t => { if (this.fx.children.length) { renderer.setRenderTarget(t); renderer.render(this.fx, c) } }); this.post.present()
    this.stats.calls = renderer.info.render.calls; this.stats.tris = renderer.info.render.triangles
  }
  mirrorPass() {
    const c = this.cam, m = this.mcam; m.fov = c.fov; m.near = c.near; m.far = c.far; m.updateProjectionMatrix(); const d = U.uCamDir.value; m.position.set(c.position.x, -c.position.y, c.position.z); m.up.set(0, -1, 0).applyAxisAngle(d.clone().setY(-d.y), 0); m.lookAt(c.position.x + d.x, -c.position.y - d.y, c.position.z + d.z); m.updateMatrixWorld(); m.matrixWorldInverse.copy(m.matrixWorld).invert()
    const vp = waterU.uMirVP.value.multiplyMatrices(m.projectionMatrix, m.matrixWorldInverse), keep = [U.uInvVP.value.clone(), U.uVP.value.clone(), U.uRes.value.clone()] as const; U.uVP.value.copy(vp); U.uInvVP.value.copy(vp).invert(); U.uCam.value.copy(m.position); U.uClip.value = 1; U.uRes.value.set(this.mir.width, this.mir.height)
    this.terrain.select(c.position, vp, this.q.lod * .62); for (const p of this.parts) p.view?.(m, vp, 'mirror'); renderer.setRenderTarget(this.mir); renderer.clear(true, true, false); renderer.render(this.mirror, m)
    this.pMF.u.uC.value = this.mir.texture; this.pMF.u.uD.value = this.mir.depthTexture; this.pMF.render(this.mirF); waterU.uMir.value = this.mirF.texture
    U.uInvVP.value.copy(keep[0]); U.uVP.value.copy(keep[1]); U.uRes.value.copy(keep[2]); U.uCam.value.copy(c.position); U.uClip.value = 0
  }
}
/** Cloud shader threshold that puts a given share of the ground in shade (measured). */
const COV = [[.015, -.14], [.05, -.05], [.1, 0], [.2, .065], [.32, .11], [.5, .18], [.7, .25], [.85, .33], [1, .42]]
export const coverage = (f: number) => { if (f < COV[0][0]) return -1; for (let i = 1; i < COV.length; i++) if (f <= COV[i][0]) { const a = COV[i - 1], b = COV[i]; return a[1] + (b[1] - a[1]) * (f - a[0]) / (b[0] - a[0]) } return .42 + (f - 1) * .8 }
/** Brightest areas may not rise above this (log2 of scene value after exposure). */
const HI = .9
const MOON = new THREE.Vector3(.86, .95, 1.12)
const halton = (i: number, b: number) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b) } return r }
export { gl }
