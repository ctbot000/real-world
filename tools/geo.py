"""Shared geography: the local frame, the three nested map regions, and paths.

Local frame: metres east (x) and SOUTH (z) of the market square, so that
three.js' -z is true north. Heights are metres above sea level minus LAKE_Y.
"""
import os
from pathlib import Path
from pyproj import CRS, Transformer

LAT0, LON0 = 47.5622, 13.6493          # Marktplatz, Hallstatt
LAKE_Y = 507.83                        # lake surface in the laser data, metres a.s.l.
RAW = Path(os.environ.get("RAW_DIR", "raw"))
OUT = Path(__file__).resolve().parent.parent / "public" / "data"

LOCAL = CRS.from_proj4(
    f"+proj=tmerc +lat_0={LAT0} +lon_0={LON0} +k=1 +x_0=0 +y_0=0 +ellps=GRS80 +units=m")
TO_3035 = Transformer.from_crs(LOCAL, 3035, always_xy=True)
TO_WGS = Transformer.from_crs(LOCAL, 4326, always_xy=True)
FROM_WGS = Transformer.from_crs(4326, LOCAL, always_xy=True)

# name: (x0, z0, size in metres)
REGIONS = {
    "core": (-740.0, -760.0, 2048.0),
    "valley": (-7792.0, -7592.0, 16384.0),
    "far": (-22016.0, -22016.0, 44032.0),
}


def grid(region, n):
    """Pixel-centre x and z coordinates of an n x n raster over a region."""
    import numpy as np
    x0, z0, s = REGIONS[region]
    c = (np.arange(n) + 0.5) * (s / n)
    return np.meshgrid(x0 + c, z0 + c)
