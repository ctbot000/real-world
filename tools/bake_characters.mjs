// Convert the Rocketbox people and animals into one compact file: quantised skinned meshes with three
// levels of detail, rest poses, and clips as local joint rotations. Needs Chrome (for three's FBXLoader).
//   node tools/bake_characters.mjs <raw dir>
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import puppeteer from 'puppeteer-core'
import { MeshoptSimplifier } from 'meshoptimizer'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), raw = path.resolve(process.argv[2] || process.env.RAW_DIR), box = path.join(raw, 'rocketbox')
const PEOPLE = ['Female_Adult_01', 'Female_Adult_04', 'Female_Adult_05', 'Female_Adult_09', 'Female_Adult_14', 'Male_Adult_03', 'Male_Adult_04', 'Male_Adult_06', 'Male_Adult_10', 'Male_Adult_14', 'Male_Adult_20', 'Gardener_Male_01', 'Female_Child_01', 'Male_Child_01']
const ANIMALS = ['Cow_Brown_01', 'Sheep_White_01', 'Deer_Roe_Tabby_01', 'Dog_Beagle_01', 'Bird_Goose_White_01', 'Bird_Duck_Male_01', 'Bird_Duck_Female_01', 'Bird_Sparrow_01']
const CLIPS = [['walk', 'f_walk_neutral_01', 28, 0], ['stroll', 'f_walk_stroll_01', 28, 0], ['stand', 'f_idle_neutral_02', 40, 8], ['look', 'f_idle_look_around_01', 32, 0], ['talk', 'f_gestic_talk_neutral_01', 64, 10], ['phone', 'f_cell_phone_textmessage', 40, 8], ['sit', 'f_sit_chair_breathe_01', 32, 8],
  ['walk', 'm_walk_neutral_01', 28, 0], ['stroll', 'm_walk_slow_01', 28, 0], ['run', 'm_run_neutral_01', 24, 0], ['stand', 'm_idle_neutral_01', 40, 8], ['talk', 'm_gestic_talk_relaxed_02', 64, 10], ['sit', 'm_sit_chair_breathe_01', 32, 8]]

const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]), f = u.startsWith('/box/') ? path.join(box, u.slice(5)) : path.join(root, u)
  if (u === '/') return r.writeHead(200, { 'content-type': 'text/html' }), r.end('<!doctype html><script type=importmap>{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>')
  if (!f.startsWith(root) && !f.startsWith(box) || !fs.existsSync(f)) return r.writeHead(404), r.end()
  r.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); fs.createReadStream(f).pipe(r)
}).listen(0)
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true })
const page = await browser.newPage(); page.on('console', m => m.text().includes('404') || console.log(m.text())); page.on('pageerror', e => console.log('page error', e.message))
await page.goto(`http://localhost:${srv.address().port}/`)

