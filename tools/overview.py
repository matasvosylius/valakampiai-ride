"""Paint the loop as it looks from the air, for the first screen of the game.

Run after tools/world.py, from the project folder: tools/.venv/bin/python tools/overview.py [preview folder]
Inputs : data/raw/{osm,relations}.json, canopy.npz, terrain.npz, public/data/{route,world}.json, trees.bin, height.bin
Outputs: public/assets/overview/ground.webp (ground with sunlight and shadows), trees.bin (every tree, 8 bytes each),
         far.webp and far.bin (the land beyond the mapped square, mostly lost in haze), overview.json (beaches, river bridge)

Nothing here is downloaded, and no aerial photo is used: colours are painted from the same map data as the game.
Beyond 1.9 km from the middle there is no tree-height data, so forest there comes from map outlines, and from chance where the map has none.
"""
import json, math, sys, time
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, map_coordinates, maximum_filter, zoom
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Polygon, box
from shapely.ops import polygonize, unary_union
from bridge import A as DECK_A, B as DECK_B
from geo import KX, KY, LAT0, LON0, to_xy

T0 = time.time()
def log(*a): print(f'[{time.time() - T0:5.1f}s]', *a, flush=True)
rng = np.random.default_rng(11)
world = json.load(open('public/data/world.json')); route = json.load(open('public/data/route.json'))
HALF, STEP, GRID = world['half'], world['step'], world['grid']
SIZE = 4096; PX = 2 * HALF / SIZE  # metres per pixel of the picture
FAR, FAR_SIZE, FAR_STEP = 6000, 2048, 60; WOODS = 2700  # trees stand up to WOODS metres from the middle
SUN_EL = math.radians(31)  # a little higher than in the game: at 19 degrees every clearing would lie in shade
AZ = math.radians(world['sun']['azimuth']); SUN = np.array([math.sin(AZ), math.cos(AZ)])  # east, north
R = np.c_[route['x'], route['n']]; rtree = cKDTree(R)
osm = json.load(open('data/raw/osm.json'))['elements']; rel = json.load(open('data/raw/relations.json'))
lin = lambda *c: (np.array(c, 'f4') / 255) ** 2.2  # colours are written as they look on screen

# ---------- map shapes
geo = lambda g: [to_xy(q['lat'], q['lon']) for q in g if q]
wide = box(-FAR, -FAR, FAR, FAR)
def rel_poly(r):
    def rings(role):
        ls = [LineString(geo(m['geometry'])) for m in r['members'] if (m['role'] or 'outer') == role and len(m.get('geometry') or []) > 1]
        return unary_union(list(polygonize(unary_union(ls)))) if ls else Polygon()
    return rings('outer').difference(rings('inner'))
def polys(test):
    out = [Polygon(geo(e['geometry'])).buffer(0) for e in osm if e['type'] == 'way' and test(e['tags']) and len(e.get('geometry', [])) > 3]
    return unary_union(out + [rel_poly(r) for r in rel if test(r['tags'])]).intersection(wide)
def raster(shape, half, size, ss=2):
    n = size * ss; im = Image.new('L', (n, n)); d = ImageDraw.Draw(im); k = n / (2 * half)
    for g in getattr(shape, 'geoms', [shape]):
        if g.is_empty or not hasattr(g, 'exterior'): continue
        d.polygon([((x + half) * k, (half - y) * k) for x, y in g.exterior.coords], fill=255)
        for h in g.interiors: d.polygon([((x + half) * k, (half - y) * k) for x, y in h.coords], fill=0)
    return np.asarray(im.resize((size, size), Image.BOX)).astype('f4') / 255
def lines(items, half, size, ss=2):
    n = size * ss; im = Image.new('L', (n, n)); d = ImageDraw.Draw(im); k = n / (2 * half)
    for P, w in items:
        q = [((x + half) * k, (half - y) * k) for x, y in P]; d.line(q, fill=255, width=max(1, round(w * k)), joint='curve')
        for x, y in (q[0], q[-1]): d.ellipse([x - w * k / 2, y - w * k / 2, x + w * k / 2, y + w * k / 2], fill=255)
    return np.asarray(im.resize((size, size), Image.BOX)).astype('f4') / 255

