"""Paint the land around a loop as it looks from the air, for the start page.

Run after world.py, from the project folder: tools/.venv/bin/python tools/loop/overview.py ruda [preview folder]
Inputs : data/raw/<loop> (fetch.py), public/data/<loop> (what the ride itself is made of), its loop.json and notes.json
Outputs: public/assets/overview/<loop>/ground.webp (the land around the loop with sunlight and shadows), far.webp and far.bin (the land beyond it),
         trees.bin (the trees near the loop, 8 bytes each, as in tools/overview.py), overview.json (villages, sizes)

No aerial photo is used: colours are painted from the open map, the open map of tree heights and the fields of the ride. Some 6 or 7 km from the
middle the map ends; the woods and fields there are made up, and mostly lost in haze.
"""
import json, math, os, sys, time
from concurrent.futures import ProcessPoolExecutor
from common import *
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, label
from scipy.spatial import cKDTree
from shapely import STRtree
from shapely.geometry import LineString, box

T0 = time.time()
def log(*a): print(f'[{time.time() - T0:5.1f}s]', *a, flush=True)
if 'join' in ABOUT: OUT = f"public/data/{ABOUT['join']['into']}/"  # the finished loop, as join.py has put it together
TO = f"public/assets/overview/{ABOUT.get('join', {}).get('into', LOOP)}/"; os.makedirs(TO, exist_ok=True)
world = json.load(open(OUT + 'world.json')); route = json.load(open(OUT + 'route.json')); HALF, STEP, GRID, L = world['half'], world['step'], world['grid'], route['length']
VIEW, SIZE, CUT = ABOUT['picture'], 4096, 512      # the finer picture: half its width in metres, its points, and the pieces it is painted in. It may reach beyond the mapped square, as Kazlų Rūda lies at the edge of that
WIDER = max(1, VIEW / 6600)              # a loop that needs a wider picture than Kazlų Rūda is looked at from as much farther away, so there has to be as much more land behind it
FAR_SIZE, FAR_STEP = 2560, round(160 * WIDER); FAR = 150 * FAR_STEP
KNOWN = tuple(ABOUT['known'])           # the open map and the tree heights reach this far east and north of the middle
WOODS = HALF                           # trees.bin counts from here
NEAR = 170                             # nearer to the road than this stand the trees of the ride, farther out those of the tree map
OUTER = 420
SUN_EL = math.radians(31); TAN = math.tan(SUN_EL); AZ = math.radians(world['sun']['azimuth']); SUN = np.array([math.sin(AZ), math.cos(AZ)])  # as over Valakampiai
R = np.c_[route['x'], route['n']]; rtree = cKDTree(R); ds = L / len(R); D = np.roll(R, -1, 0) - np.roll(R, 1, 0); D /= np.hypot(*D.T)[:, None]; LEFT = np.c_[-D[:, 1], D[:, 0]]
HL, HR = np.array(world['roadLeft']), np.array(world['roadRight']); MORE = Noted(L); C = Canopy()
lin = lambda *c: (np.array(c, 'f4') / 255) ** 2.2
smooth = lambda v, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
mix = lambda A, B, k: A + (B - A) * np.clip(k, 0, 1)[..., None]

# ---------- what lies where, as shapes
def beside(s, side, off): i = int(round(s / ds)) % len(R); return R[i] + LEFT[i] * side * ((HL if side > 0 else HR)[i] + off)
def patch(s0, s1, side, o0, o1):
    ss = MORE.span(s0, s1, 16); a, b = [beside(s, side, o0) for s in ss], [beside(s, side, o1) for s in ss]; return shapely.unary_union([shapely.convex_hull(shapely.multipoints([a[k], a[k + 1], b[k], b[k + 1]])) for k in range(len(ss) - 1)])
