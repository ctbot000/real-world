// Santa's round on Christmas Eve, worked out from the roofs: one chimney at every house, flown as one long curve.
// Like everything here it is a function of the clock: ask for a moment and get the sleigh at that moment.
import { clamp, instant, local } from './util.ts'
import { run, runTime } from './timetable.ts'
import { h01, ridgeSpan, pitch, TILE, type Flue, type Roof, type Tops } from './roofs.ts'

/** Half the distance between the runners, and the room under the sleigh's floor. */
export const GAUGE = .5, CLEAR = .5
/** Where it cannot land it hovers this far beside the chimney. */
export const BESIDE = 1.95
/** Reindeer in front of the sleigh's middle: four pairs and one in the lead. */
export const TEAM = [3.55, 5.95, 8.35, 10.75, 13.1], REACH = 14.6
const SPEED = 15, PULL = 2.1, TURN = [27, 65, 120], OUT = 11, IN = 26, STEEP = .6, SPAN = [-1.3, -.65, 0, .65, 1.3]
/** What happens at a house, in seconds after the runners come to rest. Between `in` and `back` he is down the chimney, for a while that differs from house to house. */
export const STAY = { up: 2.2, off: 3.6, at: 8.4, on: 9.6, in: 11.4, back: 21, top: 22.8, down: 24, by: 28.8, seat: 30.6, go: 35 }

/** A stop: the middle of the runners, the way the sleigh faces, how far the ridge runs on ahead. `up` is the height it hovers at where a neighbour, a tree or a short ridge leaves no room to land. */
export interface Site { flue: Flue; q: Roof; x: number; z: number; y: number; dx: number; dz: number; gap: number; side: number; ahead: number; up: number; wait: number }
interface Pose { x: number; z: number; dx: number; dz: number }
interface Leg { a: Site | null; b: Site | null; L: number; word: number; p: Float32Array | null; V: number; T: number }

/** Shortest smooth way from one pose to another: arc, straight, arc. `w` picks which way each arc turns. */
export function dubins(a: Pose, b: Pose, R: number, w: number) {
  const s = w & 1 ? 1 : -1, e = w & 2 ? 1 : -1, ax = a.x - a.dz * s * R, az = a.z + a.dx * s * R, bx = b.x - b.dz * e * R, bz = b.z + b.dx * e * R, D = Math.hypot(bx - ax, bz - az), base = Math.atan2(bz - az, bx - ax); let th = base, S = D
  if (s !== e) { if (D < 2 * R) return null; const k = Math.asin(2 * R / D); th = base + s * k; S = Math.sqrt(D * D - 4 * R * R) }
  const t0 = Math.atan2(a.dz, a.dx), t1 = Math.atan2(b.dz, b.dx), arc = (from: number, to: number, q: number) => { let r = (to - from) * q % (2 * Math.PI); if (r < -1e-7) r += 2 * Math.PI; return Math.max(0, r) }, A = arc(t0, th, s), B = arc(th, t1, e), L = A * R + S + B * R
  const at = (d: number, o: Pose) => { if (d < A * R) { const t = t0 + s * d / R; o.x = ax + Math.sin(t) * s * R; o.z = az - Math.cos(t) * s * R; o.dx = Math.cos(t); o.dz = Math.sin(t) } else if (d < A * R + S) { const u = d - A * R; o.dx = Math.cos(th); o.dz = Math.sin(th); o.x = ax + Math.sin(th) * s * R + o.dx * u; o.z = az - Math.cos(th) * s * R + o.dz * u } else { const t = th + e * (d - A * R - S) / R; o.x = bx + Math.sin(t) * e * R; o.z = bz - Math.cos(t) * e * R; o.dx = Math.cos(t); o.dz = Math.sin(t) } return o }
  return { L, at }
}
const lift = (d: number, soft: number, k: number) => d <= 0 ? 0 : d < soft ? k * d * d / soft / 2 : k * (d - soft / 2)
/** Air kept free under the team: little next to the roof it stands on, much on the way. */
const room = (d: number) => .35 + clamp((d - 12) * .16, 0, 8)

