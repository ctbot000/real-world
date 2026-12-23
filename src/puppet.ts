// A skeleton that is posed by hand, frame by frame: from a recorded clip, by bending joints, or by asking a hand or a foot
// to be somewhere. Ends up as three rows per bone in the table the skinning shader reads.
import { THREE } from './gfx'
import type { Clip, Rig } from './actors'
import type { V3 } from './sculpt'
type Vec = THREE.Vector3; type Quat = THREE.Quaternion
const V = THREE.Vector3, Q = THREE.Quaternion, a = new V(), b = new V(), c = new V(), q = new Q(), r = new Q(), e = new THREE.Euler(), m = new THREE.Matrix4()
const mean = new Map<Clip, [number, number]>()

export class Puppet {
  names: string[]; parent: number[]; order: number[] = []; under: number[][] = []; rest: Vec[] = []; turn0: Quat[] = []; loc: Vec[] = []; p: Vec[] = []; d: Quat[] = []; q: Quat[] = []; w: Quat[] = []; s: number[] = []; root = new V(); own: number
  /** `extra` hangs further bones on named ones; they have no part in the clips. */
  constructor(rig: Rig, extra: [string | number, V3][] = []) {
    this.own = rig.names.length; this.names = [...rig.names, ...extra.map((_, i) => `+${i}`)]; this.parent = [...rig.parent, ...extra.map(x => typeof x[0] === 'number' ? this.own + x[0] : rig.names.indexOf(x[0]))]; const n = this.names.length, R = rig.rest
    const visit = (i: number) => { this.order.push(i); for (let j = 0; j < n; j++) if (this.parent[j] === i) visit(j) }; for (let i = 0; i < n; i++) if (this.parent[i] < 0) visit(i)
    for (const i of this.order) { const h = this.parent[i]; if (i < this.own) { this.loc[i] = new V(R[i * 7], R[i * 7 + 1], R[i * 7 + 2]); this.turn0[i] = new Q(R[i * 7 + 3], R[i * 7 + 4], R[i * 7 + 5], R[i * 7 + 6]).normalize(); this.rest[i] = this.loc[i].clone(); if (h >= 0) { this.rest[i].applyQuaternion(this.turn0[h]).add(this.rest[h]); this.turn0[i].premultiply(this.turn0[h]) } } else { this.rest[i] = new V(...extra[i - this.own][1]); this.turn0[i] = new Q(); this.loc[i] = new V() } this.p[i] = new V(); this.d[i] = new Q(); this.q[i] = new Q(); this.w[i] = new Q(); this.s[i] = 1 }
    for (let i = 0; i < n; i++) { const u: number[] = []; for (const j of this.order) { let k = j; while (k >= 0 && k !== i) k = this.parent[k]; if (k === i) u.push(j) } this.under[i] = u }
  }
  id(n: string) { return this.names.indexOf(n) }
  /** Takes a moment of a clip, mixed into what is there with weight w. Clips walk on the spot, centred over the feet. */
  clip(C: Clip, bin: ArrayBuffer, t: number, w = 1) {
    const K = 3 + C.joints * 4, A = new Int16Array(bin, C.o, C.frames * K), z = (f: number) => A[f * K + 2] / 8000; let M = mean.get(C); if (!M) { let x = 0, y = 0; for (let f = 0; f < C.frames; f++) { x += A[f * K] / 8000 / C.frames; y += z(f) / C.frames } mean.set(C, M = [x, y]) }
    const g = ((t / C.duration) % 1 + 1) % 1 * C.frames, i = Math.floor(g) % C.frames, j = (i + 1) % C.frames, f = g - Math.floor(g); a.set(A[i * K] / 8000 - M[0], A[i * K + 1] / 8000, z(i) - M[1]).lerp(b.set(A[j * K] / 8000 - M[0], A[j * K + 1] / 8000, z(j) - M[1]), f); w >= 1 ? this.root.copy(a) : this.root.lerp(a, w)
    for (let k = 0; k < this.own; k++) { const o = i * K + 3 + k * 4, u = j * K + 3 + k * 4; q.set(A[o], A[o + 1], A[o + 2], A[o + 3]).normalize(); r.set(A[u], A[u + 1], A[u + 2], A[u + 3]).normalize(); q.slerp(r, f); w >= 1 ? this.q[k].copy(q) : this.q[k].slerp(q, w) } return this
  }
  /** Works out where every joint is after `clip`. */
  solve() { for (const i of this.order) { const h = this.parent[i]; if (i >= this.own) { this.d[i].copy(this.d[h]); this.p[i].copy(this.rest[i]).sub(this.rest[h]).applyQuaternion(this.d[h]).add(this.p[h]); continue } if (h < 0) { this.p[i].copy(this.root); this.w[i].copy(this.q[i]) } else { this.p[i].copy(this.loc[i]).applyQuaternion(this.w[h]).add(this.p[h]); this.w[i].copy(this.w[h]).multiply(this.q[i]) } this.d[i].copy(this.w[i]).multiply(q.copy(this.turn0[i]).invert()) } return this }
  /** The resting body with joints bent by angles about its own axes: x nods, y looks aside, z tilts. */
  bend(ang: Float32Array) { for (const i of this.order) { const h = this.parent[i]; this.d[i].setFromEuler(e.set(ang[i * 3], ang[i * 3 + 1], ang[i * 3 + 2], 'YXZ')); if (h < 0) this.p[i].copy(this.rest[i]).add(this.root); else { this.p[i].copy(this.rest[i]).sub(this.rest[h]).applyQuaternion(this.d[h]).add(this.p[h]); this.d[i].premultiply(this.d[h]) } } return this }
  shift(v: Vec) { for (const p of this.p) p.add(v) }
  /** Turns a joint, and all that hangs on it, about axes of the whole body. */
  turn(j: number, R: Quat) { const o = c.copy(this.p[j]); for (const k of this.under[j]) { this.p[k].sub(o).applyQuaternion(R).add(o); this.d[k].premultiply(R) } }
  swing(j: number, x: number, y = 0, z = 0) { this.turn(j, r.setFromEuler(e.set(x, y, z, 'YXZ'))) }
  /** Bends a limb of two bones so that its end comes to `to`, the middle joint pushed towards `pole`. The end keeps its own heading if `keep`. */
  reach(u: number, f: number, h: number, to: Vec, pole: Vec, w = 1, keep = false) {
    if (w <= 0) return; const S = this.p[u], T = to.clone().sub(this.p[h]).multiplyScalar(Math.min(1, w)).add(this.p[h]), was = this.d[h].clone(), L1 = S.distanceTo(this.p[f]), L2 = this.p[f].distanceTo(this.p[h]), D = T.clone().sub(S), full = L1 + L2, far = D.length(), over = far / full - .97, /* a limb never quite straightens, or its middle joint would snap */ l = over < 0 ? far : full * (1 - .03 * Math.exp(-over / .03)), n = D.normalize(), k = Math.min(1, Math.max(-1, (L1 * L1 + l * l - L2 * L2) / (2 * L1 * l))), s = Math.sqrt(1 - k * k), g = pole.clone().addScaledVector(n, -pole.dot(n)).normalize(), E = S.clone().addScaledVector(n, L1 * k).addScaledVector(g, L1 * s), G = S.clone().addScaledVector(n, l), R = new Q()
    R.setFromUnitVectors(a.copy(this.p[f]).sub(S).normalize(), b.copy(E).sub(S).normalize()); this.turn(u, R); R.setFromUnitVectors(a.copy(this.p[h]).sub(this.p[f]).normalize(), b.copy(G).sub(this.p[f]).normalize()); this.turn(f, R); if (keep) this.turn(h, was.multiply(R.copy(this.d[h]).invert()))
  }
  /** Where a point of the resting body is now. */
  at(j: number, p: V3 | Vec, o = new V()) { Array.isArray(p) ? o.set(p[0], p[1], p[2]) : o.copy(p); return o.sub(this.rest[j]).multiplyScalar(this.s[j]).applyQuaternion(this.d[j]).add(this.p[j]) }
  /** Bone matrices into one row of the table, placed in the world by M. */
  write(out: Float32Array, o: number, M: THREE.Matrix4) { for (let j = 0; j < this.names.length; j++) { const s = Math.max(1e-4, this.s[j]); a.copy(this.rest[j]).multiplyScalar(-s).applyQuaternion(this.d[j]).add(this.p[j]); m.compose(a, this.d[j], b.set(s, s, s)).premultiply(M); const k = m.elements; for (let w = 0; w < 3; w++) for (let h = 0; h < 4; h++) out[o + w * 4 + h] = k[h * 4 + w]; o += 12 } }
}
