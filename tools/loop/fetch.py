"""Fetch the open data a loop is made of into data/raw/<loop>/. No account or key is needed. A few minutes, and 500 to 800 MB of disk space.
The open map is small once it is here, 30 to 40 MB, but it is read out of files for the whole world: about 1.2 GB go through the network for it.

    tools/.venv/bin/python tools/loop/fetch.py ruda          all of it
    tools/.venv/bin/python tools/loop/fetch.py ruda map      only the open map (also: terrain, canopy)
    tools/.venv/bin/python tools/loop/fetch.py ruda size     fetches nothing, but says how much terrain and canopy would be

The map comes from Overture, which hands out OpenStreetMap in files that can be read in part. The packages: numpy, scipy, shapely, pillow, rasterio, pyarrow.
Afterwards, in this order and each with the same loop: route.py, world.py, streets.py, roadside.py, life.py.
"""
import io, math, os, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
import pyarrow.compute as pc
import pyarrow.dataset as ds
import pyarrow.parquet as pq
import rasterio
from PIL import Image
from common import ABOUT, RAW
from pyarrow import fs
from rasterio.windows import from_bounds

W, S, E, N = ABOUT['box']  # the loop and a good two kilometres around it
RELEASE = '2026-12-16.0'
KINDS = {'transportation': ('segment', 'connector'), 'buildings': ('building',), 'base': ('infrastructure', 'land', 'land_use', 'land_cover', 'water'), 'places': ('place',), 'divisions': ('division',)}
COPERNICUS = 'https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_{0}_DEM/Copernicus_DSM_COG_10_{0}_DEM.tif'.format(ABOUT['heights'])
MR = 6378137
merc = lambda lat, lon: (math.radians(lon) * MR, math.asinh(math.tan(math.radians(lat))) * MR)


def get(url): return urllib.request.urlopen(url, timeout=90).read()


def open_map():
    s3 = fs.S3FileSystem(anonymous=True, region='us-west-2', **({'proxy_options': os.environ['HTTPS_PROXY']} if os.environ.get('HTTPS_PROXY') else {}),
                         **({'tls_ca_file_path': os.environ['SSL_CERT_FILE']} if os.environ.get('SSL_CERT_FILE') else {}))
    here = (pc.field('bbox', 'xmin') < E) & (pc.field('bbox', 'xmax') > W) & (pc.field('bbox', 'ymin') < N) & (pc.field('bbox', 'ymax') > S)
    for theme, kinds in KINDS.items():
        for kind in kinds:
            t = ds.dataset(f'overturemaps-us-west-2/release/{RELEASE}/theme={theme}/type={kind}/', filesystem=s3, format='parquet').to_table(filter=here)
            pq.write_table(t, f'{RAW}ovt_{kind}.parquet'); print(kind, t.num_rows, flush=True)


