"""Bake the loop's surroundings from open data into small files the game loads.

Inputs : data/raw/{osm,relations}.json, canopy.npz, terrain.npz, public/data/route.json
Outputs: public/data/world.json, height.bin (4 m grid), trees.bin, ground.png (paved/forest/sand), sun.png (sunlight + sky)
"""
import json, math, time
import numpy as np
import shapely
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, map_coordinates, maximum_filter
from scipy.spatial import cKDTree
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box
from shapely.ops import polygonize, unary_union
from bridge import carve
from geo import KX, KY, LAT0, LON0, to_xy

T0 = time.time()
def log(*a): print(f'[{time.time() - T0:5.1f}s]', *a)
rng = np.random.default_rng(7)
HALF, STEP, INNER = 1800, 4, 1024
route = json.load(open('public/data/route.json'))
R = np.c_[route['x'], route['n']]; Z = np.array(route['z']); L = route['length']; rds = L / len(R)
rtree = cKDTree(R)
ELEVATION = 19.072265625  # late afternoon: the sun is this many degrees above the horizon
el = math.radians(ELEVATION)
# Mid-July: where the sun stands in Vilnius when it is this high in the afternoon.
dec, lat = math.radians(21.3), math.radians(LAT0)
az = 2 * math.pi - math.acos((math.sin(dec) - math.sin(lat) * math.sin(el)) / (math.cos(lat) * math.cos(el)))
sdir = np.array([math.sin(az), math.cos(az)])  # east, north

osm = json.load(open('data/raw/osm.json'))['elements']; rel = json.load(open('data/raw/relations.json'))
geo = lambda g: [to_xy(q['lat'], q['lon']) for q in g]
domain = box(-HALF - 400, -HALF - 400, HALF + 400, HALF + 400)

def rel_poly(r):
    def rings(role):
        ls = [LineString(geo(m['geometry'])) for m in r['members'] if (m['role'] or 'outer') == role and len(m['geometry']) > 1]
        return unary_union(list(polygonize(unary_union(ls)))) if ls else Polygon()
    return rings('outer').difference(rings('inner'))

def polys(test):
    out = [Polygon(geo(e['geometry'])).buffer(0) for e in osm if e['type'] == 'way' and test(e['tags']) and len(e.get('geometry', [])) > 3]
    return unary_union(out + [rel_poly(r) for r in rel if test(r['tags'])]).intersection(domain)

river = polys(lambda t: t.get('water') == 'river'); beach = polys(lambda t: t.get('natural') in ('beach', 'sand'))
forest = polys(lambda t: t.get('landuse') == 'forest' or t.get('natural') == 'wood')
parking = polys(lambda t: t.get('amenity') == 'parking')
log('river ha', river.area / 1e4, 'beach ha', beach.area / 1e4, 'forest ha', forest.area / 1e4)

# ---------- raw rasters -> local grids (row 0 = north)
MR = 6378137
def merc(x, n):
    la, lo = LAT0 + n / KY, LON0 + x / KX
    return np.radians(lo) * MR, np.arcsinh(np.tan(np.radians(la))) * MR
def grid(half, step):
    a = np.arange(-half, half + step / 2, step); return np.meshgrid(a, a[::-1])
c = np.load('data/raw/canopy.npz'); ch, (l, b, r, t) = c['h'], c['bounds']; px = (r - l) / ch.shape[1]
def canopy_at(x, n):
    mx, my = merc(x, n); return map_coordinates(ch, [(t - my) / px - .5, (mx - l) / px - .5], order=1, mode='nearest')
