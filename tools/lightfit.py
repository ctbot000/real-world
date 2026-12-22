"""Find the sun position baked into the aerial photo, by matching it against laser-surface shading."""
import sys
import numpy as np
from geo import *


def shade(h, res, az, el):
    """Lambert term and cast shadows of a height field for a sun at azimuth/elevation (degrees)."""
    gz, gx = np.gradient(h, res)
    a, e = np.radians(az), np.radians(el)
    s = np.array([np.sin(a) * np.cos(e), np.sin(e), -np.cos(a) * np.cos(e)])     # x east, y up, z south
    n = np.sqrt(gx * gx + gz * gz + 1)
    ndl = np.maximum((-gx * s[0] + s[1] - gz * s[2]) / n, 0)
    # sweep the horizon: a texel is dark when something toward the sun rises above the ray
    lit = np.ones_like(h, bool); hh = h.copy(); m = max(abs(s[0]), abs(s[2])); dx, dz = s[0] / m, s[2] / m
    rise = s[1] / m * res; N = h.shape[0]
    top = h.max()
    jj, ii = np.meshgrid(np.arange(N), np.arange(N))
    k = 1
    while k < N and k * rise < top - h.min():
        x = np.clip(np.rint(jj + dx * k).astype(int), 0, N - 1); y = np.clip(np.rint(ii + dz * k).astype(int), 0, N - 1)
        lit &= h[y, x] <= h + k * rise + .3
        k += 1 if k < 40 else max(1, k // 24)
    return ndl * lit


if __name__ == "__main__":
    for region, f, res in (("core", 2, 2.0), ("valley", 8, 32.0)):
        h = np.load(RAW / f"g_dsm_{region}.npy"); n = h.shape[0]
        h = h[::f, ::f]; m = h.shape[0]
        o = np.load(RAW / f"ortho_{region}.npy", mmap_mode="r"); k = o.shape[0] // m
        lum = np.asarray(o[k // 2::k, k // 2::k]).astype(np.float32).mean(2)
        X, Z = grid(region, m); ok = (h > 3) & ((Z < 4100) if region == "valley" else True)
        lum = (lum / 255) ** 2.2
        best = []
        for az in range(100, 261, 10):
            for el in range(25, 66, 8):
                s = shade(h, res, az, el); best.append((np.corrcoef(s[ok], lum[ok])[0, 1], az, el))
        best.sort(reverse=True); print(region, m, [(round(float(c), 3), a, e) for c, a, e in best[:6]], flush=True)
