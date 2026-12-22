// Weather and seasons of an Alpine valley at 510 m, made up but repeatable: the same date always has the same weather.
// Pressure waves of a few days bring fronts; summer afternoons build thunderheads; autumn mornings hold lake fog.
import { clamp, mix, smooth, hash, noise, local, dayStart, DAY, HOUR, type Local } from './util.ts'

export interface Weather { cover: number; base: number; top: number; dens: number; sheet: number; cirrus: number; rain: number; snow: number; temp: number; wind: number; dir: number; haze: number; valley: number; mist: number; mistTop: number; cling: number; thunder: number }
export interface Ground { wet: number; snowLake: number; snowTop: number; branch: number; frost: number }
export interface Season { leaf: number; autumn: number; spring: number; dry: number; bloom: number }
const TAU = Math.PI * 2
/** Mean temperature of a day of the year at the lake, before weather. */
export const normal = (doy: number) => 8.4 - 9.8 * Math.cos(TAU * (doy - 18) / 365.25)

export function weatherAt(ms: number): Weather {
  const L = local(ms), d = ms / DAY, h = L.h, sum = clamp((normal(L.doy) - 4) / 13), p = noise(d / 3.3, 11) * .56 + noise(d / 1.35, 12) * .3 + noise(d / .4, 13) * .14
  const bad = smooth(.45, .33, p), fair = smooth(.5, .64, p), day = hash(L.day, 21), sun = Math.max(0, Math.cos(TAU * (h - 14.8) / 24))
  const conv = sum * smooth(.25, .8, day) * smooth(10, 15, h) * smooth(21.5, 18, h) * (1 - bad), storm = sum * smooth(.72, .82, day) * smooth(.62, .5, p) * smooth(15.4, 16.2, h - hash(L.day, 22) * 2) * smooth(18.6, 17.4, h - hash(L.day, 22) * 2)
  const shower = smooth(.38, .72, noise(d * 11, 31) * .6 + noise(d * 31, 32) * .4), wetness = clamp(bad * (.25 + .75 * shower) + storm)
  const temp = normal(L.doy) + (noise(d / 5.1, 41) - .5) * 13 + (fair - bad) * (sum > .4 ? 2.5 : -1.2) + (sun - .42) * mix(4.2, 9.5, fair) * mix(.6, 1, sum) - storm * 5
  const amount = wetness * mix(.35, .95, noise(d * 7, 33)), sn = smooth(1.6, .1, temp)
  const cold = 1 - smooth(.55, .95, sum), fog = cold * smooth(.45, .6, p) * smooth(.3, .75, hash(L.day, 23)) * smooth(1, 6, h) * smooth(11.5, 8.5, h), after = smooth(.1, .5, noise((d - .08) * 11, 31)) * bad
  return {
    cover: clamp(mix(mix(.14, .5, noise(d * 3.1, 14)), .05, fair * .8) + smooth(.56, .45, p) * mix(.1, .6, noise(d * 4.3, 25)) + conv * .28 + bad * .7 + storm * .6), base: mix(mix(2050, 1650, noise(d * 2, 15)), 980, bad * .85 + storm * .3), top: mix(3000, 3700, conv) + bad * 900 + storm * 2600, dens: 1 + storm * 1.2 + bad * .4, sheet: clamp(bad * 1.1 - .15 - storm), cirrus: clamp(.15 + .7 * noise(d * 1.7, 16) - bad * .5),
    rain: amount * (1 - sn), snow: amount * sn, temp, wind: clamp(.1 + .3 * noise(d * 6, 17) + bad * .18 + storm * .5 + .16 * sun * fair), dir: TAU * (.55 + .28 * (noise(d * 1.2, 18) - .5)), haze: mix(.55, 1.5, sum * noise(d * .8, 19)) + bad * .5, valley: .02 + .05 * noise(d * 2.3, 20) * (1 - fair * .5) + amount * .25, mist: fog * .95, mistTop: 45 + 95 * hash(L.day, 24), cling: clamp(after * .8 + amount * .5) * (1 - fog), thunder: storm,
  }
}
export const PRESETS: Record<string, Partial<Weather>> = {
  clear: { cover: .02, cirrus: .12, sheet: 0, rain: 0, snow: 0, mist: 0, cling: 0, haze: .45, valley: .006, thunder: 0, wind: .18, base: 2000, top: 3000, dens: 1 },
  fair: { cover: .22, cirrus: .35, sheet: 0, rain: 0, snow: 0, mist: 0, cling: 0, haze: .5, valley: .01, thunder: 0, wind: .28, base: 1950, top: 3050, dens: 1 },
  overcast: { cover: 1, cirrus: 0, sheet: .8, rain: 0, snow: 0, mist: 0, cling: .25, haze: 1.1, valley: .07, thunder: 0, wind: .2, base: 1350, top: 2700, dens: 1.2 },
  rain: { cover: 1, cirrus: 0, sheet: .75, rain: .65, snow: 0, mist: .05, cling: .8, haze: 1.4, valley: .2, thunder: 0, wind: .3, base: 980, top: 3000, dens: 1.3 },
  storm: { cover: .95, cirrus: 0, sheet: 0, rain: 1, snow: 0, mist: 0, cling: .5, haze: 1.3, valley: .22, thunder: 1, wind: .85, base: 1100, top: 6200, dens: 2.2 },
  snow: { cover: 1, cirrus: 0, sheet: .8, rain: 0, snow: .75, mist: .05, cling: .5, haze: 1, valley: .16, thunder: 0, wind: .14, base: 1050, top: 2700, dens: 1.1 },
  fog: { cover: .1, cirrus: .2, sheet: 0, rain: 0, snow: 0, mist: 1, mistTop: 85, cling: .15, haze: .8, valley: .05, thunder: 0, wind: .05, base: 2000, top: 3000, dens: 1 },
}
export function describe(w: Weather) { return w.thunder > .3 ? 'Thunderstorm' : w.snow > .45 ? 'Heavy snow' : w.snow > .06 ? 'Snow' : w.rain > .55 ? 'Heavy rain' : w.rain > .22 ? 'Rain' : w.rain > .05 ? 'Light rain' : w.mist > .35 ? 'Lake fog' : w.cover > .85 ? 'Overcast' : w.cover > .55 ? 'Mostly cloudy' : w.cover > .3 ? 'Partly cloudy' : w.cover > .12 ? 'Fair' : 'Clear' }

