"""
Make the pictures the game loads smaller for the way over the network: one set for each quality setting.

high:   the same pixels in less space, so nothing looks different.
medium: compressed a little harder, same size in pixels.
low:    half as many pixels each way (or fewer), for phones and weak computers.
phone:  smaller still, but only of the largest ones; the rest of a phone's pictures are those of the low set.

public/assets/variants.json lists them with a mark of the picture each was made from. When that picture has changed since,
vite.config.ts leaves the old copy out and the game takes the original, until this script has run again:

    tools/.venv/bin/python tools/shrink.py            all of them
    tools/.venv/bin/python tools/shrink.py data/ruda  only those whose name begins like this; the others stay as they are

Needs jpegtran (libjpeg-turbo) for the high set.
"""
import hashlib, io, json, pathlib, shutil, subprocess, sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image

PUBLIC = pathlib.Path("public")
FERN = [f"assets/models/fern_02/textures/fern_02_{k}_1k.jpg" for k in ("diff", "nor_gl", "arm")]
COLOR = [f"assets/tex/{n}_diffuse.jpg" for n in ("asphalt_clean", "clay_roof_tiles_02", "forrest_ground_01", "grey_roof_tiles", "leafy_grass", "pine_bark", "white_plaster_02")] + FERN[:1]
DATA = [f"assets/tex/{n}.jpg" for n in ("asphalt_clean_nor_gl", "clay_roof_tiles_02_nor_gl", "clay_roof_tiles_02_arm", "forrest_ground_01_nor_gl", "grey_roof_tiles_nor_gl", "grey_roof_tiles_arm", "leafy_grass_nor_gl", "pine_bark_nor_gl", "white_plaster_02_nor_gl", "white_plaster_02_arm")] + FERN[1:]
CUTOUT = ["assets/tex/branches.png", "assets/tex/grass_tufts.png"]
LOOPS = ("ruda", "bezdonys", "ruda-plus", "treniruociu")  # the long loops, made by tools/loop
MAPS = ["data/streets.png", "data/ground.png", "data/sun.png"] + [f"data/{l}/{n}.png" for l in LOOPS for n in ("streets", "ground", "land", "sun", "wood", "wide")]  # read as numbers: the same pixels, except HALF
HALF = ["data/streets.png"] + [f"data/{l}/streets.png" for l in LOOPS]  # low only: the average of every four points
WIDE = {"assets/clouds.webp": 4096, "assets/overview/ground.webp": 2048, "assets/overview/far.webp": 1024, **{f"assets/overview/{l}/{n}.webp": w for l in LOOPS for n, w in (("ground", 2048), ("far", 1280))}}  # low only: width there
POCKET = {"data/streets.png": 1336, "data/ground.png": 1024, "assets/clouds.webp": 2048, "assets/models/fern_02/alpha.png": 512,
          **{f"data/{l}/{n}.png": None for l in LOOPS for n in ("ground", "sun", "land", "wide")}}  # phone: width there, or None for half of what it is
NAMES = {f"data/{l}/{n}.png": c for l in LOOPS for n, c in (("sun", 2), ("wide", 0))}  # the channel that numbers the crops: there is nothing between two of them


def webp(im, **o):
    b = io.BytesIO()
    im.save(b, "WEBP", method=6, exact=True, **o)
    return b.getvalue()


def smaller(im, width):
    # Channel by channel: otherwise the colour under the clear parts of a leaf picture turns black, and so do the edges of far leaves.
    return Image.merge(im.mode, [c.resize((width, round(im.height * width / im.width)), Image.LANCZOS) for c in im.split()])


def same(a, b): return np.array_equal(np.asarray(a), np.asarray(b.convert(a.mode)))


