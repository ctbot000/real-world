// Loading and decoding of everything in public/data.
import { REG } from './place'
export const base = (import.meta as any).env?.BASE_URL ?? '/'
export const url = (f: string) => `${base}data/${f}`
let done = 0, total = 0; export let onProgress = (_: number) => {}
export const setProgress = (f: (n: number) => void) => { onProgress = f }
async function track<T>(p: Promise<T>) { total++; const r = await p; done++; onProgress(done / total); return r }
const get = async (f: string) => { const r = await fetch(url(f)); if (!r.ok) throw new Error(`${f}: ${r.status}`); return r }
export const json = <T = any>(f: string) => track(get(f).then(r => r.json() as Promise<T>))
export const bin = (f: string) => track(get(f).then(r => r.arrayBuffer()))
const RAW: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }
export const image = (f: string) => track(get(f).then(r => r.blob()).then(b => createImageBitmap(b, RAW)))
/** A vertical strip of square tiles, optionally shrunk. */
export async function strip(f: string, size?: number) {
  const im = await image(f), w = im.width, n = Math.round(im.height / w)
  const o = await Promise.all(Array.from({ length: n }, (_, i) => createImageBitmap(im, 0, i * w, w, w, size && size < w ? { ...RAW, resizeWidth: size, resizeHeight: size, resizeQuality: 'high' } : RAW))); im.close(); return o
}

const worker = () => new Worker(new URL('./heights.worker.ts', import.meta.url), { type: 'module' })
export function heights(name: string, r: { size: number; base: number; step: number }) {
  return track(new Promise<Float32Array>((ok, no) => { const w = worker(); w.onmessage = e => { ok(e.data); w.terminate() }; w.onerror = e => no(new Error('height decoder: ' + e.message)); w.postMessage({ url: new URL(url(`height_${name}.h16`), location.href).href, ...r }) }))
}

export interface HeightField { x: number; z: number; extent: number; size: number; data: Float32Array }
export let field: HeightField[] = []
export const setFields = (f: HeightField[]) => { field = f }
/** Bare ground height at a point, metres above the lake (negative under water). */
export function groundY(x: number, z: number): number {
  for (let k = 0; k < field.length; k++) {
    const f = field[k], u = (x - f.x) / f.extent * f.size - .5, v = (z - f.z) / f.extent * f.size - .5
    if (u < 0 || v < 0 || u >= f.size - 1 || v >= f.size - 1) continue
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, o = j * f.size + i, d = f.data
    return (d[o] * (1 - a) + d[o + 1] * a) * (1 - b) + (d[o + f.size] * (1 - a) + d[o + f.size + 1] * a) * b
  }
  return 0
}
export function groundN(x: number, z: number, e = 2, o = { x: 0, y: 1, z: 0 }) { const a = groundY(x + e, z) - groundY(x - e, z), b = groundY(x, z + e) - groundY(x, z - e), l = Math.hypot(a, b, 2 * e); o.x = -a / l; o.y = 2 * e / l; o.z = -b / l; return o }
export { REG }
