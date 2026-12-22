"""Paint branch, leaf, grass and flower cards from single photographed twigs, leaves and tufts.

Every card is a 512 px square with its stem at the bottom centre. Colour goes to foliage_c (alpha apart in
foliage_a), tangent normal.xy + depth to foliage_n."""
import math
import numpy as np
from PIL import Image
from scipy import ndimage as nd
from geo import *

P = RAW / "polyhaven"; N = 1024; rng = np.random.default_rng(7)
img = lambda f, m="RGB": np.asarray(Image.open(P / f).convert(m), np.float32) / 255


def cutouts(alpha, diff, nor, area, join=3, box=None, keep=lambda b: True):
    a = img(alpha, "L"); d = img(diff); n = img(nor) * 2 - 1
    if a.shape != d.shape[:2]: a = np.asarray(Image.fromarray((a * 255).astype(np.uint8)).resize(d.shape[1::-1], Image.LANCZOS), np.float32) / 255
    if box: m = np.zeros_like(a); m[box[1]:box[3], box[0]:box[2]] = 1; a = a * m
    core = nd.binary_opening(a > .5, iterations=2) if join < 0 else nd.binary_dilation(a > .5, iterations=join)
    lab, k = nd.label(core); out = []
    for i, s in enumerate(nd.find_objects(lab)):
        m = nd.binary_dilation(lab[s] == i + 1, iterations=1) if join < 0 else lab[s] == i + 1
        if (a[s] * m).sum() < area or not keep((s[1].start, s[0].start, s[1].stop, s[0].stop)): continue
        c, A = d[s], a[s] * m; ok = (A > .75) & (c.mean(2) > .06)
        if ok.any(): i = nd.distance_transform_edt(~ok, return_distances=False, return_indices=True); far = ~ok & (nd.distance_transform_edt(~ok) > 5); c = c[i[0], i[1]]; A = np.where(far, 0, A)  # no dark fringe
        out.append(np.dstack([c, A, n[s]]))
    return sorted(out, key=lambda v: -v.shape[0])