// ---- what the weather of the past days has left on the ground
const memo = new Map<number, [number, number]>()
/** Snow lying at the lake and at 2000 m (metres) at the start of a local day, from last September on. */
export function snowAt(day: number): [number, number] {
  const hit = memo.get(day); if (hit) return hit; const L = local(dayStart(day) + 12 * HOUR), y = L.mo >= 8 ? L.y : L.y - 1, first = Math.floor(Date.UTC(y, 8, 1) / DAY); let lo = 0, hi = 0; if (day < first) return [0, 0]
  let from = first; for (let k = day - 1; k > first; k--) { const m = memo.get(k); if (m) { [lo, hi] = m; from = k; break } }
  for (let k = from; k < day; k++) { let s = 0, t = 0, r = 0, s2 = 0; for (let q = 0; q < 6; q++) { const w = weatherAt(dayStart(k) + (q * 4 + 2) * HOUR); t += w.temp / 6; s += w.snow; r += w.rain; s2 += w.temp - 9 < 1 ? w.snow + w.rain : 0 } lo = Math.max(0, (lo + s * .05) * .97 - Math.max(0, t - .5) * .005 - r * .006); const th = t - 9; hi = Math.max(0, (hi + s2 * .05) * .988 - Math.max(0, th) * .035); memo.set(k + 1, [lo, hi]) }
  const o: [number, number] = [lo, hi]; memo.set(day, o); return o
}
export function groundAt(ms: number): Ground {
  const L = local(ms), a = snowAt(L.day), b = snowAt(L.day + 1), f = L.h / 24; let wet = 0, branch = 0; for (const [h, w] of [[0, 1], [.35, .9], [.8, .65], [1.5, .4], [2.5, .22]]) wet = Math.max(wet, w * Math.min(1, weatherAt(ms - h * HOUR).rain * 2.6)); for (let k = 0; k < 7; k++) { const w = weatherAt(ms - k * 4 * HOUR); branch = Math.max(branch * (w.temp > 1 ? .3 : 1), 0); if (w.temp < 1) branch = Math.max(branch, Math.min(1, w.snow * 2.2) * (1 - k * .13)) }
  const w = weatherAt(ms), t = w.temp; if (t > 1.5) branch *= .15; const lake = mix(a[0], b[0], f)
  return { wet: Math.max(wet, t > .5 && lake > .02 ? .45 : 0), snowLake: lake, snowTop: mix(a[1], b[1], f), branch, frost: smooth(0, -4, t) * smooth(9.5, 6.5, L.h) * .7 + smooth(-3, -9, t) * .3 }
}
/** Leaves, colours and flowers by date. */
export function seasonAt(L: Local): Season { const x = L.doy + L.h / 24, dry = smooth(250, 330, x) * .8 + smooth(118, 78, x) * .8; return { leaf: smooth(104, 140, x) * smooth(318, 292, x), autumn: smooth(262, 296, x), spring: smooth(98, 122, x) * smooth(172, 142, x), dry: clamp(dry), bloom: smooth(120, 142, x) * smooth(300, 278, x) } }
void clamp