def terrain():
    z, n = 13, 2 ** 13
    tx, ty = lambda lon: int((lon + 180) / 360 * n), lambda lat: int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)
    x0, x1, y0, y1 = tx(W), tx(E), ty(N), ty(S)
    def tile(k):
        p = np.asarray(Image.open(io.BytesIO(get(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{k[0]}/{k[1]}.png'))).convert('RGB')).astype('f8')
        return p[..., 0] * 256 + p[..., 1] + p[..., 2] / 256 - 32768
    with ThreadPoolExecutor(8) as ex: t = np.vstack([np.hstack(list(ex.map(tile, [(x, y) for x in range(x0, x1 + 1)]))) for y in range(y0, y1 + 1)])
    np.savez_compressed(RAW + 'terrain.npz', z=t.astype('f4'), tile=np.array([z, x0, y0])); print('terrain', t.shape, flush=True)
    with open(RAW + 'copernicus.tif', 'wb') as f: f.write(get(COPERNICUS))


def canopy():
    """Heights of trees, one byte each: quarter metres."""
    x0, y0 = merc(S, W); x1, y1 = merc(N, E); world = 2 * math.pi * MR; tile = world / 512; px = tile / 65536; B = 512
    cols, rows = round((x1 - x0) / px), round((y1 - y0) / px); out = np.lib.format.open_memmap(RAW + 'canopy.npy', 'w+', 'u1', (rows, cols))
    quad = lambda x, y: ''.join(str(((x >> k) & 1) + 2 * ((y >> k) & 1)) for k in range(8, -1, -1))
    def job(k):
        r, c = k; h, w = min(B, rows - r), cols; left, top = x0, y1 - r * px  # as wide as it goes: the files are kept row by row, so narrower pieces would bring every row over again
        with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', GDAL_HTTP_TIMEOUT='90', GDAL_HTTP_MAX_RETRY='4', GDAL_HTTP_RETRY_DELAY='2'):
            for tx in range(int((left + world / 2) // tile), int((left + w * px + world / 2 - 1e-6) // tile) + 1):
                for ty in range(int((world / 2 - top) // tile), int((world / 2 - top + h * px - 1e-6) // tile) + 1):
                    with rasterio.open(f'/vsicurl/https://dataforgood-fb-data.s3.amazonaws.com/forests/v1/alsgedi_global_v6_float/chm/{quad(tx, ty)}.tif') as d:
                        b = d.bounds; a0, a1, b0, b1 = max(left, b.left), min(left + w * px, b.right), max(top - h * px, b.bottom), min(top, b.top)
                        c0, c1, r0, r1 = round((a0 - x0) / px), round((a1 - x0) / px), round((y1 - b1) / px), round((y1 - b0) / px)
                        if r1 > r0 and c1 > c0: out[r0:r1, c0:c1] = np.clip(np.nan_to_num(d.read(1, window=from_bounds(a0, b0, a1, b1, d.transform), out_shape=(r1 - r0, c1 - c0))) * 4 + .5, 0, 255).astype('u1')
    jobs = [(r, 0) for r in range(0, rows, B)]
    with ThreadPoolExecutor(3) as ex:
        for i, _ in enumerate(ex.map(job, jobs)): print('tree heights', i + 1, 'of', len(jobs), flush=True)
    out.flush(); np.save(RAW + 'canopy_bounds.npy', np.array([x0, y0, x1, y1]))


def size():
    """What terrain() and canopy() would bring over the network, from the lengths the servers name and the lists of sizes at the head of the big files."""
    length = lambda url: int(urllib.request.urlopen(urllib.request.Request(url, method='HEAD'), timeout=90).headers['Content-Length']); n = 2 ** 13
    tx, ty = lambda lon: int((lon + 180) / 360 * n), lambda lat: int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)
    with ThreadPoolExecutor(8) as ex: old = sum(ex.map(length, [f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/13/{x}/{y}.png' for x in range(tx(W), tx(E) + 1) for y in range(ty(N), ty(S) + 1)]))
    new = length(COPERNICUS); x0, y0 = merc(S, W); x1, y1 = merc(N, E); world = 2 * math.pi * MR; tile = world / 512; trees = 0
    quad = lambda x, y: ''.join(str(((x >> k) & 1) + 2 * ((y >> k) & 1)) for k in range(8, -1, -1))
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR'):
        for x in range(int((x0 + world / 2) // tile), int((x1 + world / 2) // tile) + 1):
            for y in range(int((world / 2 - y1) // tile), int((world / 2 - y0) // tile) + 1):
                with rasterio.open(f'/vsicurl/https://dataforgood-fb-data.s3.amazonaws.com/forests/v1/alsgedi_global_v6_float/chm/{quad(x, y)}.tif') as d:
                    (h, w), b, px = d.block_shapes[0], d.bounds, d.res[0]; at = lambda v, most: min(most - 1, max(0, int(v / px)))
                    trees += sum(int(d.get_tag_item(f'BLOCK_SIZE_{j}_{i}', 'TIFF', bidx=1) or 0) for i in range(at(b.top - y1, d.height) // h, at(b.top - y0, d.height) // h + 1) for j in range(at(x0 - b.left, d.width) // w, at(x1 - b.left, d.width) // w + 1))
    print(f'terrain {(old + new) / 1e6:.0f} MB, tree heights {trees / 1e6:.0f} MB over the network; {(x1 - x0) * (y1 - y0) / (tile / 65536) ** 2 / 1e6:.0f} MB on the disk')


if __name__ == '__main__':
    if sys.argv[1:] == ['size']: sys.exit(size())
    os.makedirs(RAW, exist_ok=True)
    for name, fetch in (('map', open_map), ('terrain', terrain), ('canopy', canopy)):
        if len(sys.argv) < 2 or name in sys.argv[1:]: fetch()