class Layer:
    """Shapes with a value each, painted into any window of the land."""
    def __init__(self, items): self.items = [(q, v) for g, v in items for q in getattr(g, 'geoms', [g]) if q.geom_type == 'Polygon' and not q.is_empty]; self.tree = STRtree([q for q, _ in self.items])
    def __call__(self, x0, n1, step, w, h, ss=1):
        im = Image.new('L', (w * ss, h * ss)); d = ImageDraw.Draw(im); k = ss / step
        for i in sorted(self.tree.query(box(x0, n1 - h * step, x0 + w * step, n1))):
            q, v = self.items[i]; d.polygon([((x - x0) * k, (n1 - y) * k) for x, y in q.exterior.coords], fill=v)
            for r in q.interiors: d.polygon([((x - x0) * k, (n1 - y) * k) for x, y in r.coords], fill=0)
        return np.asarray(im if ss == 1 else im.resize((w, h), Image.BOX))
land, use, water, segments = load('land'), load('land_use'), load('water'), load('segment'); roads = [s for s in segments if s['subtype'] == 'road']
LOOSE = ('unpaved', 'gravel', 'dirt', 'ground', 'sand', 'grass', 'compacted'); surface = lambda s: ((s['road_surface'] or [{}])[0] or {}).get('value')
WIDTH = {'motorway': 12, 'primary': 9, 'secondary': 7.5, 'tertiary': 7, 'unclassified': 5.5, 'residential': 5.2, 'service': 3.6, 'living_street': 5}
loose = lambda s: s['class'] in ('track', 'path') or surface(s) in LOOSE or (s['class'] in ('unclassified', 'service', 'unknown') and surface(s) is None and s['g'].length > 160)
paved = Layer([(s['g'].buffer(WIDTH[s['class']] / 2), 255) for s in roads if s['class'] in WIDTH and not loose(s)] + [(LineString(np.vstack([R, R[:1]])).buffer(3.8), 255)])
dirt = Layer([(s['g'].buffer(1.2 if s['class'] == 'path' else 1.9), 255) for s in roads if loose(s)]); rails = Layer([(s['g'].buffer(3.2), 255) for s in segments if s['subtype'] == 'rail'])
lakes = Layer([(w['g'], 255) for w in water if w['g'].geom_type.endswith('Polygon')] + [(shapely.Polygon(p['ring']), 255) for p in world['ponds']])
brooks = Layer([(w['g'].buffer({'river': 3.4, 'stream': 1.7}.get(w['class'], 1.1)), 255) for w in water if w['g'].geom_type.endswith('LineString')])
forest = Layer([(o['g'], 255) for o in land if o['class'] == 'forest']); meadow = Layer([(o['g'], 255) for o in use if o['class'] in ('meadow', 'grass', 'pitch')] + [(o['g'], 255) for o in land if o['class'] in ('wetland', 'grass')])
farms = Layer([(o['g'], 255) for o in load('land_cover') if o['subtype'] == 'crop'] + [(o['g'], 255) for o in use if o['class'] == 'farmland'])
TILLED = gaussian_filter(farms(-KNOWN[0], KNOWN[1], 50, 2 * KNOWN[0] // 50, 2 * KNOWN[1] // 50).astype('f4') / 255, 2)
gardens = Layer([(o['g'], 255) for o in use if o['class'] in ('residential', 'allotments', 'cemetery', 'religious') and o['g'].area < 4e6]); works = Layer([(o['g'], 255) for o in use if o['class'] in ('industrial', 'commercial', 'retail')])
built = [max(getattr(b['g'], 'geoms', [b['g']]), key=lambda p: p.area) for b in load('building')]; own = np.random.default_rng(3); roofs = Layer([(g, int(own.integers(1, 256))) for g in built])
opened = Layer([(patch(s0, s1, side, d0, d1), 255) for s0, s1, side, d0, d1 in MORE('open') + MORE('parks')]); stands = Layer([(patch(s0, s1, side, max(d, 1.2), d + 30), int(tall * .85)) for s0, s1, side, d, _, tall, _ in MORE('woods')])  # what somebody saw beside the road
log('map', len(roads), 'roads,', len(built), 'houses')

# ---------- heights
H = land_of(world).astype('f4') * world['hscale'] + world['hmin']
height_at = lambda x, n: map_coordinates(H, [(HALF - n) / STEP, (x + HALF) / STEP], order=1, mode='nearest')

# ---------- fields: near the loop those of the ride, farther out made up in the same way
WAYS = {'soft': np.random.default_rng(8).standard_normal((512, 512)).astype('f4')}; WAYS['soft'] = gaussian_filter(WAYS['soft'], 2.6, mode='wrap'); WAYS['soft'] /= WAYS['soft'].std()
def cloud(X, N, scale, seed):
    """Soft random pattern with features about `scale` metres wide, mean 0 and spread 1."""
    k = 5 / scale; a = seed * 1.7; u, v = (X * math.cos(a) - N * math.sin(a)) * k + seed * 71, (X * math.sin(a) + N * math.cos(a)) * k + seed * 37
    return map_coordinates(WAYS['soft'], [v, u], order=1, mode='grid-wrap')
wide = np.asarray(Image.open(OUT + 'wide.png')).astype('i4'); sown = np.round(wide[..., 0] / 32).astype(int); W8 = 2 * HALF / sown.shape[0]
seeds = np.random.default_rng(12).uniform(-FAR, FAR, (round(19500 * WIDER ** 2), 2)); turned = np.array([[.8, .6], [-.6 * .45, .8 * .45]]); plots = cKDTree(seeds @ turned.T); lots = np.random.default_rng(13).choice([1, 2, 3, 4, 5, 7], len(seeds), p=[.30, .13, .11, .11, .03, .32])
# Each field of the ride gets a number, so that the tracks of the tractor can run along it.
number = np.zeros(sown.shape, int); most = 0
for v in range(1, 8):
    if v == 6: continue
    q, c = label(sown == v); number[q > 0] = q[q > 0] + most; most += c
gi, gj = np.nonzero(number); ids = number[gi, gj]; count = np.bincount(ids, minlength=most + 1).clip(1); mi, mj = np.bincount(ids, gi, most + 1) / count, np.bincount(ids, gj, most + 1) / count
sii, sjj, sij = (np.bincount(ids, a * b, most + 1) / count for a, b in (((gi - mi[ids]),) * 2, ((gj - mj[ids]),) * 2, (gi - mi[ids], gj - mj[ids]))); LONG = .5 * np.arctan2(-2 * sij, sjj - sii)  # the longer way of each field, counted from east to north
CROPS = np.array([lin(108, 115, 66), lin(148, 146, 84), lin(158, 154, 101), lin(131, 138, 68), lin(88, 112, 55), lin(128, 116, 94), lin(114, 118, 69), lin(112, 122, 66)] if not FIELD_PINES else [lin(108, 115, 66), lin(148, 146, 84), lin(158, 154, 101), lin(196, 180, 142), lin(126, 122, 78), lin(128, 116, 94), lin(114, 118, 69), lin(112, 122, 66)])  # none, wheat, barley, rape after its bloom, maize, bare soil, seam, meadow
def fields(X, N, farmed):
    """What is sown, and how the rows shimmer. `farmed`: 1 where the map has fields, 0 where it has gardens and houses."""
    i, j = ((HALF - N) / W8).astype(int), ((X + HALF) / W8).astype(int); inside = (np.abs(X) < HALF - 1) & (np.abs(N) < HALF - 1); i, j = i.clip(0, len(sown) - 1), j.clip(0, len(sown) - 1); crop = np.where(inside, sown[i, j], 0)
    if inside.any() and X[0, 1] - X[0, 0] < 4:  # from close by, no steps along the edges
        i0, i1, j0, j1 = max(0, i.min() - 4), i.max() + 5, max(0, j.min() - 4), j.max() + 5; part = sown[i0:i1, j0:j1]; v, u = (HALF - N) / W8 - .5 - i0, (X + HALF) / W8 - .5 - j0; best = np.full(X.shape, -1., 'f4')
        for kind in np.unique(part): q = map_coordinates(gaussian_filter((part == kind).astype('f4'), .9), [v, u], order=1, mode='nearest'); crop = np.where(inside & (q > best), kind, crop); best = np.maximum(q, best)
    a = np.where(inside, LONG[number[i, j]], 0)
    if not inside.all(): x, n = X[~inside], N[~inside]; plot = plots.query(np.c_[x * turned[0, 0] + n * turned[0, 1], x * turned[1, 0] + n * turned[1, 1]], workers=1)[1]; crop[~inside] = np.where(farmed[~inside] > .75, lots[plot], np.where(farmed[~inside] > .25, 7, 0)); a[~inside] = (plot * 2.4) % math.pi
    return crop, X * -np.sin(a) + N * np.cos(a)

# ---------- one piece of land seen from above
def canopy(X, N): h = C(X, N); return np.where((np.abs(X) < KNOWN[0] + 150) & (np.abs(N) < KNOWN[1] + 150), h, 0)
def paint(x0, n1, step, w, ss, rim):
    """Colours of w x w points of `step` metres, from `ss` times as many; `rim` metres around are looked at for what throws a shadow inwards."""
    r = step / ss; m = int(math.ceil(rim / r)); k = w * ss + 2 * m; ex, en = x0 - m * r, n1 + m * r; a = (np.arange(k) + .5) * r; X, N = np.meshgrid(ex + a, en - a); see = lambda layer, s=1: layer(ex, en, r, k, k, s).astype('f4') / 255
    known = (np.abs(X) < KNOWN[0]) & (np.abs(N) < KNOWN[1]); near = (np.abs(X) < HALF) & (np.abs(N) < HALF)
    tar, soil, rail, wet = see(paved, 2), see(dirt, 2), see(rails, 2), np.maximum(see(lakes, 2), see(brooks, 2) * .85); house = roofs(ex, en, r, k, k).astype('f4')
    if known.any():
        h = canopy(X, N) if r < 2 else np.mean([canopy(X + a_ * r, N + b_ * r) for a_ in (-.3, .3) for b_ in (-.3, .3)], 0)
        if near.any(): note = stands(ex, en, r, k, k).astype('f4'); h = np.where(opened(ex, en, r, k, k) > 0, 0, np.maximum(h, note * (1 + .12 * cloud(X, N, 5, 4)) * (note > 0)))
    else: h = np.zeros(X.shape)
    open_ = np.zeros(X.shape)
    if not known.all():  # beyond the map: woods and farmland in patches, going on from what lies at its edge
        xe, ne = X.clip(-KNOWN[0], KNOWN[0]), N.clip(-KNOWN[1], KNOWN[1]); far = np.hypot(X - xe, N - ne); edge = (gaussian_filter((canopy(xe, ne) > 3).astype('f4'), 60 / r) * 2 - 1) * np.exp(-far / 600) * 2.6
        rough = cloud(X, N, 2600, 21) * .62 + cloud(X, N, 800, 22) * .62 + cloud(X, N, 260, 23) * .42 + cloud(X, N, 90, 24) * .16 + edge; h = np.where(known, h, np.where(rough > .06, 17 + 4 * cloud(X, N, 26, 5), 0)); open_ = cloud(X, N, 3400, 25) + .4 * cloud(X, N, 700, 26) + (map_coordinates(TILLED, [(KNOWN[1] - ne) / 50 - .5, (xe + KNOWN[0]) / 50 - .5], order=1, mode='nearest') * 2 - 1) * np.exp(-far / 800) * 2.4
    h = np.where((tar > .4) | (house > 0) | (wet > .5) | (rail > .5), 0, h).astype('f4'); wood = smooth(gaussian_filter((h > 3).astype('f4'), 1.2 / r), .25, .6); top = np.where(house > 0, 5.5, h * (h > 2))
    ground = height_at(X, N).astype('f4') if near.all() else np.where(near, height_at(X.clip(-HALF, HALF), N.clip(-HALF, HALF)), beyond(X, N)).astype('f4')
    # shadows: whatever stands towards the sun
    crown = np.where(house > 0, top, gaussian_filter(top, .7 / r if r < 1.4 else 0)); roof = ground + crown; shade = np.full_like(roof, -1e3)
    for s in np.arange(r * 1.3, rim - r, r * 1.1):
        di, dj = int(round(-SUN[1] * s / r)), int(round(SUN[0] * s / r)); a_, b_ = slice(max(0, -di), k - max(0, di)), slice(max(0, -dj), k - max(0, dj))
        np.maximum(shade[a_, b_], roof[max(0, di):k + min(0, di), max(0, dj):k + min(0, dj)] - s * TAN, out=shade[a_, b_])
    lit = np.clip(1 - (shade - roof) / 1.6, 0, 1); gi_, gj_ = np.gradient(gaussian_filter(roof, .8), r); slope = np.clip(1 + (-gj_ * SUN[0] + gi_ * SUN[1]) / TAN * .62, .30, 1.75); sky = 1 - .5 * gaussian_filter(np.clip(top / 9, 0, 1), 8 / r) * (1 - wood) - .34 * np.clip(gaussian_filter(crown, 3.4 / r) - crown, 0, 6) / 6
    # colours
    town = np.maximum(see(gardens), smooth(gaussian_filter((house > 0).astype('f4'), 16 / r), .015, .06)); crop, across = fields(X, N, np.where(known, np.where(town > .4, 0, np.where(see(farms) > 0, 1, .5)), np.where(open_ > -.35, 1, .5))); C60, C14, C5, C2 = cloud(X, N, 110, 1), cloud(X, N, 24, 2), cloud(X, N, 9, 3), cloud(X, N, 4, 4); base = CROPS[crop].astype('f4')
    corn = np.isin(crop, (1, 2, 3, 4)); track = smooth(np.cos(across * 2 * math.pi / 24), .86, .99) * corn; base = base * (1 + .10 * C60 + .05 * C14 + .03 * C5 + .035 * np.cos(across * 2 * math.pi / 7.4) * corn - .15 * track * min(1, 2.7 / step))[..., None].clip(.6, 1.4)
    grass = np.isin(crop, (0, 6, 7)) ; base = mix(base, lin(152, 146, 94), grass * (.24 + .20 * C60 + .12 * C14)); base = mix(base, lin(90, 112, 52), grass * (.20 + .20 * cloud(X, N, 70, 9)))
    base = mix(base, lin(122, 128, 70), gaussian_filter(see(meadow), 2 / r) * .75); yard = gaussian_filter(see(gardens), 3 / r) * (crop != 1); base = mix(base, lin(92, 114, 60), yard * (.55 + .2 * C14)); base = mix(base, lin(158, 146, 120), yard * np.clip(C5 - .9, 0, 1) * .7)
    base = mix(base, lin(142, 138, 124), see(works) * (.62 + .22 * C14)); base = mix(base, lin(176, 158, 122), soil * .8); base = mix(base, lin(128, 116, 104), rail * .85)
    verge = np.clip(gaussian_filter(tar, 2.2 / r) * 2, 0, 1) * (1 - tar); base = mix(base, lin(140, 138, 84), verge * .5); base = mix(base, lin(126, 125, 123), tar * .97)
    # treetops: dark needles, lighter leaves, more of these where the wood is low, wet or at its edge
    leafy = smooth(.30 + .26 * cloud(X, N, 420, 6) + .24 * cloud(X, N, 95, 7) + .16 * cloud(X, N, 26, 8) + .5 * np.clip((13 - h) / 10, 0, 1) + .25 * (1 - smooth(gaussian_filter(wood, 9 / r), .5, .95)), .42, .80); single = cloud(X, N, 9, 10)
    tree = mix(np.broadcast_to(lin(63, 80, 44), (*X.shape, 3)).astype('f4'), lin(84, 103, 49), leafy); tree = tree * (.88 + .15 * single + .09 * C60 + .10 * np.clip((h - gaussian_filter(h, 5 / r)) / 3, -1, 1))[..., None].clip(.5, 1.6); base = mix(base, tree, wood)
    tiles = np.array([lin(150, 98, 78), lin(136, 132, 128), lin(168, 164, 158), lin(116, 92, 80), lin(120, 124, 128)], 'f4'); base = np.where((house > 0)[..., None], tiles[(house % 5).astype(int)] * (.85 + .3 * (house / 255))[..., None], base); base = mix(base, lin(58, 76, 86), wet * (1 - wood * .6))
    light = (lit * slope)[..., None] * np.array([1.62, 1.33, .98], 'f4') + (sky.clip(.25, 1))[..., None] * np.array([.40, .50, .66], 'f4')
    out = (np.clip(base * light, 0, 4))[m:k - m, m:k - m]; return out.reshape(w, ss, w, ss, 3).mean((1, 3)).astype('f4')

# ---------- the land beyond
with rasterio.open(RAW + 'copernicus.tif') as d: cop, bb, res = gaussian_filter(d.read(1).astype('f8'), 4), d.bounds, d.res
def rough_height(x, n): la, lo = to_ll(x, n); return map_coordinates(cop, [(bb.top - la) / res[1] - .5, (lo - bb.left) / res[0] - .5], order=1, mode='nearest')
def beyond(x, n):
    """Heights outside the mapped square, joined to those inside it."""
    x_, n_ = np.clip(x, -HALF, HALF), np.clip(n, -HALF, HALF); return rough_height(x, n) + (height_at(x_, n_) - rough_height(x_, n_)) * np.exp(-np.maximum(np.maximum(np.abs(x), np.abs(n)) - HALF, 0) / 900)

def piece(job): return paint(*job)
if __name__ == '__main__':
    show = lambda p: np.clip(p, 0, 1) ** (1 / 2.2); px, fp = 2 * VIEW / SIZE, 2 * FAR / FAR_SIZE; only = os.environ.get('ONLY')
    jobs = [(j * CUT * px - VIEW, VIEW - i * CUT * px, px, CUT, 2, 62) for i in range(SIZE // CUT) for j in range(SIZE // CUT)]; far_jobs = [(j * 256 * fp - FAR, FAR - i * 256 * fp, fp, 256, 3, 70) for i in range(FAR_SIZE // 256) for j in range(FAR_SIZE // 256)]
    if only:  # a look at one place, east,north,metres a point: ONLY=4900,-1900,2.6
        x, n, p_ = map(float, only.split(',')); out = paint(x - 256 * p_, n + 256 * p_, p_, CUT, 2 if p_ < 5 else 3, 64); Image.fromarray((show(out) * 255).astype('u1')).save(f'{sys.argv[1]}/only{only}.png'); log('one piece'); sys.exit()
    with ProcessPoolExecutor(**HELPERS) as ex: done = list(ex.map(piece, jobs + far_jobs))
    join = lambda q, k: np.vstack([np.hstack(q[i * k:(i + 1) * k]) for i in range(k)]); ground, far = join(done[:len(jobs)], SIZE // CUT), join(done[len(jobs):], FAR_SIZE // 256)
    Image.fromarray((show(ground) * 255 + .5).astype('u1')).save(TO + 'ground.webp', quality=86, method=4); Image.fromarray((show(far) * 255 + .5).astype('u1')).save(TO + 'far.webp', quality=82); log('painted', ground.mean((0, 1)).round(3), far.mean((0, 1)).round(3))
    g = np.arange(-FAR, FAR + 1, FAR_STEP); Xf, Nf = np.meshgrid(g, g[::-1]); F = beyond(Xf, Nf); F = np.where(np.maximum(abs(Xf), abs(Nf)) < HALF, F - 14, F); low = math.floor(F.min()); np.round((F - low) * 100).clip(0, 65535).astype('<u2').tofile(TO + 'far.bin')

    # ---------- trees near the loop: those of the ride, and behind them as many as the tree map shows
    T = np.fromfile(OUT + 'trees.bin', TREE); q = np.c_[T['e'], T['n']] / PER; T, q = (a[rtree.query(q, workers=4)[0] < NEAR] for a in (T, q)); rng = np.random.default_rng(11)
    gap = 5.0; u, v = np.meshgrid(np.arange(-HALF + 3, HALF - 3, gap * .87), np.arange(-HALF + 3, HALF - 3, gap)); v = v + (np.arange(u.shape[1]) % 2) * gap / 2; x, n = ((a + rng.uniform(-.36, .36, a.shape) * gap).ravel() for a in (u, v))
    d = rtree.query(np.c_[x, n], workers=4, distance_upper_bound=OUTER)[0]; m = (d >= NEAR) & (d < OUTER) & (rng.random(len(x)) < 1.15 - .45 * smooth(d, 250, OUTER)); x, n = x[m], n[m]; h = C(x, n)
    shut = shapely.union_all([g for g, _ in paved.items + rails.items + lakes.items if g.distance(LineString(R[::20])) < OUTER + 30] + [g.buffer(1) for g, _ in roofs.items if g.distance(LineString(R[::20])) < OUTER + 30]); shapely.prepare(shut); m = (h > 3.4) & (h < 40); m[m] = ~shapely.contains_xy(shut, x[m], n[m]); x, n, h = x[m], n[m], h[m] * rng.uniform(.92, 1.14, m.sum())
    leaf = smooth(.30 + .26 * cloud(x, n, 420, 6) + .24 * cloud(x, n, 95, 7) + .5 * np.clip((13 - h) / 10, 0, 1), .42, .80); some = lambda k, *c: rng.choice(c, k)
    K = np.where(rng.random(len(x)) < leaf, some(len(x), 5, 6, 7, 8, 8, 9, 10, 11), np.where(rng.random(len(x)) < .42 + .2 * cloud(x, n, 60, 12), some(len(x), 3, 4), some(len(x), 0, 1, 2)))
    k0 = T['k']; mine = some(len(T), 0, 1, 2)
    for kind, pictures in {1: (5, 6, 7, 8, 10, 11), 3: (3, 4), 4: (8, 9), 5: (11,), 6: (6,), 7: (7,), 8: (5,), 10: (10,), 11: (10, 8), 12: (11,), 13: (5,), 14: (3,)}.items(): mine = np.where(k0 == kind, some(len(T), *pictures), mine)  # as in KINDS of src/overview/crowns.ts
    log('trees of the ride', len(T), 'behind them', len(x)); x, n, h, K = np.r_[q[:, 0], x], np.r_[q[:, 1], n], np.r_[T['h'] / 6., h], np.r_[mine, K]; h = h.clip(2, 38)
    # how far up each stands in the shade of the wood around it
    towards = np.max([C(x + SUN[0] * s, n + SUN[1] * s) - s * TAN for s in (5, 8, 12, 17, 23, 30)], 0); dark = np.clip(towards / h, 0, .92); tone = np.clip(.5 + .15 * cloud(x, n, 95, 7) + .10 * cloud(x, n, 26, 8) + rng.normal(0, .13, len(x)), 0, 1)
    order = np.lexsort((rng.random(len(x)), ((x + WOODS) // 300).astype(int), ((WOODS - n) // 300).astype(int))); out = np.zeros(len(x), dtype=[('x', '<u2'), ('n', '<u2'), ('h', 'u1'), ('k', 'u1'), ('s', 'u1'), ('t', 'u1')])
    out['x'], out['n'] = np.round((x + WOODS) / (2 * WOODS) * 65535), np.round((n + WOODS) / (2 * WOODS) * 65535); out['h'], out['k'], out['s'], out['t'] = np.clip(np.round(h / .15), 1, 255), K, np.round(dark * 255), np.round(tone * 255); out[order].tofile(TO + 'trees.bin')

    # ---------- villages on the loop, of close neighbours only the biggest
    line = LineString(R); places = []
    for o in sorted(load('division'), key=lambda o: -(o.get('population') or 0)):
        c = o['g'].centroid
        if o['subtype'] == 'locality' and (o.get('population') or 0) >= 20 and line.distance(c) < 700 and all(math.dist(p['at'], (c.x, c.y)) > 1500 for p in places): places.append({'name': o['name'], 'at': [round(c.x), round(c.y)], 'kind': 'village'})
    json.dump({'half': HALF, 'ground': VIEW, 'woods': WOODS, 'reach': round(6.6 * WIDER, 2), 'stretch': 2, 'grow': [3400, 5200], 'far': {'half': FAR, 'step': FAR_STEP, 'low': low, 'scale': .01}, 'sun': [round(math.degrees(AZ), 2), round(math.degrees(SUN_EL), 2)], 'places': places, 'bridges': []}, open(TO + 'overview.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    log('trees', len(out), 'villages', [p['name'] for p in places], {f: os.path.getsize(TO + f) // 1000 for f in sorted(os.listdir(TO))})
    if len(sys.argv) > 1: Image.fromarray((show(ground) * 255).astype('u1')).resize((1400, 1400), Image.LANCZOS).save(sys.argv[1] + '/ground.png'); Image.fromarray((show(far) * 255).astype('u1')).resize((1280, 1280), Image.LANCZOS).save(sys.argv[1] + '/far.png')
