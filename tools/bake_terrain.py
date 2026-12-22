"""Heights, lake bed and canopy: the shape of the valley as small files a browser can unpack."""
import gzip, json
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, gaussian_filter, binary_opening, binary_dilation, zoom
from geo import *


def osm():
    d = json.load(open(RAW / "osm.json"))["elements"]
    N = {}
    for e in d:
        if e["type"] == "node": N[e["id"]] = (e["lon"], e["lat"])
    ids = list(N); xs, ys = FROM_WGS.transform([N[i][0] for i in ids], [N[i][1] for i in ids])
    N = {i: (x, -y) for i, x, y in zip(ids, xs, ys)}
    W = {e["id"]: e for e in d if e["type"] == "way"}; R = [e for e in d if e["type"] == "relation"]
    P = [e for e in d if e["type"] == "node" and e.get("tags")]
    return N, W, R, P


def rings(rel, W, N, role="outer"):
    """Join a multipolygon's member ways into closed rings."""
    seg = [list(W[m["ref"]]["nodes"]) for m in rel["members"] if m["type"] == "way" and m["ref"] in W and (m["role"] or "outer") == role]
    out = []
    while seg:
        r = seg.pop()
        while r[0] != r[-1]:
            for i, s in enumerate(seg):
                if s[0] == r[-1]: r += s[1:]
                elif s[-1] == r[-1]: r += s[::-1][1:]
                elif s[-1] == r[0]: r = s[:-1] + r
                elif s[0] == r[0]: r = s[::-1][:-1] + r
                else: continue
                seg.pop(i); break
            else: break
        if len(r) > 3: out.append([N[i] for i in r if i in N])
    return out


def raster(polys, holes, region, n):
    x0, z0, s = REGIONS[region]; k = n / s; im = Image.new("L", (n, n)); d = ImageDraw.Draw(im)
    for p in polys: d.polygon([((x - x0) * k, (z - z0) * k) for x, z in p], fill=1)
    for p in holes: d.polygon([((x - x0) * k, (z - z0) * k) for x, z in p], fill=0)
    return np.asarray(im).astype(bool)


def pack(name, h, base, step):
    """16-bit heights: median-edge prediction, zigzag, byte planes, gzip. src/world/heights.ts undoes it."""
    a = np.clip(np.round((h - base) / step), 0, 65535).astype(np.int32)
    L = np.pad(a, ((0, 0), (1, 0)))[:, :-1]; U = np.pad(a, ((1, 0), (0, 0)))[:-1]; C = np.pad(a, ((1, 0), (1, 0)))[:-1, :-1]
    p = np.where(C >= np.maximum(L, U), np.minimum(L, U), np.where(C <= np.minimum(L, U), np.maximum(L, U), L + U - C))
    r = ((a - p + 32768) & 65535) - 32768; z = ((r << 1) ^ (r >> 31)).astype(np.uint16)
    b = gzip.compress((z & 255).astype(np.uint8).tobytes() + (z >> 8).astype(np.uint8).tobytes(), 9, mtime=0)
    (OUT / f"{name}.h16").write_bytes(b); print(name, a.shape, round(len(b) / 2**20, 2), "MB")
    return dict(size=a.shape[0], base=base, step=step)


def bed(water, res):
    """Nobody surveyed the lake floor for us: shelve gently, then drop off like the slopes above it."""
    d = distance_transform_edt(water) * res
    dep = np.where(d < 5, .22 * d, 1.1 + .52 * (d - 5)); return -np.minimum(dep, 55 + 20 * np.tanh(np.maximum(d - 110, 0) / 300))


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    N, W, R, P = osm(); meta = {}
    lakes = [r for r in R if r["tags"].get("natural") == "water"] ; ways = [w for w in W.values() if w.get("tags", {}).get("natural") == "water" and w["nodes"][0] == w["nodes"][-1]]
    main = [r for r in lakes if r["tags"].get("name") == "Hallstätter See"][0]
    out_, in_ = rings(main, W, N), rings(main, W, N, "inner"); print("lake rings", len(out_), len(in_))
    for region, n in (("core", 2048), ("valley", 2048), ("far", 1024)):
        t = np.load(RAW / f"g_dtm_{region}.npy"); m = t.shape[0]; res = REGIONS[region][2] / m
        lake = raster(out_, in_, region, m)
        flat = (np.abs(t) < .16) if region == "core" else (np.abs(t) < (.4 if region == "valley" else 3))
        water = (lake & flat) | (binary_dilation(lake, iterations=max(1, int(6 / res))) & flat)
        water = binary_opening(water, iterations=1) if region == "core" else water
        h = np.where(water, bed(water, res), np.maximum(t, .12 if region != "far" else -80))
        np.save(RAW / f"g_height_{region}.npy", h.astype(np.float32)); np.save(RAW / f"water_{region}.npy", water)
        k = m // n; hh = h.reshape(n, k, n, k).mean((1, 3)) if k > 1 else h
        base, stp = {"core": (-90., .02), "valley": (-90., .05), "far": (-120., .25)}[region]
        meta[region] = dict(zip(("x", "z", "extent"), REGIONS[region])) | pack(f"height_{region}", hh, base, stp)
        print(region, "water share", round(float(water.mean()), 3))
    # canopy height in quarter metres; buildings are taken out so houses do not sprout trees
    for region, f in (("valley", 4096),):
        c = np.maximum(np.load(RAW / f"g_dsm_{region}.npy") - np.load(RAW / f"g_dtm_{region}.npy"), 0); c[np.load(RAW / f"water_{region}.npy")] = 0
        b = Image.new("L", (f, f)); d = ImageDraw.Draw(b); x0, z0, s = REGIONS[region]; k = f / s
        for w in W.values():
            if "building" in w.get("tags", {}): d.polygon([((N[i][0] - x0) * k, (N[i][1] - z0) * k) for i in w["nodes"] if i in N], fill=1, outline=1)
        c[binary_dilation(np.asarray(b) > 0, iterations=1)] = 0
        c = np.clip(c, 0, 42); np.save(RAW / f"canopy_{region}.npy", c.astype(np.float32))
    (OUT / "terrain.json").write_text(json.dumps({"lakeLevel": LAKE_Y, "origin": [LAT0, LON0], "regions": meta}))
