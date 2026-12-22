"""OpenStreetMap extract (ODbL) for the valley, through public Overpass servers, one theme per query."""
import concurrent.futures as cf, json, time, urllib.parse, urllib.request
from geo import REGIONS, TO_WGS, RAW

x0, z0, s = REGIONS["valley"]
c = [TO_WGS.transform(x, -z) for x in (x0, x0 + s) for z in (z0, z0 + s)]
B = f"{min(p[1] for p in c):.5f},{min(p[0] for p in c):.5f},{max(p[1] for p in c):.5f},{max(p[0] for p in c):.5f}"
SERVERS = ("https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter",
           "https://overpass.kumi.systems/api/interpreter")
THEMES = {
    "buildings": 'way["building"];relation["building"];way["building:part"];',
    "highways": 'way["highway"];',
    "lines": 'way["railway"];way["waterway"];way["aerialway"];way["route"="ferry"];way["barrier"];way["man_made"];',
    "areas": 'way["landuse"];way["natural"];way["leisure"];way["amenity"];way["tourism"];way["historic"];way["public_transport"];',
    "relations": 'relation["natural"];relation["landuse"];relation["leisure"];',
    "nodes": "".join(f'node["{k}"];' for k in ("amenity", "shop", "tourism", "natural", "historic", "railway", "man_made",
                                                 "public_transport", "craft", "office", "leisure", "place", "highway", "aerialway")),
}


def run(item):
    name, body = item
    q = f"[out:json][timeout:60][bbox:{B}];({body});(._;>;);out body qt;"
    err = None
    for k in range(9):
        u = SERVERS[k % 3]
        try:
            r = urllib.request.urlopen(urllib.request.Request(u, data=urllib.parse.urlencode({"data": q}).encode(),
                                       headers={"User-Agent": "world-builder/1.0", "Accept": "*/*"}), timeout=70).read()
            d = json.loads(r)
            if d["elements"] and "remark" not in d:
                return name, d["elements"], d["osm3s"]["timestamp_osm_base"], u
            err = d.get("remark", "empty")
        except Exception as e:
            err = str(e)[:80]
        time.sleep(1 + k)
    return name, None, err, None


RAW.mkdir(parents=True, exist_ok=True)
F = RAW / "osm.json"
old = json.loads(F.read_text()) if F.exists() else {"elements": [], "stamps": {}}
seen, stamps = {(e["type"], e["id"]): e for e in old["elements"]}, old["stamps"]
todo = {k: v for k, v in THEMES.items() if not str(stamps.get(k)).startswith("20")}     # re-runs fetch only what failed
with cf.ThreadPoolExecutor(2) as ex:
    for name, els, t, u in ex.map(run, todo.items()):
        print(name, None if els is None else len(els), t, u, flush=True)
        for e in els or []: seen.setdefault((e["type"], e["id"]), e)
        stamps[name] = t
F.write_text(json.dumps({"elements": list(seen.values()), "stamps": stamps}))
print("total", len(seen))
