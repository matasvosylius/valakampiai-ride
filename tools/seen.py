"""Packs the two pictures made by dev/seen.ts into public/data: which woods can be seen from the road.

    tools/.venv/bin/python tools/seen.py FOLDER     (FOLDER holds far.png from k.picture(0) and views.png from k.views())

Distances are rounded up to a few steps, which packs far better and never hides anything. Restart the dev server afterwards.
"""
import pathlib, sys
import numpy as np
from PIL import Image

STEPS = [0, 8, 12, 16, 24, 32, 48, 64, 96, 128, 160, 255]  # times 8 m
UP = np.array([next(s for s in STEPS if s >= v) for v in range(256)], np.uint8)


def put(pixels, name):
    colours, index = np.unique(pixels.reshape(-1, 3), axis=0, return_inverse=True)
    assert len(colours) <= 256, name
    im = Image.fromarray(index.reshape(pixels.shape[:2]).astype(np.uint8), "P")
    im.putpalette(colours.flatten().tolist() + [0] * (768 - colours.size))
    path = pathlib.Path("public/data") / name
    im.save(path, optimize=True, bits=2 if len(colours) <= 4 else 8)
    assert np.array_equal(np.asarray(Image.open(path).convert("RGB")), pixels), name
    print(path, path.stat().st_size, "bytes")


if __name__ == "__main__":
    folder = pathlib.Path(sys.argv[1])
    read = lambda name: np.asarray(Image.open(folder / name).convert("RGB"))
    put(UP[read("far.png")], "seen.png")
    put(read("views.png"), "views.png")
