"""Real houses: footprints from the street map, roof shapes fitted to the laser surface."""
import json, math
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import map_coordinates
from shapely.geometry import Polygon, Point
from geo import *
from bake_terrain import osm
from bake_albedo import srgb, Y

KIND = dict(house=0, church=1, chapel=2, garage=3, barn=4, boathouse=5, hotel=6, shop=7, station=8, public=9, industrial=10, hut=11, roof=12, castle=13)
cx0, cz0, cs = REGIONS["core"]; vx0, vz0, vs = REGIONS["valley"]
D = {r: (np.load(RAW / f"g_dsm_{r}.npy"), np.load(RAW / f"g_height_{r}.npy"), np.load(RAW / f"water_{r}.npy")) for r in ("core", "valley")}
ALB = {"core": np.load(RAW / "albedo_core.npy", mmap_mode="r"), "valley": np.load(RAW / "albedo_valley.npy", mmap_mode="r")}


def look(a, region, x, z, order=1):
    x0, z0, s = REGIONS[region]; k = a.shape[0] / s
    return map_coordinates(a, [(np.asarray(z) - z0) * k - .5, (np.asarray(x) - x0) * k - .5], order=order, mode="nearest")


def kind(t, wet, area):
    b = t.get("building"); n = t.get("name", "")
    if n in ("Schloss Grub", "Rudolfsturm"): return "castle"
    if b in ("church", "cathedral") or "kirche" in n.lower() and t.get("amenity") == "place_of_worship": return "church"
    if b == "chapel" or "kapelle" in n.lower(): return "chapel"
    if b in ("garage", "garages", "carport"): return "garage"
    if b in ("roof",): return "roof"
    if wet > .45 and area < 160 or b == "boathouse": return "boathouse"
    if b in ("barn", "farm_auxiliary", "stable", "cowshed", "shed"): return "barn"
    if b in ("hut", "cabin") or area < 26: return "hut"
    if b == "train_station": return "station"
    if b == "hotel" or t.get("tourism") in ("hotel", "guest_house"): return "hotel"
    if b in ("retail", "commercial", "supermarket", "kiosk") or "shop" in t or t.get("amenity") in ("restaurant", "cafe", "fast_food"): return "shop"
    if b in ("industrial", "warehouse", "hangar"): return "industrial"
    if b in ("school", "public", "government", "fire_station", "kindergarten", "transportation", "service", "dormitory") or t.get("tourism") == "museum": return "public"
    return "house"


def orient(p):
    """Dominant wall direction, folded into a right angle and weighted by wall length."""
    e = np.diff(np.vstack([p, p[:1]]), axis=0); L = np.hypot(e[:, 0], e[:, 1]); a = np.arctan2(e[:, 1], e[:, 0])
    return math.atan2((L ** 1.5 * np.sin(4 * a)).sum(), (L ** 1.5 * np.cos(4 * a)).sum()) / 4


def rects(q, area):
    """Cover a footprint with a few overlapping rectangles; crossing gables then form the valleys by themselves."""
    lo, hi = q.min(0), q.max(0); w, d = hi - lo
    if area / (w * d) > .84 or min(w, d) < 4.5:
        k = math.sqrt(area / (w * d)); c = np.array(Polygon(q).centroid.coords[0]) * .5 + (lo + hi) / 4
        return [(c[0] - w * k / 2, c[1] - d * k / 2, c[0] + w * k / 2, c[1] + d * k / 2)]
    g = max(.75, max(w, d) / 44); nx, ny = max(3, int(round(w / g))), max(3, int(round(d / g))); gx, gy = w / nx, d / ny
    im = Image.new("L", (nx * 4, ny * 4)); ImageDraw.Draw(im).polygon([((x - lo[0]) / gx * 4, (y - lo[1]) / gy * 4) for x, y in q], fill=255)
    M = np.asarray(im.reduce(4)) > 130; left = M.copy(); tot = M.sum(); out = []
    while left.sum() > .07 * tot and len(out) < 6:
        P = np.pad(np.cumsum(np.cumsum(left, 0), 1), ((1, 0), (1, 0))); best = (0,)
        for i in range(nx):
            full = np.ones(ny, bool)
            for j in range(i, nx):
                full &= M[:, j]
                if not full.any(): break
                e = np.flatnonzero(np.diff(np.r_[0, full.view(np.int8), 0]))
                for a, b in zip(e[::2], e[1::2]):
                    s = P[b, j + 1] - P[a, j + 1] - P[b, i] + P[a, i]; sz = (j + 1 - i) * (b - a)
                    v = s + .15 * sz
                    if v > best[0]: best = (v, i, a, j + 1, b, s)
        if best[0] == 0 or best[5] * gx * gy < 7: break
        _, i, a, j, b, _ = best; left[a:b, i:j] = False
        out.append((lo[0] + i * gx, lo[1] + a * gy, lo[0] + j * gx, lo[1] + b * gy))
    return out or [(*lo, *hi)]


