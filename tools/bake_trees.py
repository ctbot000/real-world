"""Every tree the laser saw in the village region, plus canopy maps for the forests beyond."""
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, maximum_filter, zoom, minimum_filter, map_coordinates
from geo import *
from bake_albedo import Y, step

n = 2048; x0, z0, size = REGIONS["core"]


def conifer(a, chm, sig):
    """Spruce is darker and bluer than beech and maple in the summer photo."""
    b = np.stack([gaussian_filter(a[..., i], sig) for i in range(3)], -1); l = b @ Y; g = b[..., 1] / (b[..., 0] + 1e-3)
    f = chm > 6; s = -(np.log(l + 1e-3) - np.median(np.log(l[f] + 1e-3))) / .32 - (g - np.median(g[f])) / .16
    return step(-1.1, 1.1, s)


if __name__ == "__main__":
    c = np.load(RAW / "canopy_core.npy"); a = np.load(RAW / "albedo_core.npy").astype(np.float32).reshape(n, 2, n, 2, 3).mean((1, 3))
    s = gaussian_filter(c, .75); con = conifer(a, c, 1.6)
    peak = np.zeros_like(c, bool)
    for lo, hi, w in ((2.2, 9, 3), (9, 18, 5), (18, 60, 7)): peak |= (s == maximum_filter(s, w)) & (c > lo * .9) & (s > lo) & (s <= hi)
    r, q = np.nonzero(peak); hgt = maximum_filter(c, 3)[r, q]
    # crown radius: distance at which the canopy has dropped by a third, looked up on rings
    rad = np.full(len(r), .0); open_ = np.ones(len(r), bool); an = np.linspace(0, 2 * np.pi, 12, endpoint=False)
    for d in np.arange(1., 7.1, .5):
        v = np.mean([map_coordinates(s, [r + d * np.sin(t), q + d * np.cos(t)], order=1, mode="nearest") for t in an], 0)
        open_ &= v > .62 * hgt; rad[open_] = d
    rad = np.clip(rad + .7, .8, 6.5) * np.where(con[r, q] > .5, .82, 1.08)
    lum = np.log((np.stack([gaussian_filter(a[..., i], 1.2) for i in range(3)], -1) @ Y)[r, q] + 1e-3); lum -= np.median(lum)
    X, Z = q + .5, r + .5; rng = np.random.default_rng(7)
    X = X + rng.uniform(-.35, .35, len(X)); Z = Z + rng.uniform(-.35, .35, len(Z))
    out = np.zeros(len(r), dtype=[("x", "<u2"), ("z", "<u2"), ("h", "u1"), ("r", "u1"), ("c", "u1"), ("l", "u1")])
    out["x"], out["z"] = (X * 31.9).astype(int), (Z * 31.9).astype(int)
    out["h"], out["r"] = np.clip(hgt * 5, 8, 255), np.clip(rad * 30, 10, 255)
    out["c"], out["l"] = con[r, q] * 255, np.clip(128 + lum * 90, 0, 255)
    o = np.lexsort((out["x"] // 2048, out["z"] // 2048)); out = out[o]
    (OUT / "trees_core.bin").write_bytes(out.tobytes()); print("trees", len(out), "conifer share", round(float((con[r, q] > .5).mean()), 2), "height pct", np.percentile(hgt, [10, 50, 90]), "radius", np.percentile(rad, [10, 50, 90]))
    c = np.load(RAW / "canopy_valley.npy"); a = np.load(RAW / "albedo_valley.npy").astype(np.float32)
    con = conifer(a, c, 1.2).reshape(1024, 4, 1024, 4).mean((1, 3))
    Image.fromarray((con * 255).astype(np.uint8)).save(OUT / "conifer.webp", quality=72, method=6)
    Image.fromarray((np.clip(c / 42, 0, 1) * 255).astype(np.uint8)).save(OUT / "canopy.webp", quality=62, method=6)
