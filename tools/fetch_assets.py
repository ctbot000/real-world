"""Fetch the third-party models and textures that bake_assets turns into web-sized files.

people / animals / motion: Microsoft Rocketbox (MIT)    textures / plants: Poly Haven (CC0)
"""
import concurrent.futures as cf, json, sys, urllib.request
from geo import RAW

UA = {"User-Agent": "world-builder/1.0"}
RB = "https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/master/Assets/"
PEOPLE = {"Adults": ["Female_Adult_01", "Female_Adult_04", "Female_Adult_05", "Female_Adult_09", "Female_Adult_14",
                     "Male_Adult_03", "Male_Adult_04", "Male_Adult_06", "Male_Adult_10", "Male_Adult_14", "Male_Adult_20"],
          "Children": ["Female_Child_01", "Male_Child_01"], "Professions": ["Gardener_Male_01"]}
ANIMALS = ["Cow_Brown_01", "Bird_Duck_Female_01", "Bird_Duck_Male_01", "Bird_Goose_White_01", "Dog_Beagle_01",
           "Deer_Roe_Tabby_01", "Sheep_White_01", "Bird_Sparrow_01"]
MOTION = ["all_animations_max_motextr_xy/" + n for n in
          ("f_walk_neutral_01", "m_walk_neutral_01", "f_walk_stroll_01", "m_walk_slow_01", "m_run_neutral_01")] + \
         ["all_animations_max_motextr_static/" + n for n in
          ("f_idle_neutral_02", "m_idle_neutral_01", "f_gestic_talk_neutral_01", "m_gestic_talk_relaxed_02",
           "f_sit_chair_breathe_01", "m_sit_chair_breathe_01", "f_idle_look_around_01", "f_cell_phone_textmessage")]


def get(url, path):
    if path.exists() and path.stat().st_size: return path.stat().st_size
    path.parent.mkdir(parents=True, exist_ok=True)
    for k in range(4):
        try:
            b = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90).read(); break
        except Exception as e:
            if k == 3: print("FAIL", url, e, flush=True); return 0
    path.write_bytes(b); return len(b)


def rocketbox():
    tree = lambda p: [x["path"] for x in json.load(urllib.request.urlopen(urllib.request.Request(
        f"https://api.github.com/repos/microsoft/Microsoft-Rocketbox/git/trees/master:Assets/{p}?recursive=1", headers=UA), timeout=60))["tree"]]
    jobs = []
    av, an = tree("Avatars"), tree("Animals")
    for g, names in PEOPLE.items():
        for n in names:
            for p in av:
                if p == f"{g}/{n}/Export/{n}.fbx" or (p.startswith(f"{g}/{n}/Textures/") and p.endswith(("body_color.tga", "head_color.tga", "opacity_color.tga"))):
                    jobs.append(("Avatars/" + p, RAW / "rocketbox" / n / p.split("/")[-1]))
    for n in ANIMALS:
        for p in an:
            if p == f"{n}/Export/{n}.fbx" or (p.startswith(f"{n}/Textures/") and p.endswith("_color.tga")):
                jobs.append(("Animals/" + p, RAW / "rocketbox" / n / p.split("/")[-1]))
    for m in MOTION: jobs.append((f"Animations/{m}.max.fbx", RAW / "rocketbox" / "motion" / (m.split("/")[-1] + ".fbx")))
    with cf.ThreadPoolExecutor(8) as ex: n = sum(ex.map(lambda j: get(RB + j[0], j[1]), jobs))
    print("rocketbox", len(jobs), "files", n // 2**20, "MB", flush=True)


def polyhaven(names, res="1k", maps=("diff", "nor_gl", "arm", "rough", "disp"), kind="tex"):
    def one(a):
        f = json.load(urllib.request.urlopen(urllib.request.Request("https://api.polyhaven.com/files/" + a, headers=UA), timeout=30)); t = 0
        if kind == "model":
            g = f["gltf"][res]["gltf"]; t += get(g["url"], RAW / "polyhaven" / a / f"{a}.gltf")
            for k, v in g["include"].items():
                if v["size"] < 60e6: t += get(v["url"], RAW / "polyhaven" / a / k)
            return t
        key = {"diff": ("Diffuse", "diffuse", "diff"), "nor_gl": ("nor_gl",), "arm": ("arm",), "rough": ("Rough",), "disp": ("Displacement",)}
        for m in maps:
            for k in key[m]:
                if k in f and res in f[k] and "jpg" in f[k][res]:
                    t += get(f[k][res]["jpg"]["url"], RAW / "polyhaven" / a / f"{m}.jpg"); break
        return t
    with cf.ThreadPoolExecutor(8) as ex: n = sum(ex.map(one, names))
    print("polyhaven", kind, len(names), n // 2**20, "MB", flush=True)


if __name__ == "__main__":
    if sys.argv[1] == "rocketbox": rocketbox()
    else: polyhaven(sys.argv[3:], sys.argv[2], kind=sys.argv[1])
