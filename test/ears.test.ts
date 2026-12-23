// Loudness, bird calendar and bells are plain numbers, so they can be checked without a loudspeaker: node --test test/*.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync, readdirSync } from 'node:fs'
import { local, instant, type Local } from '../src/sim/util.ts'
import { astro } from '../src/sim/astro.ts'
import { adapt, BIRDS, bright, eager, gain, insects, level, REF, rung, strokes, swifts, talk, tame } from '../src/sim/ears.ts'

const at = (mo: number, d: number, h: number): [Local, number] => { const ms = instant(2026, mo - 1, d, h); return [local(ms), astro(ms).sunAlt] }, calm = { rain: 0, snow: 0, wind: .15, temp: 15 }
const sings = (clip: string, mo: number, d: number, h: number, w = calm) => { const [L, sun] = at(mo, d, h); return eager(BIRDS.find(b => b.clip === clip)!, L, sun, w) }
const near = (a: number, b: number, tol: number, what = '') => assert.ok(Math.abs(a - b) <= tol, `${what} ${a} is not within ${tol} of ${b}`)
const file = (f: string) => new URL('../' + f, import.meta.url), json = (f: string) => JSON.parse(readFileSync(file(f), 'utf8'))

test('sound fades with distance: a voice by 6 dB for every doubling, a shore by 3', () => {
  near(level(60, 2) - level(60, 4), 6.03, .05); near(level(60, 20, 3, true) - level(60, 40, 3, true), 3.13, .05); assert.equal(level(60, .2), 60)
  for (let d = 1; d < 5000; d *= 1.3) { assert.ok(level(90, d * 1.3) < level(90, d)); assert.ok(bright(d * 1.3) <= bright(d) && bright(d) >= 650) }
})
test('louder things play louder, and nothing plays without bounds', () => {
  assert.equal(gain(REF), 1); for (let l = 0; l < 140; l++) assert.ok(gain(l + 1) >= gain(l)); assert.ok(20 * Math.log10(gain(200)) < 12)
})
test('the ear lifts a quiet scene and holds back a loud one, but a quiet scene stays the quieter of the two', () => {
  assert.ok(adapt(-45) > 12 && adapt(-10) < 0); for (let l = -60; l < 0; l++) { assert.ok(l + 1 + adapt(l + 1) > l + adapt(l)); assert.ok(adapt(l) <= 19 && adapt(l) >= -9) }
})
test('a bell in a quiet night is loud without making anybody jump', () => {
  for (let lift = -9; lift <= 19; lift++) { let was = 0; for (let l = 20; l < 120; l++) { const g = tame(l, lift), out = 20 * Math.log10(g) + lift; assert.ok(g >= was && out <= 8.001, `${l} dB comes out at ${out}`); if (out < 0) near(g, gain(l), 1e-9); was = g } }
})
test('birds keep to their calendar', () => {
  assert.ok(sings('blackbird', 5, 10, 5) > 1); assert.ok(sings('blackbird', 12, 10, 8) < .02); assert.ok(sings('blackbird', 5, 10, 13) < sings('blackbird', 5, 10, 5) / 2)
  assert.ok(sings('cuckoo', 5, 15, 7) > .5); assert.equal(sings('cuckoo', 8, 15, 7), 0); assert.ok(sings('robin', 1, 15, 9) > .1); assert.equal(sings('chiffchaff', 1, 15, 9), 0)
  assert.ok(sings('owl', 10, 20, 23) > .5); assert.equal(sings('owl', 10, 20, 12), 0); assert.ok(sings('chaffinch', 5, 10, 8, { ...calm, rain: 1 }) < sings('chaffinch', 5, 10, 8) * .2)
  for (const b of BIRDS) { let most = 0; for (let mo = 1; mo <= 12; mo++) for (let h = 0; h < 24; h++) { const v = sings(b.clip, mo, 12, h); assert.ok(v >= 0 && v < 2.2); most = Math.max(most, v) } assert.ok(most > .2, `${b.name} never sings`) }
})
test('the dawn chorus of May is the fullest hour of the year', () => {
  const all = (mo: number, h: number) => BIRDS.reduce((s, b) => s + sings(b.clip, mo, 12, h), 0); let best = [0, 0, 0]; for (let mo = 1; mo <= 12; mo++) for (let h = 0; h < 24; h += .5) { const v = all(mo, h); if (v > best[0]) best = [v, mo, h] } assert.ok(best[1] >= 4 && best[1] <= 6 && best[2] >= 4 && best[2] <= 7.5, String(best)); assert.ok(best[0] > all(1, 12) * 3)
})
test('swifts and crickets are summer sounds', () => {
  const s = (mo: number, d: number, h: number, temp = 18) => { const [L, sun] = at(mo, d, h); return swifts(L, sun, { rain: 0, temp }) }, c = (mo: number, d: number, h: number, w = {}) => { const [L, sun] = at(mo, d, h); return insects(L, sun, { ...calm, temp: 20, ...w }) }
  assert.ok(s(6, 20, 19) > .8); assert.equal(s(9, 10, 12), 0); assert.equal(s(6, 20, 1), 0); assert.ok(c(8, 14, 23).night > .8); assert.equal(c(8, 14, 13).night, 0); assert.ok(c(8, 14, 13, { temp: 26 }).grass > .8); assert.ok(c(8, 14, 23, { temp: 4 }).night < .01); assert.ok(c(8, 14, 23, { rain: .5 }).night < .01); for (const v of Object.values(c(1, 14, 23))) assert.equal(v, 0)
})
test('the tower strikes the quarters and then the hours', () => {
  const n = (h: number) => { const s = strokes(h * 4); for (let i = 1; i < s.length; i++) assert.ok(s[i][0] - s[i - 1][0] > 1.2); return [s.filter(x => x[1] === 'quarter').length, s.filter(x => x[1] === 'hour').length] }
  assert.deepEqual(n(13.25), [1, 0]); assert.deepEqual(n(15.75), [3, 0]); assert.deepEqual(n(12), [4, 12]); assert.deepEqual(n(0), [4, 12]); assert.deepEqual(n(17), [4, 5])
})
test('bells ring at noon and in the evening, and on Christmas Eve', () => {
  const r = (mo: number, d: number, h: number) => rung(h * 4, at(mo, d, h)[0]); assert.ok(r(7, 16, 12) && r(7, 16, 19) && !r(7, 16, 18) && r(1, 14, 18) && !r(1, 14, 19) && !r(7, 16, 3)); assert.ok(r(12, 24, 17) && !r(12, 23, 17)); assert.ok(r(7, 19, 9.75) && !r(7, 16, 9.75))
})
test('ten people talk louder than one', () => { near(10 * Math.log10(10 * talk(false, false, 5)) - 10 * Math.log10(talk(false, false, 5)), 10, 1e-9); assert.ok(talk(false, false, 40) < talk(false, false, 4) / 50) })

