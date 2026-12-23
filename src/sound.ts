// What the place sounds like. Field recordings, several of them from the Austrian Alps, are put where the sound comes from: birds
// into the trees around, bells into the tower, water where the streams run, hooves, wheels and shoes under whoever has them.
// How loud each is and who sings when is worked out in sim/ears.ts; tools/bake_sounds.py cuts the recordings.
import type { World } from './world'
import type { Life, Thing } from './life'
import type { Camera } from './camera'
import { groundY, url } from './data'
import { pts } from './props'
import { clamp, hash, mix, noise, smooth } from './sim/util.ts'
import { STAY } from './sim/santa.ts'
import { adapt, BIRDS, bright, eager, insects, level, rung, strokes, swifts, talk, tame, type Bird } from './sim/ears.ts'

/** A recording: a round of `n` seconds that repeats without a seam, or single sounds `t`, each with its start and length. */
interface Clip { n?: number; t?: [number, number][]; /** makes up for the headroom its peaks needed */ g: number; b?: AudioBuffer; busy?: boolean; again?: number; used?: number }
interface Spot { x: number; y: number; z: number }
interface Voice { src: AudioBufferSourceNode; cut: BiquadFilterNode; amp: GainNode; pan: PannerNode | StereoPannerNode; wet: GainNode }
interface Loop extends Voice { seen: number }
interface Shot extends Voice { at?: Spot; near: number; at1: number; g: number; top: number }
interface Singer { b: Bird; at: Spot; left: number; next: number; last: number }
interface Water extends Spot { d: number; steep: number; big: boolean }
const PAD = .12, TAU = Math.PI * 2, on = (x: number, z: number, up: number): Spot => ({ x, y: Math.max(0, groundY(x, z)) + up, z })
const tag = (s: string) => { let h = 7; for (let i = 0; i < s.length; i++) h = Math.imul(h, 31) + s.charCodeAt(i) | 0; return hash(h) }

export class Sound {
  /** What the visitor wants; `live` tells whether it is so. */ on = false
  /** Loudness of the scene before the ear gets used to it (LUFS), and by how many dB that shifts it. */ lufs = -45; lift = 8
  clips: Record<string, Clip> | null = null; loops = new Map<string, Loop>(); shots = new Set<Shot>(); singers: Singer[] = []; onState = () => {}
  private c: AudioContext | null = null; private bus!: GainNode; private room!: GainNode; private ear!: GainNode; private meter!: AnalyserNode; private wave = new Float32Array(new ArrayBuffer(4 * 2048)); private power = 10 ** -4.5; private open = 0; private top = 19500; private fine: boolean; private loading = 0; private set = new WeakMap<AudioParam, number>()
  private spot: Spot = { x: 0, y: 0, z: 0 }; private reach = 0; private lookT = 0; private tick = 0; private hurry = 3; private due: Record<string, number> = {}; private shore: Water = { d: 999, x: 0, y: 0, z: 0, steep: 0, big: true }; private brook: Water | null = null; private wood = 0; private grass = 0; private streams: { p: number[][]; big: boolean }[] = []
  private quarter = NaN; private ms = NaN; private was: Spot = { x: 0, y: 0, z: 0 }; private step = 0; private gait = new Map<string, number>(); private pace = new Map<string, { v: number; braked: boolean }>(); private sailing: boolean | null = null; private team = { beat: 0, stay: -1, shake: 0 }
  private tower = on(21, -56, 34); private maria = on(-36, -134, 22); private basin = on(-7, -24, 1)
  constructor(public world: World, public life: Life, public cam: Camera) {
    world.onThunder = d => this.thunder(d); this.fine = cam.E.q.name !== 'low'
    for (const s of life.j.streams) if (!s[3]) { const p = pts(s[1]); if (p.some(q => Math.hypot(q[0], q[1]) < 3500)) this.streams.push({ p, big: !!s[0] }) }
    document.addEventListener('visibilitychange', () => { const c = this.c; if (!c || !this.on) return; if (document.hidden) { this.fade(0, .1); setTimeout(() => { if (document.hidden) void c.suspend() }, 400) } else void c.resume().then(() => { this.hurry = 2; this.fade(1, .4) }) })
  }
  /** Whether it can be heard. Browsers hold sound back until the visitor clicks, taps or presses a key. */
  get live() { return this.on && this.c?.state === 'running' }
  toggle(on = !this.live) {
    this.on = on; if (on) { this.start(); void this.c!.resume().then(() => { this.fade(1, .5); this.onState() }) } else if (this.c) { const c = this.c; this.fade(0, .12); setTimeout(() => { if (!this.on) void c.suspend() }, 700) } return on
  }
  private fade(to: number, t: number) { this.open = to; this.ear.gain.setTargetAtTime(to * 10 ** (this.lift / 20), this.c!.currentTime, t) }

