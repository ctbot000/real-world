// Ways to look at the world: fly, walk, follow somebody, or sit back and watch the tour.
import { THREE } from './gfx'
import { groundY, groundN } from './data'
import type { Engine } from './engine'
import type { Town } from './buildings'
import type { Life, Thing } from './life'
import { clamp, mix, smooth } from './sim/util.ts'

export interface Pose3 { x: number; y: number; z: number; yaw: number; pitch: number; fov: number }
export interface Shot { a: number[]; b: number[]; t: number; name: string }
export type Mode = 'fly' | 'walk' | 'follow' | 'tour'
const R = Math.PI / 180, wrap = (a: number) => ((a + 180) % 360 + 360) % 360 - 180, ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)
export const EYE = 1.68

export class Camera {
  p: Pose3 = { x: 180, y: 30, z: -330, yaw: 212, pitch: 0, fov: 45 }; mode: Mode = 'fly'; v = new THREE.Vector3(); keys = new Set<string>(); stick = { x: 0, y: 0 }; lift = 0; dyaw = 0; dpitch = 0; back: 'fly' | 'walk' = 'fly'
  move: { a: Pose3; b: Pose3; t: number; T: number; h: number; then?: () => void } | null = null; id = ''; orbit = { yaw: 0, pitch: 12, r: 8 }; seen: Thing | null = null; at = new THREE.Vector3(); lost = 0; shots: Shot[] = []; shot = 0; time = 0; fade = 1; bob = 0; bobT = 0; onMode = (_: Mode) => {}; onShot = (_: Shot) => {}
  constructor(public E: Engine, public town: Town, public life: Life) {}
  get dir() { const a = this.p.yaw * R, e = this.p.pitch * R; return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)) }
  set(m: Mode) { if (this.mode === m) return; if (m === 'walk' || m === 'fly') this.back = m; this.mode = m; this.move = m === 'walk' || m === 'fly' ? this.move : null; if (m !== 'tour') this.fade = 1; this.v.set(0, 0, 0); this.onMode(m) }
  /** Back to moving by hand: on foot only where there is something to stand on. */
  leave() { const p = this.p, g = this.life.floor(p.x, p.z); this.set(this.back === 'walk' && g > .15 && p.y - g < 5 && !this.town.at(p.x, p.z, .2, g + 1) ? 'walk' : 'fly') }
  floor(x: number, z: number) { return Math.max(this.life.floor(x, z), 0) }
  /** First thing a ray meets: ground, water or a house. */
  ray(o: THREE.Vector3, d: THREE.Vector3, far = 9000) { let t = .5, s = .6; for (let i = 0; i < 900 && t < far; i++) { const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t, g = Math.max(groundY(x, z), 0); if (y < g || t < 1500 && this.town.at(x, z, 0, y)) { let a = t - s, b = t; for (let k = 0; k < 8; k++) { const m = (a + b) / 2, X = o.x + d.x * m, Y = o.y + d.y * m, Z = o.z + d.z * m; Y < Math.max(groundY(X, Z), 0) || this.town.at(X, Z, 0, Y) ? b = m : a = m } return b } s = Math.max(.35, Math.min((y - g) * .45, t < 400 ? 1.4 + t * .01 : t * .03)); t += s } return far }
  /** Ray through a point on the screen (-1..1). */
  through(nx: number, ny: number) { const c = this.E.cam, h = Math.tan(this.p.fov * R / 2), f = this.dir, r = new THREE.Vector3(Math.cos(this.p.yaw * R), 0, Math.sin(this.p.yaw * R)), u = new THREE.Vector3().crossVectors(r, f); return f.addScaledVector(r, nx * h * c.aspect).addScaledVector(u, ny * h).normalize() }
  look(dx: number, dy: number) { if (this.mode === 'follow') { if (!this.own) { this.own = true; this.orbit.yaw += this.turn; this.turn = 0 } this.orbit.yaw = wrap(this.orbit.yaw - dx * 1.6); this.orbit.pitch = clamp(this.orbit.pitch - dy * 1.2, -8, 80); return } if (this.mode === 'tour') this.leave(); this.move = null; this.p.yaw = wrap(this.p.yaw + dx); this.p.pitch = clamp(this.p.pitch + dy, -88, 88) }
  /** Roll of the wheel or a pinch: forwards in the direction pointed at. */
  dolly(k: number, nx = 0, ny = 0) { if (this.mode === 'follow') { this.orbit.r = clamp(this.orbit.r * Math.exp(-k * .9), 1.2, 160); return } if (this.mode === 'tour') this.leave(); this.move = null; const d = this.through(nx, ny); if (this.mode === 'walk') { this.v.addScaledVector(d.setY(0).normalize(), k * 5); return } const L = k > 0 ? Math.min(this.ray(new THREE.Vector3(this.p.x, this.p.y, this.p.z), d), 2500) : Math.max(8, (this.p.y - Math.max(0, groundY(this.p.x, this.p.z))) * 1.6); this.v.addScaledVector(d, k * clamp(L, 3, 1500) * 1.35) }
  /** Travel to a view: up and over whatever is in the way. */
  fly(b: Pose3, T?: number, then?: () => void) { const a = { ...this.p }, D = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z); let h = 0; for (let i = 1; i < 24; i++) { const t = i / 24, e = ease(t), x = mix(a.x, b.x, e), z = mix(a.z, b.z, e), y = mix(a.y, b.y, e), v = this.town.at(x, z, 2), g = Math.max(groundY(x, z), 0) + (D > 60 ? 14 : 2) + (v ? 14 : 0); h = Math.max(h, (g - y) / Math.max(.25, Math.sin(Math.PI * e))) } this.move = { a, b, t: 0, T: T ?? clamp(1.1 + Math.log2(1 + D / 14) * .72, 1.2, 7), h: Math.min(h, 900) + (D > 200 ? D * .05 : 0), then } }
  /** Go and stand where the user double-clicked. */
  goTo(nx: number, ny: number) { const o = new THREE.Vector3(this.p.x, this.p.y, this.p.z), d = this.through(nx, ny), t = this.ray(o, d); if (t >= 9000) return; const h = o.clone().addScaledVector(d, t), walk = this.mode === 'walk'; const f = new THREE.Vector3(d.x, 0, d.z).normalize(), k = walk ? 1.2 : clamp(t * .16, 5, 60); h.addScaledVector(f, -k); const y = this.floor(h.x, h.z) + (walk ? EYE : clamp(k * .45, 2, 26)); this.fly({ x: h.x, y, z: h.z, yaw: this.p.yaw, pitch: walk ? clamp(this.p.pitch, -8, 8) : clamp(-Math.atan2(y - Math.max(0, groundY(h.x + f.x * k, h.z + f.z * k)), k) / R * .8, -40, 5), fov: this.p.fov }) }
  follow(t: Thing) { this.id = t.id; this.seen = t; this.lost = 0; this.at.set(t.x, t.y + t.h * .62, t.z); const back = { person: 4.2, animal: 5, car: 9, bus: 22, train: 52, ship: 34, boat: 11, cabin: 17, gondola: 16, santa: 14.5 }[t.kind] || 10; this.orbit = { yaw: t.turn !== undefined ? 0 : t.kind === 'person' && t.speed < .1 ? 150 : 24, pitch: t.kind === 'person' ? 9 : t.kind === 'santa' ? 10 : 14, r: back }; if (t.aim) this.at.set(...t.aim); this.own = false; this.turn = t.turn ?? 0; this.near = t.near ?? 1; this.turnV = this.nearV = 0; this.fy = null; this.fr = back * this.near; this.set('follow'); this.E.reset() }
  tour(shots: Shot[], i = 0) { this.shots = shots; this.shot = i; this.time = 0; this.set('tour'); this.fade = 0; this.E.jump(); this.onShot(shots[i]) }
  private solid(x: number, y: number, z: number, r: number) { return !!this.town.at(x, z, r, y) }

  update(dt: number) {
    const p = this.p, K = this.keys, on = (...k: string[]) => k.some(q => K.has(q)) ? 1 : 0; let f = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown') - this.stick.y, r = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft') + this.stick.x, u = on('KeyE', 'PageUp') - on('KeyQ', 'KeyC', 'PageDown') + this.lift; const go = Math.abs(f) + Math.abs(r) + Math.abs(u) > .02
    if (go && (this.mode === 'tour' || this.mode === 'follow')) this.leave(); if (go) this.move = null
    if (this.mode === 'tour') this.runTour(dt)
    else if (this.mode === 'follow') this.runFollow(dt)
    else if (this.move) { const m = this.move; m.t += dt / m.T; const e = ease(clamp(m.t)), q = m.b; p.x = mix(m.a.x, q.x, e); p.z = mix(m.a.z, q.z, e); p.y = Math.max(mix(m.a.y, q.y, e) + m.h * Math.sin(Math.PI * e), this.floor(p.x, p.z) + 1.2); p.yaw = wrap(m.a.yaw + wrap(q.yaw - m.a.yaw) * e); p.pitch = mix(m.a.pitch, q.pitch, e); p.fov = mix(m.a.fov, q.fov, e); if (m.t >= 1) { this.move = null; m.then?.() } }
    else {
      const walk = this.mode === 'walk', fast = on('ShiftLeft', 'ShiftRight') ? (walk ? 2.6 : 3.5) : 1, h = p.y - this.floor(p.x, p.z), a = p.yaw * R, sp = walk ? 1.9 * fast : clamp(h * .85, 5, 420) * fast, F = walk ? new THREE.Vector3(Math.sin(a), 0, -Math.cos(a)) : this.dir, X = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), w = new THREE.Vector3().addScaledVector(F, f).addScaledVector(X, r); if (!walk) w.y += u; if (w.lengthSq() > 1) w.normalize(); w.multiplyScalar(sp); const k = 1 - Math.exp(-dt * (go ? 5 : walk ? 9 : 4.2)); this.v.lerp(w, k)
      let nx = p.x + this.v.x * dt, nz = p.z + this.v.z * dt, ny = p.y + this.v.y * dt; const rad = walk ? .3 : .45, y0 = walk ? this.floor(p.x, p.z) + 1 : p.y, inside = this.solid(p.x, y0, p.z, 0)
      if (walk && !inside) { const bad = (x: number, z: number) => this.solid(x, y0, z, rad) || this.floor(x, z) - this.floor(p.x, p.z) > .75 + Math.hypot(x - p.x, z - p.z) * 1.1 || groundY(x, z) < -.5 && this.floor(x, z) < .15; if (bad(nx, nz)) { if (!bad(nx, p.z)) nz = p.z; else if (!bad(p.x, nz)) nx = p.x; else { nx = p.x; nz = p.z } } } else if (!walk && !inside && this.solid(nx, ny, nz, rad)) { if (!this.solid(nx, ny, p.z, rad)) nz = p.z; else if (!this.solid(p.x, ny, nz, rad)) nx = p.x; else if (!this.solid(nx, p.y, nz, rad)) ny = p.y; else { nx = p.x; ny = p.y; nz = p.z; this.v.multiplyScalar(.2) } }
      const lim = 7600; nx = clamp(nx, -lim, lim); nz = clamp(nz, -lim, lim); p.x = nx; p.z = nz; const g = this.floor(nx, nz); if (walk) { const s = Math.hypot(this.v.x, this.v.z); this.bobT += s * dt; this.bob += (Math.min(1, s / 1.6) - this.bob) * Math.min(1, dt * 6); const t = g + EYE + Math.sin(this.bobT * 4.3) * .022 * this.bob; p.y += (t - p.y) * (1 - Math.exp(-dt * 11)); if (p.y < g + .9) p.y = g + .9 } else p.y = clamp(ny, g + 1.1, 4200)
      const tr = (on('BracketRight') - on('BracketLeft')) * 60 * dt; if (tr) p.yaw = wrap(p.yaw + tr)
    }
    const c = this.E.cam; c.position.set(p.x, p.y, p.z); c.rotation.set(p.pitch * R, -p.yaw * R, 0, 'YXZ'); c.fov = p.fov; c.near = this.mode === 'walk' ? .12 : this.mode === 'follow' ? clamp(this.fr * .3, .2, 2.5) : p.y - this.floor(p.x, p.z) > 120 ? .6 : .2
  }
  private runFollow(dt: number) {
    const t = this.life.things.find(q => q.id === this.id), p = this.p; if (!t) { this.lost += dt; if (this.lost > 1.2) this.leave(); return } this.lost = 0; const jump = this.at.distanceTo(new THREE.Vector3(t.x, t.y, t.z)) > 60; this.seen = t; const k = jump ? 1 : 1 - Math.exp(-dt * (t.aim ? 2.4 + 11.6 * smooth(0, 9, t.speed) : t.speed > 8 ? 14 : 7)); this.at.lerp(t.aim ? new THREE.Vector3(...t.aim) : new THREE.Vector3(t.x, t.y + t.h * .62, t.z), k); const ease = (x: number, v: number, off: number) => { const h = Math.min(dt, .1), w = v + (1.3 * 1.3 * off - 2.6 * v) * h; return [x + w * h, w] }; if (!this.own) [this.turn, this.turnV] = ease(this.turn, this.turnV, wrap((t.turn ?? 0) - this.turn)); [this.near, this.nearV] = ease(this.near, this.nearV, (t.near ?? 1) - this.near); const big = t.kind !== 'person' && t.kind !== 'animal'; this.fy = this.fy === null || jump ? t.yaw : this.fy + Math.atan2(Math.sin(t.yaw - this.fy), Math.cos(t.yaw - this.fy)) * (1 - Math.exp(-dt * (big ? 1.6 : 1.1)))
    const o = this.orbit, a = this.fy + Math.PI + (o.yaw + this.turn) * R, e = o.pitch * R, r = o.r * this.near; let rr = r; const d = new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)); for (let s = .8; s < r; s += Math.max(.3, r / 40)) { const x = this.at.x + d.x * s, y = this.at.y + d.y * s, z = this.at.z + d.z * s; if (this.solid(x, y, z, .3) || y < Math.max(groundY(x, z), 0) + .35) { rr = Math.max(.9, s - .4); break } } this.fr += (rr - this.fr) * (1 - Math.exp(-dt * (rr < this.fr ? 12 : 2.5))); const x = this.at.x + d.x * this.fr, y = this.at.y + d.y * this.fr, z = this.at.z + d.z * this.fr; p.x = x; p.y = Math.max(y, this.floor(x, z) + .5); p.z = z; const L = Math.hypot(this.at.x - x, this.at.z - z); p.yaw = Math.atan2(this.at.x - x, -(this.at.z - z)) / R; p.pitch = Math.atan2(this.at.y - p.y, L) / R; p.fov += (48 - p.fov) * Math.min(1, dt * 2)
  }
  private fy: number | null = null; private fr = 8; private turn = 0; private turnV = 0; private near = 1; private nearV = 0; /** The side is the user's choice from the first drag on. */ private own = false
  private runTour(dt: number) {
    const s = this.shots[this.shot], p = this.p; if (!s) return; this.time += dt; const T = s.t, t = clamp(this.time / T), F = .7, k = ['x', 'y', 'z', 'yaw', 'pitch', 'fov'] as const, e = t * t * (3 - 2 * t) * .35 + t * .65; k.forEach((c, i) => { let a = s.a[i], b = s.b[i]; if (c === 'yaw') b = a + wrap(b - a); p[c] = mix(a, b, e) }); p.y = Math.max(p.y, this.floor(p.x, p.z) + 1.3); this.fade = Math.min(1, this.time / F, (T - this.time) / F); if (this.time >= T) { this.shot = (this.shot + 1) % this.shots.length; this.time = 0; this.fade = 0; const n = this.shots[this.shot]; k.forEach((c, i) => { p[c] = n.a[i] }); this.E.jump(); this.onShot(n) }
  }
}
void groundN