def raster(shape, half, step, fill=255, ss=2):
    n = int(2 * half / step) * ss; im = Image.new('L', (n, n)); d = ImageDraw.Draw(im); f = lambda P: [((x + half) / step * ss, (half - y) / step * ss) for x, y in P]
    for g in getattr(shape, 'geoms', [shape]):
        if g.is_empty: continue
        d.polygon(f(g.exterior.coords), fill=fill)
        for h in g.interiors: d.polygon(f(h.coords), fill=0)
    return np.asarray(im.resize((n // ss, n // ss), Image.BOX)).astype('f4') / 255
assert abs(px - (t - b) / ch.shape[0]) < 1e-3, 'canopy map is stretched'
tz = np.load('data/raw/terrain.npz'); th = gaussian_filter(tz['z'].astype('f8'), 1.1); zz, tx0, ty0 = tz['tile']
def terrain_at(x, n):
    la, lo = LAT0 + n / KY, LON0 + x / KX; k = 2.0 ** zz
    u = ((lo + 180) / 360 * k - tx0) * 256; v = ((1 - np.arcsinh(np.tan(np.radians(la))) / math.pi) / 2 * k - ty0) * 256
    return map_coordinates(th, [v - .5, u - .5], order=1, mode='nearest')

# ---------- height: open terrain, pulled onto the road heights your GPS recorded
X, N = grid(HALF, STEP)
H = terrain_at(X, N)
k = np.arange(0, len(R), 8); diff = Z[k] - terrain_at(R[k, 0], R[k, 1])
log('terrain minus GPS at the road: mean', -diff.mean().round(2), 'sd', diff.std().round(2))
num = np.zeros_like(H); den = np.full_like(H, 1e-3); num += diff.mean() * 1e-3
for (x, y), d in zip(R[k], diff):
    w = np.exp(-((X - x) ** 2 + (N - y) ** 2) / (2 * 120 ** 2)); num += w * d; den += w
H += num / den
dist, idx = rtree.query(np.c_[X.ravel(), N.ravel()]); dist = dist.reshape(X.shape); idx = idx.reshape(X.shape)
f = np.clip((dist - 7) / 38, 0, 1); f = f * f * (3 - 2 * f)
H = Z[idx] * (1 - f) + H * f
wet = raster(river, HALF + STEP / 2, STEP)
level = float(np.percentile(H[wet > .9], 15)) if (wet > .9).any() else 88.0
bank = np.clip(gaussian_filter(wet, 2.2) * 2, 0, 1)
H = np.where(wet > .5, np.minimum(H, level - 1.5), np.maximum(H * (1 - bank * .85) + (level + .5) * bank * .85, level + .15))
H = np.where(dist < 9, Z[idx], H)  # the bank must never eat into the road
H = carve(H, X, N)
log('river level', round(level, 1), 'height range', H.min().round(1), H.max().round(1))
hmin, hs = float(H.min()), 0.01
np.round((H - hmin) / hs).astype('<u2').tofile('public/data/height.bin')
def height_at(x, n):
    return map_coordinates(H, [(HALF - np.asarray(n)) / STEP, (np.asarray(x) + HALF) / STEP], order=1, mode='nearest')

# ---------- what stands beside the road today
# The open tree map is several years old. tools/roadsides.json holds notes taken by eye at the roadside: per spot and side, zones
# measured in metres from the asphalt. They add what has grown since and clear what is open ground now.
# Whatever says "after" is laid over the finished forest instead of taking part in the draw, so nothing elsewhere moves.
notes = [q for q in json.load(open('tools/roadsides.json')) if not q.get('none') and not q.get('after')]
PLACES = json.load(open('tools/places.json')); AFTER = [q for q in PLACES if q.get('after')]; PLACES = [q for q in PLACES if not q.get('after')]
def on_loop(s, right):
    i = int(round(s / rds)) % len(R); d_ = R[(i + 1) % len(R)] - R[i - 1]; d_ = d_ / np.hypot(*d_); return R[i] + np.array([d_[1], -d_[0]]) * right
WOODY = {'thicket': 5, 'young broadleaf': 5, 'hedge': 5, 'pine': 2, 'spruce': 3, 'mixed forest': 0}; REACH, FINE = 46, 2
spots = sorted({q['s'] for q in notes}); table = np.zeros((len(spots), 2, REACH * FINE, 3), 'f4'); table[..., 0] = -1  # height (-1: as mapped, 0: open), type, share grown over
for q in notes:
    row = table[spots.index(q['s']), 0 if q['side'] == 'L' else 1]; first = min([z['from'] for z in q['zones'] if z['what'] in WOODY] + [99])
    for z in q['zones']:
        if z['what'] in ('lawn', 'meadow', 'open view', 'field'): row[int(z['from'] * FINE):int(max(z['from'], min(z['to'], first)) * FINE)] = (0, 0, 1)
    for z in sorted((z for z in q['zones'] if z['what'] in WOODY), key=lambda z: -z['height']):
        row[int(max(.8, z['from']) * FINE):int(z['to'] * FINE)] = (z['height'], WOODY[z['what']], z['dense'])
ripple = gaussian_filter(rng.standard_normal((1200, 1200)), 1.3); ripple /= ripple.std()
wave = lambda x, n, k=0: map_coordinates(ripple, [(HALF - n) / 3.2 + k, (x + HALF) / 3.2], order=1, mode='wrap')
def today(x, n, c):
    """Tree height and type (0 unknown, else as in trees.bin) at points, given the height on the map."""
    c, kind = c.copy(), np.zeros(c.shape, 'u1'); X0, N0 = x, n
    close = map_coordinates(dist, [(HALF - n) / STEP, (x + HALF) / STEP], order=1, mode='nearest') < REACH + 3; x, n = x[close], n[close]
    d, i = rtree.query(np.c_[x, n]); t = R[(i + 1) % len(R)] - R[i]; left = t[:, 0] * (n - R[i, 1]) - t[:, 1] * (x - R[i, 0]) > 0
    s = (i * rds + wave(x, n, 400) * 5) % L; gap_ = np.abs((s[:, None] - np.array(spots)[None] + L / 2) % L - L / 2); k_ = gap_.argmin(1)
    off = np.where(d - 3.3 < 3, d - 3.3, np.maximum(3, d - 3.3 + wave(x, n) * .9)); known = (off > 0) & (off < REACH - 1) & (gap_.min(1) < 75)
    z = table[k_, np.where(left, 0, 1), np.clip(off * FINE, 0, REACH * FINE - 1).astype(int)]; old = c[close]; new = old.copy(); type_ = np.zeros(len(old), 'u1')
    grown = known & (z[:, 0] > 0) & (wave(x, n, 800) < np.interp(z[:, 2], [0, .5, .8, 1], [-9, 0, 1, 9])); bare = known & (z[:, 0] == 0)
    young = grown & (z[:, 0] <= 9); new[bare] = 0; new = np.where(young | (grown & (old < 4)), z[:, 0] * (1 + .16 * wave(x, n, 200)), new); type_[grown] = z[grown, 1]
    c[close] = new; kind[close] = type_
    if x.size:
        for q in PLACES:  # looked at closely: emptied here, planted tree by tree further down
            for p_ in q.get('clear', []):
                p_ = Polygon(p_); shapely.prepare(p_); b_ = p_.bounds; at_ = np.nonzero((X0 > b_[0]) & (X0 < b_[2]) & (N0 > b_[1]) & (N0 < b_[3])); hit = shapely.contains_xy(p_, X0[at_], N0[at_]); at_ = tuple(q_[hit] for q_ in at_); c[at_] = 0; kind[at_] = 0
    return c, kind

for q in AFTER:  # corners may be given along the loop: ["loop", distance, metres right]
    q['clear'] = [Polygon([on_loop(*c_[1:]) if c_[0] == 'loop' else c_ for c_ in p_]).buffer(0) for p_ in q.get('clear', [])]
    q['all'] = np.array(q.get('trees', []) + [[*on_loop(s_, r_), h_, k_] for s_, r_, h_, k_ in q.get('roadTrees', [])], float)
def settled(x, n, c):
    """The heights of trees with the places laid over them: emptied, then a crown for every tree planted there."""
    c = c.copy()
    for q in AFTER:
        for p_ in q['clear']:
            b_ = p_.bounds; at_ = np.nonzero((x > b_[0]) & (x < b_[2]) & (n > b_[1]) & (n < b_[3])); hit = shapely.contains_xy(p_, x[at_], n[at_]); c[tuple(k_[hit] for k_ in at_)] = 0
        for e_, y_, h_, _ in q['all']:
            m_ = np.hypot(x - e_, n - y_) < max(1.2, h_ * .19); c[m_] = np.maximum(c[m_], h_ * .85)
    return c

# ---------- ground cover, 1 m
def lines(items, half, ss=2):
    n = int(2 * half) * ss; im = Image.new('L', (n, n)); d = ImageDraw.Draw(im)
    for P, w in items:
        q = [((x + half) * ss, (half - y) * ss) for x, y in P]; d.line(q, fill=255, width=max(1, round(w * ss)), joint='curve')
    return np.asarray(im.resize((n // ss, n // ss), Image.BOX)).astype('f4') / 255
W = {'primary': 11, 'secondary': 8, 'tertiary': 7, 'primary_link': 6, 'residential': 5, 'unclassified': 6, 'service': 3.4, 'cycleway': 2.4, 'footway': 1.7}
ways = [e for e in osm if e['type'] == 'way' and 'highway' in e['tags']]
LOOP = ('Vaidilutės g.', 'Svajonių g.', 'Lizdeikos g.', 'Valakupių g.')
paved = lines([(geo(e['geometry']), W[e['tags']['highway']]) for e in ways if e['tags']['highway'] in W and e['tags'].get('surface') not in ('ground', 'dirt', 'unpaved', 'gravel', 'sand')], INNER)
paved = np.maximum(paved, raster(parking.intersection(box(-INNER, -INNER, INNER, INNER)), INNER, 1))
dirt = lines([(geo(e['geometry']), 1.5 if e['tags']['highway'] == 'path' else 2.8) for e in ways if e['tags']['highway'] in ('path', 'track') or e['tags'].get('surface') in ('ground', 'dirt', 'unpaved', 'gravel', 'sand')], INNER)
Xi, Ni = grid(INNER - .5, 1)
ci = settled(Xi, Ni, today(Xi, Ni, canopy_at(Xi, Ni))[0]); woods = np.clip(gaussian_filter((ci > 2).astype('f4'), 2.5) * 1.5 - .25, 0, 1)
sand = np.maximum(dirt * .8, raster(beach.intersection(box(-INNER, -INNER, INNER, INNER)), INNER, 1) * (1 - .8 * woods))
seen_ = paved.copy()
for q in AFTER:
    for p_ in q.get('gone', []): seen_[shapely.contains_xy(Polygon([on_loop(*c_[1:]) if c_[0] == 'loop' else c_ for c_ in p_]).buffer(0), Xi, Ni)] = 0  # a mapped path that is not there
Image.fromarray((np.dstack([seen_, woods, sand]) * 255).astype('u1')).save('public/data/ground.png', optimize=True)
log('ground cover: paved', paved.mean().round(3), 'forest', woods.mean().round(3))

# ---------- buildings
B = []
for e in osm:
    if e['type'] != 'way' or 'building' not in e['tags'] or e['tags']['building'] == 'roof' or len(e['geometry']) < 4: continue
    p = Polygon(geo(e['geometry'])).buffer(0)
    if p.is_empty or p.geom_type != 'Polygon' or p.area < 12: continue
    p = p.simplify(.25); cx, cy = p.centroid.coords[0]
    if rtree.query([cx, cy])[0] < 7 or max(abs(cx), abs(cy)) > HALF - 20: continue
    lv = e['tags'].get('building:levels'); a = p.area
    lv = float(lv) if lv and lv.replace('.', '').isdigit() else (1 if a < 60 else 2)
    corners = list(p.exterior.coords)[:-1]; hb = height_at([q[0] for q in corners], [q[1] for q in corners])
    mr = p.minimum_rotated_rectangle; boxy = a / max(1, mr.area)
    B.append({'p': [[round(x, 2), round(y, 2)] for x, y in corners], 'h': round(lv * 2.9 + .4, 1), 'z': round(float(hb.min()), 2),
              'roof': 'gable' if boxy > .82 and a < 420 and lv <= 3 else 'flat', 'd': round(float(rtree.query([cx, cy])[0]))})
bu = unary_union([Polygon(q['p']).buffer(1.6) for q in B])
log('buildings', len(B), 'within 60 m of the road', sum(q['d'] < 60 for q in B))

def onroad(kind, maxd):
    o_ = []
    for e in osm:
        if e['type'] == 'node' and e['tags'].get('highway') == kind:
            p = to_xy(e['lat'], e['lon']); d, i = rtree.query(p)
            if d < maxd:
                a, b_ = R[i], R[(i + 1) % len(R)]; side = np.sign((b_[0] - a[0]) * (p[1] - a[1]) - (b_[1] - a[1]) * (p[0] - a[0]))
                o_.append([round(i * rds), int(side or 1), e['tags'].get('name', '')])
    return sorted(o_)

# ---------- trees: real canopy peaks first, then fill the closed forest to a natural spacing
Xg, Ng = grid(HALF - .5, 1); C, species = today(Xg, Ng, canopy_at(Xg, Ng)); Cs = gaussian_filter(C, 1.1)
blocked = np.zeros(C.shape, bool)
o = HALF - INNER; blocked[o:-o, o:-o] = (paved > .25) | (dirt > .6)
blocked |= raster(river.buffer(1), HALF, 1) > .3; blocked |= raster(bu.intersection(domain), HALF, 1) > .3
stops = onroad('bus_stop', 14)
for s_, side_, _ in stops:  # nobody lets a tree grow through a bus shelter
    k_ = np.arange(s_ - 14, s_ + 14.1, 1) / rds; i_ = np.round(k_).astype(int) % len(R); t_ = R[(i_ + 1) % len(R)] - R[i_]; nrm = np.c_[-t_[:, 1], t_[:, 0]] / np.hypot(*t_.T)[:, None] * side_
    blocked |= raster(Polygon(np.r_[R[i_] + nrm * 3, (R[i_] + nrm * 8.4)[::-1]]).buffer(0), HALF, 1) > .3
for q in PLACES:  # the wide road with its pavements
    e_ = q['edges']; blocked |= raster(Polygon([on_loop(s_, -(l_ + 2.2)) for s_, l_, _ in e_] + [on_loop(s_, r_ + 2.2) for s_, _, r_ in e_[::-1]]).buffer(0), HALF, 1) > .3
dr = rtree.query(np.c_[Xg[::4, ::4].ravel(), Ng[::4, ::4].ravel()])[0].reshape(Xg[::4, ::4].shape)
drf = map_coordinates(dr, np.mgrid[0:C.shape[0], 0:C.shape[1]] / 4., order=1, mode='nearest')
ok = ((Cs > 3.5) | (species == 5) & (Cs > 2)) & ~blocked & (drf > 4.6)
peaks = np.argwhere(ok & (Cs >= maximum_filter(Cs, 5) - 1e-6) & (drf < 150))
def cand(mask, density):
    q = np.argwhere(mask); return q[rng.random(len(q)) < density]
near = cand(ok & (drf < 150), .22)
def seen_from_loop():
    """Which 8 m squares a rider can see, looking over the treetops from every 60 m of the loop."""
    q = 8; Xq, Nq = grid(HALF - q / 2, q); top = height_at(Xq, Nq) + gaussian_filter(canopy_at(Xq, Nq), .6) * .8; seen = np.zeros(top.shape, bool)
    az_ = np.radians(np.arange(0, 360, .4))[:, None]; d_ = np.arange(q * 3, 2600, q)[None]
    for k_ in range(0, len(R), int(60 / rds)):
        i = (HALF - q / 2 - R[k_, 1] - np.cos(az_) * d_) / q; j = (R[k_, 0] + np.sin(az_) * d_ + HALF - q / 2) / q
        inside = (i > 0) & (j > 0) & (i < top.shape[0] - 1) & (j < top.shape[1] - 1); i, j = np.clip(i.round().astype(int), 0, top.shape[0] - 1), np.clip(j.round().astype(int), 0, top.shape[1] - 1)
        tilt = np.where(inside, (top[i, j] - Z[k_] - 2.2) / d_, -9.); open_ = tilt >= np.maximum.accumulate(tilt, 1) - .004
        seen[i[open_ & inside], j[open_ & inside]] = True
    return maximum_filter(seen, 3).repeat(q, 0).repeat(q, 1)
def rows(mask, gap_):
    """An even, slightly untidy planting of `mask`, one tree every `gap_` metres."""
    a, b_ = np.meshgrid(np.arange(-HALF + 2, HALF - 2, gap_ * .87), np.arange(-HALF + 2, HALF - 2, gap_)); b_ = b_ + (np.arange(a.shape[1]) % 2) * gap_ / 2
    x, y = (a + rng.uniform(-.32, .32, a.shape) * gap_).ravel(), (b_ + rng.uniform(-.32, .32, a.shape) * gap_).ravel()
    i, j = np.clip((HALF - y).astype(int), 0, C.shape[0] - 1), np.clip((x + HALF).astype(int), 0, C.shape[1] - 1); m = mask[i, j]
    return np.c_[x[m], y[m], Cs[i[m], j[m]], drf[i[m], j[m]]]
taken, cell = {}, 6.0
def place(q, gap):
    out = []
    for (i, j), g in zip(q, gap):
        x = -HALF + .5 + j + rng.uniform(-.5, .5); y = HALF - .5 - i + rng.uniform(-.5, .5); a, b_ = int(x // cell), int(y // cell); m = int(g // cell) + 1; bad = False
        for u in range(a - m, a + m + 1):
            for v in range(b_ - m, b_ + m + 1):
                for px_, py_ in taken.get((u, v), ()):
                    if (px_ - x) ** 2 + (py_ - y) ** 2 < g * g: bad = True; break
                if bad: break
            if bad: break
        if not bad: taken.setdefault((a, b_), []).append((x, y)); out.append((x, y, Cs[i, j], drf[i, j]))
    return out
order = np.argsort(-Cs[peaks[:, 0], peaks[:, 1]]); peaks = peaks[order]
gap = lambda q, lo, k_: np.clip(Cs[q[:, 0], q[:, 1]] * k_ + 1.0, lo, 5.5)
rng.shuffle(near)
mapped = [to_xy(e['lat'], e['lon']) for e in osm if e['type'] == 'node' and e['tags'].get('natural') == 'tree']
A = []
for x, y in mapped:  # trees surveyed one by one in OpenStreetMap
    if max(abs(x), abs(y)) > HALF - 5 or rtree.query([x, y])[0] < 4: continue
    j, i = int(x + HALF), int(HALF - y); A.append((x, y, max(Cs[i, j], 9.0), drf[i, j])); taken.setdefault((int(x // cell), int(y // cell)), []).append((x, y))
single = []
for q in PLACES:
    for x, y, h_, k_ in q.get('trees', []) + [[*on_loop(s_, r_), h_, k_] for s_, r_, h_, k_ in q.get('roadTrees', [])]:
        A.append((x, y, h_, drf[int(HALF - y), int(x + HALF)])); single.append((len(A) - 1, k_)); taken.setdefault((int(x // cell), int(y // cell)), []).append((x, y))
by_hand = len(A); around = [shapely.prepared.prep(Polygon([on_loop(s_, -26) for s_, *_ in q['edges']] + [on_loop(s_, 11) for s_, *_ in q['edges'][::-1]]).buffer(0)) for q in PLACES]
for q in notes:  # trees that stand out by themselves
    for t_ in q.get('trees', []):
        s_ = q['s'] + t_['ds']; i = int(round(s_ / rds)) % len(R); d_ = R[(i + 1) % len(R)] - R[i]; d_ = d_ / np.hypot(*d_); w_ = (1 if q['side'] == 'L' else -1) * (3.3 + max(1.6, t_['off'])); x, y = R[i] + np.array([-d_[1], d_[0]]) * w_
        k_ = {'pine': 2, 'spruce': 3, 'birch': 4, 'young broadleaf': 5, 'apple': 5, 'oak': 6, 'linden': 7, 'maple': 8, 'willow': 7}.get(t_['kind'])
        if k_ is None or blocked[int(HALF - y), int(x + HALF)] or any(p_.contains(Point(x, y)) for p_ in around) or any(math.hypot(x - a_[0], y - a_[1]) < 2.5 for a_ in A): continue
        A.append((x, y, t_['height'], drf[int(HALF - y), int(x + HALF)])); single.append((len(A) - 1, k_)); taken.setdefault((int(x // cell), int(y // cell)), []).append((x, y))
nm = len(A); A += place(peaks, gap(peaks, 2.4, .1)); npk = len(A) - nm
A += place(near, np.where(drf[near[:, 0], near[:, 1]] < 60, gap(near, 2.8, .13), gap(near, 3.5, .19)))
nn = len(A); log('near trees', nn); sight = seen_from_loop()[:C.shape[0], :C.shape[1]]; deep = ok & (drf >= 150)
A = np.vstack([np.array(A), rows(deep & sight & (drf < 900), 4.9), rows(deep & sight & (drf >= 900), 6.5), rows(deep & ~sight, 14.)])
log('far trees in sight', int((sight[np.clip((HALF - A[nn:, 1]).astype(int), 0, C.shape[0] - 1), np.clip((A[nn:, 0] + HALF).astype(int), 0, C.shape[1] - 1)]).sum()), 'forest in sight', round(float((deep & sight).sum() / deep.sum()), 2))
rx = np.array([Point(x, y).distance(river) for x, y in A[:nn, :2]]) if not river.is_empty else np.full(nn, 1e4)
rx = np.r_[rx, np.full(len(A) - nn, 200)]; hb = cKDTree([q['p'][0] for q in B]).query(A[:, :2])[0]
noise = gaussian_filter(rng.standard_normal((180, 180)), 3); noise /= noise.std()
nz = map_coordinates(noise, [(HALF - A[:, 1]) / 20, (A[:, 0] + HALF) / 20], order=1, mode='nearest')
pb = .10 + .10 * np.clip(nz, 0, 2) + .55 * np.exp(-rx / 60) + .30 * (hb < 25) + .16 * (A[:, 3] < 11)
leafy = rng.random(len(A)) < np.clip(pb, 0, .9)
hgt = A[:, 2] * rng.uniform(.92, 1.12, len(A)); kind = leafy.astype('f4')
noted = species[np.clip((HALF - A[:, 1]).astype(int), 0, C.shape[0] - 1), np.clip((A[:, 0] + HALF).astype(int), 0, C.shape[1] - 1)]
tall_ = (noted == 5) & (A[:, 2] > 8.5); kind = np.where(noted > 0, noted, kind); kind[tall_] = rng.choice([4, 6, 7, 8, 8, 5], tall_.sum())
for i, k_ in single: kind[i] = k_
log('trees on their own', len(single), 'of a noted type', int((kind > 1).sum()))
for q in PLACES:  # no tree may stand above the line of tree tops seen against the sky from these points
    for v in q.get('sky', []):
        d_ = A[:, :2] - v['at']; far = np.hypot(*d_.T); line = np.array(v['line']); h_ = (np.degrees(np.arctan2(d_[:, 0], d_[:, 1])) - line[0, 0]) % 360 + line[0, 0]; eye = height_at(np.array([v['at'][0]]), np.array([v['at'][1]]))[0] + v['eye']
        seen = (far > 6) & (far < 260) & (h_ > line[0, 0]) & (h_ < line[-1, 0]); top = eye + np.interp(h_, line[:, 0], line[:, 1]) * far - height_at(A[:, 0], A[:, 1])
        low = seen & (hgt > top); kind[low & (top < hgt * .7) & (far < 70)] = 5; hgt[low] = np.maximum(top[low], 2.2)
out = np.c_[A[:, 0], A[:, 1], height_at(A[:, 0], A[:, 1]), hgt, kind, rng.random(len(A))].astype('<f4')
own = np.random.default_rng(23)
for q in AFTER:
    gone = np.any([shapely.contains_xy(p_, out[:, 0], out[:, 1]) for p_ in q['clear']], 0); t_ = q['all']; m = len(t_)
    out = np.r_[out[~gone], np.c_[t_[:, 0], t_[:, 1], height_at(t_[:, 0], t_[:, 1]), t_[:, 2] * own.uniform(.94, 1.08, m), t_[:, 3], own.random(m)].astype('<f4')]
    log(q['name'], 'trees taken away', int(gone.sum()), 'planted', m)
out.tofile('public/data/trees.bin')
band = A[:nn, 3] < 60
log('trees', len(A), 'surveyed', nm, 'from canopy peaks', npk, 'near', nn, 'far', len(A) - nn, 'broadleaf', leafy.mean().round(2), 'median height near road', np.median(hgt[:nn][band]).round(1), 'p90', np.percentile(hgt[:nn][band], 90).round(1))

# ---------- where the late sun gets through, marching through the canopy toward the sun
C = settled(Xg, Ng, C); Xs, Ns = grid(INNER - 1, 2); g0 = height_at(Xs, Ns) + .3; tau = np.zeros_like(g0)
for s in np.arange(2, 110, 2.):
    x, n = Xs + sdir[0] * s, Ns + sdir[1] * s; ray = g0 + s * math.tan(el)
    ch_ = map_coordinates(C, [(HALF - .5 - n), (x + HALF - .5)], order=1, mode='nearest'); gz = height_at(x, n)
    top = gz + ch_; crown = gz + ch_ * .52
    tau += 2 * np.where(ray < gz, 5, np.where((ray < top) & (ch_ > 3), np.where(ray > crown, .085, .016), 0))
light = np.exp(-tau); cover = gaussian_filter(np.clip(map_coordinates(C, [(HALF - .5 - Ns), (Xs + HALF - .5)], order=1) / 14, 0, 1), 3)
sky = 1 - .62 * cover
Image.fromarray((np.dstack([light, sky, np.zeros_like(sky)]) * 255).clip(0, 255).astype('u1')).save('public/data/sun.png', optimize=True)
log('sunlit share on the road', light[((INNER - 1 - R[:, 1]) / 2).astype(int), ((R[:, 0] + INNER - 1) / 2).astype(int)].mean().round(2))

# ---------- things along the road
loop_ways = [(LineString(geo(e['geometry'])), e['tags']) for e in ways if e['tags'].get('name') in LOOP and e['tags']['highway'] in ('unclassified', 'residential')]
half, lit, name = [], [], []
for x, y in R:
    d, tg = min(((g.distance(Point(x, y)), t_) for g, t_ in loop_ways), key=lambda q: q[0])
    half.append(5.6 if float(tg.get('lanes', 2)) > 2 else 3.1); lit.append(tg.get('lit') == 'yes'); name.append(tg['name'])
from scipy.ndimage import gaussian_filter1d
half = gaussian_filter1d(np.array(half), 8, mode='wrap'); left_, right_ = half.copy(), half.copy()
for q in PLACES + AFTER:  # seen up close: metres from the centre line to either edge
    at_ = np.arange(len(R)) * rds; e_ = np.array(q['edges'], float); m = (at_ >= e_[0, 0]) & (at_ <= e_[-1, 0])
    left_[m] = np.interp(at_[m], e_[:, 0], e_[:, 1]); right_[m] = np.interp(at_[m], e_[:, 0], e_[:, 2])
half = np.maximum(left_, right_)
streets, i0 = [], 0
for i in range(1, len(name) + 1):
    if i == len(name) or name[i] != name[i0]: streets.append([round(i0 * rds), name[i0]]); i0 = i
cross = [{2670: 2662}.get(q[0], q[0]) for q in onroad('crossing', 4)]  # the stripes at the bridge lie a little further back than mapped
lamps = [round(i * rds) for i in range(0, len(R), int(34 / rds)) if lit[i]]
fences = []
for e in osm:
    if e['type'] == 'way' and e['tags'].get('barrier') in ('fence', 'hedge', 'wall'):
        g = LineString(geo(e['geometry']))
        if min(rtree.query(np.array(g.coords))[0]) < 60: fences.append({'k': e['tags']['barrier'], 'p': [[round(x, 1), round(y, 1)] for x, y in g.simplify(.3).coords]})
def rings(g): return [[[round(x, 1), round(y, 1)] for x, y in q.simplify(1).exterior.coords] for q in getattr(g, 'geoms', [g]) if q.area > 200]
json.dump({'half': HALF, 'step': STEP, 'inner': INNER, 'grid': H.shape[0], 'hmin': round(hmin, 3), 'hscale': hs, 'sun': {'azimuth': math.degrees(az), 'elevation': ELEVATION},
           'river': {'level': round(level, 2), 'rings': rings(river)}, 'buildings': B, 'roadHalf': half.round(2).tolist(), 'roadLeft': left_.round(2).tolist(), 'roadRight': right_.round(2).tolist(), 'streets': streets, 'lamps': lamps, 'crossings': cross, 'stops': stops, 'fences': fences},
          open('public/data/world.json', 'w'), separators=(',', ':'), ensure_ascii=False)
log('streets', streets, 'lamps', len(lamps), 'crossings', cross, 'stops', len(stops), 'fences', len(fences), 'sun azimuth', round(math.degrees(az), 1))
