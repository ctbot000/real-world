// The simulation is a pure function of the clock, so it can be checked without a browser: node --test test/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { local, instant, dayStart, offsetAt, HOUR, DAY } from '../src/sim/util.ts'
import { weatherAt, snowAt, groundAt, seasonAt, describe as words, PRESETS } from '../src/sim/weather.ts'
import { run, runTime, ferryAt, nextFerry, nextTrain, clock, ferryRuns, FERRY_RUN } from '../src/sim/timetable.ts'
import { astro, sunTimes } from '../src/sim/astro.ts'
import { Net, Way, type NetJson, type Pt } from '../src/sim/graph.ts'
import { People } from '../src/sim/people.ts'
import { flues, h01, Tops, type Mast, type Roof } from '../src/sim/roofs.ts'
import { eve, Round, since } from '../src/sim/santa.ts'

const json = JSON.parse(readFileSync(new URL('../public/data/network.json', import.meta.url), 'utf8')) as NetJson & { poi: [string, string, number, number][]; parking: number[][] }, net = new Net(json)
const near = (a: number, b: number, tol: number, what = '') => assert.ok(Math.abs(a - b) <= tol, `${what} ${a} is not within ${tol} of ${b}`)

test('Austrian time: daylight saving starts and ends on the last Sundays of March and October', () => {
  assert.equal(offsetAt(Date.UTC(2026, 2, 29, 0, 59)), HOUR); assert.equal(offsetAt(Date.UTC(2026, 2, 29, 1, 0)), 2 * HOUR)
  assert.equal(offsetAt(Date.UTC(2026, 9, 25, 0, 59)), 2 * HOUR); assert.equal(offsetAt(Date.UTC(2026, 9, 25, 1, 0)), HOUR)
  const L = local(Date.UTC(2026, 6, 16, 7, 18)); assert.deepEqual([L.y, L.mo, L.d, L.dow, +L.h.toFixed(3)], [2026, 6, 16, 4, 9.3])
})
test('local time and instants agree on every day of the year', () => {
  for (let d = 0; d < 365; d++) for (const h of [0, 4.5, 12, 23.75]) { const L = local(instant(2026, 0, 1 + d, h)); near(L.h, h, 1e-6, `day ${d}`); assert.equal(L.doy, d) }
  for (let d = 20600; d < 20970; d++) { const L = local(dayStart(d)); assert.equal(L.day, d); near(L.h, 0, 1e-9) }
})

test('weather is the same every time it is asked for and stays within bounds', () => {
  for (let i = 0; i < 3000; i++) {
    const t = Date.UTC(2026, 0, 1) + i * 2.9 * HOUR, a = weatherAt(t), b = weatherAt(t); assert.deepEqual(a, b)
    for (const k of ['cover', 'rain', 'snow', 'sheet', 'cirrus', 'wind', 'mist', 'cling', 'thunder'] as const) assert.ok(a[k] >= 0 && a[k] <= 1.0001, `${k} = ${a[k]}`)
    assert.ok(a.temp > -28 && a.temp < 40, `temperature ${a.temp}`); assert.ok(a.top > a.base); assert.ok(words(a).length > 3)
  }
})
test('weather moves gently: nothing jumps within a minute', () => {
  for (let i = 0; i < 4000; i++) { const t = Date.UTC(2026, 3, 1) + i * 37.7 * 6e4, a = weatherAt(t), b = weatherAt(t + 6e4); near(a.temp, b.temp, .5, 'temperature'); near(a.cover, b.cover, .12, 'cloud'); near(a.rain, b.rain, .12, 'rain') }
})
test('the seasons are those of an Alpine valley', () => {
  const mean = (m: number) => { let s = 0, n = 0; for (const y of [2024, 2025, 2026, 2027]) for (let d = 1; d < 29; d++) for (const h of [2, 8, 14, 20]) { s += weatherAt(instant(y, m, d, h)).temp; n++ } return s / n }
  near(mean(0), -1.4, 3.5, 'January'); near(mean(6), 18, 3.5, 'July'); let white = 0; for (const y of [2023, 2024, 2025, 2026, 2027]) { for (let d = 1; d < 29; d++) if (snowAt(local(instant(y, 1, d, 12)).day)[0] > .02) white++; for (let d = 1; d < 31; d++) assert.equal(snowAt(local(instant(y, 6, d, 12)).day)[0], 0) }
  assert.ok(white > 60, `only ${white} of 140 February days have snow`); assert.equal(seasonAt(local(instant(2026, 0, 10, 12))).leaf, 0); assert.equal(seasonAt(local(instant(2026, 6, 10, 12))).leaf, 1); assert.ok(seasonAt(local(instant(2026, 9, 22, 12))).autumn > .9)
  const g = groundAt(instant(2026, 0, 20, 12)); assert.ok(g.snowTop >= g.snowLake); for (const p of Object.values(PRESETS)) assert.ok((p.cover ?? 0) <= 1)
})

