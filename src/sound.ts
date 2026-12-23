// What the place sounds like. Everything is synthesised: no recordings are loaded.
import type { World } from './world'
import type { Life } from './life'
import type { Camera } from './camera'
import { groundY } from './data'
import { clamp, smooth, local } from './sim/util.ts'
import { STAY } from './sim/santa.ts'

type Loop = { gain: GainNode; pan: StereoPannerNode; filter: BiquadFilterNode }
const BELLS = [21, -56], FOUNTAIN = [-7, -24]

export class Sound {
  on = false; private c!: AudioContext; private out!: GainNode; private room!: ConvolverNode; private noise: AudioBuffer[] = []; private loops: Record<string, Loop> = {}
  private quarter = NaN; private next = { bird: 0, voice: 0, cow: 0, lap: 0, cricket: 0 }; private step = 0; private shore = 999; private shoreT = 0; private team = { beat: 0, stay: -1, shake: 0 }
  constructor(public world: World, public life: Life, public cam: Camera) { world.onThunder = d => this.thunder(d) }

  toggle() { this.on = !this.on; if (this.on) { this.start(); void this.c.resume(); this.out.gain.setTargetAtTime(.9, this.c.currentTime, .4) } else if (this.c) { this.out.gain.setTargetAtTime(0, this.c.currentTime, .12); setTimeout(() => { if (!this.on) void this.c.suspend() }, 700) } return this.on }

