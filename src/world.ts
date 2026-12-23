// The state of the world: what time it is, what the weather does, and what both mean for light, leaves, lamps and lakes.
import { U } from './gfx'
import type { Engine } from './engine'
import type { Life } from './life'
import type { Props } from './props'
import type { Fx } from './fx'
import type { Santa } from './santa'
import { bldU } from './buildings'
import { astro, type Astro } from './sim/astro'
import { weatherAt, normal, groundAt, seasonAt, PRESETS, describe, type Weather, type Ground, type Season } from './sim/weather.ts'
import { local, clamp, mix, smooth, hash, HOUR, type Local, dayStart } from './sim/util.ts'

const WRAP = 1104000 // metres after which every cloud pattern repeats
const NUM = ['cover', 'base', 'top', 'dens', 'sheet', 'cirrus', 'rain', 'snow', 'temp', 'wind', 'dir', 'haze', 'valley', 'mist', 'mistTop', 'cling', 'thunder'] as const
export type Sky = 'auto' | 'live' | keyof typeof PRESETS
export class World {
  ms = 0; rate = 1; live = false; sky: Sky = 'auto'; report: Weather | null = null; w!: Weather; g!: Ground; s!: Season; L!: Local; a!: Astro; lamps = 0; flash = 0; drift: [number, number] = [0, 0]; snowed = 0; soaked = 0; branch = 0; private fresh = true; private gAt = -1; private gKey = NaN; private bolt = 0; private bolts: number[] = []; private dayKey = ''; onThunder = (_dist: number) => {}; santa: Santa | null = null
  constructor(public E: Engine, public life: Life, public props: Props, public fx: Fx) {}
  /** What the sky is heading for at this moment. */
  target(ms = this.ms): Weather { const a = weatherAt(ms); if (this.sky === 'live' && this.report) return { ...a, ...this.report }; const p = PRESETS[this.sky]; if (!p) return a; const w = { ...a, ...p } as Weather; if (this.sky === 'snow') w.temp = Math.min(a.temp, -2); else if (this.sky === 'rain' || this.sky === 'storm') w.temp = Math.max(4, Math.min(a.temp, 16)); else if (this.sky === 'clear' || this.sky === 'fair') { const L = local(ms); w.temp = Math.max(a.temp, normal(L.doy) + 1.5 + 4.5 * Math.cos((L.h - 14.8) * Math.PI / 12)) } if (this.sky === 'fog') w.temp = Math.min(a.temp, 9); return w }
  /** Jump to an instant; `soft` keeps the picture while a slider is dragged. */
  setTime(ms: number, soft = false) { this.ms = ms; this.live = false; this.fresh = true; soft ? this.E.nudge() : this.E.jump() }
  setSky(s: Sky, now = false) { this.sky = s; if (s !== 'live') this.report = null; this.dayKey = ''; if (now) { this.fresh = true; this.E.jump() } }
  goLive() { this.live = true; this.rate = 1; this.ms = Date.now(); this.fresh = true; this.E.jump() }
  step(dt: number) {
    const fast = this.live ? 1 : this.rate; this.ms = this.live ? Date.now() : this.ms + dt * 1000 * this.rate; const ms = this.ms, L = this.L = local(ms), t = this.target(), k = this.fresh ? 1 : 1 - Math.exp(-dt * (.55 + Math.abs(fast) / 200))
    if (!this.w || this.fresh) this.w = { ...t }; else for (const n of NUM) this.w[n] = mix(this.w[n], t[n], k); const w = this.w; this.a = astro(ms)
    const key = Math.floor(ms / 6e5); if (key !== this.gKey) { this.gKey = key; this.g = groundAt(ms) } this.s = seasonAt(L); const s = this.s, by = this.sky !== 'auto'
    // ground follows a hand-picked sky within half a minute, the natural one by its own history
    const wantSnow = by ? Math.max(this.sky === 'snow' ? .16 : 0, this.report ? (this.report as any).lying ?? this.g.snowLake : this.sky === 'rain' ? this.g.snowLake * .5 : this.g.snowLake) : this.g.snowLake, wantWet = by ? (w.rain > .05 ? 1 : w.snow > .2 ? .4 : this.sky === 'fog' ? .3 : 0) : this.g.wet, wantBr = by ? (w.snow > .3 ? 1 : w.rain > .1 || w.temp > 2 ? 0 : this.g.branch) : this.g.branch, q = this.fresh ? 1 : 1 - Math.exp(-dt * (.09 + Math.abs(fast) / 300)); this.snowed = mix(this.snowed, wantSnow, q); this.soaked = mix(this.soaked, wantWet, Math.min(1, q * 2)); this.branch = mix(this.branch, wantBr, Math.min(1, q * 1.5))
    this.drift = [((ms / 1000 * 4.6) % WRAP + WRAP) % WRAP, ((ms / 1000 * -1.9) % WRAP + WRAP) % WRAP]
    // lightning: now and then, in real seconds
    if (w.thunder > .25 && (this.bolt -= dt) < 0) { this.bolt = 3.5 + Math.random() * 11; const n = 1 + Math.floor(Math.random() * 3); this.bolts = Array.from({ length: n }, (_, i) => i * .09 + Math.random() * .05); this.gAt = 0; this.onThunder(.8 + Math.random() * 5) } let fl = 0; if (this.gAt >= 0) { this.gAt += dt; for (const b of this.bolts) { const x = this.gAt - b; if (x > 0) fl += Math.exp(-x * 16) } if (this.gAt > 1.4) this.gAt = -1 } this.flash = fl * clamp(w.thunder * 1.4)
    const top = by ? Math.max(this.g.snowTop, this.sky === 'snow' ? .35 : 0) : this.g.snowTop
    U.uWet.value.set(this.soaked, w.rain, w.snow, w.cover); U.uSnow.value.set(this.snowed, Math.max(top, this.snowed), this.branch, this.g.frost * (1 - w.rain)); U.uSeason.value.set(s.leaf, s.autumn, s.spring, s.dry); U.uWind.value.set(Math.cos(w.dir), Math.sin(w.dir), w.wind, 0)
    const e = this.a.sunAlt, dim = e < 9 && w.cover > .9 ? 3 : 0, on = e < -1.2 + dim ? 1 : 0; this.lamps += clamp(on - this.lamps, -dt * (this.fresh ? 99 : .5), dt * (this.fresh ? 99 : .5)); this.E.lampOn = this.lamps
    const h = L.h, lit = clamp(.02 + .46 * smooth(16.3, 18.6, h) * smooth(24.2, 21.6, h) + .24 * smooth(5.3, 6.6, h) * smooth(9, 7.6, h) + .05 * (h < 2 ? 1 : 0)) * clamp((8 - e) / 9), wk = L.dow === 0; bldU.uLit.value.set(lit, h > 8.3 && h < 19 ? .92 : h < 22.5 && h > 7 ? .55 : .12, h > 17 && h < 20.5 || wk && h > 8.5 && h < 11.5 || h < .6 && L.mo === 11 ? 1 : 0, 0); bldU.uClock.value.set(h % 12 / 12 * Math.PI * 2, h % 1 * Math.PI * 2); bldU.uBloom.value = s.bloom
    this.props.setTerraces(L.doy > 98 && L.doy < 304 && this.snowed < .02)
    // people decide in the morning what kind of day it is
    const dk = `${L.day}/${this.sky}`; if (dk !== this.dayKey) { this.dayKey = dk; let m = 0, T = 0; for (let i = 0; i < 5; i++) { const x = this.target(dayStart(L.day) + (9.5 + i * 2) * HOUR); m += (1 - .75 * clamp(x.rain * 2.2 + x.snow * 1.3) - .12 * x.cover - .15 * x.mist) / 5; T += x.temp / 5 } this.life.setDay(clamp(m * (T < 3 ? .8 : 1)), T > 11 && L.doy > 98 && L.doy < 304) }
    this.E.bias = .5 * clamp(this.snowed * 9) * (1 - this.E.night); this.E.quickSky = Math.abs(fast) >= 600
    this.E.setEnv({ astro: this.a, haze: w.haze, valley: w.valley, valleyH: 350, mist: w.mist * 4.6, mistTop: w.mistTop, cling: w.cling, cover: w.cover, base: w.base, top: w.top, dens: w.dens, sheet: clamp(w.sheet), cirrus: w.cirrus, drift: this.drift, flash: this.flash })
    this.life.update(L, ms, w, this.E.night, this.snowed); this.santa?.update(ms, this.life); this.fx.update(clamp((13 - w.temp) / 16) * (.35 + .4 * smooth(4.5, 7, h) * smooth(11, 8, h) + .4 * smooth(15, 18, h)), [U.uWind.value.x, U.uWind.value.y], w.wind, w.temp < -1); this.fresh = false
  }
  words() { return describe(this.w) }
}
void hash