river = polys(lambda t: t.get('water') == 'river'); pond = polys(lambda t: t.get('natural') == 'water' and t.get('water') != 'river' or t.get('leisure') == 'swimming_pool')
beach = polys(lambda t: t.get('natural') in ('beach', 'sand') and t.get('surface') != 'grass'); forest = polys(lambda t: t.get('landuse') == 'forest' or t.get('natural') == 'wood')
meadow = polys(lambda t: t.get('landuse') == 'meadow' or t.get('natural') in ('heath', 'wetland', 'scrub'))
homes = polys(lambda t: t.get('landuse') in ('residential', 'commercial', 'industrial', 'retail', 'garages', 'religious'))
pitch = polys(lambda t: t.get('leisure') in ('pitch', 'playground')); parking = polys(lambda t: t.get('amenity') == 'parking')
log('river reaches', [round(v) for v in river.bounds], 'forest ha', round(forest.area / 1e4))

# ---------- heights
MR = 6378137
c = np.load('data/raw/canopy.npz'); ch, (l, b, r_, t_) = c['h'], c['bounds']; cp = (r_ - l) / ch.shape[1]
def canopy_at(x, n):
    la, lo = LAT0 + n / KY, LON0 + x / KX; mx, my = np.radians(lo) * MR, np.arcsinh(np.tan(np.radians(la))) * MR
    return map_coordinates(ch, [(t_ - my) / cp - .5, (mx - l) / cp - .5], order=1, mode='reflect')
