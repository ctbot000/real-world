"""Streets, paths, rails, boats, cable cars, streams and named places as one compact graph."""
import heapq, json, math
import numpy as np
from geo import *
from bake_terrain import osm, rings
from bake_ground import WIDTH, SETT, LOOSE

x0, z0, s = REGIONS["core"]; vx, vz, vs = REGIONS["valley"]
core = lambda p, m=60: x0 - m <= p[0] <= x0 + s + m and z0 - m <= p[1] <= z0 + s + m
near = lambda p: -4200 < p[0] < 6400 and -7000 < p[1] < 3400
DRIVE = {"primary", "secondary", "tertiary", "unclassified", "residential", "living_street", "service", "pedestrian"}
FOOT = DRIVE | {"footway", "path", "steps", "track", "platform", "cycleway"}
MAIN = {"primary", "secondary", "tertiary", "unclassified", "residential"}
dm = lambda p: [round(p[0] * 10), round(p[1] * 10)]


def thin(p, tol=.25):
    """Douglas-Peucker."""
    if len(p) < 3: return p
    a, b = np.array(p[0]), np.array(p[-1]); q = np.array(p[1:-1]); d = b - a; L = np.hypot(*d) + 1e-9
    e = np.abs((q[:, 0] - a[0]) * d[1] - (q[:, 1] - a[1]) * d[0]) / L if L > 1e-3 else np.hypot(*(q - a).T); i = int(e.argmax())
    return [p[0], p[-1]] if e[i] < tol else thin(p[:i + 2], tol)[:-1] + thin(p[i + 1:], tol)


