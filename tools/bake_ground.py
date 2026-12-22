"""Ground cover of the village region: what the street map says, refined by what the photo shows."""
import json
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, binary_dilation, binary_erosion, distance_transform_edt, median_filter, label
from geo import *
from bake_terrain import osm, rings
from bake_albedo import srgb, Y, step

WIDTH = dict(primary=7.2, secondary=6.4, tertiary=5.6, residential=4.6, living_street=4.6, unclassified=4.2, service=3.6, pedestrian=5.0,
             footway=1.7, path=1.1, steps=1.8, track=2.8, cycleway=2.4, platform=3, construction=5)
SETT = {"sett", "paving_stones", "cobblestone", "unhewn_cobblestone"}
LOOSE = {"gravel", "fine_gravel", "unpaved", "ground", "dirt", "compacted", "pebblestone", "earth", "grass"}
n = 2048; x0, z0, size = REGIONS["core"]; SS = 4             # coverage is drawn at 4x and averaged, for clean edges


class Layer:
    def __init__(s): s.im = Image.new("L", (n * SS, n * SS)); s.d = ImageDraw.Draw(s.im); s.k = n * SS / size
    def pt(s, p): return [((x - x0) * s.k, (z - z0) * s.k) for x, z in p]
    def poly(s, p, v=255): s.d.polygon(s.pt(p), fill=v)
    def line(s, p, w, v=255):
        q = s.pt(p); s.d.line(q, fill=v, width=max(1, round(w * s.k)), joint="curve"); r = w * s.k / 2
        for x, y in (q[0], q[-1]): s.d.ellipse((x - r, y - r, x + r, y + r), fill=v)
    def get(s): return np.asarray(s.im.reduce(SS)).astype(np.float32) / 255


def market(x, z): return -125 < x < 95 and -215 < z < 135


def smooth_line(p, it=2):
    for _ in range(it):
        q = [p[0]]
        for a, b in zip(p[:-1], p[1:]): q += [(a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25), (a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75)]
        p = q + [p[-1]]
    return p


