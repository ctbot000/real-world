// What there is to hear, and how loud: levels in decibels, which bird sings when, when the bells ring. Numbers only, no audio.
import { clamp, smooth, type Local } from './util.ts'

/** Sound level at the ear that comes out as loud as the recordings are stored. A quiet evening has 35 dB, talk nearby 60, a passing train 85. */
export const REF = 64
/** Playback gain for a level at the ear. Differences shrink by a fifth: a laptop cannot do justice to a whole valley. */
export const gain = (spl: number) => 10 ** (Math.min(spl - REF, 14) * .8 / 20)
/** Level at a distance from something that is `at1` dB loud one metre away. It spreads, and air and ground swallow a little. Shores and streams (`line`) fade half as fast. */
export const level = (at1: number, d: number, near = 1, line = false) => at1 - (line ? 10 : 20) * Math.log10(Math.max(d, near)) - Math.max(0, d - near) * .006
/** Highest frequency that still comes through: far things sound dull. */
export const bright = (d: number) => clamp(19500 / (1 + d / 85), 650, 19500)
/** The ear gets used to loud and quiet, much like the eye: correction in dB for a measured loudness (LUFS), about two thirds of the way to `aim`. */
export const adapt = (lufs: number, aim = -18) => clamp((aim - lufs) * .68, -9, 19)
/** Gain for a sound that comes on top while the ear is set to `lift` dB. A bell close by at night stays loud, but it does not make anybody jump. */
export const tame = (spl: number, lift: number) => { const x = 20 * Math.log10(gain(spl)) + lift; return 10 ** (((x > 0 ? 8 * (1 - Math.exp(-x / 8)) : x) - lift) / 20) }

/** The part of the year from one day to another, with soft ends; it may run past New Year. */
const span = (doy: number, a: number, b: number, soft = 10) => { const f = (d: number) => smooth(a - soft, a + soft, d) * smooth(b + soft, b - soft, d); return Math.max(f(doy), f(doy + 365), f(doy - 365)) }
export type Perch = 'garden' | 'wood' | 'roof' | 'stream' | 'cliff'
export interface Bird {
  clip: string; name: string; perch: Perch; /** dB at one metre */ spl: number; /** seconds between two songs */ gap: [number, number]; /** songs before it falls silent or flies on */ n: [number, number]; /** metres away */ far: [number, number]
  /** How much it sings on a day of the year. */ year: (doy: number) => number
  /** When it sings: around sunrise and sunset, through the day, or at night. */ day: 'dawn' | 'day' | 'night'
}
/** Songbirds and others of a village between lake and mountain forest, with the months in which they are heard there. */
export const BIRDS: Bird[] = [
  { clip: 'blackbird', name: 'Common blackbird', perch: 'garden', spl: 90, gap: [2, 5], n: [5, 14], far: [14, 120], year: d => span(d, 58, 203), day: 'dawn' },
  { clip: 'chaffinch', name: 'Chaffinch', perch: 'garden', spl: 89, gap: [5, 10], n: [4, 12], far: [12, 110], year: d => span(d, 58, 190), day: 'day' },
  { clip: 'greattit', name: 'Great tit', perch: 'garden', spl: 87, gap: [2, 6], n: [3, 9], far: [8, 90], year: d => .3 + .7 * span(d, 20, 165, 20), day: 'day' },
  { clip: 'robin', name: 'European robin', perch: 'garden', spl: 86, gap: [3, 7], n: [4, 12], far: [8, 90], year: d => .35 + .65 * span(d, 60, 188), day: 'dawn' },
  { clip: 'wren', name: 'Eurasian wren', perch: 'garden', spl: 91, gap: [7, 14], n: [2, 7], far: [8, 100], year: d => .3 + .7 * span(d, 75, 210), day: 'day' },
  { clip: 'blackcap', name: 'Blackcap', perch: 'wood', spl: 89, gap: [4, 9], n: [4, 10], far: [14, 120], year: d => span(d, 98, 204), day: 'day' },
  { clip: 'chiffchaff', name: 'Chiffchaff', perch: 'wood', spl: 86, gap: [3, 8], n: [3, 8], far: [14, 120], year: d => span(d, 80, 205) + .6 * span(d, 240, 272), day: 'day' },
  { clip: 'goldcrest', name: 'Goldcrest', perch: 'wood', spl: 80, gap: [4, 10], n: [3, 8], far: [6, 40], year: d => .5 + .5 * span(d, 80, 205), day: 'day' },
  { clip: 'redstart', name: 'Black redstart', perch: 'roof', spl: 87, gap: [4, 9], n: [4, 12], far: [10, 90], year: d => span(d, 84, 202) + .6 * span(d, 252, 286), day: 'dawn' },
  { clip: 'dipper', name: 'White-throated dipper', perch: 'stream', spl: 84, gap: [5, 14], n: [2, 5], far: [6, 60], year: d => .3 + .5 * span(d, 20, 130, 20), day: 'day' },
  { clip: 'woodpecker', name: 'Great spotted woodpecker', perch: 'wood', spl: 98, gap: [7, 18], n: [2, 6], far: [60, 320], year: d => .7 * span(d, 18, 160, 14), day: 'day' },
  { clip: 'cuckoo', name: 'Common cuckoo', perch: 'wood', spl: 97, gap: [6, 20], n: [1, 3], far: [150, 600], year: d => .9 * span(d, 114, 172, 6), day: 'day' },
  { clip: 'raven', name: 'Common raven', perch: 'cliff', spl: 101, gap: [6, 22], n: [2, 4], far: [90, 420], year: () => .3, day: 'day' },
  { clip: 'owl', name: 'Tawny owl', perch: 'wood', spl: 96, gap: [9, 26], n: [2, 6], far: [70, 380], year: d => .35 + .65 * Math.max(span(d, 250, 330), span(d, 15, 100)), day: 'night' },
]
/** How eager a bird is to sing at this moment, 0 to about 2. The dawn chorus is a good deal fuller than the evening. */
export function eager(b: Bird, L: Local, sun: number, w: { rain: number; snow: number; wind: number }) {
  const h = b.day === 'night' ? smooth(-5, -10, sun) : b.day === 'dawn' ? smooth(-9, -4, sun) * (.35 + 1.35 * smooth(24, 3, sun)) * (L.h < 12 ? 1 : .7) : smooth(-4, 3, sun) * (.6 + .6 * smooth(30, 6, sun)) * (L.h < 12 ? 1 : .8)
  return b.year(L.doy) * h * (1 - .9 * clamp(w.rain * 2.6)) * (1 - .6 * clamp(w.snow * 2)) * (1 - .55 * w.wind)
}