test('every sound that is asked for is there, small enough, and its author is named', () => {
  const have = json('public/data/sound.json'), { sources, cuts } = json('tools/sounds.json'), code = readFileSync(file('src/sound.ts'), 'utf8'), data = readFileSync(file('DATA.md'), 'utf8'), asked = new Set([...code.matchAll(/this\.(?:hit|clip)\('(\w+)'/g), ...code.matchAll(/this\.keep\([^,]+, '(\w+)'/g), ...code.matchAll(/\brun\(o, '(\w+)'/g), ...code.matchAll(/\bchirp\('(\w+)'/g)].map(m => m[1])); for (const b of BIRDS) asked.add(b.clip); for (const n of ['crack', 'thunder', 'quarter', 'hour', 'brake', 'hiss', 'depart']) asked.add(n)
  for (const n of asked) assert.ok(have[n], `${n} is not in sound.json`); for (const n in have) assert.ok(asked.has(n), `${n} is never played`)
  let size = 0; for (const n in have) { const f = file(`public/data/sound/${n}.mp3`); assert.ok(existsSync(f), `${n}.mp3 is missing`); size += statSync(f).size; const k = have[n]; assert.ok(k.g >= 1 && k.g < 5); if (k.t) for (const [s, l] of k.t) assert.ok(s >= .1 && l > .05); else assert.ok(k.n > 3) } assert.ok(size < 6.6e6, `${size} bytes`); assert.equal(readdirSync(file('public/data/sound')).length, Object.keys(have).length)
  const used = new Set<string>(); for (const c of Object.values(cuts) as any[]) for (const s of c.k === 'loop' ? [c.at[0]] : c.at.map((a: any[]) => a[0])) used.add(s); used.delete('santa'); assert.deepEqual([...used].sort(), sources.map((s: any) => s.key).sort())
  for (const s of sources) { assert.ok(s.by && s.licence && s.page, `${s.key} has no author or licence`); assert.ok(data.includes(s.page), `${s.key} is not credited in DATA.md`) }
})
