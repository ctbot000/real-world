// Thin layer over three's WebGLRenderer: shared uniforms, one GLSL library, full-screen passes, render targets.
import * as THREE from 'three'
import { LIB, VERT_LIB } from './glsl'

export { THREE }
export type Uni = Record<string, { value: any }>

export let gl: WebGL2RenderingContext
export let renderer: THREE.WebGLRenderer

export function initGfx(canvas: HTMLCanvasElement) {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, depth: false, powerPreference: 'high-performance', reversedDepthBuffer: true, preserveDrawingBuffer: false })
  renderer.autoClear = false
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace
  renderer.info.autoReset = false
  gl = renderer.getContext() as WebGL2RenderingContext
  gl.getExtension('OES_texture_float_linear'); gl.getExtension('EXT_color_buffer_float'); gl.getExtension('EXT_color_buffer_half_float')
  return renderer
}
export const reversed = () => renderer.capabilities.reversedDepthBuffer

const v3 = (n: number) => Array.from({ length: n }, () => new THREE.Vector3())
/** Uniforms every material may read. Lights are already multiplied by the exposure. */
export const U = {
  uTime: { value: new THREE.Vector4() },            // animation s, frame, dt, -
  uRes: { value: new THREE.Vector2(1, 1) },
  uVP: { value: new THREE.Matrix4() }, uPrevVP: { value: new THREE.Matrix4() }, uInvVP: { value: new THREE.Matrix4() },
  uCam: { value: new THREE.Vector3() }, uCamDir: { value: new THREE.Vector3() },
  uExpo: { value: 1 },
  uKeyDir: { value: new THREE.Vector3(0, 1, 0) }, uKeyLow: { value: new THREE.Vector3() }, uKeyHigh: { value: new THREE.Vector3() },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uMoonDir: { value: new THREE.Vector3(0, -1, 0) }, uSunE: { value: 0 }, uMoonE: { value: 0 },
  uSH: { value: v3(9) }, uEnv: { value: null as THREE.Texture | null },
  uAir: { value: new THREE.Vector4(1, 0, 400, 0) },  // haze x clear air, valley haze per km, its scale height m, mist per km
  uMist: { value: new THREE.Vector4(60, 0, 0, 0) },  // mist top above lake, slope cling, wind drift x, z
  uShadow: { value: null as THREE.Texture | null }, uShadowM: { value: Array.from({ length: 4 }, () => new THREE.Matrix4()) }, uShadowT: { value: new THREE.Vector4() }, uShadowOn: { value: 0 },
  uTShadow: { value: null as THREE.Texture | null }, uCShadow: { value: null as THREE.Texture | null }, uCShadowT: { value: new THREE.Vector4(0, 0, 1, 1e9) },
  uFogA: { value: null as THREE.Texture | null }, uFogB: { value: null as THREE.Texture | null }, uFogP: { value: new THREE.Vector4(160, 96, 8, 8) },
  uH0: { value: null as THREE.Texture | null }, uH1: { value: null as THREE.Texture | null }, uH2: { value: null as THREE.Texture | null }, uReg: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
  uGeo: { value: null as THREE.Texture | null },     // valley: ground height, canopy height, sky visibility, water
  uCanopy: { value: null as THREE.Texture | null },
  uSeason: { value: new THREE.Vector4(1, 0, 0, 0) }, // leaf amount, autumn, spring, dry grass
  uSnow: { value: new THREE.Vector4(0, 0, 0, 0) },   // cover depth at the lake (m), at 2000 m (m), on branches 0..1, frost
  uWet: { value: new THREE.Vector4(0, 0, 0, 0) },    // wetness, rain, snowfall, cloud cover
  uWind: { value: new THREE.Vector4(1, 0, .3, 0) },  // direction x, z, strength 0..1, -
  uNight: { value: 0 }, uLamp: { value: null as THREE.Texture | null }, uLampE: { value: 0 }, uFlash: { value: 0 },
  uWan: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uWanC: { value: [new THREE.Vector3(), new THREE.Vector3()] }, // two lamps that travel: place and reach, colour
  uClip: { value: 0 },                               // 1 while drawing the mirrored world
  uNoise3: { value: null as THREE.Texture | null },
} satisfies Uni

const HEAD = 'precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DArray; precision highp sampler3D; precision highp sampler2DShadow; precision highp samplerCube;\n'
export interface MatOpts extends THREE.ShaderMaterialParameters { vs: string; fs: string; u?: Uni; def?: Record<string, string | number> }
export function material({ vs, fs, u, def, ...o }: MatOpts) {
  const d = Object.entries(def || {}).map(([k, v]) => `#define ${k} ${v}\n`).join('')
  const H = HEAD + (reversed() ? '#define REV 1\n' : '')
  const m = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ...U, ...(u || {}) }, vertexShader: H + d + LIB + VERT_LIB + vs, fragmentShader: H + d + LIB + fs, ...o })
  return m
}