  private start() {
    if (this.c) return; const c = this.c = new AudioContext({ latencyHint: 'playback' }); const lim = c.createDynamicsCompressor(); lim.threshold.value = -14; lim.ratio.value = 6; lim.connect(c.destination); this.out = c.createGain(); this.out.gain.value = 0; this.out.connect(lim)
    // white, pink, brown noise and a valley-shaped echo
    const n = c.sampleRate * 4; for (let k = 0; k < 3; k++) { const b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); let a = 0, p0 = 0, p1 = 0, p2 = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; if (k === 0) d[i] = w * .5; else if (k === 1) { p0 = .99765 * p0 + w * .099; p1 = .963 * p1 + w * .2965; p2 = .57 * p2 + w * 1.0527; d[i] = (p0 + p1 + p2 + w * .1848) * .16 } else { a = (a + .02 * w) / 1.02; d[i] = a * 3.4 } } const f = 2000; for (let i = 0; i < f; i++) { const t = i / f; d[i] = d[i] * t + d[n - f + i] * (1 - t) } this.noise.push(b) }
    const ir = c.createBuffer(2, c.sampleRate * 3.2, c.sampleRate); for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k); for (let i = 0; i < d.length; i++) { const t = i / c.sampleRate; d[i] = (Math.random() * 2 - 1) * (t < .012 ? 0 : Math.exp(-t * 2.1) * .5 + Math.exp(-(((t - .9) / .09) ** 2)) * .22 + Math.exp(-(((t - 1.7) / .16) ** 2)) * .1) * .25 } } this.room = c.createConvolver(); this.room.buffer = ir; const rg = c.createGain(); rg.gain.value = .5; this.room.connect(rg); rg.connect(this.out)
    const L = (name: string, k: number, type: BiquadFilterType, f: number, q: number) => { const s = c.createBufferSource(); s.buffer = this.noise[k]; s.loop = true; s.loopEnd = 4 - 2000 / c.sampleRate; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = c.createGain(); g.gain.value = 0; const p = c.createStereoPanner(); s.connect(fl); fl.connect(g); g.connect(p); p.connect(this.out); s.start(0, Math.random() * 3); this.loops[name] = { gain: g, pan: p, filter: fl } }
    L('wind', 1, 'bandpass', 380, .7); L('leaves', 1, 'highpass', 2600, .3); L('water', 2, 'lowpass', 520, .3); L('rain', 0, 'bandpass', 5200, .35); L('patter', 1, 'bandpass', 1300, .5); L('fountain', 0, 'bandpass', 2300, .6); L('people', 1, 'bandpass', 520, .8); L('road', 1, 'bandpass', 700, .5); L('train', 2, 'lowpass', 900, .4); L('engine', 2, 'lowpass', 150, 2.5)
  }
  private set(n: string, g: number, pan = 0, f?: number) { const l = this.loops[n], t = this.c.currentTime; l.gain.gain.setTargetAtTime(g, t, .35); l.pan.pan.setTargetAtTime(clamp(pan, -1, 1), t, .2); if (f) l.filter.frequency.setTargetAtTime(f, t, .4) }
  /** Loudness by distance and side by direction. */
  private hear(x: number, y: number, z: number, near: number): [number, number] { const p = this.cam.p, dx = x - p.x, dy = y - p.y, dz = z - p.z, d = Math.hypot(dx, dy, dz), a = Math.atan2(dx, -dz) - p.yaw * Math.PI / 180; return [near / (near + d * d / near), Math.sin(a) * Math.min(1, d / (near * .5)) * .8] }
  private tone(f: number, t: number, len: number, g: number, pan: number, o: { type?: OscillatorType; to?: number; bend?: number; wet?: number; attack?: number } = {}) { const c = this.c, s = c.createOscillator(), a = c.createGain(), p = c.createStereoPanner(); s.type = o.type || 'sine'; s.frequency.setValueAtTime(f, t); if (o.to) s.frequency.exponentialRampToValueAtTime(o.to, t + (o.bend || len)); a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(g, t + (o.attack ?? .004)); a.gain.exponentialRampToValueAtTime(Math.max(1e-5, g * .001), t + len); p.pan.value = clamp(pan, -1, 1); s.connect(a); a.connect(p); p.connect(this.out); if (o.wet) { const w = c.createGain(); w.gain.value = o.wet; p.connect(w); w.connect(this.room) } s.start(t); s.stop(t + len + .05) }
  private burst(k: number, t: number, len: number, g: number, pan: number, type: BiquadFilterType, f0: number, f1: number, q = .7, wet = 0, attack = .01) { const c = this.c, s = c.createBufferSource(); s.buffer = this.noise[k]; const f = c.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + len); const a = c.createGain(); a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(g, t + attack); a.gain.exponentialRampToValueAtTime(1e-4, t + len); const p = c.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); s.connect(f); f.connect(a); a.connect(p); p.connect(this.out); if (wet) { const w = c.createGain(); w.gain.value = wet; p.connect(w); w.connect(this.room) } s.start(t, Math.random() * 2.5, len + .1) }

  /** A church bell: a handful of partials that die away at their own pace. */
  private bell(t: number, f: number, g: number, pan: number) { for (const [r, a, d] of [[.5, .5, 5.5], [1, .8, 4], [1.19, .6, 3], [1.5, .35, 2.2], [2, .9, 2], [2.52, .3, 1.2], [3.01, .25, .9], [4.1, .16, .5], [5.4, .08, .3]]) this.tone(f * r * (1 + (Math.random() - .5) * .001), t, d, g * a * .2, pan, { wet: .45, attack: .003 }) }
  private strike(h: number) { const [g, pan] = this.hear(BELLS[0], 42, BELLS[1], 95), t = this.c.currentTime + .1, q = Math.round((h % 1) * 4) % 4, n = q || 4; if (g < .004) return; for (let i = 0; i < n; i++) this.bell(t + i * 1.5, 523, g * .8, pan); if (!q) { const H = Math.round(h) % 12 || 12; for (let i = 0; i < H; i++) this.bell(t + n * 1.5 + 1.2 + i * 2.1, 349, g, pan) } }
  thunder(km: number) { if (!this.on || !this.c) return; const t = this.c.currentTime + km / .343, g = clamp(1.3 / km, .12, 1), p = Math.random() * 1.2 - .6; if (km < 1.8) this.burst(0, t, .5, g * .5, p, 'bandpass', 2600, 300, .4, .6, .004); for (let i = 0; i < 5; i++) this.burst(2, t + i * (.35 + Math.random() * .7), 2.4 + Math.random() * 2.6, g * (1.5 - i * .22), p, 'lowpass', 420 / (1 + km * .25), 60, .6, .5, .05 + Math.random() * .2) }
  private bird(t: number, g: number, pan: number, k: number) {
    const o = { wet: .35, attack: .012 }
    if (k < .3) { const f = 3300 + Math.random() * 500; for (let i = 0; i < 3 + Math.random() * 4; i++) { this.tone(f, t + i * .26, .1, g, pan, o); this.tone(f * .78, t + i * .26 + .12, .11, g * .9, pan, o) } } // great tit
    else if (k < .6) { let u = t; for (let i = 0; i < 6 + Math.random() * 6; i++) { const f = 2200 + Math.random() * 2000, l = .06 + Math.random() * .13; this.tone(f, u, l, g * .8, pan, { ...o, to: f * (.75 + Math.random() * .6) }); u += l * (1.1 + Math.random() * .7) } } // blackbird
    else if (k < .85) { for (let i = 0; i < 9; i++) this.tone(5200 - i * 260, t + i * (.085 - i * .003), .06, g * .55, pan, { ...o, to: 4300 - i * 240 }) } // chaffinch
    else { this.tone(660, t, .2, g * .9, pan, o); this.tone(528, t + .34, .3, g * .9, pan, o) } // cuckoo
  }
  private voice(t: number, g: number, pan: number) { // a few syllables of nobody in particular
    const c = this.c, f0 = Math.random() < .5 ? 105 + Math.random() * 45 : 185 + Math.random() * 60, s = c.createOscillator(); s.type = 'sawtooth'; const a = c.createGain(), p = c.createStereoPanner(); a.gain.value = 0; p.pan.value = clamp(pan, -1, 1); const F = [[620, 7, 1], [1250, 9, .45], [2500, 9, .16]].map(([f, q, k]) => { const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; const h = c.createGain(); h.gain.value = k; s.connect(b); b.connect(h); h.connect(a); return b }); a.connect(p); p.connect(this.out); const w = c.createGain(); w.gain.value = .12; p.connect(w); w.connect(this.room); const n = 3 + Math.floor(Math.random() * 7); let u = t; s.frequency.setValueAtTime(f0, t); for (let i = 0; i < n; i++) { const l = .11 + Math.random() * .13; a.gain.setTargetAtTime(g * (.5 + Math.random() * .5), u, .018); a.gain.setTargetAtTime(g * .05, u + l * .6, .03); s.frequency.linearRampToValueAtTime(f0 * (1.12 - .22 * i / n + Math.random() * .1), u + l * .5); F[0].frequency.setTargetAtTime(320 + Math.random() * 480, u, .03); F[1].frequency.setTargetAtTime(900 + Math.random() * 1100, u, .03); u += l } a.gain.setTargetAtTime(0, u, .03); s.start(t); s.stop(u + .3)
  }

  /** One shake of a strap with sleigh bells: a dozen little ones, none of them quite in tune with the next. */
  private jingle(t: number, g: number, pan: number, n = 9) { for (let i = 0; i < n; i++) { const f = [2540, 2890, 3260, 3710, 4180, 4720][Math.floor(Math.random() * 6)] * (1 + (Math.random() - .5) * .03), u = t + Math.random() ** 1.6 * .07, k = g * (.4 + Math.random() * .6); this.tone(f, u, .22 + Math.random() * .16, k, pan, { attack: .0015, wet: i % 3 ? 0 : .25 }); this.tone(f * 1.93, u, .09, k * .45, pan, { attack: .001 }) } }
  /** Ho, ho, ho. */
  private laugh(t: number, g: number, pan: number) {
    const c = this.c, s = c.createOscillator(), a = c.createGain(), p = c.createStereoPanner(), w = c.createGain(); s.type = 'sawtooth'; a.gain.value = 0; p.pan.value = clamp(pan, -1, 1); w.gain.value = .3; for (const [f, q, k] of [[430, 5, 1], [790, 7, .62], [2350, 8, .07]]) { const b = c.createBiquadFilter(), h = c.createGain(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; h.gain.value = k * 1.6; s.connect(b); b.connect(h); h.connect(a) } a.connect(p); p.connect(this.out); p.connect(w); w.connect(this.room)
    for (let i = 0; i < 3; i++) { const u = t + .1 + i * .43, f = 122 - i * 7; this.burst(1, u - .09, .13, g * .55, pan, 'bandpass', 820, 620, 1.4, .1, .03); s.frequency.setValueAtTime(f * 1.12, u); s.frequency.linearRampToValueAtTime(f * .8, u + .3); a.gain.setTargetAtTime(g * (1 - i * .1), u, .022); a.gain.setTargetAtTime(0, u + .15 + (i === 2 ? .1 : 0), .055) } s.start(t); s.stop(t + 1.9)
  }
  /** The sleigh: bells in step with the gallop, a shake now and then while the team waits, and he laughs on the chimney and when he sets off. */
  private sleigh(slow: boolean) {
    const S = this.world.santa, n = S?.now, o = S?.thing, T = this.team; if (!S || !n || !o || !slow) { T.stay = -1; return } const t = this.c.currentTime, [g, pan] = this.hear(S.centre.x, S.centre.y, S.centre.z, 17); if (g > .003) {
      const beat = Math.floor(n.i * 1e4 + n.s / S.round.legs[n.i].V * 2.05 * 2); if (n.stay < 0 && beat !== T.beat) this.jingle(t + .02, .036 * g * (.55 + .45 * smooth(0, 9, n.v)) * (beat & 1 ? .6 : 1), pan); T.beat = beat; if (n.stay >= 0 && t > T.shake) { this.jingle(t + .02, .016 * g, pan, 5); T.shake = t + 1.2 + Math.random() * 3.5 }
      const wait = n.stay >= 0 ? S.round.stops[n.home].wait : 0, by = (x: number) => T.stay >= 0 && T.stay < x && n.stay >= x && n.stay < x + 1.5; if (by(STAY.on + .35) || by(STAY.go + wait - 2.7)) { const [a, q] = this.hear(o.x, o.y + 1.6, o.z, 12); this.laugh(t + .03, a * .34, q) } if (by(.05)) this.burst(2, t + .01, .5, .5 * g, pan, 'lowpass', 260, 70, .7, .2, .01)
    } T.stay = n.stay
  }

  update(dt: number) {
    if (!this.on || !this.c || this.c.state !== 'running') return; const p = this.cam.p, W = this.world, w = W.w, L = W.L, t = this.c.currentTime, night = W.E.night, g = Math.max(0, groundY(p.x, p.z)), up = p.y - g, low = Math.exp(-up / 60), slow = W.rate <= 10 && W.rate > 0
    // the nearest water, looked up now and then
    if ((this.shoreT -= dt) < 0) { this.shoreT = .4; let m = 999; if (groundY(p.x, p.z) < 0) m = 0; else for (let r = 6; r < 160 && m === 999; r *= 1.6) for (let k = 0; k < 10; k++) { const a = k * .628 + r; if (groundY(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r) < 0) { m = r; break } } this.shore = Math.hypot(m, up) }
    const near = Math.exp(-this.shore / 28), gust = .7 + .3 * Math.sin(t * .37) * Math.sin(t * .83 + 1), wind = clamp(w.wind * .8 + up / 1600 + .05) * gust
    this.set('wind', wind * .34, Math.sin(t * .11) * .3, 260 + wind * 420); this.set('leaves', w.wind * .09 * low * gust * (W.s.leaf * .8 + .2), .2); this.set('water', near * (.18 + w.wind * .4), 0, 420 + w.wind * 500); this.set('rain', w.rain * .11 * (.4 + .6 * low)); this.set('patter', w.rain * .16 * low)
    { const [a, q] = this.hear(FOUNTAIN[0], 5, FOUNTAIN[1], 7); this.set('fountain', w.temp > -1 ? a * .07 : 0, q) }
    { const n = this.life.crowd.length; this.set('people', slow ? clamp(n / 90) * .12 * low : 0) }
    let road = 0, rp = 0, train = 0, tp = 0, eng = 0, ep = 0, cow = null as null | [number, number]; for (const o of this.life.things) { if (o.kind === 'car' || o.kind === 'bus') { const [a, q] = this.hear(o.x, o.y, o.z, o.kind === 'bus' ? 14 : 9), v = a * clamp(o.speed / 14); if (v > road) { road = v; rp = q } } else if (o.kind === 'train') { const [a, q] = this.hear(o.x, o.y, o.z, 32), v = a * clamp(o.speed / 18 + .06); if (v > train) { train = v; tp = q } } else if (o.kind === 'ship') { const [a, q] = this.hear(o.x, o.y, o.z, 20); if (a > eng) { eng = a; ep = q } } else if (o.kind === 'animal' && /cow/i.test(o.title)) { const [a, q] = this.hear(o.x, o.y, o.z, 26); if (!cow || a > cow[0]) cow = [a, q] } } this.set('road', slow ? road * .3 : 0, rp); this.set('train', slow ? train * .9 : 0, tp); this.set('engine', slow ? eng * .7 : 0, ep)
    this.sleigh(slow)
    // single sounds
    const N = this.next, dry = 1 - clamp(w.rain * 3 + w.snow * 4), every = (k: keyof typeof N, mean: number, f: () => void) => { if (t > N[k]) { if (N[k]) f(); N[k] = t + mean * (.3 + Math.random() * 1.4) } }
    const spring = smooth(60, 100, L.doy) * smooth(260, 200, L.doy) * .85 + .15, dawn = smooth(-9, -4, W.a.sunAlt) * (1 + 1.6 * smooth(14, 2, W.a.sunAlt)); if (dawn * dry > .05) every('bird', 2.6 / (spring * dawn * dry), () => this.bird(t + .05, .012 * (.3 + Math.random()) * Math.exp(-up / 220), Math.random() * 1.8 - .9, Math.random() * (L.doy > 110 && L.doy < 180 ? 1 : .85)))
    if (slow && this.life.crowd.length > 2 && up < 60) every('voice', 1.6 / Math.min(6, this.life.crowd.length / 5), () => { const q = this.life.crowd[Math.floor(Math.random() * this.life.crowd.length)], [a, pan] = this.hear(q.x, g + 1.6, q.z, 5); this.voice(t + .03, a * .1, pan) })
    if (cow && cow[0] > .02) every('cow', .5, () => { const f = [620, 700, 540, 810][Math.floor(Math.random() * 4)], v = cow![0] * .06 * (.4 + Math.random()); for (const [r, a] of [[1, 1], [1.52, .7], [2.31, .5], [3.2, .3]]) this.tone(f * r, t + .02, .34, v * a, cow![1], { wet: .2, attack: .002 }) })
    if (near > .1) every('lap', 1.1, () => this.burst(1, t + .02, .35 + Math.random() * .5, near * (.05 + w.wind * .1), Math.random() - .5, 'bandpass', 500 + Math.random() * 500, 260, 1.2, 0, .12))
    if (w.temp > 12 && night > .3 && dry > .9 && L.mo > 4 && L.mo < 9 && up < 80) every('cricket', .38, () => { const f = 4300 + Math.random() * 160, q = Math.random() * 1.6 - .8; for (let i = 0; i < 3; i++) this.tone(f, t + .02 + i * .034, .022, .006 * low, q, { attack: .006 }) })
    if (this.cam.mode === 'walk') { const s = Math.floor(this.cam.bobT * 4.3 / (Math.PI * 2) * 2); if (s !== this.step) { this.step = s; this.burst(W.snowed > .02 ? 0 : 1, t, W.snowed > .02 ? .16 : .09, .05, s & 1 ? .08 : -.08, 'bandpass', W.snowed > .02 ? 2600 : 900 + Math.random() * 300, W.snowed > .02 ? 1500 : 260, .8) } }
    const h = local(W.ms).h, k = Math.floor(h * 4); if (k !== this.quarter) { if (!Number.isNaN(this.quarter) && slow && (k - this.quarter === 1 || k === 0)) this.strike(k / 4 || 24); this.quarter = k }
  }
}
