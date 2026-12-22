"""Turn aerial photos into albedo: haze removed, baked sunlight divided out, and every flight
strip brought to the same colours by matching forest, meadow and rock separately."""
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, gaussian_filter1d, zoom
from geo import *
from lightfit import shade

SUN = (173.0, 43.0)                                    # from lightfit.py
RATIO = np.array([3.6, 2.6, 1.7], np.float32)          # sunlight : skylight in the photo, per channel
HAZE = np.array([.0080, .0140, .0215], np.float32)     # light scattered by the air below the plane, central flight
FOREST = np.array([.040, .060, .024]); MEADOW = np.array([.105, .152, .046])
ROCK = np.array([.36, .345, .315])
lin = lambda a: np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
srgb = lambda a: np.where(a <= .0031308, a * 12.92, 1.055 * np.clip(a, 0, None) ** (1 / 2.4) - .055)
step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
Y = np.array([.25, .65, .10], np.float32)


def fit_size(a, n):
    m = a.shape[0]
    if m == n: return a
    if m > n: k = m // n; return a[:n * k, :n * k].reshape(n, k, n, k).mean((1, 3))
    return zoom(a, n / m, order=1)


def load(region, n):
    o = np.load(RAW / f"ortho_{region}.npy", mmap_mode="r"); k = o.shape[0] // n
    L = lin(np.arange(256) / 255.).astype(np.float32); out = np.zeros((n, n, 3), np.float32)
    for r in range(0, n, 256):
        b = L[np.asarray(o[r * k:(r + 256) * k])]
        out[r:r + 256] = b.reshape(b.shape[0] // k, k, n, k, 3).mean((1, 3))
    return out


def albedo(region, n):
    a = load(region, n); x0, z0, size = REGIONS[region]
    t = np.load(RAW / f"g_dtm_{region}.npy"); d = np.load(RAW / f"g_dsm_{region}.npy")
    chm = np.maximum(fit_size(d, n) - fit_size(t, n), 0); y = fit_size(t, n); chm = gaussian_filter(chm, .8)
    # terrain light only: single trees never line up with their own photo shadows, and look right left in
    m = 1024; tt = gaussian_filter(fit_size(t, m), 1.0); s = gaussian_filter(shade(tt, size / m, *SUN), 1.5)
    light = np.clip((1 + zoom(s, n / m, order=1)[..., None] * RATIO) / (1 + .62 * RATIO), .42, 1.6)
    z = z0 + (np.arange(n) + .5) * size / n; out = np.empty_like(a); land = y > .3
    for lo, hi in ((-1e9, -11720), (-11720, 4300), (4300, 1e9)):
        r = np.nonzero((z >= lo) & (z < hi))[0]
        if not len(r): continue
        r = slice(r[0], r[-1] + 1); A = a[r]; L = light[r]; C = chm[r]; ok = land[r] & (s[::1].mean() >= 0)
        # Two anchors per flight, forest and bare limestone: each channel's gain slides from one to the other
        # with brightness, so haze and colour cast go away and no channel can be pushed below zero.
        A = np.clip(A - (HAZE if lo < 0 and hi > 0 else HAZE * .15), .001, None) / L
        lum = A @ Y; f = np.median(A[(C > 6) & ok], 0)
        q = np.percentile(lum[ok & (C < 1)], [90, 97]); w = np.median(A[ok & (C < 1) & (lum > q[0]) & (lum < q[1])], 0)
        gf, gr = FOREST / f, ROCK * (1.12 if lo > 0 else .95) / w
        u = np.clip(np.log(lum / (f @ Y)) / np.log((w @ Y) / (f @ Y)), 0, 1)[..., None]
        out[r] = A * np.exp(np.log(gf) * (1 - u) + np.log(gr) * u)
        print(region, f"{lo:.0f}", "forest", np.round(f, 4), "rock", np.round(w, 4), "gain", np.round(gf, 2), np.round(gr, 2), flush=True)
    # feather what is left of the step between flights
    px = size / n; w = int(400 / px)
    for e in (-11720., 4300.):
        i = int(round((e - z0) / px))
        if not w < i < n - w: continue
        up = gaussian_filter1d(np.log(out[i - w:i - 6]).mean(0), 500 / px, axis=0); dn = gaussian_filter1d(np.log(out[i + 6:i + w]).mean(0), 500 / px, axis=0)
        q = np.arange(n) - i; ramp = np.exp(-np.abs(q) * px / 900) * np.where(q < 0, .5, -.5)
        out *= np.exp(ramp[:, None, None] * (dn - up)[None])
    l = out @ Y; green = out[..., 1] / (out[..., 0] + 1e-3)
    wm = step(1.12, 1.3, green) * step(2.2, .8, chm) * step(.06, .10, l) * land
    sel = (wm > .8) & (y < 400)
    if sel.sum() > 500:
        g = MEADOW / np.median(out[sel], 0); print(region, "meadow gain", np.round(g, 2), flush=True)
        out *= 1 + wm[..., None] * (g - 1)
    l = out @ Y; out = np.clip(l[..., None] + (out - l[..., None]) * 1.04, .003, .85)
    wf = step(1.5, 5, chm) * land; wr = (1 - wf) * step(1.16, 1.02, green) * land
    return out.astype(np.float32), wf, wr, y


if __name__ == "__main__":
    region, n = sys.argv[1], int(sys.argv[2])
    a, wf, wr, y = albedo(region, n)
    np.save(RAW / f"albedo_{region}.npy", a.astype(np.float16)); np.save(RAW / f"class_{region}.npy", (np.stack([wf, wr], -1) * 255).astype(np.uint8))
    v = (srgb(a) * 255).clip(0, 255).astype(np.uint8)
    Image.fromarray(v).resize((1000, 1000), Image.LANCZOS).save(RAW / f"albedo_{region}.jpg", quality=88)
    if region == "core": Image.fromarray(v[700:1300, 1180:1780]).resize((1000, 1000)).save(RAW / "albedo_core_crop.jpg", quality=88)