def pocket(name, im):
    if im.mode.startswith("I"): im = Image.fromarray((np.asarray(im) // 257).astype(np.uint8))  # 16 bits a point
    width = POCKET[name] or im.width // 2
    small = im.convert("RGB").resize((width, round(im.height * width / im.width)), Image.BOX)
    if name in NAMES: k = im.width // small.width; small = np.asarray(small).copy(); small[..., NAMES[name]] = np.asarray(im)[::k, ::k, NAMES[name]]; small = Image.fromarray(small)
    return webp(small, lossless=True, quality=100) if name in MAPS else webp(small, quality=84)


def make(name):
    """Every set's copy of one picture: {set: (extension, bytes)}."""
    out = shrunk(name)
    if name in POCKET: out["phone"] = (".webp", pocket(name, Image.open(PUBLIC / name)))
    return out


def shrunk(name):
    src = PUBLIC / name
    raw, im = src.read_bytes(), Image.open(src)
    im.load()
    if name in MAPS or name in CUTOUT:
        best = webp(im, lossless=True, quality=100)
        assert same(im, Image.open(io.BytesIO(best))), name
        if name in MAPS: return {"high": (".webp", best), "medium": (".webp", best), "low": (".webp", webp(im.resize((im.width // 2, im.height // 2), Image.BOX), lossless=True, quality=100) if name in HALF else best)}
        return {"high": (".webp", best), "medium": (".webp", webp(im, quality=90, alpha_quality=100)),
                "low": (".webp", webp(smaller(im, im.width // 2), quality=84, alpha_quality=90))}
    if name not in COLOR + DATA + list(WIDE): return {}
    if name in WIDE: return {"low": (".webp", webp(smaller(im, WIDE[name]), quality=84))}
    out = {}
    tight = subprocess.run(["jpegtran", "-copy", "none", "-optimize", "-progressive", str(src)], capture_output=True, check=True).stdout
    assert same(im, Image.open(io.BytesIO(tight))), name
    if len(tight) < len(raw): out["high"] = (".jpg", tight)
    im = im.convert("RGB")
    out["medium"] = (".webp", webp(im, quality=86 if name in COLOR else 84))
    out["low"] = (".webp", webp(smaller(im, im.width // 2), quality=80))
    return out


if __name__ == "__main__":
    names = COLOR + DATA + CUTOUT + MAPS + list(WIDE) + [n for n in POCKET if n not in MAPS and n not in WIDE]
    table, total, only = {}, {}, tuple(sys.argv[1:])
    if only: names, table = [n for n in names if n.startswith(only)], json.loads((PUBLIC / "assets" / "variants.json").read_text())
    else:
        for k in ("high", "medium", "low", "phone"): shutil.rmtree(PUBLIC / "assets" / k, ignore_errors=True)
    with ProcessPoolExecutor(6) as ex:
        for name, made in zip(names, ex.map(make, names)):
            size = (PUBLIC / name).stat().st_size
            row = table[f"/{name}"] = {"of": hashlib.sha1((PUBLIC / name).read_bytes()).hexdigest()[:10]}
            for k in ("high", "medium", "low", "phone"):
                if k == "phone" and k not in made: continue
                if k not in made or len(made[k][1]) >= size: total[k] = total.get(k, 0) + size; continue
                ext, data = made[k]
                to = PUBLIC / "assets" / k / pathlib.Path(name.removeprefix("assets/")).with_suffix(ext)
                to.parent.mkdir(parents=True, exist_ok=True)
                to.write_bytes(data)
                row[k] = "/" + to.relative_to(PUBLIC).as_posix()
                total[k] = total.get(k, 0) + len(data)
            print(name, size // 1000, {k: len(v[1]) // 1000 for k, v in made.items()})
    (PUBLIC / "assets" / "variants.json").write_text(json.dumps({f"/{n}": table[f"/{n}"] for n in COLOR + DATA + CUTOUT + MAPS + list(WIDE) if f"/{n}" in table}, indent=1) + "\n")
    print({k: round(v / 1e6, 2) for k, v in total.items()}, "MB")
