"""Character photos: one 1024 px layer per person (body on top, head and hair below), four animals per layer."""
import re
import numpy as np
from scipy import ndimage as nd
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
from geo import *

B = RAW / "rocketbox"; NAMES = re.findall(r"'(\w+_\d\d)'", (Path(__file__).parent / "bake_characters.mjs").read_text().split("const CLIPS")[0])
tga = lambda n, k: next(iter(sorted((B / n).glob(f"*{k}*.tga"))), None)


def fill(im):
    """Spread colour into the empty black around the pieces, so smaller mip levels do not pick up dark seams."""
    a = np.asarray(im).copy(); m = a[..., :3].max(2) > 6
    i = nd.distance_transform_edt(~m, return_distances=False, return_indices=True); a[..., :3] = a[i[0], i[1], :3]; return Image.fromarray(a)


def person(n):
    L = Image.new("RGBA", (1024, 1024), (110, 90, 80, 255))
    for k, (x, y, w, h) in (("body_color", (0, 0, 1024, 640)), ("head_color", (0, 640, 512, 384)), ("opacity_color", (512, 640, 512, 384))):
        f = tga(n, k)
        if f: L.paste(fill(Image.open(f).convert("RGBA" if "opacity" in k else "RGB").resize((w, h), Image.LANCZOS)), (x, y))
    return L


if __name__ == "__main__":
    P = [n for n in NAMES if "Bird" not in n and n.split("_")[0] in ("Female", "Male", "Gardener")]; A = [n for n in NAMES if n not in P]
    with ThreadPoolExecutor(8) as ex: o = list(ex.map(person, P)); a = list(ex.map(lambda n: fill(Image.open(next(iter((B / n).glob("*color*.tga")))).convert("RGB").resize((512, 512), Image.LANCZOS)), A))
    S = Image.new("RGBA", (1024, 1024 * len(o))); [S.paste(v, (0, 1024 * i)) for i, v in enumerate(o)]; S.save(OUT / "people.avif", quality=62, speed=5)
    Q = Image.new("RGB", (1024, 1024 * -(-len(a) // 4))); [Q.paste(v, (i % 2 * 512, i // 2 * 512)) for i, v in enumerate(a)]; Q.save(OUT / "animals.avif", quality=62, speed=5)
    print(P, A, S.size, Q.size, *(f"{f} {(OUT / f).stat().st_size / 1e6:.2f}MB" for f in ("people.avif", "animals.avif")))
    c = Image.new("RGB", (7 * 260, 3 * 260)); [c.paste(v.convert("RGB").resize((260, 260)), (i % 7 * 260, i // 7 * 260)) for i, v in enumerate(o)]; [c.paste(Q.crop((0, 1024 * i, 1024, 1024 * i + 1024)).resize((260, 260)), (i * 260, 520)) for i in range(2)]; c.save(RAW / "people.jpg")