export interface Now { on: boolean; i: number; s: number; v: number; stay: number; home: number; left: number }
export interface Spot { x: number; y: number; z: number; yaw: number; pitch: number; roll: number }
/** Far up the lake, where he comes out of the dark and goes back into it. */
export const GATE = { x: 1150, z: -4300, y: 560 }

export class Round {
  tops: Tops; stops: Site[] = []; legs: Leg[] = []; land: number[] = []; end = 0; ready = false; private job: Generator<void>
  constructor(flues: Flue[], tops: Tops) { this.tops = tops; this.job = this.plan(flues) }
  /** Works on the plan for some milliseconds; true once it is finished. Without a limit it runs to the end. */
  work(ms = 1e9) { const t = performance.now(); while (!this.ready && performance.now() - t < ms) if (this.job.next().done) this.ready = true; return this.ready }
  private *plan(flues: Flue[]) {
    const by = new Map<number, Flue[]>(), homes: Site[][] = []; for (const f of flues) { let a = by.get(f.q.id); if (!a) by.set(f.q.id, a = []); a.push(f) }
    for (const a of by.values()) { const s = this.sites(a); if (s.length) homes.push(s); yield } yield* this.tour(homes)
    let t = 0; for (const G of this.legs) { t += G.T; this.land.push(t); t += G.b ? STAY.go + G.b.wait : 0 } this.end = this.land.pop() ?? 0
  }
  /** Places just past the chimney with free air behind and ahead: on the ridge if the sleigh fits there, else as low over the roof as it goes, facing wherever there is most room. */
  sites(F: Flue[]): Site[] {
    const o: Site[] = [], wait = Math.floor(h01(F[0].q.id, 71) ** 2 * 45)
    for (const f of F) for (const d of [1, -1]) { const q = f.q, [u0, u1] = ridgeSpan(q), sl = pitch(q); if (sl > 1.35) continue; for (let gap = 4.4; gap > 3.1; gap -= .2) { const u = f.u + d * gap; if (u < u0 - .2 || u > u1 + .2) continue; const S: Site = { flue: f, q, x: q.x + q.ca * u, z: q.z + q.sa * u, y: q.ridge + TILE - Math.min(GAUGE * sl, CLEAR - .06), dx: d * q.ca, dz: d * q.sa, gap, side: f.v * d, ahead: (d > 0 ? u1 - u : u - u0) + .3, up: 0, wait }; if (this.need(S, true, 0) <= 0) { o.push(S); break } } }
    if (o.length) return o; let least = 1e9
    for (const f of F) for (let k = 0; k < 20; k++) { const a = (k >> 1) * Math.PI / 5 + Math.atan2(f.q.sa, f.q.ca), dx = Math.cos(a), dz = Math.sin(a), side = k & 1 ? BESIDE : -BESIDE, S: Site = { flue: f, q: f.q, x: f.x + dz * side, z: f.z - dx * side, y: f.y - .7, dx, dz, gap: 0, side, ahead: 0, up: 1, wait }, n = Math.max(0, this.need(S, false, least + 1)); if (n > least + 1) continue; least = Math.min(least, n); S.y += n; S.up = S.y - f.q.ridge; o.push(S) }
    return o.filter(S => S.y - S.flue.y + .7 <= least + 1)
  }
  /** How much higher the sleigh would have to stand for the team to come and go without touching anything; gives up beyond `most`. */
  private need(S: Site, ridge: boolean, most: number) {
    const k = ridge ? STEEP : 1, free = ridge ? Math.max(1.5, S.ahead - 1) : 3, cut = most - .3; let n = -1e9
    for (let r = 0; r < 2; r++) for (let s = r ? 0 : 6; s <= 72; s += r ? ridge ? .7 : 1 : 5) for (const w of r ? SPAN : [0]) { const f = this.top(S, s, w, ridge) - S.y - k * Math.max(0, s - free), b = this.top(S, -s, w, ridge) - S.y - k * Math.max(0, s - .4); if (f > n) n = f; if (b > n) n = b; if (n > cut) return n + .3 }
    return n + .3
  }
  private top(S: Site, s: number, w: number, ridge: boolean) { return this.tops.at(S.x + S.dx * s - S.dz * w, S.z + S.dz * s + S.dx * w, ridge ? S.q : undefined) }
  private from(a: Site | null): Pose { return a ? { x: a.x + a.dx * OUT, z: a.z + a.dz * OUT, dx: a.dx, dz: a.dz } : { x: GATE.x, z: GATE.z, dx: -.25, dz: .968 } }
  private to(b: Site | null): Pose { return b ? { x: b.x - b.dx * IN, z: b.z - b.dz * IN, dx: b.dx, dz: b.dz } : { x: GATE.x, z: GATE.z, dx: .25, dz: -.968 } }
  private way(a: Site | null, b: Site | null, w: number) { return dubins(this.from(a), this.to(b), TURN[w >> 2], w & 3) }
  /** How many metres too low the best allowed climb and descent would be somewhere on the way. */
  private excess(a: Site | null, b: Site | null, w: number) { const D = this.way(a, b, w); if (!D) return 1e9; const L = D.L + (a ? OUT : 0) + (b ? IN : 0), o: Pose = { x: 0, z: 0, dx: 1, dz: 0 }; let e = a && b ? Math.max(0, Math.abs(a.y - b.y) - STEEP * (L - 12)) : 0; for (let d = 0; d <= D.L; d += 4) { D.at(d, o); const s = d + (a ? OUT : 0), up = a ? a.y + STEEP * Math.max(0, s - a.ahead) : 1e9, dn = b ? b.y + STEEP * (L - s) : 1e9; for (const w of [-1.3, 0, 1.3]) e = Math.max(e, this.tops.at(o.x - o.dz * w, o.z + o.dx * w) + room(Math.min(s, L - s)) - Math.min(up, dn)) } return e }
  /** Not the nearest house next: a run-up over the roofs or the lake, then down again. The old village first; lonely houses early, so none are left over. */
  private *tour(homes: Site[][]) {
    const left = new Set(homes), join = (a: Site | null, b: Site | null, word: number) => { const D = this.way(a, b, word)!, L = D.L + (a ? OUT : 0) + (b ? IN : 0), V = a && b ? SPEED : 46; this.legs.push({ a, b, L, word, p: null, V, T: runTime(L, V, PULL) }) }
    const crowd = new Map(homes.map(h => [h, homes.filter(o => o !== h && Math.hypot(o[0].x - h[0].x, o[0].z - h[0].z) < 130).length])); let at: Site | null = null
    while (left.size) {
      const c: [number, Site[], Site, number][] = [], here = at; for (const h of left) { const r = here ? Math.hypot(h[0].x - here.x, h[0].z - here.z) : Math.hypot(h[0].x - 40, h[0].z + 330); const k = here ? Math.abs(r - 270) * (r < 270 ? 1 : .7) + crowd.get(h)! * 2.2 + (h[0].z > 260 ? 500 : 0) : r; c.push([k, h, h[0], 0]) } c.sort((a, b) => a[0] - b[0])
      type Try = [number, Site[], Site, number]; let best: Try | null = null, cost = 1e9; const weigh = (q: Try) => { const x = this.excess(here, q[2], q[3]), k = q[0] + x * 60; if (k < cost) { cost = k; best = q } return x <= 0 }
      for (const some of [c.slice(0, 7), c.slice(7, 40)]) {
        const e: Try[] = []; for (const [k, h] of some) for (const s of h) for (let w = 0; w < 4; w++) { const D = this.way(here, s, w); if (D) e.push([k + D.L * .5, h, s, w]) } e.sort((a, b) => a[0] - b[0]); if (e.slice(0, 50).some(weigh)) break
        // a climb too steep for a short hop is flown in a wider circle
        for (const [k, h, s, w] of e.slice(0, 14)) for (const j of [4, 8]) { const D = this.way(here, s, w + j); if (D && D.L < 1600) weigh([k + D.L * .1, h, s, w + j]) } if (cost < 400) break
      }
      best = best! as Try
      join(here, best[2], best[3]); this.stops.push(best[2]); left.delete(best[1]); at = best[2]; for (const h of left) if (Math.hypot(h[0].x - best[1][0].x, h[0].z - best[1][0].z) < 130) crowd.set(h, crowd.get(h)! - 1); yield
    }
    if (at) { const w = [0, 1, 2, 3].filter(w => this.way(at, null, w)).sort((p, q) => this.excess(at, null, p) - this.excess(at, null, q))[0]; join(at, null, w) }
  }
  /** The way of leg i through the air, a point every metre. */
  path(i: number): Float32Array {
    const G = this.legs[i]; if (G.p) return G.p; const { a, b, L } = G, D = this.way(a, b, G.word)!, n = Math.ceil(L), h = L / n, o: Pose = { x: 0, z: 0, dx: 1, dz: 0 }, s0 = a ? OUT : 0; let X: number[] = [], Z: number[] = []
    for (let k = 0; k <= n; k++) { const s = k * h; if (a && s < OUT) { X.push(a.x + a.dx * s); Z.push(a.z + a.dz * s) } else if (b && s > L - IN) { X.push(b.x - b.dx * (L - s)); Z.push(b.z - b.dz * (L - s)) } else { D.at(clamp(s - s0, 0, D.L), o); X.push(o.x); Z.push(o.z) } }
    const even = (v: number[], r: (k: number) => number, odd: boolean) => { const c = [0], N = v.length, m = 16, g = (k: number) => k < 0 ? odd ? 2 * v[0] - v[-k] : v[0] : k >= N ? odd ? 2 * v[N - 1] - v[2 * N - 2 - k] : v[N - 1] : v[k]; for (let k = -m; k < N + m; k++) c.push(c[c.length - 1] + g(k)); return v.map((_, k) => { const w = Math.round(r(k)); return w < 1 ? v[k] : (c[k + m + w + 1] - c[k + m - w]) / (2 * w + 1) }) }
    for (let j = 0; j < 2; j++) { X = even(X, () => 6, true); Z = even(Z, () => 6, true) }
    const low: number[] = []; let y0 = 0; for (let k = 0; k <= n; k++) { const s = k * h, e = L - s, p = Math.max(0, k - 1), q = Math.min(n, k + 1), l = Math.hypot(X[q] - X[p], Z[q] - Z[p]) || 1, nx = -(Z[q] - Z[p]) / l, nz = (X[q] - X[p]) / l, not = a && !a.up && s < a.ahead + 3 ? a.q : b && !b.up && e < 30 ? b.q : undefined; let t = 0; for (const w of SPAN) t = Math.max(t, this.tops.at(X[k] + nx * w, Z[k] + nz * w, not)); y0 += t / (n + 1); low.push(t + room(Math.min(a ? s : 99, b ? e : 99))) }
    // nothing steeper than the team can pull, level where it stands
    const free = a ? a.up ? 1.5 : Math.max(1.5, a.ahead - .6) : 0, ka = a?.up ? 1 : STEEP, kb = b?.up ? 1 : STEEP, cap = (k: number) => Math.min(a ? a.y + ka * 1.15 * Math.max(0, k * h - free) : 1e9, b ? b.y + kb * 1.15 * Math.max(0, L - k * h - .4) : 1e9), kk = (k: number) => k * h < 40 ? ka : L - k * h < 40 ? kb : STEEP
    const env = low.map((v, k) => Math.min(v, cap(k))); if (a) env[0] = a.y; if (b) env[n] = b.y; for (let k = 1; k <= n; k++) env[k] = Math.max(env[k], env[k - 1] - kk(k) * h); for (let k = n - 1; k >= 0; k--) env[k] = Math.max(env[k], env[k + 1] - kk(k) * h)
    const top = Math.max(a?.y ?? 0, b?.y ?? 0, y0) + (a && b ? 17 + 11 * Math.sin(i * 2.4) ** 2 : GATE.y), hold = (Y: number[]) => Y.map((v, k) => Math.min(cap(k), Math.max(v, env[k]))); let Y = hold(env.map((_, k) => Math.min(top, a ? a.y + lift(k * h - free, 26, .42) : GATE.y, b ? b.y + lift(L - k * h - .5, 22, .34) : GATE.y)))
    for (const w of [7, 5, 3, 2]) Y = hold(even(Y, k => Math.min(w, .42 * Math.min(a ? k * h - free : 99, b ? L - k * h : 99)), false)); Y = even(Y, k => k < 2 || k > n - 2 ? 0 : 1, false)
    const p = G.p = new Float32Array((n + 1) * 3); for (let k = 0; k <= n; k++) { p[k * 3] = X[k]; p[k * 3 + 1] = Y[k]; p[k * 3 + 2] = Z[k] } this.keep(i); return p
  }
  /** The landing most worth watching: near the market square, the lake ahead, a long ridge, and nobody at home who keeps him talking. */
  best() { let b = 0, most = -1e9; this.stops.forEach((S, i) => { const v = S.dx * 60 + Math.min(S.ahead, 15) * 3 - S.wait - Math.hypot(S.x, S.z + 20) * .2 - (S.up ? 200 : 0) - (this.land[i] < 3600 ? 90 : 0); if (v > most) { most = v; b = i } }); return b }
  private used: number[] = []
  private keep(i: number) { this.used.push(i); if (this.used.length > 8) { const o = this.used.shift()!; if (!this.used.includes(o)) this.legs[o].p = null } }
  /** A point `s` metres along leg i; before its start and past its end the neighbouring legs carry on. */
  point(i: number, s: number, o = { x: 0, y: 0, z: 0 }) {
    while (s > this.legs[i].L && i < this.legs.length - 1) s -= this.legs[i++].L; while (s < 0 && i > 0) s += this.legs[--i].L
    const p = this.path(i), n = p.length / 3 - 1, t = clamp(s / this.legs[i].L * n, 0, n), k = Math.min(n - 1, Math.floor(t)), f = t - k; for (const [j, c] of ['x', 'y', 'z'].entries()) { const v = (q: number) => p[clamp(q, 0, n) * 3 + j], a = v(k - 1), b = v(k), d = v(k + 1), e = v(k + 2); (o as any)[c] = b + .5 * f * (d - a + f * (2 * a - 5 * b + 4 * d - e + f * (3 * (b - d) + e - a))) } return o
  }
  /** Where something `half` metres long to each side sits on the way, and how it leans into the bend at speed v. */
  pose(i: number, s: number, half: number, v: number, o: Spot = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 }) {
    const a = this.point(i, s - half), b = this.point(i, s + half), c = this.point(i, s - 6), m = this.point(i, s), d = this.point(i, s + 6), t = Math.atan2(d.z - m.z, d.x - m.x) - Math.atan2(m.z - c.z, m.x - c.x), k = Math.atan2(Math.sin(t), Math.cos(t)) / 6
    o.x = m.x; o.y = m.y; o.z = m.z; o.yaw = Math.atan2(b.x - a.x, b.z - a.z); o.pitch = Math.atan2(b.y - a.y, Math.hypot(b.x - a.x, b.z - a.z)); o.roll = clamp(Math.atan(v * v * k / 9.81) * .85, -.75, .75); return o
  }
  /** Seconds into the round → where the sleigh is. */
  at(t: number): Now {
    const T = this.land, n = T.length; if (t < 0 || t >= this.end || !this.ready) return { on: false, i: 0, s: 0, v: 0, stay: -1, home: 0, left: n }
    let lo = -1, hi = n; while (hi - lo > 1) { const m = (lo + hi) >> 1; T[m] <= t ? lo = m : hi = m } const go = lo < 0 ? 0 : STAY.go + this.stops[lo].wait, stay = lo < 0 ? t : t - T[lo]; if (stay < go) return { on: true, i: lo + 1, s: 0, v: 0, stay, home: lo, left: n - lo }
    const G = this.legs[lo + 1], [s, v] = run(stay - go, G.L, G.V, PULL); return { on: true, i: lo + 1, s, v, stay: -1, home: lo + 1, left: n - lo - 1 }
  }
}
/** The round starts at five in the afternoon of the 24th, when it is dark. */
export const FROM = 17
/** When he sets out in the year of the given moment. */
export const eve = (ms: number) => instant(local(ms).y, 11, 24, FROM)
/** Seconds since he set out; -1 on any day but this one. */
export const since = (ms: number) => { const s = (ms - eve(ms)) / 1000; return s < 0 || s > 20 * 3600 ? -1 : s }
