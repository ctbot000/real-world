"""Tileable photo textures packed as strips: colour, and normal.xy + height. Means go to materials.json."""
import json
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image
from geo import *

P = RAW / "polyhaven"
GROUND = [("leafy_grass", 2.2), ("sparse_grass", 2.6), ("forest_leaves_02", 2.4), ("marble_cliff_05", 9.0), ("gray_rocks", 3.2), ("gravel_floor_02", 2.0),
          ("asphalt_04", 3.0), ("cobblestone_floor_08", 2.4), ("ganges_river_pebbles", 2.6), ("snow_02", 3.0)]
WALLS = [("painted_plaster_wall", 2.6), ("weathered_brown_planks", 2.0), ("weathered_planks", 2.0), ("brown_planks_03", 2.0), ("roof_slates_02", 2.4), ("grey_roof_01", 2.6),
         ("clay_roof_tiles_03", 2.2), ("roof_09", 2.6), ("stone_wall_04", 2.6), ("old_stone_wall", 3.0), ("pine_bark", 1.2), ("tree_bark_03", 1.2)]


def load(n, k, r):
    f = P / n / f"{k}.jpg"
    if not f.exists(): return None
    im = Image.open(f); im = im.convert("L" if k in ("rough", "disp") else "RGB")
    return np.asarray(im.resize((r, r), Image.LANCZOS), np.float32) / 255


def one(a):
    (n, m), r = a; c = load(n, "diff", r); q = load(n, "nor_gl", r); h = load(n, "disp", r); arm = load(n, "arm", r); ro = load(n, "rough", r)
    if h is None: h = c.mean(2)
    lo, hi = np.percentile(h, [1, 99]); h = ((h - lo) / (hi - lo + 1e-6)).clip(0, 1)
    ao = arm[..., 0] if arm is not None else np.ones_like(h); ro = arm[..., 1] if arm is not None else ro if ro is not None else np.full_like(h, .8)
    lin = np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4) * (.35 + .65 * ao[..., None])
    c = np.where(lin <= .0031308, lin * 12.92, 1.055 * lin ** (1 / 2.4) - .055)
    return c, np.dstack([q[..., 0], q[..., 1], h]), dict(name=n, size=m, mean=[round(float(v), 4) for v in lin.reshape(-1, 3).mean(0)], rough=round(float(ro.mean()), 3))


if __name__ == "__main__":
    J = {}
    for tag, L, r in (("ground", GROUND, 1024), ("walls", WALLS, 512)):
        with ThreadPoolExecutor(8) as ex: o = list(ex.map(one, [(l, r) for l in L]))
        for k, i, q in (("c", 0, 58), ("n", 1, 62)):
            Image.fromarray((np.concatenate([v[i] for v in o]) * 255 + .5).clip(0, 255).astype(np.uint8)).save(OUT / f"{tag}_{k}.avif", quality=q, subsampling="4:2:0" if i == 0 else "4:4:4", speed=5)
        J[tag] = [v[2] for v in o]; print(tag, *(f"{f.name} {f.stat().st_size / 1e6:.2f}MB" for f in sorted(OUT.glob(f"{tag}_*.avif"))))
    (OUT / "materials.json").write_text(json.dumps(J)); print(json.dumps(J)[:1800])
