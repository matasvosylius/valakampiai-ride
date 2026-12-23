"""Download CC0 materials from Poly Haven into public/assets, verifying each file's published MD5."""
import hashlib, json, pathlib, urllib.request
from concurrent.futures import ThreadPoolExecutor
UA = {"User-Agent": "valakampiai-ride/0.1"}
OUT = pathlib.Path("public/assets")
def get(u, t=60): return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=t).read()
TEX = ["asphalt_02", "pine_bark", "forrest_ground_01", "sparse_grass", "leafy_grass", "white_plaster_02", "clay_roof_tiles_02", "grey_roof_tiles"]
MODELS = ["grass_medium_01", "grass_medium_02", "fern_02", "shrub_02", "shrub_03", "street_lamp_01"]
jobs = []
def files(n): return json.loads(get(f"https://api.polyhaven.com/files/{n}"))
def plan(a):
    k, n = a; r = []; f = files(n)
    if k == "t":
        for m in ("Diffuse", "nor_gl", "arm"):
            v = f[m]["1k"]["jpg"]; r.append((v["url"], v["md5"], OUT / "tex" / f"{n}_{m.lower()}.jpg"))
    elif k in "mp":
        g = f["gltf"]["1k"]["gltf"]
        if k == "m": r.append((g["url"], g["md5"], OUT / "models" / n / f"{n}.gltf"))
        for p, v in g["include"].items():
            if k == "p" and p.endswith(".bin"): continue  # the 949 MB mesh is not needed
            r.append((v["url"], v["md5"], OUT / "models" / n / p))
        for key in f:  # cut-out masks ship separately from the JPG colour maps
            if "alpha" in key.lower():
                v = f[key]["1k"]["png"]; r.append((v["url"], v["md5"], OUT / "models" / n / "alpha.png"))
    return r
def fetch(j):
    u, md5, p = j
    if p.exists() and hashlib.md5(p.read_bytes()).hexdigest() == md5: return p, 0
    b = get(u, 90)
    if hashlib.md5(b).hexdigest() != md5: raise SystemExit(f"checksum mismatch {u}")
    p.parent.mkdir(parents=True, exist_ok=True); p.write_bytes(b); return p, len(b)
with ThreadPoolExecutor(8) as ex:
    for r in ex.map(plan, [("t", n) for n in TEX] + [("m", n) for n in MODELS] + [("p", "pine_tree_01")]): jobs += r
    done = list(ex.map(fetch, jobs))
print(len(done), "files", round(sum(d[1] for d in done) / 1e6, 1), "MB")