if __name__ == "__main__":
    N, W, R, P = osm(); use = {}
    roads = []
    for w in W.values():
        t = w.get("tags") or {}; h = t.get("highway")
        if h not in FOOT or t.get("area") == "yes" or t.get("access") == "no" and h != "service": continue
        ids = [i for i in w["nodes"] if i in N]
        if len(ids) < 2 or not (any(core(N[i]) for i in ids) or h in MAIN and any(near(N[i]) for i in ids)): continue
        roads.append((ids, t, h))
        for k, i in enumerate(ids): use[i] = use.get(i, 0) + (2 if k in (0, len(ids) - 1) else 1)
    idx, nodes, edges, names = {}, [], [], []
    def node(i):
        if i not in idx: idx[i] = len(nodes) // 2; nodes.extend(dm(N[i]))
        return idx[i]
    for ids, t, h in roads:
        cut = [k for k, i in enumerate(ids) if k in (0, len(ids) - 1) or use[i] > 1]
        nm = t.get("name", ""); nm in names or names.append(nm)
        fl = (1 if t.get("tunnel") in ("yes", "building_passage") else 0) | (2 if t.get("bridge") else 0) | (4 if h == "steps" else 0) | (8 if t.get("oneway") == "yes" else 0) | (16 if h in DRIVE and h != "pedestrian" else 0) | (32 if t.get("foot") != "no" and not (h in ("primary",) or h == "secondary" and t.get("tunnel")) else 0)
        sf = 1 if t.get("surface") in SETT else 2 if t.get("surface") in LOOSE else 0
        for a, b in zip(cut[:-1], cut[1:]):
            q = thin([N[i] for i in ids[a:b + 1]])
            edges.append([node(ids[a]), node(ids[b]), list(WIDTH).index(h), round(WIDTH[h] * 10), fl, names.index(nm), sf, [v for p in q[1:-1] for v in dm(p)]])

    # the railway: shortest way along main-line track from the north edge to the east edge
    G = {}
    for w in W.values():
        t = w.get("tags") or {}
        if t.get("railway") != "rail": continue
        f = 1 if t.get("tunnel") else 2 if t.get("bridge") else 0; pen = 1 if t.get("usage") == "main" else 6
        for a, b in zip(w["nodes"][:-1], w["nodes"][1:]):
            if a in N and b in N:
                L = math.dist(N[a], N[b]); G.setdefault(a, []).append((b, L * pen, f)); G.setdefault(b, []).append((a, L * pen, f))
    st = min(G, key=lambda i: math.dist(N[i], (-1560, -7103))); en = max((i for i in G if N[i][1] > -1500), key=lambda i: N[i][0])
    D, prev, pq = {st: 0}, {}, [(0, st)]
    while pq:
        d, i = heapq.heappop(pq)
        if i == en: break
        if d > D[i]: continue
        for j, L, f in G[i]:
            if d + L < D.get(j, 1e18): D[j] = d + L; prev[j] = (i, f); heapq.heappush(pq, (d + L, j))
    path, i = [(N[en], 0)], en
    while i != st: i, f = prev[i]; path.append((N[i], f))
    path.reverse(); rail = [[*dm(p), f] for p, f in path]
    stops = {e["tags"].get("name"): dm(N[e["id"]]) for e in P if e["tags"].get("railway") in ("halt", "station", "stop") and e["tags"].get("name")}

    def lines(test, keep=lambda p: True, tol=.4):
        o = []
        for w in W.values():
            t = w.get("tags") or {}
            if test(t):
                p = [N[i] for i in w["nodes"] if i in N]
                if len(p) > 1 and any(keep(q) for q in p): o.append([t.get("name", ""), [v for q in thin(p, tol) for v in dm(q)], t])
        return o
    strip = lambda L, *k: [[a, b, *[t.get(x, "") for x in k]] for a, b, t in L]
    priv = {"doctors", "dentist", "vending_machine", "telephone", "grit_bin", "lost_property", "hunting_stand", "parking_entrance", "shelter"}
    poi = []
    for e in P:
        t = e["tags"]; p = N[e["id"]]
        for k in ("amenity", "shop", "tourism", "historic", "natural", "leisure", "man_made", "highway", "public_transport"):
            v = t.get(k)
            if v and core(p, 0) and v not in priv and not (k == "tourism" and v in ("information",)) and v not in ("crossing", "turning_circle", "stop", "give_way", "signal", "elevator", "adit", "recycling", "traffic_signals"):
                poi.append([v, t.get("name", "") if v not in ("guest_house", "memorial", "artwork") else "", *dm(p)]); break
    for w in W.values():
        t = w.get("tags") or {}; v = t.get("amenity") or t.get("shop") or t.get("tourism")
        if v and "building" in t and v not in priv:
            p = np.mean([N[i] for i in w["nodes"] if i in N], 0)
            if core(p, 0): poi.append([v, t.get("name", ""), *dm(p)])
    peaks = [[e["tags"]["name"], round(float(e["tags"]["ele"].split()[0])), *dm(N[e["id"]])] for e in P if e["tags"].get("natural") == "peak" and e["tags"].get("ele") and "name" in e["tags"]]
    parking = [[v for i in w["nodes"][:-1] if i in N for v in dm(N[i])] for w in W.values() if (w.get("tags") or {}).get("amenity") == "parking" and w["tags"].get("parking") != "underground" and any(core(N[i], 0) for i in w["nodes"] if i in N)]
    meadow = [[v for q in thin([N[i] for i in w["nodes"] if i in N], 2) for v in dm(q)] for w in W.values() if (w.get("tags") or {}).get("landuse") in ("meadow", "farmland", "grass") and any(near(N[i]) for i in w["nodes"] if i in N)]
    lake = [r for r in R if r["tags"].get("name") == "Hallstätter See"][0]
    out = dict(types=list(WIDTH), names=names, nodes=nodes, edges=edges, rail=rail, stops=stops,
               ferry=strip(lines(lambda t: t.get("route") == "ferry")),
               funicular=strip(lines(lambda t: t.get("name") == "Salzbergbahn" and "railway" in t, core)),
               cable=strip(lines(lambda t: t.get("aerialway") == "cable_car", near)),
               streams=strip(lines(lambda t: t.get("waterway") in ("river", "stream"), lambda p: abs(p[0]) < 6500 and -6500 < p[1] < 3500, 1.), "waterway", "tunnel"),
               piers=strip(lines(lambda t: t.get("man_made") == "pier", tol=.1), "floating"),
               walls=strip(lines(lambda t: t.get("barrier") in ("wall", "retaining_wall", "hedge", "fence", "guard_rail"), core), "barrier"),
               poi=poi, peaks=peaks, parking=parking, meadow=meadow, shore=[[v for q in thin(r, 1.) for v in dm(q)] for r in rings(lake, W, N)])
    f = OUT / "network.json"; f.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
    L = sum(math.dist(path[i][0], path[i + 1][0]) for i in range(len(path) - 1))
    print("nodes", len(nodes) // 2, "edges", len(edges), "poi", len(poi), "peaks", len(peaks), "streams", len(out["streams"]), "piers", len(out["piers"]), "parking", len(parking), "meadow", len(meadow), "rail km", round(L / 1000, 1), "size", f.stat().st_size // 1024, "KB")
    print(stops, [a[0] for a in out["cable"]], [len(a[1]) for a in out["funicular"]], [a[0] for a in out["ferry"]])
