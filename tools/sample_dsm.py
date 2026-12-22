"""Resample the laser rasters into the local frame once; everything else reads these arrays."""
import numpy as np
from scipy.ndimage import map_coordinates
from geo import *


def samp(kind, region, n, order=1):
    d = np.load(RAW / f"{kind}_{region}.npz"); X, Z = grid(region, n)
    E, N = TO_3035.transform(X, -Z)
    z = np.nan_to_num(d["z"], nan=1500.0)
    # GDAL transforms point at pixel corners, so index = offset / res - 0.5
    return map_coordinates(z, [(float(d["n1"]) - N) / float(d["res"]) - .5, (E - float(d["e0"])) / float(d["res"]) - .5],
                           order=order, mode="nearest").astype(np.float32)


if __name__ == "__main__":
    for region, n in (("core", 2048), ("valley", 4096), ("far", 2048)):
        t = samp("DTM", region, n, 3) - LAKE_Y; s = samp("DSM", region, n, 1) - LAKE_Y
        np.save(RAW / f"g_dtm_{region}.npy", t); np.save(RAW / f"g_dsm_{region}.npy", np.maximum(s, t))
        print(region, t.min(), t.max(), "canopy max", (s - t).max())