if __name__ == "__main__":
    N, W, R, P = osm()
    asph, sett, grav, bld, pier = Layer(), Layer(), Layer(), Layer(), Layer()
    for w in W.values():
        t = w.get("tags") or {}; p = [N[i] for i in w["nodes"] if i in N]
        if len(p) < 2 or not any(x0 - 50 < x < x0 + size + 50 and z0 - 50 < z < z0 + size + 50 for x, z in p): continue
        c = p[len(p) // 2]; closed = w["nodes"][0] == w["nodes"][-1]
        if "building" in t: bld.poly(p); continue
        if t.get("man_made") == "pier":
            if closed: pier.poly(p)
            else: pier.line(p, 2.2)
            continue
        if t.get("amenity") == "parking" and closed and t.get("parking") != "underground": asph.poly(p); continue
        h = t.get("highway")
        if not h or t.get("tunnel") in ("yes", "building_passage") or t.get("covered") == "yes" and h == "secondary": continue
        wd = float(t["width"].split()[0]) if t.get("width", "").replace(".", "").isdigit() else WIDTH.get(h, 2)
        s = t.get("surface"); L = asph
        if s in SETT or (market(*c) and h in ("pedestrian", "living_street", "footway", "residential", "steps") and s != "asphalt"): L = sett
        elif s in LOOSE or (s is None and h in ("path", "track", "footway") and not market(*c)): L = grav
        if closed and t.get("area") == "yes": L.poly(p)
        else: L.line(smooth_line(p), wd)
    asph, sett, grav, bld, pier = (l.get() for l in (asph, sett, grav, bld, pier))

    a = np.load(RAW / "albedo_core.npy").astype(np.float32); A = a.reshape(n, 2, n, 2, 3).mean((1, 3))
    h = np.load(RAW / "g_height_core.npy"); water = np.load(RAW / "water_core.npy")
    chm = np.maximum(np.load(RAW / "g_dsm_core.npy") - np.load(RAW / "g_dtm_core.npy"), 0); chm[water] = 0
    gz, gx = np.gradient(gaussian_filter(h, 1.2)); slope = np.hypot(gx, gz)
    l = A @ Y; green = gaussian_filter(A[..., 1], .7) / (gaussian_filter(A[..., 0], .7) + 1e-3)
    isb = bld > .4; near = binary_dilation(isb, iterations=14)
    town = gaussian_filter(binary_dilation(isb, iterations=6).astype(np.float32), 9)
    tree = (chm > 2.4) & ~binary_dilation(isb, iterations=1)
    lab, k = label(tree); area = np.bincount(lab.ravel()); forest = tree & (area[lab] > 900)
    veg = step(1.04, 1.17, green)
    rock = step(.75, 1.25, slope) * (1 - .8 * veg) + (1 - veg) * step(.35, .6, slope) * ~near; rock = np.clip(gaussian_filter(rock, 1), 0, 1)
    X, Z = grid("core", n); mk = (X > -125) & (X < 95) & (Z > -215) & (Z < 135)
    hard = (1 - veg) * step(.10, .17, l) * (slope < .45) * (chm < 1.6) * ~water          # bright, grey, level, low: something is paved here
    hard = median_filter(hard, 3)
    paved_town = np.where(mk, step(.12, .4, town) * (slope < .6), hard * step(.02, .12, town))
    floor = gaussian_filter(forest.astype(np.float32), 1.5)
    sett = np.maximum(sett, np.where(mk, paved_town * (1 - veg * step(.5, 1.2, chm)) * (veg < .75), 0))
    asph = np.where(mk, asph * (1 - sett * .0), np.maximum(asph, np.where(hard * town > .25, .0, 0)))
    grav = np.maximum(grav, np.where(mk, 0, paved_town * .85))
    grav *= (1 - asph); sett *= (1 - asph); grav *= (1 - sett)
    rest = np.clip(1 - asph - sett - grav, 0, 1)
    rock *= rest; rest -= rock; floor *= rest; rest -= floor
    shore = np.clip(1 - distance_transform_edt(~water) / 3.2, 0, 1) * ~water * (h < .9)
    grass = rest * (1 - shore)
    for name, c in (("splat_a", (asph, sett, grav)), ("splat_b", (grass, floor, rock))):
        im = (np.stack(c, -1).clip(0, 1) * 255).round().astype(np.uint8); Image.fromarray(im).save(OUT / f"{name}.webp", quality=88, method=6)
    # colour under houses and single trees is filled in from around them, so roofs do not stain the gardens
    hole = (binary_dilation(isb, iterations=2) | (tree & ~forest)) & ~water
    f, wgt = A.copy(), (~hole & ~water).astype(np.float32); acc = np.zeros_like(A); left = np.ones((n, n), np.float32)
    for s in (2, 5, 12, 30, 80):
        g = gaussian_filter(wgt, s); c = np.stack([gaussian_filter(A[..., i] * wgt, s) for i in range(3)], -1) / (g[..., None] + 1e-4)
        t = left * np.clip(g * 3, 0, 1); acc += t[..., None] * c; left -= t
    acc /= np.maximum(1 - left, 1e-3)[..., None]
    m = gaussian_filter(hole.astype(np.float32), 1.)[..., None].repeat(2, 0).repeat(2, 1); up = acc.repeat(2, 0).repeat(2, 1)
    clean = a * (1 - m) + up * m
    np.save(RAW / "clean_core.npy", clean.astype(np.float16)); np.save(RAW / "buildmask_core.npy", isb); np.save(RAW / "canopy_core.npy", np.where(isb, 0, np.clip(chm, 0, 45)).astype(np.float32))
    np.save(RAW / "forest_core.npy", forest)
    v = np.stack([asph + rock * .5 + .3 * grav, sett * .5 + grass * .8 + grav * .3 + rock * .5, sett + rock * .5 + shore], -1).clip(0, 1); v[isb] = (1, .2, .1); v[floor > .5] = (.05, .25, .05); v[water] = (.1, .2, .4)
    q = lambda im, r, c, s: Image.fromarray((im[r:r + s, c:c + s] * 255).astype(np.uint8)).resize((1000, 1000))
    o = Image.new("RGB", (2000, 1000)); o.paste(q(v, 300, 540, 340), (0, 0)); o.paste(q(srgb(clean[600:1280, 1080:1760]), 0, 0, 680), (1000, 0)); o.save(RAW / "ground.jpg", quality=88)
    o = Image.new("RGB", (2000, 1000)); o.paste(q(v, 1024, 0, 1000), (0, 0)); o.paste(q(srgb(clean[2048:4048, :2000]), 0, 0, 2000), (1000, 0)); o.save(RAW / "ground2.jpg", quality=88)
