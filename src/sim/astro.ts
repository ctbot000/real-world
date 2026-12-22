// Where sun, moon and stars stand over the lake, from astronomy-engine.
import * as A from 'astronomy-engine'
import { LAT, LON, LAKE } from '../place.ts'
const obs = new A.Observer(LAT, LON, LAKE)
export interface Astro { sun: [number, number, number]; moon: [number, number, number]; sunAlt: number; moonAlt: number; moonPhase: number; moonLit: number; moonLight: [number, number, number]; eq: number[] }
const dir = (az: number, al: number): [number, number, number] => { const a = az * Math.PI / 180, e = al * Math.PI / 180; return [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)] }
export function astro(ms: number): Astro {
  const t = A.MakeTime(new Date(ms)), at = (b: A.Body) => { const e = A.Equator(b, t, obs, true, true), h = A.Horizon(t, obs, e.ra, e.dec, 'normal'); return h }
  const s = at(A.Body.Sun), m = at(A.Body.Moon), sun = dir(s.azimuth, s.altitude), moon = dir(m.azimuth, m.altitude), ph = A.MoonPhase(t)
  // light falls on the moon from the sun, seen from here
  const sv = A.GeoVector(A.Body.Sun, t, true), mv = A.GeoVector(A.Body.Moon, t, true), R = A.Rotation_EQJ_HOR(t, obs), r = R.rot
  const loc = (x: number, y: number, z: number): [number, number, number] => { const n = r[0][0] * x + r[1][0] * y + r[2][0] * z, w = r[0][1] * x + r[1][1] * y + r[2][1] * z, u = r[0][2] * x + r[1][2] * y + r[2][2] * z; return [-w, u, -n] }
  const l = loc(sv.x - mv.x, sv.y - mv.y, sv.z - mv.z), k = Math.hypot(...l)
  const c0 = loc(1, 0, 0), c1 = loc(0, 1, 0), c2 = loc(0, 0, 1)
  return { sun, moon, sunAlt: s.altitude, moonAlt: m.altitude, moonPhase: ph, moonLit: A.Illumination(A.Body.Moon, t).phase_fraction, moonLight: [l[0] / k, l[1] / k, l[2] / k], eq: [...c0, ...c1, ...c2] }
}
export function sunTimes(ms: number) { const d = new Date(ms); const f = (dir: number, alt?: number) => { const r = alt === undefined ? A.SearchRiseSet(A.Body.Sun, obs, dir, d, 1) : A.SearchAltitude(A.Body.Sun, obs, dir, d, 1, alt); return r ? r.date.getTime() : NaN }; return { rise: f(1), set: f(-1), dawn: f(1, -6), dusk: f(-1, -6) } }
