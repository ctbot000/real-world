// Height maps are gzip'd residuals against the median-edge (LOCO-I) predictor, low bytes first, then high bytes.
self.onmessage = async (e: MessageEvent) => {
  const { url, size: n, base, step } = e.data, r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`)
  let b = new Uint8Array(await r.arrayBuffer())
  // some servers unpack .gz-like files on the way; only inflate when the gzip magic is still there
  if (b[0] === 31 && b[1] === 139) b = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
  const N = n * n, v = new Uint16Array(N), out = new Float32Array(N)
  for (let j = 0, i = 0; j < n; j++) for (let x = 0; x < n; x++, i++) {
    const z = b[i] | b[i + N] << 8, L = x ? v[i - 1] : 0, U = j ? v[i - n] : 0, C = x && j ? v[i - n - 1] : 0
    const p = C >= (L > U ? L : U) ? (L < U ? L : U) : C <= (L < U ? L : U) ? (L > U ? L : U) : L + U - C
    v[i] = ((z >> 1) ^ -(z & 1)) + p; out[i] = base + v[i] * step
  }
  ;(self as any).postMessage(out, [out.buffer])
}
