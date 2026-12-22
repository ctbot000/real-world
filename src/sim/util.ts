// Repeatable randomness and small helpers. Everything in the simulation is a function of the clock, never of the frame rate.
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
export function hash(a: number, b = 0, c = 0) { let t = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1440662683); t = Math.imul(t ^ (t >>> 13), 1274126177); t = Math.imul(t ^ (t >>> 16), 1103515245); return ((t ^ (t >>> 15)) >>> 0) / 4294967296 }
export const rng = (s: number) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
/** Smooth one-dimensional noise, 0..1. */
export const noise = (x: number, seed: number) => { const i = Math.floor(x), f = x - i, u = f * f * f * (f * (f * 6 - 15) + 10); return mix(hash(i, seed), hash(i + 1, seed), u) }
export const DAY = 864e5, HOUR = 36e5, MIN = 6e4

/** Local time in Austria without a time-zone library: EU rule, last Sunday of March to last Sunday of October. */
export function offsetAt(ms: number) { const d = new Date(ms), y = d.getUTCFullYear(), last = (m: number) => { const e = new Date(Date.UTC(y, m + 1, 0)); return Date.UTC(y, m, e.getUTCDate() - e.getUTCDay(), 1) }; return ms >= last(2) && ms < last(9) ? 2 * HOUR : HOUR }
export interface Local { y: number; mo: number; d: number; h: number; dow: number; doy: number; day: number }
/** Calendar fields of an instant in local time; `h` is the fractional hour, `day` a running day number. */
export function local(ms: number): Local { const t = ms + offsetAt(ms), d = new Date(t); return { y: d.getUTCFullYear(), mo: d.getUTCMonth(), d: d.getUTCDate(), h: (t % DAY + DAY) % DAY / HOUR, dow: d.getUTCDay(), doy: (Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 1)) / DAY, day: Math.floor(t / DAY) } }
/** Instant of a local clock time. */
export function instant(y: number, mo: number, d: number, h = 0) { const t = Date.UTC(y, mo, d) + h * HOUR; return t - offsetAt(t - HOUR) }
/** Instant when a running local day begins. */
export const dayStart = (day: number) => { const t = day * DAY; return t - offsetAt(t) }
