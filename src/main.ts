// Starts everything: reads the survey, builds the valley, opens the curtain.
import { Engine, QUALITY } from './engine'
import * as gfx from './gfx'
import { THREE, U } from './gfx'
import * as D from './data'
import { Trees } from './trees'
import { Town } from './buildings'
import { Props, pts } from './props'
import { Grass } from './grass'
import { Actors, look } from './actors'
import { Life } from './life'
import { Fx } from './fx'
import { Santa } from './santa'
import { World, fetchLive, type Sky } from './world'
import { Camera } from './camera'
import { Sound } from './sound'
import { UI, store } from './ui'
import { Pace, tier } from './pace'
import { instant } from './sim/util.ts'
import { PRESETS } from './sim/weather.ts'

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!
const params = new URLSearchParams(location.search), dev = params.has('dev'), canvas = $<HTMLCanvasElement>('#view'), intro = $('#intro'), bar = $('#intro .bar'), stage = $('#intro .stage')
const fail = (title: string, text: string, again = false) => { const p = document.createElement('div'); p.className = 'fail'; const h = document.createElement('p'), q = document.createElement('p'); h.textContent = title; h.style.fontSize = '22px'; q.textContent = text; p.append(h, q); if (again) { const b = document.createElement('button'); b.className = 'pill'; b.textContent = 'Reload'; b.onclick = () => location.reload(); p.append(b) } document.body.append(p) }
let done = 0
const breathe = () => new Promise<void>(r => { let once = () => { once = () => {}; r() }; requestAnimationFrame(() => setTimeout(() => once(), 0)); setTimeout(() => once(), 60) })
/** Names the step on the loading screen and lets the browser draw it. */
const step = async (text: string, part: number) => { stage.textContent = text; done = Math.min(1, done + part); (bar.firstElementChild as HTMLElement).style.width = `${Math.round(done * 100)}%`; bar.setAttribute('aria-valuenow', String(Math.round(done * 100))); await breathe() }

/** A link to a moment: #v=x,y,z,yaw,pitch,fov&t=2026-07-16T09:20:00&w=fair, or simply #santa */
function moment() {
  const h = new URLSearchParams(location.hash.slice(1)), v = h.get('v')?.split(',').map(Number), t = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)(?::(\d\d))?$/.exec(h.get('t') || ''), w = h.get('w') as Sky | null
  return { view: v && v.length === 6 && v.every(Number.isFinite) ? v : null, time: t ? instant(+t[1], +t[2] - 1, +t[3], +t[4] + +t[5] / 60 + +(t[6] || 0) / 3600) : null, sky: w && (w === 'auto' || w in PRESETS) ? w : null, live: h.has('live'), santa: h.has('santa') }
}