// ---- full-screen passes
const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
export class Pass {
  mat: THREE.RawShaderMaterial; scene = new THREE.Scene(); u: Uni
  constructor(fs: string, u: Uni = {}, o: Partial<MatOpts> = {}) {
    this.mat = material({ vs: 'in vec3 position; out vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }', fs: 'in vec2 vUv;\n' + fs, u, depthTest: false, depthWrite: false, ...o })
    this.u = this.mat.uniforms; const m = new THREE.Mesh(tri, this.mat); m.frustumCulled = false; this.scene.add(m); this.scene.matrixWorldAutoUpdate = false
  }
  render(target: THREE.WebGLRenderTarget | null, layer = 0) { renderer.setRenderTarget(target, layer); renderer.render(this.scene, quadCam) }
}

export interface RTOpts { type?: THREE.TextureDataType; format?: THREE.PixelFormat; filter?: THREE.MagnificationTextureFilter; mips?: boolean; depth?: boolean; count?: number; wrap?: THREE.Wrapping; aniso?: number }
export function rt(w: number, h: number, o: RTOpts = {}) {
  const f = o.filter ?? THREE.LinearFilter
  const t = new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: o.type ?? THREE.HalfFloatType, format: o.format ?? THREE.RGBAFormat, minFilter: o.mips ? THREE.LinearMipmapLinearFilter : f, magFilter: f, generateMipmaps: !!o.mips, depthBuffer: !!o.depth, count: o.count ?? 1, wrapS: o.wrap ?? THREE.ClampToEdgeWrapping, wrapT: o.wrap ?? THREE.ClampToEdgeWrapping, anisotropy: o.aniso ?? 1 })
  if (o.depth) { const d = new THREE.DepthTexture(t.width, t.height, THREE.FloatType); d.format = THREE.DepthFormat; d.minFilter = d.magFilter = THREE.NearestFilter; t.depthTexture = d }
  return t
}
export function swap<T>(p: [T, T]) { const a = p[0]; p[0] = p[1]; p[1] = a }

/** A texture array filled from images, uploaded without passing through three's CPU copy. */
export function imageArray(images: ImageBitmap[], o: { srgb?: boolean; repeat?: boolean; aniso?: number; fmt?: 'rgba' | 'r' } = {}) {
  const { width: w, height: h } = images[0], t = gl.createTexture()!, L = Math.floor(Math.log2(Math.max(w, h))) + 1, r = o.fmt === 'r'
  renderer.state.activeTexture(gl.TEXTURE0); renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, t)
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4)
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, L, r ? gl.R8 : o.srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, w, h, images.length)
  images.forEach((im, i) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, w, h, 1, r ? gl.RED : gl.RGBA, gl.UNSIGNED_BYTE, im))
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY)
  const wrap = o.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, wrap)
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  const e = gl.getExtension('EXT_texture_filter_anisotropic'); if (e) gl.texParameterf(gl.TEXTURE_2D_ARRAY, e.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(o.aniso ?? 1, gl.getParameter(e.MAX_TEXTURE_MAX_ANISOTROPY_EXT)))
  renderer.state.unbindTexture(); const x = new THREE.ExternalTexture(t); (x as any).isRenderTargetTexture = false; return x as THREE.Texture
}
export function image2D(im: ImageBitmap, o: { srgb?: boolean; repeat?: boolean; aniso?: number } = {}) {
  const { width: w, height: h } = im, t = gl.createTexture()!
  renderer.state.activeTexture(gl.TEXTURE0); renderer.state.bindTexture(gl.TEXTURE_2D, t)
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4)
  gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(w, h))) + 1, o.srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, w, h); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, im); gl.generateMipmap(gl.TEXTURE_2D)
  const wrap = o.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  const e = gl.getExtension('EXT_texture_filter_anisotropic'); if (e && o.aniso) gl.texParameterf(gl.TEXTURE_2D, e.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(o.aniso, gl.getParameter(e.MAX_TEXTURE_MAX_ANISOTROPY_EXT)))
  renderer.state.unbindTexture(); return new THREE.ExternalTexture(t) as THREE.Texture
}
export function floatTex(data: Float32Array, w: number, h: number, fmt: THREE.PixelFormat = THREE.RedFormat) {
  const t = new THREE.DataTexture(data, w, h, fmt, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t
}
/** Read a small target back without stalling; resolves a few frames later. */
export async function readback(t: THREE.WebGLRenderTarget, out: Float32Array | Uint16Array) { await (renderer as any).readRenderTargetPixelsAsync(t, 0, 0, t.width, t.height, out); return out }
