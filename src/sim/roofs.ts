// Roofs as plain numbers: where a ridge runs, how high the tiles lie at a point, where the chimneys stand,
// and what else sticks up into the air around them.
export interface Roof { x: number; z: number; ca: number; sa: number; w: number; d: number; base: number; eave: number; ridge: number; h0: number; h1: number; kind: number; id: number }
export const h01 = (a: number, b = 0) => { let t = Math.imul((a * 374761393 + b * 668265263) | 0, 1274126177); t ^= t >>> 13; t = Math.imul(t, 1103515245); return ((t ^ (t >>> 16)) >>> 0) / 4294967296 }
/** Tiles lie this much above the measured ridge line. */
export const TILE = .17
export const isFlat = (q: Roof) => q.ridge - q.eave < .45
/** How far the hip at one end eats into the ridge, as a share of half the depth. */
const hip = (v: number) => v > .82 ? 1 : v < .1 ? 0 : v
/** Both ends of the ridge along the house. */
export function ridgeSpan(q: Roof): [number, number] { const W = q.w / 2, D = q.d / 2, a = -W + hip(q.h0) * D, b = W - hip(q.h1) * D; return a > b ? [(a + b) / 2, (a + b) / 2] : [a, b] }
export const pitch = (q: Roof) => (q.ridge - q.eave) / (q.d / 2)
/** Height of the roof over a point in the house's own axes: u along the ridge, v across. */
export function roofY(q: Roof, u: number, v: number) { if (isFlat(q)) return q.ridge + .3; const [a, b] = ridgeSpan(q), W = q.w / 2, over = hip(u < 0 ? q.h0 : q.h1) > 0 ? Math.max(0, a - u, u - b) : 0; void W; return q.ridge + TILE - Math.max(Math.abs(v), over) * pitch(q) }

/** A chimney: its top in the world, and where it stands on its roof. */
export interface Flue { x: number; y: number; z: number; u: number; v: number; q: Roof }
/** Chimneys of a house, always the same ones. `covered` says whether another part of the house stands there. */
export function flues(q: Roof, wood: boolean, covered: (x: number, z: number, y: number) => boolean): Flue[] {
  const big = q.w * q.d, s = q.id * 13 + 5, r = (k: number) => h01(s, k), D = q.d / 2, o: Flue[] = []; if (big <= 45 || q.kind === 12 || wood || q.ridge - q.eave <= 1) return o
  for (let i = 0; i < (big > 150 ? 2 : 1); i++) { const u = (r(20 + i) - .5) * q.w * .6, v = (r(22 + i) < .5 ? -1 : 1) * D * (.12 + .3 * r(24 + i)), t = q.ridge + .75 + r(26) * .4, x = q.x + q.ca * u - q.sa * v, z = q.z + q.sa * u + q.ca * v; if (!covered(x, z, t - .3)) o.push({ x, y: t + .1, z, u, v, q }) }
  return o
}

export interface Mast { x: number; z: number; r: number; y: number }
/** The top of whatever stands at a point: ground, roof, tree or tower. */
export class Tops {
  roofs = new Map<number, Roof[]>(); masts = new Map<number, Mast[]>(); ground: (x: number, z: number) => number
  constructor(ground: (x: number, z: number) => number, roofs: Iterable<Roof>, masts: Iterable<Mast>) {
    this.ground = ground; for (const q of roofs) this.put(this.roofs, q, q.x, q.z, Math.hypot(q.w, q.d) / 2 + 1); for (const m of masts) { const r = Math.max(.6, m.r); this.put(this.masts, r > m.r ? { ...m, r } : m, m.x, m.z, r) }
  }
  private key(x: number, z: number) { return Math.floor(x / 16) * 65536 + Math.floor(z / 16) }
  private put<T>(g: Map<number, T[]>, q: T, x: number, z: number, r: number) { for (let j = Math.floor((z - r) / 16); j <= Math.floor((z + r) / 16); j++) for (let i = Math.floor((x - r) / 16); i <= Math.floor((x + r) / 16); i++) { const k = i * 65536 + j; let a = g.get(k); if (!a) g.set(k, a = []); a.push(q) } }
  /** Highest thing at a point, leaving out one roof if asked. */
  at(x: number, z: number, not?: Roof) {
    let y = Math.max(0, this.ground(x, z)); const k = this.key(x, z)
    for (const q of this.roofs.get(k) || []) { if (q === not || q.ridge < y) continue; const dx = x - q.x, dz = z - q.z, u = dx * q.ca + dz * q.sa, v = -dx * q.sa + dz * q.ca; if (Math.abs(u) < q.w / 2 + .7 && Math.abs(v) < q.d / 2 + .7) y = Math.max(y, roofY(q, u, v)) }
    for (const m of this.masts.get(k) || []) if (m.y > y && (x - m.x) ** 2 + (z - m.z) ** 2 < m.r * m.r) y = m.y
    return y
  }
}