/** The weather over Hallstatt right now, from Open-Meteo. Asked for only when somebody switches to Live. */
export async function fetchLive(): Promise<Weather & { lying: number }> {
  const f = ['temperature_2m', 'precipitation', 'rain', 'showers', 'snowfall', 'cloud_cover', 'cloud_cover_low', 'cloud_cover_mid', 'cloud_cover_high', 'wind_speed_10m', 'wind_direction_10m', 'weather_code'].join(','), r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=47.5622&longitude=13.6493&current=${f}&hourly=snow_depth,visibility&forecast_days=1`, { signal: AbortSignal.timeout(9000), credentials: 'omit', referrerPolicy: 'no-referrer' }); if (!r.ok) throw new Error(`open-meteo ${r.status}`)
  const j = await r.json(), c = j.current, i = Math.max(0, (j.hourly?.time || []).findIndex((t: string) => t.slice(0, 13) === String(c.time).slice(0, 13))), low = (c.cloud_cover_low ?? 0) / 100, mid = (c.cloud_cover_mid ?? 0) / 100, hi = (c.cloud_cover_high ?? 0) / 100, code = c.weather_code ?? 0, wet = clamp(((c.rain ?? 0) + (c.showers ?? 0)) * .45 + ((c.rain ?? 0) + (c.showers ?? 0) > .05 ? .12 : 0)), sn = clamp((c.snowfall ?? 0) * 1.1 + ((c.snowfall ?? 0) > 0 ? .15 : 0)), cover = clamp(Math.max(low, mid * .9)), vis = j.hourly?.visibility?.[i] ?? 24000, fog = code === 45 || code === 48 ? 1 : 0, a = weatherAt(Date.now())
  return { ...a, cover, sheet: clamp(cover * 1.3 - .5), cirrus: hi * .9, rain: wet, snow: sn, temp: c.temperature_2m, wind: clamp((c.wind_speed_10m ?? 5) / 45, .04, 1), dir: ((c.wind_direction_10m ?? 270) + 90) * Math.PI / 180, base: mix(2000, 1000, clamp(wet + sn + (low > .85 ? .6 : 0))), top: mix(3300, 3000, cover), dens: 1 + .3 * wet, valley: clamp(.02 + 3.9 / Math.max(1, vis / 1000) * .25, .02, .5), haze: mix(.6, 1.4, clamp(1 - vis / 40000)), mist: fog, mistTop: 90, cling: clamp((wet + sn) * .9), thunder: code >= 95 ? 1 : 0, lying: j.hourly?.snow_depth?.[i] ?? 0 }
}