def roof(region, C, S, r, base, flatish):
    """Fit gable direction, ridge, eaves and hipped ends to the surface points inside one rectangle."""
    u0, v0, u1, v1 = r; w, d = u1 - u0, v1 - v0; dsm = D[region][0]
    world = lambda u, v: (C * u - S * v, S * u + C * v)
    if region != "core" or min(w, d) < 3.2:
        x, z = world((u0 + u1) / 2 + np.linspace(-.35, .35, 5)[:, None] * w, (v0 + v1) / 2 + np.linspace(-.35, .35, 5)[None] * d)
        top = float(np.percentile(look(dsm, region, x, z), 88)) - base; lim = (2.6, 14) if region != "core" else (2.2, 22)
        top = float(np.clip(top + (0 if region == "core" else 1.0), *lim)); s = min(w, d); rise = min(.42 * s, .45 * top) * (0 if flatish else 1)
        return (w >= d, base + max(top - rise, 1.9), base + max(top, 2.3), 0, 0, 0, 1.)
    m = .45; uu = np.arange(u0 + m, u1 - m + .01, .5); vv = np.arange(v0 + m, v1 - m + .01, .5); U, V = np.meshgrid(uu, vv)
    H = look(dsm, region, *world(U, V)); lo = np.percentile(H, 4); H = np.clip(H, lo, None)
    best = None
    for along in (True, False):
        A, B, a0, a1, b0, b1 = (U, V, u0, u1, v0, v1) if along else (V, U, v0, v1, u0, u1)
        half = (b1 - b0) / 2; mid = (b0 + b1) / 2; inner = (A > a0 + .18 * (a1 - a0)) & (A < a1 - .18 * (a1 - a0))
        for off in (-.12, 0, .12):
            t = np.abs(B - mid - off * half); X = t[inner]; h = H[inner]; k = np.ones_like(X)
            for _ in range(4):
                W = np.average(X, weights=k); q = np.average(h, weights=k); s = -(k * (X - W) * (h - q)).sum() / ((k * (X - W) ** 2).sum() + 1e-6); e = h - (q - s * (X - W)); k = 1 / (1 + (e / .5) ** 2)
            R = q + s * W; err = float(np.sqrt(np.average(np.minimum(np.abs(e), 1.5) ** 2)))
            err *= 1 if along == (w >= d) else 1.06
            if best is None or err < best[0]: best = (err, along, R, s, half, off, A, B, a0, a1, mid)
    err, along, R, s, half, off, A, B, a0, a1, mid = best
    if s < .16 or flatish: t = float(np.median(H)); return (along, max(t - .25, base + 2), max(t, base + 2.2), 0, 0, 1, err)
    E = R - s * half; E = max(E, base + 1.7); R = max(R, E + .3); hips = []
    for end, sg in ((a0, 1), (a1, -1)):
        near = (np.abs(A - end) < 1.4) & (np.abs(B - mid) < max(.8, .22 * half)); drop = R - (np.median(H[near]) if near.any() else R)
        hips.append(float(np.clip((drop - .9) / max(R - E, .5), 0, 1)))
    return (along, E, R, *hips, 0, err)