const out = await page.evaluate(async (PEOPLE, ANIMALS, CLIPS) => {
  const T = await import('three'), { FBXLoader } = await import('three/addons/loaders/FBXLoader.js'), loader = new FBXLoader(), V = T.Vector3, Q = T.Quaternion, M = T.Matrix4
  const HUMAN = ['Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', ...['L', 'R'].flatMap(s => ['Clavicle', 'UpperArm', 'Forearm', 'Hand', 'Thigh', 'Calf', 'Foot', 'Toe0'].map(n => s + '_' + n))]
  const short = n => n.replace(/^Bip0\d_?/, '').replace(/^(cow|sheep|roe_deer|beagle|goose|duck|sparrow)_/, '') || 'Root'
  const unit = .01, b64 = a => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s) }
  const load = async n => { const g = await loader.loadAsync('/box/' + n); g.updateMatrixWorld(true); let mesh; g.traverse(o => { if (o.isSkinnedMesh) mesh = o; if (o.isBone) o.name = short(o.name) }); return { g, mesh } }
  const motion = {}
  for (const c of CLIPS) { const { g } = await load(`motion/${c[1]}.fbx`); const a = g.animations[0]; a.tracks = a.tracks.map(t => { const i = t.name.lastIndexOf('.'); t.name = short(t.name.slice(0, i)) + t.name.slice(i); return t }).filter(t => t.name.endsWith('.quaternion') || t.name === 'Root.position'); motion[c[1]] = a }

  function rig(g, mesh, keep, relax) {
    const bones = mesh.skeleton.bones, byName = {}; g.traverse(o => { if (o.isBone) byName[o.name] = o })
    const names = keep || Object.keys(byName).filter(n => n !== 'Root'), idx = Object.fromEntries(names.map((n, i) => [n, i])), bind = {}, inv = {}
    bones.forEach((b, i) => { inv[b.name] = mesh.skeleton.boneInverses[i].clone(); bind[b.name] = inv[b.name].clone().invert() })
    for (const n in byName) if (!bind[n]) { bind[n] = byName[n].matrixWorld.clone(); inv[n] = bind[n].clone().invert() }
    const anc = b => { while (b && !(b.name in idx)) b = b.parent; return b ? b.name : names[0] }
    const parent = names.map(n => { const p = byName[n].parent; return p && p.isBone && p.name !== 'Root' ? idx[anc(p)] : -1 })
    const fix = {}
    if (relax) {
      const mx = new T.AnimationMixer(g), act = mx.clipAction(relax); act.play(); mx.setTime(1); g.updateMatrixWorld(true)
      for (const b of bones) if (/Finger/.test(b.name)) { const k = anc(b); fix[b.name] = bind[k].clone().multiply(byName[k].matrixWorld.clone().invert()).multiply(b.matrixWorld).multiply(inv[b.name]) }
      mx.stopAllAction(); g.updateMatrixWorld(true)
    }
    const G = mesh.geometry, P = G.attributes.position, NN = G.attributes.normal, U = G.attributes.uv, SI = G.attributes.skinIndex, SW = G.attributes.skinWeight, region = new Uint8Array(P.count)
    const mats = Array.isArray(mesh.material) ? mesh.material.map(m => m.name) : [mesh.material.name]
    for (const r of G.groups) region.fill(/head/.test(mats[r.materialIndex]) ? 1 : /opacity/.test(mats[r.materialIndex]) ? 2 : 0, r.start, r.start + r.count)
    const map = new Map(), pos = [], nor = [], uv = [], ji = [], jw = [], index = new Uint32Array(P.count), v = new V(), n = new V(), a = new V(), t = new V(), nm = new T.Matrix3().getNormalMatrix(mesh.bindMatrix)
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(mesh.bindMatrix); n.fromBufferAttribute(NN, i).applyMatrix3(nm).normalize(); const w = {}; const v2 = new V(), n2 = new V(); let W = 0
      for (let k = 0; k < 4; k++) {
        const s = SW.getComponent(i, k); if (s <= 0) continue
        const b = bones[SI.getComponent(i, k)]; if (!b) continue
        a.copy(v); t.copy(n); if (fix[b.name]) { a.applyMatrix4(fix[b.name]); t.transformDirection(fix[b.name]) } v2.addScaledVector(a, s); n2.addScaledVector(t, s); W += s; const j = idx[anc(b)]; w[j] = (w[j] || 0) + s
      }
      v2.multiplyScalar(unit / W); n2.normalize(); const e = Object.entries(w).sort((p, q) => q[1] - p[1]).slice(0, 4), S = e.reduce((s, x) => s + x[1], 0)
      const key = [v2.x.toFixed(4), v2.y.toFixed(4), v2.z.toFixed(4), n2.x.toFixed(2), n2.y.toFixed(2), n2.z.toFixed(2), U.getX(i).toFixed(4), U.getY(i).toFixed(4), region[i]].join()
      let q = map.get(key)
      if (q === undefined) { q = map.size; map.set(key, q); pos.push(v2.x, v2.y, v2.z, region[i]); nor.push(n2.x, n2.y, n2.z); uv.push(U.getX(i), U.getY(i)); for (let k = 0; k < 4; k++) { ji.push(e[k] ? +e[k][0] : 0); jw.push(e[k] ? e[k][1] / S : 0) } }
      index[i] = q
    }
    // rest pose relative to the kept parent
    const rest = [], p = new V(), q = new Q(), s = new V()
    names.forEach((b, i) => { const m = parent[i] < 0 ? bind[b].clone() : inv[names[parent[i]]].clone().multiply(bind[b]); m.decompose(p, q, s); rest.push(p.x * unit, p.y * unit, p.z * unit, q.x, q.y, q.z, q.w) })
    return { names, parent, rest, bind, byName, mesh: { pos: b64(new Float32Array(pos)), nor: b64(new Float32Array(nor)), uv: b64(new Float32Array(uv)), ji: b64(new Uint8Array(ji)), jw: b64(new Float32Array(jw)), index: b64(index) } }
  }

  const rigs = [], clips = []; let femaleG, maleG, hip = {}
  for (const n of PEOPLE) {
    const { g, mesh } = await load(`${n}/${n}.fbx`), f = n.startsWith('Female'), r = rig(g, mesh, HUMAN, motion[f ? 'f_idle_neutral_02' : 'm_idle_neutral_01'])
    rigs.push({ name: n, kind: 'person', sex: f ? 'f' : 'm', child: /Child/.test(n), names: r.names, parent: r.parent, rest: r.rest, mesh: r.mesh })
    if (n === 'Female_Adult_01') femaleG = g; if (n === 'Male_Adult_03') maleG = g
  }
  // people clips: sample every kept joint's local rotation, take the walk forward out and keep its speed
  for (const [name, file, frames, win] of CLIPS) {
    const sex = file[0], g = sex === 'f' ? femaleG : maleG, clip = motion[file], by = {}; g.traverse(o => { if (o.isBone) by[o.name] = o })
    const mx = new T.AnimationMixer(g); mx.clipAction(clip).play(); const q = new Q(), p = new V(), s = new V()
    const at = t => { mx.setTime(Math.min(t, clip.duration - 1e-3)); g.updateMatrixWorld(true); const o = []; HUMAN.forEach(b => { const m = b === 'Pelvis' ? by[b].matrixWorld : by[by[b].parent.name].matrixWorld.clone().invert().multiply(by[b].matrixWorld); m.decompose(p, q, s); o.push(q.x, q.y, q.z, q.w); if (b === 'Pelvis') o.unshift(p.x * unit, p.y * unit, p.z * unit) }); return o }
    const D = win || clip.duration, s0 = win ? 2 : 0, A = at(0), B = at(clip.duration), speed = win || name === 'look' ? 0 : Math.hypot(B[0] - A[0], B[2] - A[2]) / clip.duration, data = [], tail = win ? 1.6 : name === 'look' ? 1 : 0
    for (let i = 0; i < frames; i++) {
      const t = D * i / frames; let o = at(s0 + t); if (!win) { o[0] -= A[0] + (B[0] - A[0]) * i / frames; o[2] -= A[2] + (B[2] - A[2]) * i / frames } else { o[0] -= A[0]; o[2] -= A[2] }
      if (tail && t > D - tail) { const k = (t - D + tail) / tail, w = k * k * (3 - 2 * k), z = win ? at(s0 + t - D) : at(0); if (win) { z[0] -= A[0]; z[2] -= A[2] } else { z[0] -= A[0]; z[2] -= A[2] } for (let j = 0; j < o.length; j++) o[j] = j < 3 ? o[j] + (z[j] - o[j]) * w : o[j]; for (let j = 3; j < o.length; j += 4) { const x = new Q(...o.slice(j, j + 4)), y = new Q(...z.slice(j, j + 4)); x.slerp(y, w); o[j] = x.x; o[j + 1] = x.y; o[j + 2] = x.z; o[j + 3] = x.w } }
      data.push(...o)
    }
    clips.push({ name, set: sex, frames, duration: D, speed, heading: Math.atan2(B[0] - A[0], B[2] - A[2]), data }); mx.stopAllAction(); g.updateMatrixWorld(true)
  }

  // animals have no recorded motion: legs follow foot paths by inverse kinematics, the rest is swayed by hand
  const X = new V(1, 0, 0), Y = new V(0, 1, 0), Z = new V(0, 0, 1)
  for (const n of ANIMALS) {
    const { g, mesh } = await load(`${n}/${n}.fbx`), r = rig(g, mesh), N = r.names, id = Object.fromEntries(N.map((b, i) => [b, i])), kind = n.split('_')[n.startsWith('Bird') ? 1 : 0].toLowerCase(), order = []
    const visit = i => { order.push(i); N.forEach((_, j) => r.parent[j] === i && visit(j)) }; N.forEach((_, i) => r.parent[i] < 0 && visit(i))
    rigs.push({ name: n, kind, names: N, parent: r.parent, rest: r.rest, mesh: r.mesh })
    const L = N.map((_, i) => ({ p: new V(...r.rest.slice(i * 7, i * 7 + 3)), q: new Q(...r.rest.slice(i * 7 + 3, i * 7 + 7)) }))
    const solve = (rot, lift = 0) => { const W = [], P = []; for (const i of order) { const p = r.parent[i]; const w = p < 0 ? L[i].q.clone() : W[p].clone().multiply(L[i].q); P[i] = p < 0 ? L[i].p.clone().add(new V(0, lift, 0)) : L[i].p.clone().applyQuaternion(W[p]).add(P[p]); for (const [ax, an] of rot[N[i]] || []) w.premultiply(new Q().setFromAxisAngle(ax, an)); W[i] = w } return { W, P } }
    const base = solve({}), LEG = { LF: ['L_UpperArm', 'L_Forearm', 'L_Hand', 'L_Finger0'], RF: ['R_UpperArm', 'R_Forearm', 'R_Hand', 'R_Finger0'], LH: ['L_Thigh', 'L_Calf', 'L_Foot', 'L_Toe0'], RH: ['R_Thigh', 'R_Calf', 'R_Foot', 'R_Toe0'] }
    const reach = (rot, leg, dy, dz, lift) => { // three hinge angles about x that bring the hoof to its target
      const J = LEG[leg]; if (!(J[3] in id)) return; const goal = base.P[id[J[3]]].clone().add(new V(0, dy, dz)), a = [0, 0, 0], set = () => J.slice(0, 3).forEach((b, k) => { rot[b] = [[X, a[k]]] })
      for (let it = 0; it < 24; it++) { set(); const e = solve(rot, lift).P[id[J[3]]]; const ey = goal.y - e.y, ez = goal.z - e.z; if (Math.hypot(ey, ez) < .002) break; const jac = a.map((v, k) => { a[k] = v + .02; set(); const f = solve(rot, lift).P[id[J[3]]]; a[k] = v; return [(f.y - e.y) / .02, (f.z - e.z) / .02] }); jac.forEach((j, k) => { const w = [.6, 1, .8][k]; a[k] += w * (j[0] * ey + j[1] * ez) / (j[0] ** 2 + j[1] ** 2 + .03) * .6 }) }
      set(); rot[J[3]] = [[X, -(a[0] + a[1] + a[2]) * .6]]
    }
    const four = ['cow', 'sheep', 'deer', 'dog'].includes(kind), H = { cow: 1, sheep: .55, deer: .7, dog: .3 }[kind] || .1, tau = 2 * Math.PI, S = Math.sin
    const gait = (rot, u, stride, high, off, duty = .62) => { for (const k in LEG) { const f = (u + off[k]) % 1, sw = f > duty; const t = sw ? (f - duty) / (1 - duty) : f / duty, e = t * t * (3 - 2 * t); reach(rot, k, sw ? high * S(Math.PI * t) : 0, stride * (sw ? -.5 + e : .5 - t), 0) } }
    const necks = N.filter(b => /^Neck/.test(b)), bend = (rot, total) => necks.concat('Head').forEach((b, i, A) => { rot[b] = [[X, total / A.length * (i < A.length - 1 ? 1.12 : .5)]] }), tail = (rot, a) => N.filter(b => /^Tail/.test(b)).forEach(b => { rot[b] = [...(rot[b] || []), [Y, a]] })
    const make = (name, frames, duration, speed, fn, lift = () => 0) => { const data = []; for (let i = 0; i < frames; i++) { const u = i / frames, rot = {}; fn(rot, u); const { W, P } = solve(rot, lift(u)); const root = N.findIndex((_, j) => r.parent[j] < 0); data.push(P[root].x - base.P[root].x, P[root].y, P[root].z); N.forEach((_, j) => { const p = r.parent[j], q = p < 0 ? W[j] : W[p].clone().invert().multiply(W[j]); data.push(q.x, q.y, q.z, q.w) }) } clips.push({ name, set: kind + (n.includes('Female') ? 'f' : ''), frames, duration, speed, heading: 0, data }) }
    if (four) {
      const down = { cow: 1.12, sheep: 1.0, deer: 1.35, dog: .5 }[kind], st = { cow: .72, sheep: .36, deer: .52, dog: .3 }[kind], lateral = { LH: 0, LF: .75, RH: .5, RF: .25 }, trot = { LH: 0, RF: 0, RH: .5, LF: .5 }
      make('walk', 24, st / .62 / ({ cow: .8, sheep: .75, deer: 1.1, dog: 1.25 }[kind]), { cow: .8, sheep: .75, deer: 1.1, dog: 1.25 }[kind], (o, u) => { gait(o, u, st, H * .1, kind === 'dog' ? trot : lateral, kind === 'dog' ? .52 : .62); bend(o, .12 + .05 * S(tau * 2 * u)); tail(o, .12 * S(tau * u)); o.Spine1 = [[Y, .025 * S(tau * u)]] })
      make('graze', 48, 9, 0, (o, u) => { bend(o, down + .05 * S(tau * 3 * u) + .03 * S(tau * 7 * u)); o.Neck.push([Y, .22 * S(tau * u)]); o.Head.push([Z, .06 * S(tau * 5 * u)]); tail(o, .16 * S(tau * 4 * u) * Math.max(0, S(tau * u))) })
      make('stand', 48, 8, 0, (o, u) => { bend(o, -.05 + .05 * S(tau * u)); o.Neck.push([Y, .4 * S(tau * u) ** 3]); for (const b of ['Ear_L', 'Ear_R', 'EarR']) if (b in id) o[b] = [[Z, .3 * Math.max(0, S(tau * (6 * u + (b === 'Ear_L' ? .2 : 0)))) ** 6]]; tail(o, (kind === 'dog' ? .3 : .13) * S(tau * (kind === 'dog' ? 16 : 3) * u)) })
    } else {
      make('swim', 48, 7, .35, (o, u) => { bend(o, .05 * S(tau * u)); o.Neck.push([Y, .3 * S(tau * u) * S(tau * 2 * u)]); tail(o, .2 * Math.max(0, S(tau * 5 * u)) ** 8); for (const s of ['L', 'R']) if (`${s}_Calf` in id) o[`${s}_Calf`] = [[X, .9 + .35 * S(tau * (7 * u + (s === 'L' ? 0 : .5)))]] }, u => .006 * S(tau * 3 * u))
      make('feed', 48, 6, 0, (o, u) => { const d = Math.min(1, Math.max(0, 1.4 * S(Math.PI * u))); bend(o, (kind === 'sparrow' ? 1.1 * Math.max(0, S(tau * 4 * u)) : 2.1 * d) + .06 * S(tau * 9 * u)); if (kind === 'duck') o.Pelvis = [[X, .75 * d]]; for (const s of ['L', 'R']) if (kind !== 'sparrow' && `${s}_Calf` in id) o[`${s}_Calf`] = [[X, .9]] })
      make('stand', 32, 6, 0, (o, u) => { bend(o, .06 * S(tau * u)); if (o.Neck) o.Neck.push([Y, .7 * S(tau * u) ** 3]) })
    }
  }
  return { rigs, clips }
}, PEOPLE, ANIMALS, CLIPS)
await browser.close(); srv.close()

