#!/usr/bin/env python3
"""examples/sampa-30m.tif from the 5 m terrain (dem/sampa_geral.tif).

    pip install numpy tifffile imagecodecs
    curl -O https://simujaules.pedalhidrografi.co/dem/sampa_geral.tif   # 540 MB
    python3 examples/build-terrain.py sampa_geral.tif examples/sampa-30m.tif

6 x 6 block averages (the app's own "Reduzir resolucao 6x"), then the largest
rectangle without a cell of the empty frame (the 5 m file writes 0 there).
Heights are rounded to 1/16 m so the file compresses to ~4 MB. NOT smoothed,
and no smoothing tag: the app applies its usual sigma at load, as to any file.
"""
import sys
import numpy as np
import tifffile

FACTOR = 6
src, out = sys.argv[1:3]
with tifffile.TiffFile(src) as t:
    page = t.pages[0]
    scale = page.tags["ModelPixelScaleTag"].value
    tie = page.tags["ModelTiepointTag"].value
    a = page.asarray()

H, W = a.shape[0] // FACTOR, a.shape[1] // FACTOR
blocks = a[: H * FACTOR, : W * FACTOR].reshape(H, FACTOR, W, FACTOR)
mean = blocks.astype(np.float64).mean(axis=(1, 3))
empty = (blocks == 0).any(axis=(1, 3))

# Trim the side with the most empty cells until none is left.
r0, r1, c0, c1 = 0, H, 0, W
while empty[r0:r1, c0:c1].any():
    s = empty[r0:r1, c0:c1]
    worst = int(np.argmax([s[0].mean(), s[-1].mean(), s[:, 0].mean(), s[:, -1].mean()]))
    if worst == 0: r0 += 1
    elif worst == 1: r1 -= 1
    elif worst == 2: c0 += 1
    else: c1 -= 1

z = (np.round(mean[r0:r1, c0:c1] * 16) / 16).astype(np.float32)
px, py = scale[0] * FACTOR, scale[1] * FACTOR
x0, y0 = tie[3] + c0 * px, tie[4] - r0 * py
geokeys = (1, 1, 0, 3, 1024, 0, 1, 2, 1025, 0, 1, 1, 2048, 0, 1, 4326)
tifffile.imwrite(
    out, z, compression="deflate", compressionargs={"level": 9}, predictor=3,
    tile=(256, 256), metadata=None, software=False,
    extratags=[(33550, "d", 3, (px, py, 0.0), True),
               (33922, "d", 6, (0.0, 0.0, 0.0, x0, y0, 0.0), True),
               (34735, "H", len(geokeys), geokeys, True)])
print(f"{out}: {z.shape[1]} x {z.shape[0]} cells, {z.min():.1f} to {z.max():.1f} m")