if __name__ == "__main__":
    N, W, REL, P = osm(); rows, info, errs = [], [], []
    for w in W.values():
        t = w.get("tags") or {}
        if t.get("building") in (None, "no", "ruins", "demolished"): continue
        p = np.array([N[i] for i in w["nodes"][:-1] if i in N])
        if len(p) < 3: continue
        poly = Polygon(p).buffer(0)
        if poly.is_empty or poly.geom_type != "Polygon" or poly.area < 7: continue
        p = np.array(poly.simplify(.35).exterior.coords)[:-1]; c = np.array(poly.centroid.coords[0])
        if not (vx0 + 60 < c[0] < vx0 + vs - 60 and vz0 + 60 < c[1] < vz0 + vs - 60): continue
        region = "core" if cx0 + 12 < c[0] < cx0 + cs - 12 and cz0 + 12 < c[1] < cz0 + cs - 12 else "valley"
        dsm, gnd, wat = D[region]; e = np.vstack([p, (p + np.roll(p, -1, 0)) / 2]); g = look(gnd, region, e[:, 0], e[:, 1])
        wet = float((look(wat.astype(np.float32), region, e[:, 0], e[:, 1]) > .5).mean()); k = kind(t, wet, poly.area)
        lowest = float(max(g.min(), -.4)); base = float(np.median(np.maximum(g, 0)))
        a = orient(p); C, S = math.cos(a), math.sin(a); q = np.stack([C * p[:, 0] + S * p[:, 1], -S * p[:, 0] + C * p[:, 1]], 1)
        R = rects(q, poly.area); first = len(rows)
        for r in R:
            fl = t.get("roof:shape") == "flat" or k in ("roof", "industrial") and region != "core"
            along, E, T, h0, h1, flat, err = roof(region, C, S, r, base, fl)
            u, v = (r[0] + r[2]) / 2, (r[1] + r[3]) / 2; ww, dd = r[2] - r[0], r[3] - r[1]
            if not along: ww, dd = dd, ww
            ang = a if along else a + math.pi / 2; x, z = C * u - S * v, S * u + C * v
            if T - base < 2 or T - base > 40: E, T = base + 2.6, base + 2.6 + .35 * dd
            al = ALB[region]; s = al.shape[0] / REGIONS[region][2]; X0, Z0, _ = REGIONS[region]
            uu, vv = np.meshgrid(np.linspace(-.38, .38, 7) * ww, np.linspace(-.38, .38, 7) * dd); ca, sa = math.cos(ang), math.sin(ang)
            ix = ((x + ca * uu - sa * vv - X0) * s).astype(int).clip(0, al.shape[0] - 1); iz = ((z + sa * uu + ca * vv - Z0) * s).astype(int).clip(0, al.shape[0] - 1)
            col = np.asarray(al[iz.ravel(), ix.ravel()], np.float32); l = col @ Y; col = np.median(col[(l >= np.percentile(l, 40)) & (l <= np.percentile(l, 90))], 0)
            rows.append((x, z, ang, ww, dd, lowest, E, T, int(h0 * 255), int(h1 * 255), KIND[k], *(srgb(col).clip(0, 1) * 255).astype(int), len(info), flat, 0))
            if region == "core": errs.append(err)
        info.append({k2: v2 for k2, v2 in (("n", t.get("name")), ("k", k), ("l", int(t["building:levels"]) if t.get("building:levels", "").isdigit() else None), ("i", w["id"]), ("a", round(poly.area))) if v2 is not None} if region == "core" or t.get("name") else {"k": k})
    T = np.array(rows, dtype=[("x", "<f4"), ("z", "<f4"), ("a", "<f4"), ("w", "<f4"), ("d", "<f4"), ("base", "<f4"), ("eave", "<f4"), ("ridge", "<f4"), ("h0", "u1"), ("h1", "u1"), ("k", "u1"), ("r", "u1"), ("g", "u1"), ("b", "u1"), ("id", "<u2"), ("flat", "u1"), ("pad", "u1", 3)] if False else
                 [("x", "<f4"), ("z", "<f4"), ("a", "<f4"), ("w", "<f4"), ("d", "<f4"), ("base", "<f4"), ("eave", "<f4"), ("ridge", "<f4"), ("h0", "u1"), ("h1", "u1"), ("k", "u1"), ("r", "u1"), ("g", "u1"), ("b", "u1"), ("id", "<u2"), ("flat", "<u2"), ("pad", "<u2")])
    (OUT / "buildings.bin").write_bytes(T.tobytes()); (OUT / "buildings.json").write_text(json.dumps(info, ensure_ascii=False, separators=(",", ":")))
    inc = (T["x"] > cx0) & (T["x"] < cx0 + cs) & (T["z"] > cz0) & (T["z"] < cz0 + cs)
    print("volumes", len(T), "bytes each", T.itemsize, "core", int(inc.sum()), "buildings", len(info), "fit error", np.round(np.percentile(errs, [25, 50, 75, 90]), 2), "eave-base", np.round(np.percentile((T["eave"] - T["base"])[inc], [10, 50, 90]), 1), "hip share", round(float(((T["h0"] > 60) | (T["h1"] > 60))[inc].mean()), 2))
    # picture: the fitted volumes over laser shading
    from lightfit import shade
    s = shade(D["core"][0][340:680, 560:900], 1., 315, 45); k = 4; im = Image.fromarray((np.clip(s * 1.2, 0, 1) * 255).astype(np.uint8)).resize((340 * k, 340 * k)).convert("RGB"); d = ImageDraw.Draw(im); ox, oz = cx0 + 560, cz0 + 340
    for r in T:
        ca, sa = math.cos(r["a"]), math.sin(r["a"]); f = lambda u, v: ((r["x"] + ca * u - sa * v - ox) * k, (r["z"] + sa * u + ca * v - oz) * k); w2, d2 = r["w"] / 2, r["d"] / 2
        d.polygon([f(-w2, -d2), f(w2, -d2), f(w2, d2), f(-w2, d2)], outline=(255, 60, 30)); d.line([f(-w2 + r["h0"] / 255 * d2, 0), f(w2 - r["h1"] / 255 * d2, 0)], fill=(40, 160, 255), width=2)
    im.save(RAW / "houses.jpg", quality=88)
