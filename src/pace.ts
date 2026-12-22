// Keeps the picture fluid: picks a starting quality and then trades resolution for speed while it runs.
import { gl } from './gfx'
import type { Engine, Quality } from './engine'

/** A first guess from what the browser says about the machine. */
export function tier() {
  const touch = matchMedia('(pointer:coarse)').matches && !matchMedia('(pointer:fine)').matches, c = document.createElement('canvas').getContext('webgl2'), x = c?.getExtension('WEBGL_debug_renderer_info'), r = String(x ? c!.getParameter(x.UNMASKED_RENDERER_WEBGL) : c?.getParameter(c.RENDERER) || ''); c?.getExtension('WEBGL_lose_context')?.loseContext()
  if (/SwiftShader|llvmpipe|Basic Render/i.test(r)) return 'low'; if (touch) return /Apple GPU|Apple M/i.test(r) && Math.min(screen.width, screen.height) > 700 ? 'medium' : 'low'; if (/Apple|RTX|Radeon RX|GTX 1[06-9]|Arc/i.test(r)) return 'high'; if (/NVIDIA|GeForce|Quadro|Radeon/i.test(r)) return 'medium'; return /Intel/i.test(r) ? /Iris|Xe/i.test(r) ? 'medium' : 'low' : 'medium'
}

export class Pace {
  ms = 0; gpu = -1; private n = 0; private sum = 0; private wait = 3; private good = 0; private cap: number; private q: WebGLQuery[] = []; private busy: WebGLQuery | null = null; private x: any = null
  constructor(public E: Engine, public quality: Quality) { this.cap = quality.scale; this.x = gl.getExtension('EXT_disjoint_timer_query_webgl2') }
  /** Time the graphics card spends on a frame, where the browser tells. */
  begin() { if (!this.x || this.busy || this.q.length > 3) return; this.busy = gl.createQuery(); if (this.busy) gl.beginQuery(this.x.TIME_ELAPSED_EXT, this.busy) }
  end() { if (!this.busy) return; gl.endQuery(this.x.TIME_ELAPSED_EXT); this.q.push(this.busy); this.busy = null }
  private read() { const q = this.q[0]; if (!q || !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) return; this.q.shift(); if (!gl.getParameter(this.x.GPU_DISJOINT_EXT)) { const v = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; this.gpu = this.gpu < 0 ? v : this.gpu + (v - this.gpu) * .1 } gl.deleteQuery(q) }
  frame(dt: number) {
    this.read(); if (document.hidden || dt > .09) { this.n = this.sum = 0; return } this.n++; this.sum += dt; if (this.sum < 1.2) return; const ms = this.ms = this.sum / this.n * 1000; this.n = this.sum = 0; if ((this.wait -= 1.2) > 0) return; const E = this.E, s = E.scale; let to = s
    if (ms > 24) { to = Math.max(.42, s * Math.max(.72, Math.min(.92, Math.sqrt(19 / ms)))); if (to < s && this.good < 3) this.cap = Math.min(this.cap, s * .97); this.good = 0 } else if (ms < 18.5) { this.good++; const room = this.gpu > 0 && this.gpu < ms ? this.gpu < 10 : this.good > 6; if (room && this.good > 2 && s < this.cap - .01) to = Math.min(this.cap, s * 1.12) } else this.good = 0
    if (Math.abs(to - s) > .015) { E.scale = to; this.wait = 2.5; E.resize(gl.drawingBufferWidth, gl.drawingBufferHeight) }
  }
}