/** Swifts scream over the roofs from early May until they leave for Africa around the first of August. */
export const swifts = (L: Local, sun: number, w: { rain: number; temp: number }) => span(L.doy, 126, 212, 3) * smooth(-3, 4, sun) * smooth(8, 13, w.temp) * (1 - clamp(w.rain * 5))
/** Insects, 0 to 1: field crickets of early summer, bush crickets in the grass by day, and those of warm nights in late summer. */
export function insects(L: Local, sun: number, w: { rain: number; wind: number; temp: number }) {
  const dry = (1 - clamp(w.rain * 8)) * (1 - .5 * w.wind); return { field: span(L.doy, 134, 200, 8) * smooth(9, 14, w.temp) * smooth(45, 12, sun) * (L.h < 3 ? .3 : L.h < 9 ? 0 : 1) * dry, grass: span(L.doy, 184, 268, 10) * smooth(14, 20, w.temp) * smooth(4, 16, sun) * dry, night: span(L.doy, 196, 276, 10) * smooth(8, 13, w.temp) * smooth(0, -7, sun) * dry }
}

/** Strokes of the tower clock when a quarter begins: k quarters since midnight. Seconds from now, and which bell. */
export function strokes(k: number) { const q = k % 4 || 4, H = Math.floor(k / 4) % 12 || 12, o: [number, 'quarter' | 'hour'][] = []; for (let i = 0; i < q; i++) o.push([i * 1.7, 'quarter']); if (k % 4 === 0) for (let i = 0; i < H; i++) o.push([q * 1.7 + 1.2 + i * 2.4, 'hour']); return o }
/** Whether the bells are rung at that quarter: noon, evening, before mass on Sunday, on Christmas Eve and at New Year. */
export function rung(k: number, L: Local) { const summer = L.mo > 2 && L.mo < 10; return k === 48 || k === (summer ? 76 : 72) || k === 39 && L.dow === 0 || L.mo === 11 && L.d === 24 && (k === 68 || k === 94) || L.doy === 0 && k === 0 }

/** What a crowd sounds like: every third grown-up talks at 62 dB, playing children are louder. Sum of energies, for `10 log10`. */
export const talk = (child: boolean, moving: boolean, d: number) => (child ? .35 * 10 ** 6.9 : (moving ? .2 : .36) * 10 ** 6.2) / Math.max(d, 1.6) ** 2