class Card:
    def __init__(self): self.c = np.zeros((N, N, 7), np.float32); self.c[..., 6] = 1; self.z = np.zeros((N, N), np.float32)

    def stamp(self, sp, x, y, ang, scale, shade=1., tint=(1, 1, 1), z=.5, tilt=(0, 0), flip=False, squash=1.):
        """Sprite with its foot (bottom centre) at x, y growing along ang (0 = up, clockwise)."""
        if flip: sp = sp[:, ::-1] * np.array([1, 1, 1, 1, -1, 1, 1], np.float32)
        h, w = sp.shape[:2]; ca, sa = math.cos(ang), math.sin(ang); R = math.hypot(h, w) * scale + 2
        x0, x1, y0, y1 = int(max(0, x - R)), int(min(N, x + R)), int(max(0, y - R)), int(min(N, y + R))
        if x1 - x0 < 2 or y1 - y0 < 2: return
        yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32); dx, dy = xx - x, yy - y
        u = (dx * ca + dy * sa) / (scale * squash) + w / 2; v = (-dx * sa + dy * ca) / scale + h - 1
        f = max(1, int(1 / scale)); src = sp if f < 2 else nd.uniform_filter(sp, (f, f, 1))
        q = np.stack([nd.map_coordinates(src[..., i], [v, u], order=1, cval=0) for i in range(7)], -1)
        a = q[..., 3:4].clip(0, 1); nx, ny = q[..., 4] + tilt[0], -q[..., 5] + tilt[1]
        q[..., 4], q[..., 5] = nx * ca - ny * sa, -(nx * sa + ny * ca); q[..., :3] *= np.array(tint) * shade
        t = self.c[y0:y1, x0:x1]; A = a + t[..., 3:4] * (1 - a)
        for i in ((0, 1, 2), (4, 5, 6)): i = list(i); t[..., i] = (q[..., i] * a + t[..., i] * t[..., 3:4] * (1 - a)) / np.maximum(A, 1e-4)
        t[..., 3:4] = A; zz = self.z[y0:y1, x0:x1]; zz[...] = np.where(a[..., 0] > .4, z, zz)

    def stem(self, pts, r0, r1, col, z=.45):
        pts = np.array(pts, np.float32); K = len(pts) - 1
        for i in range(K):
            a, b = pts[i], pts[i + 1]; r = r0 + (r1 - r0) * i / K; L = max(1, np.hypot(*(b - a)))
            x0, y0 = np.floor(np.minimum(a, b) - r - 2).astype(int).clip(0, N); x1, y1 = np.ceil(np.maximum(a, b) + r + 2).astype(int).clip(0, N)
            if x1 <= x0 or y1 <= y0: continue
            yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32); d = (b - a) / L; px, py = xx - a[0], yy - a[1]
            s = px * d[1] - py * d[0]; k = (px * d[0] + py * d[1]).clip(0, L); e = np.hypot(px - k * d[0], py - k * d[1]); A = (r - e + .5).clip(0, 1)[..., None]
            t = self.c[y0:y1, x0:x1]; c = np.array(col) * (.8 + .4 * nd.gaussian_filter(rng.random(e.shape), 1.2))[..., None]
            o = A + t[..., 3:4] * (1 - A); t[..., :3] = (c * A + t[..., :3] * t[..., 3:4] * (1 - A)) / np.maximum(o, 1e-4)
            nn = (s / max(r, 1)).clip(-1, 1); t[..., 4] = t[..., 4] * (1 - A[..., 0]) + nn * d[1] * A[..., 0]; t[..., 5] = t[..., 5] * (1 - A[..., 0]) + nn * d[0] * A[..., 0]
            t[..., 3:4] = o; zz = self.z[y0:y1, x0:x1]; zz[...] = np.where(A[..., 0] > .5, z, zz)

    def done(self):
        a = self.c[..., 3]; w = np.maximum(a, 1e-4)
        c = self.c[..., :3].copy(); m = a > .3; i = nd.distance_transform_edt(~m, return_distances=False, return_indices=True); c = np.where(m[..., None], c, c[i[0], i[1]])  # bleed colour outward
        occ = nd.gaussian_filter(a, 26); n = self.c[..., 4:7].copy(); n[a < .3] = (0, 0, 1)
        dn = lambda v: np.asarray(v).reshape(N // 2, 2, N // 2, 2, -1).mean((1, 3))
        return dn(c), dn(a)[..., 0], np.dstack([dn(n)[..., :2] * .5 + .5, dn(self.z * .75 + .25 - .2 * (occ > .8))[..., :1]])


def spruce(tw, length, spread, dense, droop=0.):
    c = Card(); big = [t for t in tw if t.shape[0] > 200]; sm = [t for t in tw if t.shape[0] <= 200]; bark = (.23, .17, .12); base = N - 6
    P0 = [(N / 2 + 9 * math.sin(i * .5), base - length * i / 20) for i in range(21)]; at = lambda t: P0[min(20, int(t * 20))]
    for layer in range(3):
        sh = (.5, .76, 1.)[layer]; k = int(dense * (1., .9, .8)[layer])
        for i in range(k):
            t = .08 + .9 * (i + rng.random() * .7) / k; x, y = at(t); s = 1 if (i + layer) % 2 else -1
            L = spread * (1 - t) ** .75 * (.75 + .4 * rng.random()) + 60; a = s * (1.02 - .38 * t + .22 * (rng.random() - .5)); L *= (1., .92, .8)[layer]
            ex, ey = x + math.sin(a) * L * .55, y - math.cos(a) * L * .55
            c.stem([(x, y), ((x + ex) / 2, (y + ey) / 2 - 4), (ex, ey)], 3.2, 1.6, [v * sh for v in bark], .3 + .2 * layer)
            for j in range(max(1, int(L / 85))):
                f = (j + .35) / max(1, int(L / 85)); q = sm[rng.integers(len(sm))]; qa = a + (1 if j % 2 else -1) * (.75 + .3 * rng.random())
                c.stamp(q, x + (ex - x) * f, y + (ey - y) * f, qa, .5 + .3 * rng.random(), sh * (.85 + .3 * rng.random()), (1, 1, 1), .3 + .2 * layer, ((rng.random() - .5) * .7, (rng.random() - .5) * .7))
            q = big[rng.integers(len(big))]; c.stamp(q, ex, ey, a * .92, (L * .62 / q.shape[0]) ** .9 * 1.02, sh * (.86 + .3 * rng.random()), (1 + .1 * (rng.random() - .5), 1, 1), .4 + .2 * layer, ((rng.random() - .5) * .6, (rng.random() - .5) * .6), rng.random() < .5)
    q = big[0]; c.stamp(q, *at(.97), 0, .5, 1.05, z=.95); return c


def curtain(tw):
    c = Card(); sm = tw; xs = np.linspace(30, N - 30, 40)
    for layer in range(3):
        for x in xs + rng.normal(0, 12, 40):
            L = (N * .82) * (1 - (abs(x - N / 2) / (N / 2)) ** 2.4 * .8) * (.6 + .4 * rng.random()) * (1., .9, .75)[layer]; y = 14.; px = x; sh = (.48, .74, 1.)[layer]
            while y < L:
                q = sm[rng.integers(len(sm))]; s = .55 + .3 * rng.random(); c.stamp(q, px, y, math.pi + rng.normal(0, .3), s, sh * (.84 + .3 * rng.random()), z=.3 + .25 * layer, tilt=(rng.normal(0, .3), rng.normal(0, .3))); y += q.shape[0] * s * .55; px += rng.normal(0, 6)
    c.stem([(8, 12), (N / 2, 7), (N - 8, 12)], 8, 6, (.25, .18, .13), .9); return c


def twigs(c, depth, r=7., col=(.27, .22, .18), spread=.62, L0=270):
    tips = []
    def go(x, y, a, L, r, d):
        k = 5; p = [(x, y)]
        for _ in range(k): a += rng.normal(0, .07); x += math.sin(a) * L / k; y -= math.cos(a) * L / k; p.append((x, y))
        c.stem(p, r, r * .68, col); tips.append((x, y, a, d))
        if d < depth:
            for s in ((-1, 1) if rng.random() < .75 else (-1, 0, 1)): go(x, y, a + s * (spread + rng.normal(0, .14)), L * (.7 + .15 * rng.random()), r * .62, d + 1)
            m = p[2]; go(m[0], m[1], a + (1 if rng.random() < .5 else -1) * (spread + .25), L * .55, r * .5, d + 1)
    go(N / 2, N - 4, 0, L0, r, 0); return tips


def leaves(lv, n, size, tint, spread=1., narrow=1., vary=.35, depth=3):
    c = Card(); tips = twigs(c, depth); tips = [t for t in tips if t[3] >= 1]
    for layer in range(3):
        for i in range(n):
            th, e = rng.uniform(0, 2 * math.pi), math.sqrt(rng.random()) * .93; e *= .8 + .2 * math.sin(th * 5 + n) * math.sin(th * 3 + size); x, y, r = N / 2 + math.sin(th) * e * N * .49, N * .48 - math.cos(th) * e * N * .47, (0, 0)
            if rng.random() > 1.15 - .35 * e * spread: continue
            q = lv[rng.integers(len(lv))]; s = size * (.75 + .5 * rng.random()) / q.shape[0]; sh = (.42, .7, 1.)[layer] * (1 - vary / 2 + vary * rng.random())
            c.stamp(q, x + r[0], y + r[1], rng.normal(math.pi * .7 * np.sign(x - N / 2 + 1e-3), .8), s, sh, tint * (1 + rng.normal(0, .06, 3)), .3 + .25 * layer, tuple(rng.normal(0, .5, 2)), rng.random() < .5, narrow * (.55 + .45 * rng.random()))
    return c


def petals(k, r, col, eye, core=.28, narrow=.5):
    S = 64; yy, xx = np.mgrid[:S, :S] - S / 2 + .5; d = np.hypot(xx, yy) / (S / 2); a = np.arctan2(yy, xx); p = np.abs(np.cos(a * k / 2)) ** narrow
    o = np.zeros((S, S, 7), np.float32); A = ((p * .95 + .05 - d) * 9).clip(0, 1); e = ((core - d) * 9).clip(0, 1)[..., None]
    o[..., :3] = (np.array(col) * (.72 + .28 * d[..., None])) * (1 - e) + np.array(eye) * e; o[..., 3] = np.maximum(A, e[..., 0]); o[..., 6] = 1; return o


if __name__ == "__main__":
    tw = cutouts("fir_tree_01/twig_alpha.png", "fir_tree_01/textures/fir_tree_01_twig_diff_1k.jpg", "fir_tree_01/textures/fir_tree_01_twig_nor_gl_1k.jpg", 500, 2, (190, 0, 1000, 850))
    lv = cutouts("shrub_03/Alpha.png", "shrub_03/textures/shrub_03_diff_1k.jpg", "shrub_03/textures/shrub_03_nor_gl_1k.jpg", 4000, -1, (0, 0, 780, 960))
    fe = cutouts("fern_02/Alpha.png", "fern_02/textures/fern_02_diff_1k.jpg", "fern_02/textures/fern_02_nor_gl_1k.jpg", 9000, 1)
    print("twigs", [t.shape[:2] for t in tw], "leaves", [t.shape[:2] for t in lv], "fern", [t.shape[:2] for t in fe])
    G = np.array([.62, .92, .42]); L = []
    L += [spruce(tw, 930, 400, 30), spruce(tw, 900, 455, 26), spruce(tw, 700, 420, 20), curtain(tw)]
    L += [leaves(lv, 330, 88, G), leaves(lv, 560, 60, G * (.9, 1, .9), .9, .62), leaves(lv, 170, 80, G * (1.1, 1.05, 1), 1.6)]
    c = Card(); twigs(c, 5, 6.5, spread=.5, L0=240); L.append(c)
    c = Card()                                                                       # 8 meadow flowers
    for i in range(46):
        x = rng.uniform(60, N - 60); h = rng.uniform(260, 860) * (1 - .4 * abs(x / N - .5)); bx = N / 2 + (x - N / 2) * .75; c.stem([(bx, N), ((bx + x) / 2, N - h / 2), (x, N - h)], 3, 1.8, (.3, .4, .16))
        k = i % 5; f = [petals(12, 0, (.95, .95, .92), (.9, .7, .1)), petals(5, 0, (.95, .78, .1), (.8, .55, .05), .2, .3), petals(7, 0, (.45, .3, .75), (.25, .15, .5), .2), petals(16, 0, (.8, .35, .55), (.6, .2, .4), .5), petals(12, 0, (.95, .95, .92), (.9, .7, .1))][k]
        c.stamp(f, x, N - h + 30, rng.normal(0, .2), rng.uniform(.75, 1.25), 1, z=.95, squash=rng.uniform(.6, 1))
    for i in range(60): q = lv[i % len(lv)]; c.stamp(q, rng.uniform(140, N - 140), N - rng.uniform(0, 260), rng.normal(0, .7), .28, .6 + .4 * rng.random(), G, .5, squash=.35)
    L.append(c)
    for k in (0, 1):                                                                 # 9, 10 grass tufts, blade by blade
        c = Card(); K = (230, 190)[k]
        for i in range(K):
            x = N / 2 + rng.normal(0, 150) * (1 + .3 * k); x = min(max(x, 90), N - 90); h = rng.uniform(330, 820) * (1 + .1 * k); b = rng.normal((x - N / 2) * .45, 95); d = i / K; dead = rng.random() < (.1, .3)[k]
            q = np.array((.62, .55, .3) if dead else (.36 + .14 * rng.random(), .5 + .1 * rng.random(), .16)) * (.38 + .62 * d) * rng.uniform(.8, 1.15); P = [(x + b * t ** 1.9, N + 4 - h * (t - .16 * t ** 3 * min(1.4, abs(b) / 90))) for t in np.linspace(0, 1, 9)]
            for j in range(8): c.stem(P[j:j + 2], 6.5 * (1 - j / 8.6), 6.5 * (1 - (j + 1) / 8.6), q * (.62 + .5 * j / 8), .3 + .6 * d)
        if k:
            for i in range(24): x = rng.uniform(180, N - 180); h = rng.uniform(600, 960); X = x + (x - N / 2) * .35; c.stem([(N / 2 + (x - N / 2) * .6, N), (x, N - h * .5), (X, N - h)], 2.6, 1.5, (.55, .5, .28), .9); [c.stamp(petals(3, 0, (.6, .52, .32), (.6, .5, .3)), X + rng.normal(0, 7), N - h + j * 13, rng.normal(0, .5), .3, .9, z=.95, squash=.5) for j in range(9)]
        L.append(c)
    c = Card(); [c.stamp(fe[i % len(fe)], N / 2, N, a, .98 * s, sh, (.95, 1, .9), z) for i, (a, s, sh, z) in enumerate([(-1.25, .8, .6, .3), (1.22, .8, .6, .3), (-.8, .92, .75, .45), (.78, .95, .78, .5), (-.36, 1, .9, .7), (.34, 1, .92, .75), (0, .98, 1.05, .9)])]; L.append(c)
    c = Card()                                                                       # 12 geranium box: foliage below, blooms above, trailing down
    for i in range(420): q = lv[rng.integers(len(lv))]; x, y = rng.uniform(20, N - 20), rng.uniform(300, 1000); y -= 120 * rng.random() ** 2; c.stamp(q, x, y, rng.normal(math.pi * .5, 1.6), .3 * rng.uniform(.7, 1.2), .45 + .55 * i / 420, G * (.95, 1, .9), .3 + .4 * i / 420, tuple(rng.normal(0, .5, 2)))
    for i in range(70):
        x, y = rng.uniform(40, N - 40), rng.uniform(210, 860); col = [(.86, .05, .06), (.92, .14, .2), (.86, .05, .06), (.95, .5, .62)][i % 4 if i % 7 else 3]
        for j in range(15): c.stamp(petals(5, 0, col, [v * .7 for v in col], .2, .3), x + rng.normal(0, 21), y + rng.normal(0, 17) + 16, rng.uniform(0, 6), rng.uniform(.32, .46), .7 + .35 * rng.random(), z=.95, squash=rng.uniform(.6, 1))
    L.append(c)
    c = Card()                                                                       # 13 espalier: pear trained flat on a wall
    for y in range(150, 1000, 165): c.stem([(20, y + rng.normal(0, 14)), (N / 2, y + 40), (N - 20, y + rng.normal(0, 14))], 6, 5, (.3, .24, .19), .3)
    c.stem([(N / 2, N), (N / 2 + 8, N / 2), (N / 2, 90)], 13, 6, (.3, .24, .19), .35)
    for i in range(1150): q = lv[rng.integers(len(lv))]; y = 150 + 165 * rng.integers(0, 6) + rng.normal(0, 46); c.stamp(q, rng.uniform(10, N - 10), y, rng.normal(math.pi, 1.), .3 * rng.uniform(.6, 1.15), .4 + .6 * i / 1150, G * (.95, 1, .95), .3 + .5 * i / 1150, tuple(rng.normal(0, .5, 2)), squash=.75)
    L.append(c)
    c = Card()                                                                       # 14 reeds
    for i in range(46): x = N / 2 + rng.normal(0, 190); h = rng.uniform(560, 1000); b = rng.normal(0, 90); c.stem([(N / 2 + (x - N / 2) * .7, N), (x, N - h * .55), (x + b * .6, N - h * .85), (x + b * 1.3, N - h)], 8, 1.5, np.array((.38, .46, .2)) * rng.uniform(.6, 1.1), .3 + .5 * i / 46)
    L.append(c)
    c = Card(); twigs(c, 3, 9, spread=.7, L0=300)                                      # 15 larch-like soft needles (gold in autumn)
    for i in range(520): x, y = rng.normal(N / 2, 210), rng.normal(N * .45, 200); q = tw[-1 - i % 3]; c.stamp(q, x, y, rng.uniform(-2.2, 2.2), rng.uniform(.45, .8), .5 + .5 * i / 520, (1.05, 1.15, .8), .3 + .5 * i / 520, tuple(rng.normal(0, .4, 2)))
    L.append(c)
    o = [c.done() for c in L]; u8 = lambda v: (np.asarray(v) * 255 + .5).clip(0, 255).astype(np.uint8)
    Image.fromarray(u8(np.concatenate([v[0] for v in o]))).save(OUT / "foliage_c.avif", quality=62, speed=5)
    Image.fromarray(u8(np.concatenate([v[2] for v in o]))).save(OUT / "foliage_n.avif", quality=58, subsampling="4:4:4", speed=5)
    Image.fromarray(u8(np.concatenate([v[1] for v in o]))).save(OUT / "foliage_a.webp", quality=82, method=6)
    print([round(float(v[1].mean()), 2) for v in o], *(f"{f.name} {f.stat().st_size / 1e6:.2f}MB" for f in sorted(OUT.glob("foliage_*"))))
    sh = Image.new("RGB", (8 * 380, 2 * 380), (120, 150, 190))
    for i, v in enumerate(o): sh.paste(Image.fromarray(u8(v[0])).resize((380, 380)), (i % 8 * 380, i // 8 * 380), Image.fromarray(u8(v[1])).resize((380, 380)))
    sh.save(RAW / "foliage.jpg", quality=90)
