"""Read the needed windows of BEV's 1 m laser DTM/DSM (CC BY 4.0) over HTTP range requests."""
import concurrent.futures as cf, sys
import numpy as np, rasterio
from rasterio.windows import Window
from geo import REGIONS, TO_3035, RAW

URL = "/vsicurl/https://data.bev.gv.at/download/ALS/{k}/20190915/CRS3035RES50000mN2700000E{e}.tif"
LEVEL = {"core": 0, "valley": 2, "far": 5}      # overview level: 1 m, 4 m, 32 m
ENV = dict(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_MULTIPLEX="YES", GDAL_HTTP_VERSION="2",
           CPL_VSIL_CURL_CHUNK_SIZE="262144", VSI_CACHE="TRUE", GDAL_HTTP_MERGE_CONSECUTIVE_RANGES="YES",
           GDAL_HTTP_MAX_RETRY="5", GDAL_HTTP_RETRY_DELAY="1", GDAL_CACHEMAX=256)


def bounds(region):
    x0, z0, s = REGIONS[region]
    xs = np.linspace(x0, x0 + s, 30); zs = np.linspace(z0, z0 + s, 30)
    X, Z = np.meshgrid(xs, zs)
    E, N = TO_3035.transform(X.ravel(), -Z.ravel())
    return E.min(), N.min(), E.max(), N.max()


def read(kind, region):
    lvl = LEVEL[region]; res = 2 ** lvl; pad = 8 * res
    e0, n0, e1, n1 = bounds(region)
    e0 = np.floor((e0 - pad) / res) * res; n1 = np.ceil((n1 + pad) / res) * res
    w = int(np.ceil((e1 + pad - e0) / res)); h = int(np.ceil((n1 - (n0 - pad)) / res))
    out = np.full((h, w), np.nan, np.float32)
    jobs = []
    for tile in (4550000, 4600000):
        te0, tn1 = tile, 2750000
        c0 = max(0, int((te0 - e0) / res)); c1 = min(w, int((te0 + 50000 - e0) / res))
        r0 = max(0, int((n1 - tn1) / res)); r1 = min(h, int((n1 - 2700000) / res))
        if c1 <= c0 or r1 <= r0: continue
        step = 512
        for r in range(r0, r1, step):
            for c in range(c0, c1, step):
                jobs.append((tile, r, c, min(step, r1 - r), min(step, c1 - c)))

    def one(j):
        tile, r, c, hh, ww = j
        with rasterio.Env(**ENV):
            kw = {} if lvl == 0 else {"overview_level": lvl - 1}
            with rasterio.open(URL.format(k=kind, e=tile), **kw) as ds:
                ox = (e0 + c * res - ds.transform.c) / ds.transform.a
                oy = (n1 - r * res - ds.transform.f) / ds.transform.e
                win = Window(round(ox), round(oy), ww, hh)
                a = ds.read(1, window=win, boundless=True, fill_value=np.nan).astype(np.float32)
                if ds.nodata is not None: a[a == ds.nodata] = np.nan
                a[(a < -100) | (a > 5000)] = np.nan
                return r, c, a

    with cf.ThreadPoolExecutor(12) as ex:
        for r, c, a in ex.map(one, jobs):
            out[r:r + a.shape[0], c:c + a.shape[1]] = a
    np.savez(RAW / f"{kind}_{region}.npz", z=out, e0=e0, n1=n1, res=res)
    print(kind, region, out.shape, "nan", float(np.isnan(out).mean()), np.nanmin(out), np.nanmax(out), flush=True)


if __name__ == "__main__":
    RAW.mkdir(parents=True, exist_ok=True)
    read(sys.argv[1], sys.argv[2])
