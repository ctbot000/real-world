// Timetables. One hour repeats all day: a train each way, and the ferry that meets both of them.
import { clamp } from './util.ts'
export interface Ride { s: number; v: number; dir: 1 | -1; dwell: boolean; next: string; to: string }
/** Distance covered and speed `t` seconds after leaving, for a run of length L with top speed v and acceleration a. */
export function run(t: number, L: number, v: number, a: number): [number, number] { const tv = Math.min(v / a, Math.sqrt(L / a)), vm = tv * a, T = 2 * tv + Math.max(0, (L - vm * tv) / vm); if (t <= 0) return [0, 0]; if (t >= T) return [L, 0]; if (t < tv) return [a * t * t / 2, a * t]; if (t > T - tv) { const r = T - t; return [L - a * r * r / 2, a * r] } return [vm * tv / 2 + vm * (t - tv), vm] }
export const runTime = (L: number, v: number, a: number) => { const tv = Math.min(v / a, Math.sqrt(L / a)), vm = tv * a; return 2 * tv + Math.max(0, (L - vm * tv) / vm) }

// minutes past the hour
export const TRAIN = { south: 4, north: 33, dwell: 55, first: 5, last: 22 }
/** Ferry legs within the hour: leave at `m`, from the village (0) or from the station (1). */
export const FERRY = [{ m: 10, from: 1 }, { m: 20, from: 0 }, { m: 39, from: 1 }, { m: 48, from: 0 }], FERRY_RUN = 7.2, FERRY_FIRST = 6, FERRY_LAST = 19
export const ferryRuns = (h: number, winter: boolean) => h >= FERRY_FIRST && h < (winter ? 18 : FERRY_LAST) + 1
/** Where the ferry is: fraction of the crossing, 0 at the village pier, and which way it goes. */
export function ferryAt(h: number, winter = false) {
  const H = Math.floor(h), m = (h - H) * 60, last = winter ? 18 : FERRY_LAST; if (h < FERRY_FIRST - 12 / 60 || h > last + 47 / 60) return { u: 0, to: 0, run: -1, wait: 0, leg: -1 }
  let leg = -1, k = -1; for (let i = 0; i < FERRY.length; i++) if (m >= FERRY[i].m) { leg = i; k = H * 4 + i } if (leg < 0) { leg = 3; k = H * 4 - 1 } const L = FERRY[leg], t = m >= L.m ? m - L.m : m + 60 - L.m; if (h < FERRY_FIRST && !(H === FERRY_FIRST - 1 && leg === 3)) return { u: 0, to: 0, run: -1, wait: 0, leg: -1 }
  const nx = FERRY[(leg + 1) % 4].m, wait = ((nx - m + 60) % 60); return t < FERRY_RUN ? { u: t / FERRY_RUN, to: L.from ? 0 : 1, run: t * 60, wait: 0, leg: k } : { u: 1, to: L.from ? 0 : 1, run: -1, wait, leg: k }
}
/** Next ferry departures from one side after hour h. */
export function nextFerry(h: number, from: 0 | 1, winter = false) { for (let i = 0; i < 48; i++) { const H = Math.floor(h) + Math.floor(i / 4), L = FERRY[i % 4], t = H + L.m / 60; if (L.from !== from || t < h || t < FERRY_FIRST || t > (winter ? 18 : FERRY_LAST) + (from ? .66 : .35)) continue; return t } return FERRY_FIRST + 1 / 3 }
export const nextTrain = (h: number, north: boolean) => { const m = (north ? TRAIN.north : TRAIN.south) / 60; let t = Math.floor(h) + m; if (t < h) t++; return t < TRAIN.first ? TRAIN.first + m : t > TRAIN.last + 1 ? 24 + TRAIN.first + m : t }
/** Clear departure board text like 14:05. */
export const clock = (h: number) => { const m = Math.round(((h % 24) + 24) % 24 * 60) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` }
/** Bus times at the terminal, both directions, as hours. */
export const BUS = { every: .5, first: 5.6, last: 22, north: .1, east: .35 }
export { clamp }