async function boot() {
  if (!document.createElement('canvas').getContext('webgl2')) { fail('This browser cannot draw the valley', 'The page needs WebGL 2. A current version of Chrome, Edge, Firefox or Safari with graphics acceleration switched on will show it.'); return }
  const wanted = params.get('q') || store.get('q') || 'auto', name = QUALITY[wanted] ? wanted : tier(), q = { ...QUALITY[name] }, at = moment()
  await step('Reading the survey of the valley', .04); const E = new Engine(canvas, q), net = await D.json('network.json'); await E.load(() => {}, net.shore)
  await step('Planting 430,000 trees', .3); const trees = new Trees(E.terrain, E); await trees.load(); E.add(trees)
  await step('Building 7,493 houses', .2); const town = new Town(E); trees.avoid = (x, z) => !!town.at(x, z, 1.5); trees.free = (x, z) => E.terrain.paved(x, z) < .1 && D.groundY(x, z) > .5; { const L = net.funicular.map((f: [string, number[]]) => pts(f[1])) as [number, number][][]; trees.clear = (x, z) => L.some(p => p.some((b, i) => { if (!i) return false; const a = p[i - 1], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) < 5 })) } await town.load(); E.add(town)
  await step('Setting the tables', .14); const props = new Props(E, town, net); props.build(); E.add(props); const grass = new Grass(E); E.add(grass)
  await step('Waking the village', .1); const actors = new Actors(E); await actors.load(); E.add(actors); const life = new Life(E, town, props, actors, net), fx = new Fx(E, town), santa = new Santa(E, town, trees, actors, fx); E.add(fx); E.add(santa)
  await step('Waiting for the light', .12); const world = new World(E, life, props, fx), cam = new Camera(E, town, life), sound = new Sound(world, life, cam), pace = new Pace(E, q)
  world.santa = santa; const year = new Date().getFullYear(); world.ms = at.time ?? instant(year, 6, 16, 9 + 18 / 60); world.setSky(at.sky ?? 'fair'); if (at.live) { world.setSky('auto'); world.goLive() }
  const view = (x: number, y: number, z: number, yaw: number, pitch: number, fov = 50) => { cam.p = { x, y: Math.max(y, D.groundY(x, z) + 1.7), z, yaw, pitch, fov }; cam.mode = 'fly'; cam.move = null; cam.v.set(0, 0, 0); cam.update(0); E.jump() }
  if (at.view) view(...at.view as [number, number, number, number, number, number]); else view(180, 30, -330, 212, 0, innerWidth < innerHeight ? 62 : 45)
  const size = () => { const d = Math.min(devicePixelRatio, q.dpr); E.resize(Math.max(2, Math.round(innerWidth * d)), Math.max(2, Math.round(innerHeight * d))) }; size(); addEventListener('resize', size)
  let t = 0, last = performance.now(), W: any = null
  const frame = (dt: number) => { cam.update(dt); world.step(dt); t += world.rate || world.live ? dt : 0; W?.crowd?.(t); pace.begin(); E.render(dt, t); pace.end() }
  world.step(0); const ui = new UI({ canvas, E, world, cam, life, sound, net, quality: name, auto: dev })
  // a few frames behind the curtain: shaders compile, light and exposure settle
  await breathe(); for (let i = 0; i < 14; i++) { frame(1 / 30); if (i % 3 === 0) await step('Waiting for the light', .02) } for (let i = 0; i < 40 && trees.pending > 0; i++) { trees.stream(12); frame(1 / 30); if (i % 4 === 0) await breathe() }
  await step('', 1); canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); fail('The graphics card let go of the picture', 'This can happen when a device sleeps or runs short of memory.', true) })
  W = (window as any).__world = { E, U, THREE, trees, town, props, grass, actors, look, life, fx, santa, world, cam, sound, ui, gfx, view, step: frame, D, pace, time: (v: number) => world.setTime(v), auto: true, ready: true }
  ui.root.hidden = false; if (dev) intro.remove(); else { intro.classList.add('out'); setTimeout(() => intro.remove(), 1500) }
  ui.wake(); if (at.live) void fetchLive().then(r => { if (world.live) { world.report = r; world.setSky('live', true) } }).catch(() => ui.toast('The weather service did not answer, so the sky is simulated'))
  if (at.santa) ui.santa()
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches || dev || !!at.view; let drift = !still
  const loop = () => {
    requestAnimationFrame(loop); const n = performance.now(), dt = Math.min(.1, (n - last) / 1000); last = n; if (!W.auto) return; if (drift) { if (ui.touched || cam.mode !== 'fly' || cam.move) drift = false; else { cam.p.x -= dt * .9; cam.p.z += dt * 1.1; cam.p.y -= dt * .06 } } ui.idle += dt; if (!still && !at.live && !ui.touched && ui.idle > 24 && cam.mode === 'fly') ui.tour(); frame(dt); ui.afterRender(); ui.update(dt); pace.frame(dt); if (t > 1.5) santa.idle(2.5)
  }; requestAnimationFrame(loop)
}
boot().catch(e => { console.error(e); fail('The valley could not be loaded', navigator.onLine ? 'Something went wrong while building the scene. Reloading usually helps.' : 'There seems to be no connection.', true) })
