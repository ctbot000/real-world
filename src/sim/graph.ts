// Streets, paths and stairs as a graph with shortest routes.
export type Pt = [number, number]
export interface NetJson { types: string[]; names: string[]; nodes: number[]; edges: any[]; rail: [number, number, number][]; stops: Record<string, Pt>; ferry: [string, number[]][]; funicular: [string, number[]][]; cable: [string, number[]][]; piers: any[]; poi: [string, string, number, number][]; parking: number[][]; meadow: number[][]; shore: number[][]; /** name, line, kind, and how it is covered where it runs underground */ streams: [string, number[], string, string][] }
export interface Edge { a: number; b: number; type: string; w: number; flags: number; name: string; p: Pt[]; len: number }
export const TUNNEL = 1, BRIDGE = 2, STEPS = 4, ONEWAY = 8, DRIVE = 16, WALK = 32
export interface Tree { root: number; prev: Int32Array; via: Int32Array; dist: Float64Array }
export class Net {
  x: Float64Array; z: Float64Array; edges: Edge[] = []; adj: [number, number][][]; n: number
  constructor(j: NetJson) {
    this.n = j.nodes.length / 2; this.x = new Float64Array(this.n); this.z = new Float64Array(this.n); for (let i = 0; i < this.n; i++) { this.x[i] = j.nodes[i * 2] / 10; this.z[i] = j.nodes[i * 2 + 1] / 10 } this.adj = Array.from({ length: this.n }, () => [])
    for (const e of j.edges) { const p: Pt[] = [[this.x[e[0]], this.z[e[0]]]]; for (let i = 0; i < e[7].length; i += 2) p.push([e[7][i] / 10, e[7][i + 1] / 10]); p.push([this.x[e[1]], this.z[e[1]]]); let len = 0; for (let i = 1; i < p.length; i++) len += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); const k = this.edges.length; this.edges.push({ a: e[0], b: e[1], type: j.types[e[2]], w: e[3] / 10, flags: e[4], name: j.names[e[5]] || '', p, len }); this.adj[e[0]].push([e[1], k]); this.adj[e[1]].push([e[0], k]) }
  }
  usable(e: Edge, mode: 'walk' | 'drive') { return mode === 'drive' ? !!(e.flags & DRIVE) && e.type !== 'pedestrian' : !!(e.flags & (WALK | STEPS)) && !(e.flags & TUNNEL && /primary|secondary|tertiary/.test(e.type)) || mode === 'walk' && !!(e.flags & DRIVE) && !(e.flags & TUNNEL) }
  private cost(e: Edge, mode: 'walk' | 'drive') { return e.len * (mode === 'drive' ? ({ primary: 1, secondary: 1, tertiary: 1.2, residential: 1.9, unclassified: 1.6 } as any)[e.type] || 3 : ({ secondary: 1.6, primary: 1.9, pedestrian: .9, footway: .95, living_street: .95, steps: 1.35, track: 1.3 } as any)[e.type] || 1.05) }
  /** Shortest ways from everywhere to one node. */
  tree(root: number, mode: 'walk' | 'drive' = 'walk'): Tree {
    const D = new Float64Array(this.n).fill(Infinity), prev = new Int32Array(this.n).fill(-1), via = new Int32Array(this.n).fill(-1), heap: [number, number][] = [[0, root]]; D[root] = 0
    const push = (v: [number, number]) => { heap.push(v); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p } }, pop = () => { const t = heap[0], l = heap.pop()!; if (heap.length) { heap[0] = l; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[i], heap[c]] = [heap[c], heap[i]]; i = c } } return t }
    while (heap.length) { const [d, u] = pop(); if (d > D[u]) continue; for (const [v, k] of this.adj[u]) { const e = this.edges[k]; if (!this.usable(e, mode)) continue; const c = d + this.cost(e, mode); if (c < D[v]) { D[v] = c; prev[v] = u; via[v] = k; push([c, v]) } } }
    return { root, prev, via, dist: D }
  }
  /** Way from a node to the root of a tree: points with the width of the street at each. */
  path(from: number, t: Tree): { p: Pt[]; w: number[]; f: number[] } { const p: Pt[] = [[this.x[from], this.z[from]]], w: number[] = [1.5], f: number[] = [0]; let u = from, guard = 0; while (u !== t.root && t.prev[u] >= 0 && guard++ < 2000) { const e = this.edges[t.via[u]], q = e.a === u ? e.p : e.p.slice().reverse(); for (let i = 1; i < q.length; i++) { p.push(q[i]); w.push(e.w); f.push(e.flags) } u = t.prev[u] } return { p, w, f } }
  /** Closest point on a walkable street within `far` metres, with the street's width. */
  snap(x: number, z: number, far: number): [number, number, number] | null { let m = far * far, o: [number, number, number] | null = null; for (const e of this.edges) { if (!this.usable(e, 'walk')) continue; for (let i = 1; i < e.p.length; i++) { const [ax, az] = e.p[i - 1], [bx, bz] = e.p[i], dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), d = (ax + dx * t - x) ** 2 + (az + dz * t - z) ** 2; if (d < m) { m = d; o = [ax + dx * t, az + dz * t, e.w] } } } return o }
  nearest(x: number, z: number, mode: 'walk' | 'drive' = 'walk', ok?: (i: number) => boolean) { let b = -1, m = Infinity; for (let i = 0; i < this.n; i++) { const d = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2; if (d < m && (!ok || ok(i)) && this.adj[i].some(([, k]) => this.usable(this.edges[k], mode))) { m = d; b = i } } return b }
}
/** A route with distances along it. */
export class Way { p: Pt[]; w: number[]; f: number[]; s: Float64Array; len: number; constructor(p: Pt[], w: number[] = [], f: number[] = []) { this.p = p; this.w = w; this.f = f; this.s = new Float64Array(p.length); let l = 0; for (let i = 1; i < p.length; i++) { l += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); this.s[i] = l } this.len = l }
  at(d: number, o: { x: number; z: number; w: number; f: number }) { const s = this.s, n = s.length - 1; if (d <= 0 || n < 1) { o.x = this.p[0][0]; o.z = this.p[0][1]; o.w = this.w[1] ?? 1.5; o.f = this.f[1] ?? 0; return o } if (d >= this.len) { o.x = this.p[n][0]; o.z = this.p[n][1]; o.w = this.w[n] ?? 1.5; o.f = this.f[n] ?? 0; return o } let lo = 0, hi = n; while (hi - lo > 1) { const m = (lo + hi) >> 1; s[m] <= d ? lo = m : hi = m } const l = s[hi] - s[lo] || 1, t = (d - s[lo]) / l; o.x = this.p[lo][0] + (this.p[hi][0] - this.p[lo][0]) * t; o.z = this.p[lo][1] + (this.p[hi][1] - this.p[lo][1]) * t; o.w = this.w[hi] ?? 1.5; o.f = this.f[hi] ?? 0; return o }
}