  private start() {
    if (this.c) return; const c = this.c = new AudioContext({ latencyHint: 'balanced', ...this.fine ? {} : { sampleRate: 32000 } }); c.onstatechange = () => this.onState(); this.top = Math.min(19500, c.sampleRate / 2 - 50); const node = (v: number) => { const g = c.createGain(); g.gain.value = v; return g }, tone = (type: BiquadFilterType, f: number, q: number, g = 0) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = g; return b }
    // everything goes to the ear, which gets used to loud and quiet, and on through a limiter that keeps thunder from clipping
    this.bus = node(1); this.ear = node(0); const lim = c.createDynamicsCompressor(), trim = node(.72); lim.threshold.value = -9; lim.knee.value = 8; lim.ratio.value = 14; lim.attack.value = .002; lim.release.value = .22; this.bus.connect(this.ear); this.ear.connect(lim); lim.connect(trim); trim.connect(c.destination)
    // the meter hears the way an ear does (ITU-R BS.1770)
    const shelf = tone('highshelf', 1500, .7, 4), high = tone('highpass', 38, -6); this.meter = c.createAnalyser(); this.meter.fftSize = 2048; this.bus.connect(shelf); shelf.connect(high); high.connect(this.meter)
    // the echo of the valley: house walls at once, a tail that loses its brightness, and the rock faces answering
    const T = this.fine ? 3.4 : 1.8, n = Math.floor(c.sampleRate * T), ir = c.createBuffer(2, n, c.sampleRate); for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k); let y = 0; for (let i = 0; i < n; i++) { const t = i / c.sampleRate, e = t < .011 ? 0 : .5 * Math.exp(-t * 14) + .3 * Math.exp(-t * 1.9) + .24 * Math.exp(-(((t - .62 - k * .02) / .05) ** 2)) + .13 * Math.exp(-(((t - 1.3 + k * .03) / .11) ** 2)), a = mix(.75, .13, smooth(0, 1.5, t)); y += a * ((Math.random() * 2 - 1) - y); d[i] = y * e / Math.sqrt(a / (2 - a)) * Math.min(1, (T - t) * 4) } }
    const conv = c.createConvolver(); conv.buffer = ir; this.room = node(1); this.room.connect(conv); conv.connect(this.bus)
    void fetch(url('sound.json')).then(r => r.json()).then(j => { this.clips = j }).catch(e => console.warn('No sounds:', e))
  }
  /** A recording that is ready to play. One that is not is sent for, so it is there the next time. */
  private clip(name: string): Clip | null {
    const k = this.clips?.[name], c = this.c!; if (!k) return null; k.used = c.currentTime; if (k.b) return k; if (k.busy || this.loading > 3 || c.currentTime < (k.again ?? 0)) return null; k.busy = true; this.loading++
    fetch(url(`sound/${name}.mp3`)).then(r => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer() }).then(a => c.decodeAudioData(a)).then(b => { k.b = b }).catch(() => { k.again = c.currentTime + 15 }).finally(() => { k.busy = false; this.loading-- }); return null
  }
  /** Drops recordings nobody has asked for in two minutes; the browser still has the files. */
  private tidy(t: number) { for (const n in this.clips) { const k = this.clips[n]; if (k.b && t - (k.used ?? 0) > 120) k.b = undefined } }

  // ---- where things are
  /** Distance to the visitor, who hears from where the camera is and, in a wide view, also a good way into the picture. */
  private far(p: Spot) { const c = this.cam.p, e = this.spot; return Math.min(Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z), Math.hypot(p.x - e.x, p.y - e.y, p.z - e.z)) }
  /** Direction from the camera: right, up, back. What is right beside the ear sits in front instead of jumping from side to side. */
  private way(p: Spot, near = 5): [number, number, number] { const c = this.cam.p, dx = p.x - c.x, dy = p.y - c.y, dz = p.z - c.z, d = Math.hypot(dx, dy, dz) || 1, a = c.yaw * Math.PI / 180, k = smooth(0, near, d); return [(dx * Math.cos(a) + dz * Math.sin(a)) / d * k, dy / d * k, -(dx * Math.sin(a) - dz * Math.cos(a)) / d * k - (1 - k)] }

  // ---- two ways to play: something that goes on, and a single sound
  /** Moves a setting smoothly, and leaves it alone while it hardly changes. */
  private ease(p: AudioParam, v: number, tc: number, eps = Math.abs(v) * .02) { const was = this.set.get(p); if (was !== undefined && Math.abs(v - was) <= eps) return; this.set.set(p, v); p.setTargetAtTime(v, this.c!.currentTime, tc) }
  private voice(k: Clip, at: Spot | undefined, near: number | undefined, pan: number, cut: number, wet: number, rate: number): Voice {
    const c = this.c!, src = c.createBufferSource(), f = c.createBiquadFilter(), amp = c.createGain(), w = c.createGain(); src.buffer = k.b!; src.playbackRate.value = rate; f.type = 'lowpass'; f.Q.value = -3; f.frequency.value = Math.min(cut, this.top); amp.gain.value = 0; w.gain.value = wet; let p: PannerNode | StereoPannerNode
    if (at) { const [x, y, z] = this.way(at, near), q = p = c.createPanner(); q.panningModel = this.fine ? 'HRTF' : 'equalpower'; q.rolloffFactor = 0; q.positionX.value = x; q.positionY.value = y; q.positionZ.value = z } else { p = c.createStereoPanner(); p.pan.value = clamp(pan, -1, 1) }
    src.connect(f); f.connect(amp); amp.connect(p); p.connect(this.bus); amp.connect(w); w.connect(this.room); return { src, cut: f, amp, pan: p, wet: w }
  }
  private turn(v: Voice, at: Spot | undefined, near: number | undefined, pan: number) { if (v.pan instanceof StereoPannerNode) this.ease(v.pan.pan, clamp(pan, -1, 1), .3, .02); else if (at) { const [x, y, z] = this.way(at, near); this.ease(v.pan.positionX, x, .05, .012); this.ease(v.pan.positionY, y, .05, .012); this.ease(v.pan.positionZ, z, .05, .012) } }
  private end(v: Voice) { v.src.onended = null; try { v.src.stop() } catch { /* never started */ } v.src.disconnect(); v.pan.disconnect(); v.wet.disconnect() }
  /** Keeps a recording going, all around or from one place. Whatever is not asked for again dies away. `spl` is the level at the ear in dB, `away` the speed in m/s at which it recedes. */
  private keep(id: string, clip: string, spl: number, o: { at?: Spot; near?: number; pan?: number; cut?: number; rate?: number; wet?: number; away?: number } = {}) {
    id += '/' + clip; const t = this.c!.currentTime, rate = (o.rate ?? 1) * 343 / (343 + clamp(o.away ?? 0, -40, 40)); let l = this.loops.get(id); if (!l && spl < 17) return; const k = this.clip(clip); if (!k?.b) return
    if (!l) { l = { ...this.voice(k, o.at, o.near, o.pan ?? 0, o.cut ?? this.top, o.wet ?? 0, rate), seen: t }; l.src.loop = true; l.src.loopStart = PAD; l.src.loopEnd = PAD + k.n!; l.src.start(t, PAD + Math.random() * k.n!); this.loops.set(id, l) }
    l.seen = t; this.ease(l.amp.gain, spl < 14 ? 0 : tame(spl, this.lift) * k.g, this.hurry ? .25 : .12); this.ease(l.cut.frequency, Math.min(this.top, o.cut ?? this.top), .15); this.ease(l.wet.gain, o.wet ?? 0, .3); this.ease(l.src.playbackRate, rate, .12, .003); this.turn(l, o.at, o.near, o.pan ?? 0)
  }
  /** Plays one of the single sounds of a recording. `at1` is its level one metre away; without a place it is right here. Returns how long it takes, 0 if it cannot be heard or is not here yet. */
  private hit(clip: string, at1: number, o: { at?: Spot; near?: number; pan?: number; i?: number; rate?: number; wait?: number; wet?: number; cut?: number; d?: number } = {}) {
    const k = this.clip(clip); if (!k?.b || !k.t) return 0; const d = o.d ?? (o.at ? this.far(o.at) : 1), spl = level(at1, d); if (spl < 16) return 0
    const [s, len] = k.t[(o.i ?? Math.floor(Math.random() * k.t.length)) % k.t.length], rate = o.rate ?? 1, top = Math.min(this.top, o.cut ?? this.top), v: Shot = { ...this.voice(k, o.at, o.near, o.pan ?? 0, Math.min(top, bright(d)), o.wet ?? smooth(12, 260, d) * .5, rate), at: o.d === undefined ? o.at : undefined, near: o.near ?? 5, at1, g: k.g, top }
    v.amp.gain.value = tame(spl, this.lift) * k.g; v.src.start(this.c!.currentTime + .015 + (o.wait ?? 0), Math.max(0, s - .03), len + .07); this.shots.add(v); v.src.onended = () => { this.shots.delete(v); this.end(v) }; return len / rate
  }
  /** Lets go of loops that have ended and keeps longer single sounds in their place while the visitor moves. */
  private follow(t: number, cut: boolean) {
    for (const [id, l] of this.loops) if (t - l.seen > .25) { this.ease(l.amp.gain, 0, .25); if (t - l.seen > 2) { this.end(l); this.loops.delete(id) } }
    for (const s of this.shots) if (cut) { this.shots.delete(s); this.ease(s.amp.gain, 0, .08); setTimeout(() => this.end(s), 600) } else if (s.at) { const d = this.far(s.at); this.ease(s.amp.gain, tame(level(s.at1, d), this.lift) * s.g, .1); this.ease(s.cut.frequency, Math.min(s.top, bright(d)), .1); this.turn(s, s.at, s.near, 0) }
  }
  /** Something that happens now and then, `mean` seconds apart. */
  private every(id: string, mean: number, f: () => void) { const t = this.c!.currentTime, n = this.due[id]; if (n === undefined) this.due[id] = t + mean * Math.random(); else if (t > n) { this.due[id] = t + mean * (.35 + Math.random() * 1.3); f() } }

  /** What is around, looked up a few times a second. */
  private look() {
    const p = this.cam.p, cam = this.cam, f = cam.dir, T = cam.E.terrain; let D = 0; if (cam.mode === 'follow') D = Math.hypot(cam.at.x - p.x, cam.at.y - p.y, cam.at.z - p.z) * 1.4; else if (cam.mode !== 'walk') D = cam.ray(f.clone().set(p.x, p.y, p.z), f.clone(), 420)
    this.reach = mix(Math.min(D * .5, 130) * clamp(48 / p.fov, .7, 1.5), this.reach, this.hurry ? 0 : .5); const e = this.spot = { x: p.x + f.x * this.reach, y: p.y + f.y * this.reach, z: p.z + f.z * this.reach }, ears = this.reach > 25 ? [p, e] : [p]
    // the nearest bank of the lake
    const s = this.shore; s.d = 999; for (const q of ears) { const wet = groundY(q.x, q.z) < 0; let m = 999, a = 0; for (let r = 3; r < 260 && m === 999; r *= 1.45) for (let k = 0; k < 12; k++) { const b = k * TAU / 12 + r; if (groundY(q.x + Math.cos(b) * r, q.z + Math.sin(b) * r) < 0 !== wet) { m = r * .85; a = b; break } } const d = Math.hypot(m, Math.max(0, q.y)); if (d < s.d) { s.d = d; s.x = q.x + Math.cos(a) * m; s.z = q.z + Math.sin(a) * m } }
    // the running water that is heard most, and how steeply it falls there
    let b: Water | null = null, best = 1e9; for (const S of this.streams) for (let i = 1; i < S.p.length; i++) { const A = S.p[i - 1], B = S.p[i], dx = B[0] - A[0], dz = B[1] - A[1], l = Math.hypot(dx, dz) || 1; for (const q of ears) { const t = clamp(((q.x - A[0]) * dx + (q.z - A[1]) * dz) / l / l), x = A[0] + dx * t, z = A[1] + dz * t, h = Math.hypot(q.x - x, q.z - z); if (h > 700 || h / 4 > best) continue; const y = Math.max(0, groundY(x, z)), d = Math.hypot(h, q.y - y), u = 14 / l, steep = Math.abs(groundY(x + dx * u, z + dz * u) - groundY(x - dx * u, z - dz * u)) / 28, loud = d / (steep > .3 ? 4 : 1); if (loud < best) { best = loud; b = { d, x, y, z, steep, big: S.big } } } } this.brook = b
    let n = 0, g = 0; for (let k = 0; k < 14; k++) { const a = k * 2.4, r = 7 + k * 3.2, x = e.x + Math.cos(a) * r, z = e.z + Math.sin(a) * r; if (T.canopyAt(x, z) > 4) n++; if (groundY(x, z) > .5 && T.paved(x, z) < .2 && !cam.town.at(x, z)) g++ } this.wood = n / 14; this.grass = g / 14
  }

  // ---- weather, water, people, crickets
  private beds(t: number) {
    const W = this.world, w = W.w, L = W.L, p = this.cam.p, e = this.spot, up = Math.max(0, Math.min(p.y - Math.max(0, groundY(p.x, p.z)), e.y - Math.max(0, groundY(e.x, e.z)))), gust = noise(t / 6.1, 3) * .7 + noise(t / 2.3, 5) * .3, air = clamp(w.wind + smooth(30, 700, up) * .3), sway = (gust - .5) * (7 + 11 * air), big = smooth(.42, .8, air)
    this.keep('air', 'air', 34 - 3 * smooth(0, .1, W.snowed)); if (w.thunder > .1) { this.clip('thunder'); this.clip('crack') }
    const wind = 30 + 31 * air ** .8 + 4 * this.wood + sway; this.keep('wind', 'wind', wind - 9 * big, { pan: Math.sin(t * .11) * .25, rate: .94 + .1 * gust }); if (big > .02) this.keep('gale', 'gale', wind + 1 - 10 * (1 - big), { pan: -Math.sin(t * .09) * .25, rate: .93 + .12 * gust })
    if (W.s.leaf > .1) this.keep('leaves', 'leaves', 27 + 28 * w.wind ** .75 + 8 * this.wood + sway * 1.2 - 8 * (1 - W.s.leaf) - up * .12, { pan: Math.sin(t * .07 + 2) * .3 })
    if (w.rain > .02) { this.keep('drizzle', 'drizzle', 42 + 13 * smooth(0, .45, w.rain) - up * .015); if (w.rain > .16) this.keep('rain', 'rain', 45 + 20 * smooth(.12, 1, w.rain) - up * .015) }
    // the lake laps at its bank; far out there is only a soft wash
    const s = this.shore, wave = 14 * w.wind; this.keep('lap', 'lap', Math.max(level(54 + wave, s.d, 3, true) - s.d * .03, groundY(p.x, p.z) < -1 ? 39 + wave - p.y * .12 : 0), { pan: this.way(s, 24)[0] * .8, cut: bright(s.d * 1.6) })
    const b = this.brook; if (b) { const flow = 4 * Math.max(smooth(80, 120, L.doy) * smooth(185, 150, L.doy), W.soaked * .8) - 6 * smooth(1, -6, w.temp), fall = smooth(.25, .55, b.steep); this.keep('brook', 'brook', level((b.big ? 65 : 60) + flow, b.d, 2.5, true) - b.d * .07 - 5 * fall, { at: b, near: 9, cut: bright(b.d), wet: .1, rate: b.big ? 1 : 1.13 }); if (fall > .05) this.keep('fall', 'fall', level((b.big ? 72 : 65) + flow, b.d, 7, true) - b.d * .045 - 14 * (1 - fall), { at: b, near: 16, cut: bright(b.d * .8), wet: .15 }) }
    if (w.temp > -1) { const d = this.far(this.basin); this.keep('fountain', 'fountain', level(71, d), { at: this.basin, near: 6, cut: bright(d), wet: .1 }) }
    // people: what their talk adds up to at the ear, and from which side most of it comes
    if (W.rate || W.live) { let sum = 0, sit = 0, x = 0, far = 0; for (const o of this.life.things) if (o.kind === 'person') { const d = this.far(o), q = talk(!!o.person?.child, o.speed > .3, d); sum += q; if (o.speed < .1) sit += q; x += this.way(o, 14)[0] * q; far += d * q } if (sum > 0) { const spl = 10 * Math.log10(sum) - 5 * w.rain - 4 * w.snow, k = sit / sum, d = far / sum, pan = clamp(x / sum, -1, 1) * .8; this.keep('talk', 'square', spl - 1 - 4 * k, { pan, cut: bright(d), wet: .08 }); this.keep('talk', 'cafe', spl - 1 - 5 * (1 - k), { pan, cut: bright(d), wet: .06 }) } }
    // crickets, two or three of them so that they never fall into step
    const c = insects(L, W.a.sunAlt, w), off = up * .16 + 20 * (1 - this.grass), chirp = (id: string, k: number, spl: number, n: number) => { if (k > .03) for (let i = 0; i < n; i++) this.keep(id + i, id, spl + 13 * k - off - 3 * i, { pan: [.6, -.7, .05][i], rate: [1, .93, 1.06][i] }) }; chirp('meadow', c.grass, 35, 2); chirp('cricket', c.field, 34, 2); chirp('night', c.night, 38, 3)
  }

  // ---- everything on wheels, rails and water
  private traffic(jump: boolean) {
    const W = this.world, T = this.life.things, c = this.cam.p, wet = W.w.rain > .1 || W.soaked > .5 ? 3 : 0, was = (o: Thing) => jump ? undefined : this.pace.get(o.id)
    const run = (o: Thing, clip: string, at1: number, near: number, rate = 1) => { const d = this.far(o), spl = level(at1, d, near * .5); if (spl > 16) this.keep(o.id, clip, spl, { at: o, near, cut: bright(d), rate, wet: smooth(20, 500, d) * .35, away: o.speed * (Math.sin(o.yaw) * (o.x - c.x) + Math.cos(o.yaw) * (o.z - c.z)) / Math.max(1, Math.hypot(o.x - c.x, o.y - c.y, o.z - c.z)) }) }
    for (const o of T.filter(o => o.kind === 'car').sort((a, b) => this.far(a) - this.far(b)).slice(0, this.fine ? 4 : 2)) run(o, 'car', 85 + wet, 5, .9 + tag(o.id) * .24)
    for (const o of T) {
      const v = o.speed; if (o.kind === 'bus') { const q = was(o); run(o, 'bus', 80 + 7 * smooth(0, 8, v), 7, .95 + .35 * smooth(0, 13, v)); if (v > 2) run(o, 'car', 86 + 22 * Math.log10(v / 12) + wet, 7, .8); if (this.far(o) < 200) this.clip('rev'); if (q && q.v < .1 && v >= .1) this.hit('rev', 91, { at: o, near: 7 }); this.pace.set(o.id, { v, braked: false }) }
      else if (o.kind === 'train') { const q = was(o), at = { x: o.x, y: o.y + 1, z: o.z }; let braked = q?.braked ?? false; if (v > .3) run(o, 'train', 108 + 24 * Math.log10(Math.max(v, 2) / 21), 24, .72 + .33 * smooth(0, 21, v)); if (this.far(o) < 900) for (const n of ['brake', 'hiss', 'depart']) this.clip(n); if (q) { if (v < q.v && v < 8 && v > 2 && !braked) { braked = true; this.hit('brake', 98, { at, near: 12 }) } if (q.v > 0 && v === 0) this.hit('hiss', 91, { at, near: 12, wait: .4 }); if (q.v === 0 && v > 0) { braked = false; this.hit('depart', 98, { at, near: 12 }) } } this.pace.set(o.id, { v, braked }) }
      else if (o.kind === 'ship' && !/night/.test(o.sub)) run(o, 'boat', (v > .2 ? 91 : 78) + 3 * smooth(1, 5, v), 12, .8 + .22 * smooth(0, 5, v)); else if (o.kind === 'cabin' && v > .2) run(o, 'train', 80, 8, .6)
    }
    if (this.pace.size > 80) this.pace.clear(); const f = this.life.ferryNow, at = { x: f.x, y: 3, z: f.z }, d = this.far(at); if (d < 2500) this.clip('horn'); if (this.sailing === false && f.moving && !jump) this.hit('horn', 111, { at, near: 10, wait: d / 343, wet: .5 }); this.sailing = f.moving
  }

  // ---- feet
  /** One footstep on whatever is underfoot there. */
  private tread(at: Spot, at1: number, pan?: number) {
    const T = this.cam.E.terrain, g = groundY(at.x, at.z), plank = at.y > g + .25 && g < .6, o = pan === undefined ? { at, near: 1.5 } : { pan, d: 1.6, wet: .04 }, rate = .93 + Math.random() * .14
    if (this.world.snowed > .02) this.hit('snow', at1 + 2, { ...o, rate }); else if (plank) this.hit('stone', at1, { ...o, rate: rate * .74, cut: 1500 }); else if (T.paved(at.x, at.z) > .3) this.hit('stone', at1, { ...o, rate }); else this.hit('gravel', at1 - 3, { ...o, rate, cut: T.canopyAt(at.x, at.z) > 3 ? 3200 : 6500 })
  }
  private feet() {
    const near = this.life.things.filter(o => o.gait !== undefined && this.far(o) < 17).sort((a, b) => this.far(a) - this.far(b)).slice(0, 7), G = new Map<string, number>(); for (const o of near) { const n = o.gait!, was = this.gait.get(o.id); G.set(o.id, n); if (was !== undefined && n - was === 1) this.tread({ x: o.x, y: o.y, z: o.z }, o.person?.child ? 58 : 63) } this.gait = G
    const c = this.cam; if (c.mode === 'walk') { const s = Math.floor(c.bobT * 4.3 / Math.PI); if (s !== this.step) { this.step = s; this.tread({ x: c.p.x, y: this.life.floor(c.p.x, c.p.z), z: c.p.z }, 61, s & 1 ? .12 : -.12) } }
  }

  // ---- animals
  private animals(sec: number, slow: boolean) {
    const W = this.world, w = W.w, L = W.L, sun = W.a.sunAlt, near = (what: string, d: number) => this.life.things.filter(o => o.kind === 'animal' && o.title === what && this.far(o) < d), one = <X>(a: X[]) => a[Math.floor(Math.random() * a.length)]
    const cows = near('Fleckvieh cow', 170); if (cows.length && slow) { this.every('bell', 8 / cows.length, () => { const o = one(cows); if (o.sub !== 'resting' || Math.random() < .3) this.hit('cowbell', 88 + 4 * Math.random(), { at: { x: o.x, y: o.y + 1, z: o.z }, near: 3, rate: .74 + tag(o.id) * .5 }) }); this.every('moo', 40, () => { const o = one(cows); this.hit('moo', 97, { at: { x: o.x, y: o.y + 1.3, z: o.z }, near: 3, rate: .82 + Math.random() * .2 }) }) }
    if (W.snowed < .02 && L.doy > 117 && L.doy < 301 && W.E.night < .8) { let h: Spot | null = null, best = 1300; for (const H of this.life.herds) if (H.kind === 'cow' && H.at[0]) { const a = H.at[0], d = this.far(a); if (d < best) { best = d; h = a } } if (h && best > 90) this.keep('herd', 'herd', level(87, best, 20) - 10 * smooth(170, 90, best), { at: h, near: 40, cut: bright(best), wet: .3 }) }
    const sparrows = near('House sparrow', 55); if (sparrows.length) this.every('sparrow', 1.5, () => this.hit('sparrow', 77 + Math.random() * 6, { at: one(sparrows), near: 3 })); const ducks = near('Mallard', 90); if (ducks.length && sun > -6) this.every('duck', 17, () => this.hit('mallard', 84 + Math.random() * 5, { at: one(ducks), near: 4 }))
    if (W.E.night < .55 && w.rain < .4 && w.snow < .3) this.every('chough', 6, () => { const at = this.life.wing(one(this.life.birds.filter(b => b.dark)), sec); if (this.far(at) < 330) this.hit('chough', 95, { at, near: 6 }) })
    const s = swifts(L, sun, w); if (s > .1) this.every('swift', 9 / s, () => { const a = Math.random() * TAU, r = 15 + Math.random() * 70, at = on(clamp(this.spot.x + Math.cos(a) * r, -140, 60), clamp(this.spot.z + Math.sin(a) * r, -170, 130), 24 + Math.random() * 26); if (this.far(at) < 220) this.hit('swift', 97, { at, near: 6, rate: .94 + Math.random() * .12 }) })
  }
  /** A place to sing from, looked for around the listener or, out on the lake, along the nearest bank: a tree for most, a ridge, a stream, the air along the cliffs. */
  private perch(b: Bird): Spot | null {
    const e = groundY(this.spot.x, this.spot.z) < 0 ? this.shore : this.spot, T = this.cam.E.terrain; if (b.perch === 'stream') { const s = this.brook; return s && s.d < 70 ? { x: s.x, y: s.y + .5, z: s.z } : null }
    for (let i = 0; i < 30; i++) {
      const a = Math.random() * TAU, r = mix(b.far[0], b.far[1], Math.random() ** 1.4), x = e.x + Math.cos(a) * r, z = e.z + Math.sin(a) * r, g = groundY(x, z), h = T.canopyAt(x, z); if (g < .3) continue
      if (b.perch === 'cliff') return { x, y: g + 35 + Math.random() * 70, z }; if (b.perch === 'roof') { const q = this.cam.town.at(x, z); if (q) return { x, y: q.ridge + .3, z }; continue }
      if (h > (b.perch === 'wood' ? 9 : 3.4) && (b.perch !== 'wood' || T.canopyAt(x + 11, z) + T.canopyAt(x - 11, z + 6) > 9)) return { x, y: g + h * (.5 + Math.random() * .45), z }
    } return null
  }
  /** Birds take up a perch, sing a number of songs with pauses in between, and leave the place to another. */
  private birds(t: number) {
    const W = this.world, S = this.singers, will = BIRDS.map(b => eager(b, W.L, W.a.sunAlt, W.w)), all = will.reduce((s, x) => s + x, 0), want = Math.min(all * .95, this.fine ? 8 : 5)
    this.every('perch', this.hurry ? .15 : .7, () => { if (S.length >= want) return; let q = Math.random() * all, i = 0; while (i < will.length - 1 && (q -= will[i]) > 0) i++; const b = BIRDS[i]; if (S.filter(s => s.b === b).length > 1) return; const at = this.perch(b); if (at) S.push({ b, at, left: Math.round(mix(...b.n, Math.random())), next: t + Math.random() * 2, last: -1 }) })
    for (let i = S.length; i--;) {
      const s = S[i], d = this.far(s.at); if (s.left <= 0 && t > s.next || d > s.b.far[1] * 1.7 + 30 || eager(s.b, W.L, W.a.sunAlt, W.w) < .02) { S.splice(i, 1); continue } if (t < s.next || s.left <= 0) continue
      const n = this.clips?.[s.b.clip]?.t?.length || 1; let k = Math.floor(Math.random() * n); if (k === s.last) k = (k + 1) % n; const len = this.hit(s.b.clip, s.b.spl + Math.random() * 3 - 1.5, { at: s.at, near: 4, i: k }); if (!len) { s.next = t + .5; if (level(s.b.spl, d) < 16) s.left = 0; continue } s.last = k; s.left--; s.next = t + len + mix(...s.b.gap, Math.random())
    }
  }

  // ---- bells and thunder
  private toll(k: number) {
    const L = this.world.L, d = this.far(this.tower), e = this.far(this.maria), at = { at: this.tower, near: 14, wet: .25 + .25 * smooth(40, 400, d) }, S = strokes(k); for (const [s, b] of S) this.hit(b, b === 'hour' ? 109 : 105, { ...at, wait: s + d / 343 })
    if (rung(k, L)) { const after = S[S.length - 1][0] + 5; this.hit('ring', 107, { ...at, wait: after + d / 343 }); this.hit('ring', 108, { at: this.maria, near: 14, rate: .79, wait: after + 9 + e / 343, wet: .45 }) }
  }
  private thunder(km: number) { if (!this.live) return; const a = Math.random() * TAU, p = this.cam.p, at = { x: p.x + Math.cos(a) * km * 1000, y: 900, z: p.z + Math.sin(a) * km * 1000 }, near = km < 2.2; this.hit(near ? 'crack' : 'thunder', 104 - 20 * Math.log10(Math.max(km, .5)), { at, d: 1, near: 400, wait: km / .343, wet: .3, rate: near ? .92 + Math.random() * .16 : .8 + Math.random() * .2, cut: 9000 / (1 + km * km * .35) }) }

  // ---- Christmas Eve
  /** The sleigh: bells in step with the gallop, a shake now and then while the team waits, and he laughs on the chimney and when he sets off. */
  private sleigh(t: number, slow: boolean) {
    const S = this.world.santa, n = S?.now, o = S?.thing, T = this.team; if (!S || !n || !o || !slow) { T.stay = -1; return } const at = { x: S.centre.x, y: S.centre.y, z: S.centre.z }
    if (this.far(at) < 900) {
      this.clip('santa'); this.clip('snow'); const beat = Math.floor(n.i * 1e4 + n.s / S.round.legs[n.i].V * 2.05 * 2); if (n.stay < 0 && beat !== T.beat) this.hit('sleigh', 76 + 6 * smooth(0, 9, n.v) - (beat & 1 ? 9 : 0) + Math.random() * 2, { at, near: 9, rate: .96 + Math.random() * .08 }); T.beat = beat; if (n.stay >= 0 && t > T.shake) { this.hit('sleigh', 72, { at, near: 9 }); T.shake = t + 1.2 + Math.random() * 3.5 }
      const wait = n.stay >= 0 ? S.round.stops[n.home].wait : 0, by = (x: number) => T.stay >= 0 && T.stay < x && n.stay >= x && n.stay < x + 1.5, he = { x: o.x, y: o.y + 1.6, z: o.z }; if (by(STAY.on + .35)) this.hit('santa', 95, { at: he, near: 5, i: 0, wet: .2 }); if (by(STAY.go + wait - 3.6)) this.hit('santa', 97, { at: he, near: 5, i: 1, wet: .25 }); if (by(.05)) this.hit('snow', 88, { at, near: 9, rate: .62 })
    } T.stay = n.stay
  }

  /** Follows the scene, about 28 times a second. */
  update(dt: number) {
    if (!this.live || !this.clips || (this.tick += dt) < .035) return; const c = this.c!, t = c.currentTime, W = this.world, p = this.cam.p, h = this.tick, slow = W.live || W.rate > 0 && W.rate <= 10, jump = !(Math.abs(W.ms - this.ms) < 8000), leap = Math.hypot(p.x - this.was.x, p.y - this.was.y, p.z - this.was.z) > 60 + 400 * h
    this.tick = 0; this.ms = W.ms; this.was = { x: p.x, y: p.y, z: p.z }; this.hurry = jump && slow || leap ? 2.5 : Math.max(0, this.hurry - h); if ((this.lookT -= h) < 0 || leap) { this.lookT = .35; this.look(); this.tidy(t) } if (leap) this.singers.length = 0
    this.beds(t); if (slow) { this.traffic(jump); this.feet() } else { this.sailing = null; this.gait.clear() } if (W.rate || W.live) { this.animals(W.ms / 1000, slow); this.birds(t) } this.sleigh(t, slow)
    const k = Math.floor(W.L.h * 4 + 1e-6), soon = W.L.h * 4 % 1 > .85; if (soon) { this.clip('quarter'); this.clip('hour'); if (rung((k + 1) % 96, W.L)) this.clip('ring') } if (k !== this.quarter) { if (!Number.isNaN(this.quarter) && slow && !jump && (k - this.quarter === 1 || k === 0)) this.toll(k); this.quarter = k }
    this.follow(t, jump && slow)
    // the ear gets used to it: within seconds in a new place, slowly in the same one
    this.meter.getFloatTimeDomainData(this.wave); let s = 0; for (const x of this.wave) s += x * x; s = s / this.wave.length * 3; this.power += (s - this.power) * (1 - Math.exp(-h / (this.hurry ? .5 : s > this.power ? 5 : 11))); this.lufs = -.7 + 10 * Math.log10(this.power + 1e-9); this.lift += clamp(adapt(this.lufs) - this.lift, (this.hurry ? -20 : -4) * h, (this.hurry ? 12 : 1.5) * h); if (this.open) this.ease(this.ear.gain, 10 ** (this.lift / 20), .15)
  }
}