H = np.fromfile('public/data/height.bin', '<u2').reshape(GRID, GRID).astype('f4') * world['hscale'] + world['hmin']
def height_at(x, n): return map_coordinates(H, [(HALF - n) / STEP, (x + HALF) / STEP], order=1, mode='nearest')
a = (np.arange(SIZE, dtype='f4') + .5) * PX - HALF; X, N = np.meshgrid(a, -a)
ground = height_at(X, N).astype('f4')
droad = map_coordinates(rtree.query(np.c_[X[::8, ::8].ravel(), N[::8, ::8].ravel()])[0].reshape(SIZE // 8, SIZE // 8), np.mgrid[0:SIZE, 0:SIZE].astype('f4') / 8 - .44, order=1, mode='nearest')
def cloud(scale, seed, size=SIZE, px=PX):
    """Soft random pattern with features about `scale` metres wide, mean 0 and spread 1."""
    q = max(1, int(scale / px / 5)); m = size // q + 2; g = gaussian_filter(np.random.default_rng(seed).standard_normal((m, m)).astype('f4'), scale / px / q / 2.6, mode='wrap'); g /= g.std()
    return g[:size, :size] if q == 1 else map_coordinates(g, np.mgrid[0:size, 0:size].astype('f4') / q, order=1, mode='nearest')
log('heights ready')

# ---------- streets
W = {'primary': 12, 'secondary': 8.5, 'tertiary': 7.5, 'primary_link': 6.5, 'residential': 5.6, 'unclassified': 6.4, 'service': 3.8, 'living_street': 5, 'cycleway': 2.6, 'footway': 2.0}
SOFT = ('ground', 'dirt', 'unpaved', 'gravel', 'sand', 'compacted', 'fine_gravel')
ways = [e for e in osm if e['type'] == 'way' and 'highway' in e['tags'] and len(e.get('geometry', [])) > 1]
pick = lambda test, w: [(geo(e['geometry']), w(e['tags'])) for e in ways if test(e['tags'])]
hard = lambda t: t.get('surface') not in SOFT
road = lines(pick(lambda t: t['highway'] in W and t['highway'] not in ('footway', 'cycleway') and hard(t), lambda t: W[t['highway']]), HALF, SIZE)
road = np.maximum(road, lines([(np.r_[R, R[:1]].tolist(), 6.6)], HALF, SIZE)); lot = raster(parking, HALF, SIZE)
walk = lines(pick(lambda t: t['highway'] in ('footway', 'cycleway') and hard(t), lambda t: W[t['highway']]), HALF, SIZE)
track = lines(pick(lambda t: t['highway'] in ('path', 'track') or not hard(t), lambda t: 1.8 if t['highway'] == 'path' else 3.0), HALF, SIZE)
houses = [(Polygon(q['p']), q) for q in world['buildings']]
roofs = raster(unary_union([p.buffer(0) for p, _ in houses]), HALF, SIZE); wet = raster(river, HALF, SIZE)
log('streets and', len(houses), 'houses drawn')

# ---------- trees: beside the loop exactly those of the game, farther out as many as the tree-height map shows
T = np.fromfile('public/data/trees.bin', '<f4').reshape(-1, 6); T = T[rtree.query(T[:, :2])[0] < 150]
gap = 4.7; u, v = np.meshgrid(np.arange(-HALF + 3, HALF - 3, gap * .87), np.arange(-HALF + 3, HALF - 3, gap)); v = v + (np.arange(u.shape[1]) % 2) * gap / 2
x, n = (u + rng.uniform(-.36, .36, u.shape) * gap).ravel(), (v + rng.uniform(-.36, .36, u.shape) * gap).ravel(); m = (abs(x) < HALF - 4) & (abs(n) < HALF - 4); x, n = x[m], n[m]
smooth = gaussian_filter(ch, 1.0); ch_, ch = ch, smooth; h = canopy_at(x, n); ch = ch_
at = lambda img, x, n: img[np.clip(((HALF - n) / PX).astype(int), 0, SIZE - 1), np.clip(((x + HALF) / PX).astype(int), 0, SIZE - 1)]
free = (at(np.maximum(road, lot), x, n) < .3) & (at(roofs, x, n) < .1) & (at(wet, x, n) < .5) & (at(walk, x, n) < .5)
keep = (h > 3.2) & free & (rtree.query(np.c_[x, n])[0] >= 150) & (rng.random(len(x)) < np.clip(1.35 - h / 48, .6, 1)); x, n, h = x[keep], n[keep], h[keep]
near = len(T); x, n, h, kind = np.r_[T[:, 0], x], np.r_[T[:, 1], n], np.r_[T[:, 3], h * rng.uniform(.9, 1.16, len(x))], np.r_[T[:, 4], np.full(len(x), -1)]
h = np.clip(h, 2, 36); log('trees beside the loop', near, 'farther out', len(x) - near)
# Which kind: pine and spruce in the forest, broadleaf along the river, round houses and at sunny edges.
cover = gaussian_filter((canopy_at(X[::4, ::4], N[::4, ::4]) > 5).astype('f4'), 3); depth = map_coordinates(cover, [((HALF - n) / PX / 4), ((x + HALF) / PX / 4)], order=1, mode='nearest')
shore = gaussian_filter(wet[::4, ::4], 14); shore /= max(1e-6, shore.max()); by_river = map_coordinates(shore, [((HALF - n) / PX / 4), ((x + HALF) / PX / 4)], order=1, mode='nearest')
low = height_at(x, n) - world['river']['level'] < 6; town = cKDTree([q['p'][0] for q in world['buildings']]).query(np.c_[x, n])[0]
patch = at(cloud(150, 5), x, n); fine = at(cloud(38, 6), x, n); dice = rng.random(len(x)); dice2 = rng.random(len(x))
leafy = np.where(kind == 1, dice < .75, dice < .06 + .26 * np.clip(patch - .1, 0, 1.6) + .6 * by_river * low + .32 * (town < 30) + .38 * np.clip(1 - depth * 1.25, 0, 1)); spruce = ~leafy & (dice2 < np.clip(.24 + .20 * fine - .16 * patch, .03, .75))
# Pictures: 0-2 pine, 3-4 spruce, 5 maple, 6 oak, 7 linden, 8-9 birch, 10 alder, 11 young.
some = lambda *k: rng.choice(k, len(x))
K = np.where(leafy, np.where(low, some(10, 10, 5, 7, 8), some(5, 6, 7, 7, 8, 9, 11)), np.where(spruce, some(3, 4), some(0, 1, 2)))
for q, set_ in {2: (0, 1, 2), 3: (3, 4), 4: (8, 9), 5: (11,), 6: (6,), 7: (7,), 8: (5,)}.items(): K = np.where(np.round(kind) == q, some(*set_), K)
round_ = K >= 5

# ---------- what the low sun sees: treetops and roofs over the ground
top = np.zeros((SIZE, SIZE), 'f4'); rad = np.where(round_, .20 * h + .6, np.where((K == 3) | (K == 4), .125 * h + .3, .145 * h + .4)); i0, j0 = (HALF - n) / PX - .5, (x + HALF) / PX - .5
ic, jc = np.round(i0).astype(int), np.round(j0).astype(int); reach = int(math.ceil(rad.max() / PX))
for di in range(-reach, reach + 1):
    for dj in range(-reach, reach + 1):
        d = np.hypot(ic + di - i0, jc + dj - j0) * PX / rad; ok = (d < 1) & (ic + di >= 0) & (ic + di < SIZE) & (jc + dj >= 0) & (jc + dj < SIZE)
        if ok.any(): np.maximum.at(top, (ic[ok] + di, jc[ok] + dj), (h[ok] * (1 - np.where(round_[ok], .42, .62) * d[ok] ** 2)).astype('f4'))
crowns = top.copy()
for p, q in houses:
    x0, y0, x1, y1 = p.bounds; i1, i2, j1, j2 = int((HALF - y1) / PX), int((HALF - y0) / PX) + 2, int((x0 + HALF) / PX), int((x1 + HALF) / PX) + 2
    if i1 < 0 or j1 < 0 or i2 > SIZE or j2 > SIZE: continue
    im = Image.new('L', (j2 - j1, i2 - i1)); ImageDraw.Draw(im).polygon([((x_ + HALF) / PX - j1, (HALF - y_) / PX - i1) for x_, y_ in p.exterior.coords], fill=1); s_ = np.asarray(im) > 0
    top[i1:i2, j1:j2][s_] = np.maximum(top[i1:i2, j1:j2][s_], q['h'] + (2.2 if q['roof'] == 'gable' else .3))
log('treetops drawn')
surface = ground + top; shade = np.full_like(surface, -1e3); tan = math.tan(SUN_EL)
for s in np.arange(PX * 1.4, 64, PX * 1.15):
    di, dj = int(round(-SUN[1] * s / PX)), int(round(SUN[0] * s / PX)); a_, b_ = slice(max(0, -di), SIZE - max(0, di)), slice(max(0, -dj), SIZE - max(0, dj))
    np.maximum(shade[a_, b_], surface[max(0, di):SIZE + min(0, di), max(0, dj):SIZE + min(0, dj)] - s * tan, out=shade[a_, b_])
# How far up its trunk and crown each tree stands in its neighbours' shade, 0..1.
soft = gaussian_filter(shade, 1.2); up = at(soft, x + SUN[0] * rad * .7, n + SUN[1] * rad * .7) + rad * .7 * tan - height_at(x, n); dark = np.clip(up / h, 0, 1)
log('shade: median share of a tree', np.median(dark).round(2))
lit = np.clip(1 - (shade - ground) / 1.2, 0, 1); lit = gaussian_filter(lit, .55); closed = gaussian_filter((crowns > 2).astype('f4'), 1.0)
sky = 1 - .62 * gaussian_filter(np.clip(top / 9, 0, 1), 4.5)

# ---------- the ground itself
C40, C9, C3, C1 = cloud(60, 1), cloud(14, 2), cloud(5, 3), cloud(1.8, 4); mix = lambda A, B, k: A + (B - A) * np.clip(k, 0, 1)[..., None]
green, dry, lush = lin(104, 116, 62), lin(148, 143, 92), lin(82, 104, 50)
base = mix(np.broadcast_to(green, (SIZE, SIZE, 3)).copy(), dry, .30 + .22 * C40 + .13 * C9 + .06 * C3); base = mix(base, lush, .22 + .2 * cloud(33, 9) - .1 * C9)
field = gaussian_filter(raster(meadow, HALF, SIZE), 2); base = mix(base, lin(158, 152, 96), field * (.42 + .16 * C40 + .10 * C9))
yard = gaussian_filter(raster(homes, HALF, SIZE), 1.5); base = mix(base, lin(88, 110, 58), yard * (.42 + .2 * cloud(22, 12))); base = mix(base, lin(152, 142, 118), yard * np.clip(cloud(16, 13) - 1.0, 0, 1) * .8)
play = raster(pitch, HALF, SIZE); base = mix(base, lin(92, 122, 62), play * .75)
bank = np.clip(1 - (ground - world['river']['level'] - .1) / 1.6, 0, 1); base = mix(base, lin(116, 112, 76), bank * .6)
litter = mix(np.broadcast_to(lin(74, 70, 42), (SIZE, SIZE, 3)).copy(), lin(58, 68, 32), .5 + .3 * C9); base = mix(base, litter, closed * .96)
sand = raster(beach, HALF, SIZE) * np.clip(1 - closed * 1.1, 0, 1); base = mix(base, lin(214, 197, 160), np.clip(gaussian_filter(sand, .8) * (.93 + .05 * C9 + .04 * C1), 0, 1)); base = mix(base, lin(170, 150, 112), track * .82)
base = mix(base, lin(158, 154, 146), walk * .85); tar = lin(118, 117, 116)
asphalt = np.maximum(road, lot * .96); base = mix(base, lin(160, 152, 128), np.clip(gaussian_filter(road, 1.1) * 1.8, 0, 1) * (1 - road) * .45); base = mix(base, tar, asphalt * .97)
base = mix(base, lin(46, 74, 82), raster(pond, HALF, SIZE)); base = mix(base, lin(52, 62, 56), wet); base = mix(base, lin(96, 90, 82), roofs * .9)
base *= (1 + .055 * C1 + .05 * C3)[..., None].clip(.75, 1.3); gx, gy = np.gradient(gaussian_filter(ground, 2), PX)
slope = np.clip(1 + (-gy * SUN[0] + gx * SUN[1]) / tan * .9, .45, 1.6)
light = (lit * slope * (1 - .72 * closed))[..., None] * np.array([1.62, 1.33, .98], 'f4') + (sky * (1 - .42 * closed))[..., None] * np.array([.40, .50, .66], 'f4')
picture = np.clip(base * light, 0, 1) ** (1 / 2.2); log('ground painted, mean', (picture.mean((0, 1)) * 255).round())
Image.fromarray((picture * 255 + .5).astype('u1')).save('public/assets/overview/ground.webp', quality=86, method=4)

# ---------- the land beyond
tz = np.load('data/raw/terrain.npz'); th = gaussian_filter(tz['z'].astype('f8'), 1.1); zz, tx0, ty0 = tz['tile']
def terrain_at(x, n):
    la, lo = LAT0 + n / KY, LON0 + x / KX; k = 2.0 ** zz
    u = ((lo + 180) / 360 * k - tx0) * 256; v = ((1 - np.arcsinh(np.tan(np.radians(la))) / math.pi) / 2 * k - ty0) * 256
    return map_coordinates(th, [v - .5, u - .5], order=1, mode='reflect')
g = np.arange(-FAR, FAR + 1, FAR_STEP); Xf, Nf = np.meshgrid(g, g[::-1]); level = world['river']['level']; inner = lambda x, n: (np.clip(x, -HALF, HALF), np.clip(n, -HALF, HALF))
F = terrain_at(Xf, Nf); edge = height_at(*inner(Xf, Nf)) - terrain_at(*inner(Xf, Nf))
out_ = np.maximum(np.maximum(abs(Xf), abs(Nf)) - HALF, 0); F = F + edge * np.exp(-out_ / 250)
wetf = raster(river, FAR + FAR_STEP / 2, len(g), 6); F = np.where(wetf > .5, level - 2, np.maximum(F, level + 1.2)); F = np.where(np.maximum(abs(Xf), abs(Nf)) < HALF, F - 12, F)
np.round(np.clip((F - 80) * 100, 0, 65535)).astype('<u2').tofile('public/assets/overview/far.bin')
fp = 2 * FAR / FAR_SIZE; q = lambda s, k: cloud(s, k, FAR_SIZE, fp); a = (np.arange(FAR_SIZE) + .5) * fp - FAR; Xf, Nf = np.meshgrid(a, -a)
known = raster(unary_union([meadow, homes]), FAR, FAR_SIZE); woods = raster(forest, FAR, FAR_SIZE); canopy = canopy_at(Xf, Nf); has = (abs(Xf) < 1880) & (Nf > -1760) & (Nf < 1705); rough = q(420, 21) * .8 + q(130, 22) * .5 + q(45, 26) * .3
woods = np.where(has, canopy > 4, np.maximum(woods > .5, (rough > -.1) & (known < .3))).astype('f4'); river_f = raster(river, FAR, FAR_SIZE); woods *= gaussian_filter(river_f, 1.5) < .05
pic = mix(np.broadcast_to(lin(112, 122, 66), (FAR_SIZE, FAR_SIZE, 3)).copy(), lin(150, 145, 94), .4 + .25 * q(260, 23) + .15 * q(60, 27)); shut = gaussian_filter(woods, .5)
wood = mix(np.broadcast_to(lin(48, 60, 30), (FAR_SIZE, FAR_SIZE, 3)).copy(), lin(92, 104, 52), .36 + .16 * q(120, 24) + .30 * q(9, 25)); di, dj = -int(round(SUN[1] * 26 / fp)), int(round(SUN[0] * 26 / fp))
cast = np.clip(np.roll(shut, (-di, -dj), (0, 1)) - shut, 0, 1); pic = pic * (1 - .62 * gaussian_filter(cast, .7))[..., None]; pic = pic + (wood - pic) * shut[..., None]
pic = pic + (lin(52, 62, 56) - pic) * river_f[..., None]; Image.fromarray((np.clip(pic * 1.35, 0, 1) ** (1 / 2.2) * 255).astype('u1')).save('public/assets/overview/far.webp', quality=82)
# The forest goes on past the mapped square, sparser and with bigger crowns the farther it is.
u, v = np.meshgrid(np.arange(-WOODS, WOODS, 7.4), np.arange(-WOODS, WOODS, 7.4)); fx, fn = (u + rng.uniform(-3, 3, u.shape)).ravel(), (v + rng.uniform(-3, 3, u.shape)).ravel(); rim = np.maximum(abs(fx), abs(fn))
i, j = np.clip(((FAR - fn) / fp).astype(int), 0, FAR_SIZE - 1), np.clip(((fx + FAR) / fp).astype(int), 0, FAR_SIZE - 1); m = (rim > HALF - 4) & (rim < WOODS - 2) & (woods[i, j] > .5) & (rng.random(len(fx)) < 1 - .5 * (rim - HALF) / (WOODS - HALF))
fx, fn, rim = fx[m], fn[m], rim[m]; nf = len(fx); fk = np.where(rng.random(nf) < .2, rng.choice((5, 6, 7, 8), nf), np.where(rng.random(nf) < .3, rng.choice((3, 4), nf), rng.choice((0, 1, 2), nf)))
log('trees past the square', nf); x, n, h, K, dark = np.r_[x, fx], np.r_[n, fn], np.r_[h, rng.uniform(17, 27, nf) * (1 + .3 * (rim - HALF) / (WOODS - HALF))], np.r_[K, fk], np.r_[dark, rng.uniform(.6, .92, nf)]
patch, fine = (np.r_[k_, rng.normal(0, .8, nf)] for k_ in (patch, fine))

# ---------- trees, 8 bytes each: east and north (u16 over WOODS each way), height (0.15 m), picture, shade, tone
tone = np.clip(.5 + .16 * patch + .10 * fine + rng.normal(0, .13, len(x)), 0, 1); order = np.lexsort((rng.random(len(x)), ((x + WOODS) // 300).astype(int), ((WOODS - n) // 300).astype(int)))
out = np.zeros(len(x), dtype=[('x', '<u2'), ('n', '<u2'), ('h', 'u1'), ('k', 'u1'), ('s', 'u1'), ('t', 'u1')])
out['x'], out['n'] = np.round((x + WOODS) / (2 * WOODS) * 65535), np.round((n + WOODS) / (2 * WOODS) * 65535)
out['h'], out['k'], out['s'], out['t'] = np.clip(np.round(h / .15), 1, 255), K, np.round(dark * 255), np.round(tone * 255)
out[order].tofile('public/assets/overview/trees.bin'); log('trees', len(out), 'broadleaf', round(float(round_.mean()), 2), 'spruce', round(float(spruce.mean()), 2))

# ---------- names and bridges
places = []
for r in rel:
    name = r['tags'].get('name', '')
    if r['tags'].get('natural') == 'beach' and name.startswith('Valakampių'):
        q = rel_poly(r).centroid; places.append({'name': name.replace('Valakampių ', '').replace('II-asis', '2-asis').replace('I-asis', '1-asis'), 'at': [round(q.x), round(q.y)], 'kind': 'beach'})
places.append({'name': 'Antakalnio g. bridge', 'at': ((DECK_A + DECK_B) / 2).round().tolist(), 'kind': 'bridge'})
spans = [LineString(geo(e['geometry'])) for e in ways if e['tags'].get('bridge') == 'yes' and e['tags']['highway'] == 'primary' and river.distance(LineString(geo(e['geometry']))) < 40]
json.dump({'half': HALF, 'ground': HALF, 'woods': WOODS, 'reach': 1, 'stretch': 1.4, 'far': {'half': FAR, 'step': FAR_STEP, 'low': 80, 'scale': .01}, 'sun': [round(math.degrees(AZ), 2), round(math.degrees(SUN_EL), 2)], 'places': places,
           'bridges': [[[round(x_, 1), round(y_, 1)] for x_, y_ in q.coords] for q in spans]}, open('public/assets/overview/overview.json', 'w'), ensure_ascii=False, separators=(',', ':'))
log('done', places, len(spans), 'river bridge parts')
if len(sys.argv) > 1:
    Image.fromarray((picture * 255).astype('u1')).resize((1024, 1024), Image.LANCZOS).save(sys.argv[1] + '/ground.png'); Image.fromarray((picture[900:1900, 700:1700] * 255).astype('u1')).save(sys.argv[1] + '/crop.png')
    Image.open('public/assets/overview/far.webp').save(sys.argv[1] + '/far.png')
