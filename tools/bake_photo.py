"""Pack the three albedo maps as images."""
import sys
import numpy as np
from PIL import Image
from geo import *
from bake_albedo import srgb
name, src, n, q = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
a = np.load(RAW / f"{src}.npy").astype(np.float32)
if a.shape[0] != n: k = a.shape[0] // n; a = a.reshape(n, k, n, k, 3).mean((1, 3))
v = (srgb(a).clip(0, 1) * 255).round().astype(np.uint8)
Image.fromarray(v).save(OUT / f"{name}.avif", quality=q, speed=5); print(name, round((OUT / f"{name}.avif").stat().st_size / 2**20, 2), "MB", flush=True)