test('sun over Hallstatt', () => {
  const noon = (m: number, d: number) => { let b = -90; for (let q = 0; q < 180; q++) b = Math.max(b, astro(instant(2026, m, d, 11.5) + q * 6e4).sunAlt); return b }
  near(noon(5, 21), 90 - 47.562 + 23.44, .15, 'midsummer noon'); near(noon(11, 21), 90 - 47.562 - 23.44, .2, 'midwinter noon'); const S = sunTimes(dayStart(local(instant(2026, 2, 20, 12)).day)); near((+new Date(S.set as any) - +new Date(S.rise as any)) / HOUR, 12.15, .12, 'day length at the equinox')
  const a = astro(instant(2026, 6, 16, 9)); near(Math.hypot(...a.sun), 1, 1e-6); assert.ok(a.sun[0] > 0, 'the morning sun stands in the east'); assert.ok(a.moonLit >= 0 && a.moonLit <= 1)
})

test('timetable: rides start and stop softly and cover their distance', () => {
  for (const [L, v, a] of [[1400, 4, .1], [60, 21, .45], [5200, 21, .45]]) { const T = runTime(L, v, a); let last = 0; for (let t = 0; t <= T; t += T / 400) { const [d, w] = run(t, L, v, a); assert.ok(d >= last - 1e-9 && d <= L + 1e-6 && w <= v + 1e-9); last = d } near(run(T, L, v, a)[0], L, .01); near(run(T, L, v, a)[1], 0, .01) }
})
test('ferry: always somewhere, never in two places, next departure lies ahead', () => {
  let was: { run: number; to: number } | null = null; for (let m = 0; m < 24 * 60; m++) { const f = ferryAt(m / 60) as any; assert.ok(f && f.run >= -1 && f.run <= FERRY_RUN * 60 + 1); if (was && was.run >= 0 && f.run >= 0 && f.run > was.run) assert.equal(f.to, was.to, `turned round on the lake at ${clock(m / 60)}`); was = f }
  for (let h = 0; h < 24; h += .13) for (const from of [0, 1] as const) { const n = nextFerry(h, from); assert.ok(n >= h - 1e-9 && n - h < 1.01 || h > 19 && n < 6.5 || h < 6 && n < 6.5, `${clock(h)} -> ${n}`); assert.ok(ferryRuns(n % 24, false)) }
  for (let h = 0; h < 24; h += .17) assert.ok(nextTrain(h, true) >= h - 1e-9 || nextTrain(h, true) < 6)
  assert.equal(clock(9.3), '09:18'); assert.equal(clock(23.9999), '00:00'); assert.equal(clock(24.33), '00:20')
})

