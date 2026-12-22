// The village stands on masonry quays, which a one-metre survey only shows as a slope. Finds the built-up shore,
// squares off the ground behind it and remembers the line for the wall, the promenade slab and the railing.
import { REG } from './place'

export interface Quay { x: number; z: number; nx: number; nz: number; y: number; paved: boolean; s: number }
export const DECK = 2.9
let hashed = new Map<number, Quay[]>()
const key = (x: number, z: number) => Math.floor(x / 5) * 8192 + Math.floor(z / 5)
/** Height of the promenade slab at a point, or a very low number where there is none. */
export function quayY(x: number, z: number) {
  let b: Quay | null = null, m = 1.7; if (!hashed.size) return -99
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of hashed.get(key(x + i * 5, z + j * 5)) || []) { const dx = x - q.x, dz = z - q.z, d = dx * q.nx + dz * q.nz, t = Math.abs(dx * q.nz - dz * q.nx); if (d > -.1 && d < DECK && t < m) { m = t; b = q } }
  return b ? b.y + .07 : -99
}

export function buildQuays(h: Float32Array, N: number, shore: number[], paved: (x: number, z: number) => number, houses: ArrayBuffer): Quay[][] {
  const C = REG.core, cell = C.extent / N, at = (x: number, z: number) => { const u = (x - C.x) / cell - .5, v = (z - C.z) / cell - .5, i = Math.max(0, Math.min(N - 2, Math.floor(u))), j = Math.max(0, Math.min(N - 2, Math.floor(v))), f = u - i, g = v - j, k = j * N + i; return (h[k] * (1 - f) + h[k + 1] * f) * (1 - g) + (h[k + N] * (1 - f) + h[k + N + 1] * f) * g }
  const V = new DataView(houses), built = new Set<number>(); for (let o = 0; o < houses.byteLength; o += 44) { const x = V.getFloat32(o, true), z = V.getFloat32(o + 4, true), a = V.getFloat32(o + 8, true), w = V.getFloat32(o + 12, true) / 2, d = V.getFloat32(o + 16, true) / 2, c = Math.cos(a), s = Math.sin(a); if (x < C.x || z < C.z || x > C.x + C.extent || z > C.z + C.extent) continue; for (let u = -w; u <= w; u += 2) for (let v = -d; v <= d; v += 2) built.add(key(x + c * u - s * v, z + s * u + c * v)) }
  // the shore at even steps; the lake polygon runs so that land lies to one side
  let area = 0; for (let i = 0; i < shore.length - 2; i += 2) area += shore[i] * shore[i + 3] - shore[i + 2] * shore[i + 1]
  const P: Quay[] = [], step = 1.5; let carry = 0, len = 0; for (let i = 0; i < shore.length - 2; i += 2) { const ax = shore[i] / 10, az = shore[i + 1] / 10, dx = shore[i + 2] / 10 - ax, dz = shore[i + 3] / 10 - az, l = Math.hypot(dx, dz); for (let t = carry; t < l; t += step) { const x = ax + dx * t / l, z = az + dz * t / l; P.push({ x, z, nx: 0, nz: 0, y: 0, paved: false, s: len + t }) } carry = step - ((l - carry) % step || step); if (carry === step) carry = 0; len += l }
  const side = area > 0 ? 1 : -1, ok: boolean[] = [], n = P.length, inside = (q: Quay) => q.x > C.x + 20 && q.z > C.z + 20 && q.x < C.x + C.extent - 20 && q.z < C.z + C.extent - 20
  for (let i = 0; i < n; i++) { const a = P[Math.max(0, i - 3)], b = P[Math.min(n - 1, i + 3)], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1; P[i].nx = dz / l * side; P[i].nz = -dx / l * side }
  for (let i = 0; i < n; i++) {
    const q = P[i]; ok[i] = false; if (!inside(q)) continue; const f = (d: number) => at(q.x + q.nx * d, q.z + q.nz * d); let D = 0; for (let d = 1.5; d <= 9; d += .5) if (f(d) > .5 && (f(d + 1.5) - f(d)) / 1.5 < .17) { D = d; break } if (!D) { if (f(6) > 2.6 || f(9) < .5) continue; D = 6 }
    q.y = Math.max(.6, Math.min(1.9, f(D))); if (f(D) > 2.5) continue; let p = 0, near = false; for (let d = 1; d <= D + 3; d++) { p = Math.max(p, paved(q.x + q.nx * d, q.z + q.nz * d)); } for (const d of [2, 6, 10]) for (const t of [-5, 0, 5]) if (built.has(key(q.x + q.nx * d - q.nz * t, q.z + q.nz * d + q.nx * t))) near = true
    q.paved = p > .35; ok[i] = q.paved || near
  }
  // close small gaps, drop short pieces, even out the height
  const fill = (v: boolean, max: number) => { for (let i = 0; i < n;) { if (ok[i] === v) { i++; continue } let j = i; while (j < n && ok[j] !== v) j++; if (j - i < max && i > 0 && j < n) for (let k = i; k < j; k++) if (inside(P[k])) ok[k] = v; i = j } }; fill(true, 14); fill(false, 9)
  const runs: Quay[][] = []; for (let i = 0; i < n; i++) if (ok[i]) { if (!i || !ok[i - 1]) runs.push([]); runs[runs.length - 1].push(P[i]) }
  hashed = new Map(); for (const R of runs) {
    let y = R.map(q => q.y || .8); for (let k = 0; k < 14; k++) y = y.map((v, i) => (y[Math.max(0, i - 1)] + v + y[Math.min(y.length - 1, i + 1)]) / 3); R.forEach((q, i) => { q.y = y[i] })
    for (const q of R) { const k = key(q.x, q.z); let a = hashed.get(k); if (!a) hashed.set(k, a = []); a.push(q)
      for (let d = -3; d <= 12; d += .5) for (let t = -1; t <= 1; t += .5) { const x = q.x + q.nx * d - q.nz * t, z = q.z + q.nz * d + q.nx * t, i = Math.floor((x - C.x) / cell), j = Math.floor((z - C.z) / cell), o = j * N + i; if (d < 1.3) h[o] = Math.min(h[o], -1.1 - (d < -1 ? .5 : 0)); else if (d > 2.4) h[o] = Math.max(h[o], q.y - .02 + Math.max(0, d - 6) * .02 - Math.max(0, d - 9) * .3) } }
  }
  return runs
}
