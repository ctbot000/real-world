"""Mosaic basemap.at orthophoto tiles (CC BY 4.0) and resample them into the local frame."""
import concurrent.futures as cf, io, math, sys, urllib.request
import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates
from geo import REGIONS, TO_WGS, RAW, grid

URL = "https://mapsneu.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/{z}/{y}/{x}.jpeg"
UA = {"User-Agent": "Mozilla/5.0 (compatible; world-builder/1.0)"}


def px(lon, lat, z):
    n = 256 * 2 ** z
    s = np.sin(np.radians(lat))
    return (lon + 180) / 360 * n, (0.5 - np.log((1 + s) / (1 - s)) / (4 * math.pi)) * n


def tile(a):
    z, x, y = a
    f = RAW / "tiles" / f"{z}_{x}_{y}.jpg"
    if not f.exists():
        for k in range(5):
            try:
                b = urllib.request.urlopen(urllib.request.Request(URL.format(z=z, x=x, y=y), headers=UA), timeout=25).read()
                Image.open(io.BytesIO(b)).verify(); f.write_bytes(b); break
            except Exception as e:
                if k == 4: print("fail", a, e, flush=True); return x, y, None
    return x, y, np.asarray(Image.open(f).convert("RGB"))


def run(region, z, n):
    X, Z = grid(region, n)
    lon, lat = TO_WGS.transform(X, -Z)
    U, V = px(lon, lat, z)
    x0, x1 = int(U.min() // 256), int(U.max() // 256); y0, y1 = int(V.min() // 256), int(V.max() // 256)
    M = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256, 3), np.uint8)
    jobs = [(z, x, y) for y in range(y0, y1 + 1) for x in range(x0, x1 + 1)]
    print(region, "tiles", len(jobs), M.shape, flush=True)
    with cf.ThreadPoolExecutor(10) as ex:
        for x, y, a in ex.map(tile, jobs):
            if a is not None: M[(y - y0) * 256:(y - y0 + 1) * 256, (x - x0) * 256:(x - x0 + 1) * 256] = a
    out = np.empty((n, n, 3), np.uint8)
    for c in range(3):
        out[..., c] = np.clip(map_coordinates(M[..., c], [V - y0 * 256 - .5, U - x0 * 256 - .5], order=1, mode="nearest", output=np.float32), 0, 255)
    np.save(RAW / f"ortho_{region}.npy", out)
    Image.fromarray(out).resize((1024, 1024), Image.LANCZOS).save(RAW / f"ortho_{region}_preview.jpg", quality=88)
    print(region, "done", flush=True)


if __name__ == "__main__":
    (RAW / "tiles").mkdir(parents=True, exist_ok=True)
    run(sys.argv[1], int(sys.argv[2]), int(sys.argv[3]))