const places: Record<string, Pt> = { market: [-7, -20], ferry: [41, -99], bus: [-151, 602], church: [-30, -124], photo: [52, -296], museum: [-27, 29] }
test('every sight can be reached on foot from every other', () => {
  const id = Object.fromEntries(Object.entries(places).map(([k, p]) => [k, net.nearest(p[0], p[1], 'walk', i => net.adj[i].length > 1)]))
  for (const a in id) { const T = net.tree(id[a]); for (const b in id) { if (a === b) continue; const r = net.path(id[b], T), w = new Way(r.p), d = Math.hypot(places[a][0] - places[b][0], places[a][1] - places[b][1]); assert.ok(isFinite(T.dist[id[b]]), `${b} to ${a}`); assert.ok(w.len < d * 3 + 160, `${b} to ${a}: ${w.len | 0} m for ${d | 0} m`); near(r.p[r.p.length - 1][0], net.x[id[a]], .2) } }
})

const doors = json.edges.filter((e: any, i: number) => i % 5 === 0).map((e: any) => ({ x: net.x[e[0]] + 4, z: net.z[e[0]] + 4, kind: 'house' })), town = () => new People({ net, poi: json.poi, doors, tables: [], benches: [], floor: () => 2, blocked: () => false, parking: json.parking.map(a => [a[0] / 10, a[1] / 10] as Pt) })
test('people: the same day gives the same plans, and plans have no gaps', () => {
  const day = local(instant(2026, 6, 16, 12)), a = town(), b = town(); a.plan(day, .9, true); b.plan(day, .9, true); assert.ok(a.list.length > 400, `${a.list.length} people`)
  assert.deepEqual(a.list.map(p => [p.name, p.age, p.segs.length]), b.list.map(p => [p.name, p.age, p.segs.length]))
  for (const p of a.list) for (let i = 1; i < p.segs.length; i++) { assert.ok(p.segs[i].t0 >= p.segs[i - 1].t1 - 1e-6, `${p.name} is in two places`); assert.ok(p.segs[i].t1 >= p.segs[i].t0, `${p.name} goes back in time, ${JSON.stringify([p.segs[i].t0, p.segs[i].t1, p.segs[i].say])}`) }
})
test('people: nobody runs, nobody teleports', () => {
  const day = local(instant(2026, 6, 16, 12)), t = town(); t.plan(day, .9, true); let seen = 0
  for (const p of t.list.filter((_, i) => i % 7 === 0)) for (let h = 7; h < 21; h += .21) { const a = t.pose(p, h, h * 3600), b = t.pose(p, h + 1 / 3600, h * 3600 + 1); if (!a || !b) continue; seen++; const d = Math.hypot(a.x - b.x, a.z - b.z); if (a.say === b.say && a.walking === b.walking) assert.ok(d < 3.2, `${p.name} moved ${d.toFixed(1)} m in a second, ${a.say}`) }
  assert.ok(seen > 400, `${seen} poses`)
})
test('people: fewer on a cold wet winter day than on a fine day in July, none at three in the morning', () => {
  const t = town(), count = (h: number) => t.list.filter(p => t.pose(p, h, 0)).length; t.plan(local(instant(2026, 6, 16, 12)), 1, true); const july = count(13); assert.equal(count(3), 0); t.plan(local(instant(2026, 0, 20, 12)), .2, false); assert.ok(count(13) < july * .6, `${count(13)} against ${july}`)
})
void DAY

/** A made-up village: rows of houses under steep and flat roofs, trees between them and a tower in the middle. */
function village() {
  const roofs: Roof[] = [], masts: Mast[] = [{ x: 4, z: 6, r: 3, y: 42 }]
  for (let i = 0; i < 48; i++) { const a = h01(i, 1) * Math.PI, base = h01(i, 2) * 9, eave = base + 5 + h01(i, 3) * 5; roofs.push({ x: (i % 8) * 27 - 95 + h01(i, 4) * 6, z: Math.floor(i / 8) * 31 - 78 + h01(i, 5) * 7, ca: Math.cos(a), sa: Math.sin(a), w: 11 + h01(i, 6) * 13, d: 8 + h01(i, 7) * 4, base, eave, ridge: eave + 2 + h01(i, 8) * 3, h0: h01(i, 9), h1: h01(i, 10), kind: 0, id: i + 1 }) }
  for (let i = 0; i < 60; i++) masts.push({ x: h01(i, 11) * 260 - 130, z: h01(i, 12) * 240 - 120, r: 2, y: 6 + h01(i, 13) * 14 })
  const pots = roofs.flatMap(q => flues(q, false, () => false)); return { roofs, pots, tops: new Tops(() => 0, roofs, masts) }
}
const made = village(), round = new Round(made.pots, made.tops); round.work()