// ---- quantise, simplify, pack
await MeshoptSimplifier.ready
const dec = (s, T) => { const b = Buffer.from(s, 'base64'); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)) }
const parts = []; let size = 0; const put = a => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), o = size; parts.push(b); size += b.length; const pad = (4 - size % 4) % 4; if (pad) { parts.push(Buffer.alloc(pad)); size += pad } return o }
const doc = { rigs: [], clips: [] }; let person = 0, beast = 0; const oct = (x, y, z) => { const s = Math.abs(x) + Math.abs(y) + Math.abs(z); let u = x / s, v = y / s; if (z < 0) [u, v] = [(1 - Math.abs(v)) * (u < 0 ? -1 : 1), (1 - Math.abs(u)) * (v < 0 ? -1 : 1)]; return [Math.round(u * 127), Math.round(v * 127)] }
for (const r of out.rigs) {
  const P = dec(r.mesh.pos, Float32Array), Nn = dec(r.mesh.nor, Float32Array), U = dec(r.mesh.uv, Float32Array), J = dec(r.mesh.ji, Uint8Array), W = dec(r.mesh.jw, Float32Array), I = dec(r.mesh.index, Uint32Array), n = P.length / 4, human = r.kind === 'person'
  const lay = human ? person++ : beast++, BOX = human ? [[0, 0, 1, .625], [0, .625, .5, .375], [.5, .625, .5, .375]] : [[lay % 2 * .5, (lay >> 1) % 2 * .5, .5, .5]]
  const pos = new Int16Array(n * 4), nor = new Int8Array(n * 4), uv = new Uint16Array(n * 2), jw = new Uint8Array(n * 4), xyz = new Float32Array(n * 3), att = new Float32Array(n * 5)
  for (let i = 0; i < n; i++) {
    const g = P[i * 4 + 3], b = BOX[human ? g : 0]; for (let k = 0; k < 3; k++) { pos[i * 4 + k] = Math.round(P[i * 4 + k] * 4000); xyz[i * 3 + k] = P[i * 4 + k]; att[i * 5 + k] = Nn[i * 3 + k] } pos[i * 4 + 3] = g
    const o = oct(Nn[i * 3], Nn[i * 3 + 1], Nn[i * 3 + 2]); nor[i * 4] = o[0]; nor[i * 4 + 1] = o[1]; const u = U[i * 2] - Math.floor(U[i * 2] * .99999), v = 1 - (U[i * 2 + 1] - Math.floor(U[i * 2 + 1] * .99999)), e = .003
    uv[i * 2] = Math.round((b[0] + b[2] * (e + (1 - 2 * e) * u)) * 65535); uv[i * 2 + 1] = Math.round((b[1] + b[3] * (e + (1 - 2 * e) * v)) * 65535); att[i * 5 + 3] = u; att[i * 5 + 4] = v
    let s = 0; for (let k = 3; k > 0; k--) { jw[i * 4 + k] = Math.round(W[i * 4 + k] * 255); s += jw[i * 4 + k] } jw[i * 4] = 255 - s
  }
  const T = I.length / 3, want = human ? [T, 2200, 620, 170] : r.kind === 'sparrow' ? [T, 300, 80, 24] : [T, Math.min(T, 900), 300, 90], lods = []
  for (const w of want) {
    let ix = I; if (w < T) { ix = MeshoptSimplifier.simplifyWithAttributes(I, xyz, 3, att, 5, [.25, .25, .25, .12, .12], null, w * 3, 1, w < 400 ? ['Prune'] : [])[0]; if (ix.length > w * 3 * 1.5 || ix.length < w * 1.5) ix = MeshoptSimplifier.simplifySloppy(I, xyz, 3, null, w * 3, 1)[0] }
    lods.push([put(new Uint16Array(ix)), ix.length])
  }
  doc.rigs.push({ name: r.name, kind: r.kind, sex: r.sex, child: r.child || undefined, layer: human ? lay : lay >> 2, n, pos: put(pos), nor: put(nor), uv: put(uv), ji: put(J), jw: put(jw), lods, names: r.names, parent: r.parent, rest: r.rest.map(v => +v.toFixed(5)) })
  console.log(r.name, n, 'verts', lods.map(l => l[1] / 3).join('/'), 'tris', r.names.length, 'joints')
}
for (const c of out.clips) { const K = c.data.length / c.frames, a = new Int16Array(c.data.length); c.data.forEach((v, i) => { a[i] = Math.round(i % K < 3 ? v * 8000 : v * 32767) }); doc.clips.push({ name: c.name, set: c.set, frames: c.frames, duration: +c.duration.toFixed(3), speed: +c.speed.toFixed(3), o: put(a), joints: (K - 3) / 4 }); console.log(c.set, c.name, c.frames, c.duration.toFixed(2) + 's', c.speed.toFixed(2) + ' m/s heading', c.heading.toFixed(2)) }
fs.writeFileSync(path.join(root, 'public/data/rigs.bin'), Buffer.concat(parts)); fs.writeFileSync(path.join(root, 'public/data/rigs.json'), JSON.stringify(doc)); console.log('rigs.bin', (size / 1e6).toFixed(2), 'MB')
