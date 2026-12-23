"""Read open elevation tiles and only the loop's window of Meta's 1 m canopy height map."""
import io, math, urllib.request
import numpy as np, rasterio
from PIL import Image
from rasterio.windows import from_bounds
S, W, N, E = 54.7205, 25.2760, 54.7520, 25.3360
R = 6378137
def merc(lat, lon): return math.radians(lon) * R, math.asinh(math.tan(math.radians(lat))) * R
x0, y0 = merc(S, W); x1, y1 = merc(N, E)
def quadkey(tx, ty, z): return "".join(str(((tx >> k) & 1) + 2 * ((ty >> k) & 1)) for k in range(z - 1, -1, -1))
WORLD = 2 * math.pi * R; T9 = WORLD / 512          # the canopy map comes in zoom-9 tiles
PX = T9 / 65536; cols, rows_ = round((x1 - x0) / PX), round((y1 - y0) / PX); a = np.full((rows_, cols), np.nan, "f4")
with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_TIMEOUT="40"):
    for tx in range(int((x0 + WORLD / 2) // T9), int((x1 + WORLD / 2) // T9) + 1):
        for ty in range(int((WORLD / 2 - y1) // T9), int((WORLD / 2 - y0) // T9) + 1):
            q = quadkey(tx, ty, 9)
            with rasterio.open(f"/vsicurl/https://dataforgood-fb-data.s3.amazonaws.com/forests/v1/alsgedi_global_v6_float/chm/{q}.tif") as d:
                # Only the part of the window this tile really covers, put back at its own place.
                B = d.bounds; X0, X1, Y0, Y1 = max(x0, B.left), min(x1, B.right), max(y0, B.bottom), min(y1, B.top)
                c0, c1, r0, r1 = round((X0 - x0) / PX), round((X1 - x0) / PX), round((y1 - Y1) / PX), round((y1 - Y0) / PX)
                part = d.read(1, window=from_bounds(X0, Y0, X1, Y1, d.transform), out_shape=(r1 - r0, c1 - c0)); a[r0:r1, c0:c1] = part
                print("tile", q, part.shape, "-> columns", c0, c1, "rows", r0, r1)
assert np.isfinite(a).mean() > .999, "canopy map has uncovered area"
a = np.nan_to_num(a); print("canopy", a.shape, "max", a.max(), "mean>2m", a[a > 2].mean(), "cover", (a > 3).mean())
np.savez_compressed("data/raw/canopy.npz", h=np.clip(a, 0, 60).astype("f4"), bounds=np.array([x0, y0, x1, y1]))
z = 13; n = 2 ** z
tx = lambda lon: (lon + 180) / 360 * n
ty = lambda lat: (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
X0, X1, Y0, Y1 = int(tx(W)), int(tx(E)), int(ty(N)), int(ty(S))
rows = []
for y in range(Y0, Y1 + 1):
    row = []
    for x in range(X0, X1 + 1):
        q = urllib.request.urlopen(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png", timeout=30).read()
        p = np.asarray(Image.open(io.BytesIO(q)).convert("RGB")).astype("f8")
        row.append(p[..., 0] * 256 + p[..., 1] + p[..., 2] / 256 - 32768)
    rows.append(np.hstack(row))
t = np.vstack(rows); print("terrain", t.shape, t.min(), t.max())
np.savez_compressed("data/raw/terrain.npz", z=t.astype("f4"), tile=np.array([z, X0, Y0]))