test('Santa sets out at 17:00 on 24 December, Austrian time, and on no other day', () => {
  for (const y of [2025, 2026, 2031]) { assert.equal(eve(Date.UTC(y, 5, 1)), Date.UTC(y, 11, 24, 16)); assert.equal(since(Date.UTC(y, 11, 24, 16)), 0); assert.equal(since(Date.UTC(y, 11, 24, 16) - 1), -1); near(since(Date.UTC(y, 11, 25, 1)), 9 * 3600, 1e-6) }
  for (const d of [Date.UTC(2026, 11, 23, 20), Date.UTC(2026, 11, 25, 20), Date.UTC(2026, 6, 24, 20), Date.UTC(2027, 0, 1, 2)]) assert.equal(since(d), -1)
})
test('Santa calls once at every house with a chimney', () => {
  const homes = new Set(made.pots.map(f => f.q.id)), seen = round.stops.map(s => s.q.id); assert.ok(homes.size > 40); assert.equal(seen.length, homes.size); assert.deepEqual(new Set(seen), homes)
  assert.equal(round.at(-1).on, false); assert.equal(round.at(round.end).on, false); assert.equal(round.at(0).left, homes.size); assert.equal(round.at(round.end - 1).left, 0)
  round.land.forEach((t, i) => { const n = round.at(t); assert.deepEqual([n.on, n.home, n.stay], [true, i, 0]) })
})
test('the sleigh never jumps, neither on the way nor where one stretch ends and the next begins', () => {
  const dt = .05, spot = (t: number) => { const n = round.at(t); return round.point(n.i, n.s) }
  for (let i = 0; i < 12; i++) { const from = i ? round.land[i - 1] : 0, to = round.land[i] + 40 + round.stops[i].wait; let was = spot(from); for (let t = from + dt; t < to; t += dt) { const p = spot(t), v = Math.hypot(p.x - was.x, p.y - was.y, p.z - was.z) / dt; assert.ok(v < (i ? 21 : 60), `${v.toFixed(1)} m/s at ${t.toFixed(1)} s`); was = p } }
})
test('the sleigh stands at its chimney and clears every roof, tree and tower on the way', () => {
  round.stops.forEach((s, i) => { const p = round.point(i + 1, 0); near(p.x, s.x, .05); near(p.y, s.y, .05); near(p.z, s.z, .05); assert.ok(Math.hypot(s.x - s.flue.x, s.z - s.flue.z) < 7) })
  for (let i = 1; i < round.legs.length; i++) { const { a, b, L } = round.legs[i], p = round.path(i), n = p.length / 3 - 1; for (let k = 0; k <= n; k++) { const s = k / n * L, own = a && s < 20 ? a.q : b && L - s < 32 ? b.q : undefined, y = made.tops.at(p[k * 3], p[k * 3 + 2], own); assert.ok(p[k * 3 + 1] > y - .3, `leg ${i}, ${s.toFixed(0)} of ${L.toFixed(0)} m: ${p[k * 3 + 1].toFixed(1)} under ${y.toFixed(1)}`) } }
})
test('recorded steps stay on the spot, so nobody is carried forward twice', () => {
  const read = (f: string) => readFileSync(new URL(`../public/data/${f}`, import.meta.url)), rigs = JSON.parse(read('rigs.json').toString()) as { clips: { name: string; set: string; frames: number; o: number; joints: number }[] }, bin = read('rigs.bin')
  for (const c of rigs.clips) { const z = Array.from({ length: c.frames }, (_, f) => bin.readInt16LE(c.o + (f * (3 + c.joints * 4) + 2) * 2) / 8000); assert.ok(Math.max(...z) - Math.min(...z) < .25, `${c.set} ${c.name}`) }
})
