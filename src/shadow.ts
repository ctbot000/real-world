// Sun (or moon) shadows of houses, trees and people: four cascades in one 4096 px atlas.
import { THREE, U, material, renderer, reversed } from './gfx'

export const SPLIT = [26, 95, 360, 1500]
export class Shadows {
  target: THREE.WebGLRenderTarget; scene = new THREE.Scene(); cams = SPLIT.map(() => new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)); n: number; frame = 0; tile = 2048; dirty = true
  constructor(size = 4096) {
    this.n = size; this.tile = size / 2
    const t = this.target = new THREE.WebGLRenderTarget(size, size, { type: THREE.UnsignedByteType, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false })
    const d = new THREE.DepthTexture(size, size, THREE.FloatType); d.format = THREE.DepthFormat; d.compareFunction = reversed() ? THREE.GreaterEqualCompare : THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; t.depthTexture = d; t.scissorTest = true
    U.uShadow.value = d; this.scene.matrixWorldAutoUpdate = false
  }
  add(o: THREE.Object3D, from = 0, to = 3) { o.layers.disableAll(); for (let i = from; i <= to; i++) o.layers.enable(i); o.frustumCulled = false; this.scene.add(o); return o }
  update(cam: THREE.PerspectiveCamera, before: (i: number, c: THREE.OrthographicCamera) => void) {
    const key = U.uKeyDir.value, on = key.y > .01 && (U.uKeyLow.value.x + U.uKeyHigh.value.x) > 1e-5; U.uShadowOn.value = on ? 1 : 0; if (!on) return
    const f = this.frame++, up = Math.abs(key.y) > .98 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), inv = new THREE.Matrix4(), c = new THREE.Vector3(), th = Math.tan(cam.fov * Math.PI / 360), k2 = th * th * (1 + cam.aspect * cam.aspect), fwd = cam.getWorldDirection(new THREE.Vector3())
    for (let i = 0; i < 4; i++) {
      if (!this.dirty && (i === 2 && f % 2 !== 0 || i === 3 && f % 4 !== 1)) continue
      // smallest sphere around the slice of the view that this cascade serves
      const n = i ? SPLIT[i - 1] * .85 : .2, a = SPLIT[i], mid = Math.min(a, (n + a) / 2 * (1 + k2)), r = Math.ceil(Math.max(Math.hypot(a - mid, a * Math.sqrt(k2)), Math.hypot(mid - n, n * Math.sqrt(k2))))
      c.copy(cam.position).addScaledVector(fwd, mid); const q = this.cams[i]; q.left = q.bottom = -r; q.right = q.top = r; q.near = 1; q.far = r * 2 + 900
      const cell = 2 * r / this.tile; q.position.set(0, 0, 0); q.up.copy(up); q.lookAt(-key.x, -key.y, -key.z); q.updateMatrixWorld(); inv.copy(q.matrixWorld).invert(); c.applyMatrix4(inv); c.x = Math.round(c.x / cell) * cell; c.y = Math.round(c.y / cell) * cell; c.applyMatrix4(q.matrixWorld)
      q.position.copy(c).addScaledVector(key, r + 880); (q as any)._reversedDepth = reversed(); q.updateProjectionMatrix(); q.updateMatrixWorld(); q.matrixWorldInverse.copy(q.matrixWorld).invert(); q.layers.set(i)
      const m = U.uShadowM.value[i].multiplyMatrices(q.projectionMatrix, q.matrixWorldInverse); const z = reversed() ? [1, 0] : [.5, .5]; m.premultiply(new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, z[0], z[1], 0, 0, 0, 1)); U.uShadowT.value.setComponent(i, cell)
      const t = this.target, x = (i & 1) * this.tile, y = (i >> 1) * this.tile; t.viewport.set(x, y, this.tile, this.tile); t.scissor.copy(t.viewport); before(i, q); renderer.setRenderTarget(t); renderer.clear(true, true, false); renderer.render(this.scene, q)
    }
    this.dirty = false
  }
}
/** Depth-only material; `cut` may discard. */
export const depthMat = (vs: string, cut = '', u: any = {}, o: any = {}) => material({ vs, fs: `${cut ? cut.split('//MAIN')[0] : ''} out vec4 o; void main(){ ${cut ? cut.split('//MAIN')[1] ?? '' : ''} o=vec4(1.); }`, u: { ...u, uShadow: { value: null } }, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1.6, polygonOffsetUnits: 2, ...o })
