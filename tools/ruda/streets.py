"""Sharp edges of asphalt, pavements and gravel beside the Kazlų Rūda loop, and the small things on them.

Outputs: public/data/ruda/streets.png   distance to the edge of asphalt (R), footways (G) and gravel or dirt (B), in squares of 32 m that hold any
         public/data/ruda/streets.json  how to read it, and kerbs, pavements, painted lines and signs
"""
import json, math, time
from concurrent.futures import ProcessPoolExecutor
from common import *
from PIL import Image
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

T0 = time.time()
def log(*a): print(f'[{time.time() - T0:5.1f}s]', *a, flush=True)
STEP, RANGE, SIZE, RIM = .5, 4.0, 32, 2; PX = int(SIZE / STEP); FULL = PX + 2 * RIM; ACROSS = 4096 // FULL; HALF = 5376
route = json.load(open(OUT + 'route.json')); world = json.load(open(OUT + 'world.json')); NOTES = json.load(open('tools/ruda/seen.json'))
R = np.c_[route['x'], route['n']]; L = route['length']; ds = L / len(R); rtree = cKDTree(R); line = LineString(np.vstack([R, R[:1]]))
D = np.roll(R, -1, 0) - np.roll(R, 1, 0); D /= np.hypot(*D.T)[:, None]; LEFT = np.c_[-D[:, 1], D[:, 0]]; SIDES = {1: np.array(world['roadLeft']), -1: np.array(world['roadRight'])}; MORE = Noted(L)
at = lambda s: int(round(s / ds)) % len(R); beside = lambda s, off: R[at(s)] + LEFT[at(s)] * off; edge_ = lambda s, side: SIDES[1 if side > 0 else -1][at(s)]
parts = lambda g: [q for q in getattr(g, 'geoms', [g]) if not q.is_empty and q.geom_type == 'Polygon']
LOOSE = ('unpaved', 'gravel', 'dirt', 'ground', 'sand', 'grass', 'compacted')
WIDTH = {'primary': 9, 'secondary': 7, 'tertiary': 6.5, 'unclassified': 5.5, 'residential': 5.2, 'service': 3.6, 'living_street': 5, 'unknown': 3}

ring = lambda w: [R + LEFT * (SIDES[s] * s)[:, None] for s in (1, -1)]
def strip_(a, b, i0, i1):
    k = np.arange(i0, i1 + 1) % len(R); return Polygon(np.r_[a[k], b[k][::-1]]).buffer(0)
a_, b_ = ring(0); loop = unary_union([strip_(a_, b_, i, min(i + 25, len(R))).buffer(.004) for i in range(0, len(R), 25)])
near = [s for s in load('segment') if s['subtype'] == 'road' and s['g'].distance(line) < 95]; along = line.buffer(2.5)
streets, drives, tracks, walks, trails, mouths = [], [], [], [], [], []
for s in near:
    g, c, sf = s['g'], s['class'], ((s['road_surface'] or [{}])[0] or {}).get('value'); off = g.difference(along) if g.intersection(along).length > 9 else g
    if off.is_empty: continue
    loose = sf in LOOSE or (sf is None and c in ('unclassified', 'service', 'unknown') and g.length > 160); touches = g.distance(line) < .6
    if c in WIDTH and not loose: (drives if c == 'service' else streets).append(off.buffer(WIDTH[c] / 2, cap_style='flat'))
    elif c in WIDTH or c == 'track':
        tracks.append(off.buffer((1.5 if c == 'track' else 2.4), quad_segs=4))
        # Where a gravel road meets the asphalt, its first metres are paved too, so that no gravel is carried onto the road.
        if touches and c != 'track': mouths.append(off.intersection(line.buffer(15)).buffer(2.6, cap_style='flat'))
        elif touches: mouths.append(off.intersection(line.buffer(6.5)).buffer(2, cap_style='flat'))
    elif c in ('footway', 'cycleway', 'pedestrian') or (c == 'path' and sf in ('paved', 'paving_stones')): walks.append(off.buffer(1.3 if c == 'cycleway' else 1, quad_segs=4))
    elif c == 'path': trails.append(g.buffer(.6, quad_segs=4))
lots = [o['g'].buffer(0) for o in load('infrastructure') if o['class'] == 'parking' and o['g'].geom_type in ('Polygon', 'MultiPolygon') and o['g'].distance(line) < 95]
def fillet(g, sizes):
    """Round the inward corners of junctions, but leave the islands between lanes alone."""
    for r, most in sizes:
        g = unary_union([g] + [q.buffer(.02) for q in parts(g.buffer(r, quad_segs=8).buffer(-r, quad_segs=8).difference(g)) if .01 < q.area < most]).buffer(0)
    return g
def bay(s, side, deep=3.1, long=20, taper=15):
    """Where a bus pulls off the road: the stop itself is at `s`."""
    a, b = s - long / 2, s + long / 2; ss = np.r_[a - taper, np.arange(a, b + .1, 2.), b + taper]
    return Polygon([beside(q, side * (edge_(q, side) - .3)) for q in ss] + [beside(q, side * (edge_(q, side) + (deep if a <= q <= b else 0))) for q in ss[::-1]]).buffer(0)
bays = [bay(s, side) for s, side in NOTES['bays']]
def beam(s0, s1, side, inner, outer):
    ss = np.arange(s0, s1 + .1, 2.); return Polygon([beside(s, side * (edge_(s, side) + inner)) for s in ss] + [beside(s, side * (edge_(s, side) + outer)) for s in ss[::-1]]).buffer(0)
paths = [beam(a, min(a + 200, s1), side, i, o).buffer(.02) for s0, s1, side, i, o in NOTES['paths'] for a in np.arange(s0, s1, 200)]  # a path for bikes, right beside the road
def band(s0, s1, side, inner, outer, rough=0):
    """A strip along the road between two distances from the asphalt; `rough` frays its outer edge."""
    ss = MORE.span(s0, s1, 2); fray = np.interp(np.arange(len(ss)), np.arange(0, len(ss) + 4, 3), np.random.default_rng(int(s0)).uniform(-rough, rough, len(np.arange(0, len(ss) + 4, 3)))); a = [beside(s, side * (edge_(s, side) + inner)) for s in ss]; b = [beside(s, side * (edge_(s, side) + max(inner + .1, outer + f))) for s, f in zip(ss, fray)]
    return unary_union([shapely.convex_hull(shapely.multipoints([a[k], a[k + 1], b[k], b[k + 1]])) for k in range(len(ss) - 1)]).buffer(.01)
# What was noted by eye: ways into the yards, footpaths behind the grass, and the bare earth beside the asphalt.
lanes_, soil, slabs_, ways = [], [], [], []
for s, side, width, kind, long, _ in MORE('drives'):
    a, b = beside(s % L, side * (edge_(s % L, side) - .3)), beside(s % L, side * (edge_(s % L, side) + max(1.5, long))); way = LineString([a, b])
    flare = lambda w: unary_union([way.buffer(w / 2, cap_style='flat'), LineString([a, a + (b - a) * min(1, 1.6 / max(.1, way.length))]).buffer(w / 2 + .5, cap_style='flat')])
    if kind == 'tar': lanes_.append(flare(width))
    elif kind == 'gravel': soil.append(flare(width))
    elif kind == 'grass': soil += [way.parallel_offset(.75, k).buffer(.22) for k in ('left', 'right')]  # two wheel tracks
    else: ways.append([round(width / 2, 2), *(np.round(q, 2).tolist() for q in (beside(s % L, side * (edge_(s % L, side) + .02)), b))])
for s0, s1, side, off, width, kind, kerb in MORE('walks'):
    if kerb and off < .5: continue  # those lie behind a kerb, see `pavements`
    {'tar': lanes_, 'gravel': soil}.get(kind, slabs_).append(band(s0, s1, side, off, off + width))
for s0, s1, side, kind, width, _ in MORE('verge'):
    if kind in ('sand', 'gravel') and width < 9: soil.append(band(s0, s1, side, -.1, width, .35))
    elif kind == 'paved' and width < 9 and not any(q[2] == side and q[3] < .5 and (s0 + s1) / 2 > q[0] - 1 and (s0 + s1) / 2 < q[1] + 1 for q in MORE('walks')): lanes_.append(band(s0, s1, side, -.1, width))
for s0, s1, _, _, _, bare in MORE('road'):
    if bare >= .2: soil += [band(s0, s1, side, -.1, min(2.2, bare), .3) for side in (1, -1)]
for s0, s1, side, off, width, kind, kerb in MORE('walks'):
    if kerb and off < .5: NOTES['pavements'].append([s0, s1 if s1 > s0 else s1 + L, side, width] + (['tar'] if kind == 'tar' else []))
homes = unary_union([Polygon(b['p']).buffer(.3) for b in world['buildings'] if b['d'] < 140])
main = fillet(unary_union([loop] + streets), [(9, 60), (5, 20), (2, 4)]); asphalt = fillet(unary_union([main] + bays + paths + drives + mouths + lots + lanes_), [(3.2, 9), (1, 2)])
# The road is as wide as it was noted, also where a bend is filled in from inside.
asphalt = asphalt.difference(homes)
walk = unary_union(walks + slabs_).difference(asphalt).difference(homes); dirt = unary_union(tracks + trails + soil).difference(asphalt)
raised = []  # pavements behind a kerb, open where a street or a drive comes in
for s0, s1, side, w, *tar in NOTES['pavements']:
    run = None
    for s in np.arange(s0, s1 + .1, 2.):
        shut = asphalt.contains(Point(beside(s, side * (edge_(s, side) + 1.6)))) or s >= s1 - .1
        if not shut and run is None: run = s
        if shut and run is not None:
            if s - run > 6: raised.append([round(run + 1, 1), round(s - 1, 1), side, w] + ([w, 1] if tar else []))
            run = None
walk = unary_union([walk] + [beam(a, b, c, .1, w) for a, b, c, w, *_ in raised]).difference(asphalt).difference(homes)
log('asphalt', round(asphalt.area), 'of it loop', round(loop.area), 'footways', round(walk.area), 'gravel', round(dirt.area), 'pavements', len(raised))

SHAPES = [asphalt, walk, dirt]; trees_ = [shapely.STRtree(parts(g)) for g in SHAPES]; polys = [parts(g) for g in SHAPES]
grid_n = 2 * HALF // SIZE
def square(rc):
    r_, c_ = rc; x0, n1 = c_ * SIZE - HALF - RIM * STEP, HALF - r_ * SIZE + RIM * STEP; xs = x0 + (np.arange(FULL) + .5) * STEP; ns = n1 - (np.arange(FULL) + .5) * STEP; X, N = np.meshgrid(xs, ns); P = np.c_[X.ravel(), N.ravel()]
    b = box(x0 - 5, n1 - FULL * STEP - 5, x0 + FULL * STEP + 5, n1 + 5); out = np.zeros((FULL, FULL, 3), 'u1'); any_ = False
    for k in range(3):
        g = unary_union([polys[k][i].intersection(b.buffer(1)) for i in trees_[k].query(b)]) if len(polys[k]) else None
        if g is None or g.is_empty: continue
        edge = shapely.intersection(g.boundary, b); c = shapely.get_coordinates(shapely.segmentize(edge, .05)); shapely.prepare(g); inside = shapely.contains_xy(g, P[:, 0], P[:, 1])
        d = np.minimum(cKDTree(c).query(P, distance_upper_bound=RANGE)[0], RANGE) if len(c) else np.full(len(P), RANGE); d = np.where(inside, d, -d); any_ |= d.max() > -RANGE + .1
        out[..., k] = np.round((d.reshape(FULL, FULL) / RANGE / 2 + .5) * 255).clip(0, 255)
    return (rc, out) if any_ else None
near_ = [(r_, c_) for r_ in range(grid_n) for c_ in range(grid_n) if rtree.query([(c_ + .5) * SIZE - HALF, HALF - (r_ + .5) * SIZE])[0] < 78]
with ProcessPoolExecutor(4) as ex: got = [q for q in ex.map(square, near_, chunksize=32) if q]
down = math.ceil(len(got) / ACROSS); im = np.zeros((down * FULL, ACROSS * FULL, 3), 'u1')
for i, (_, px) in enumerate(got): r_, c_ = divmod(i, ACROSS); im[r_ * FULL:(r_ + 1) * FULL, c_ * FULL:(c_ + 1) * FULL] = px
Image.fromarray(im).save(OUT + 'streets.png', optimize=True); log('squares', len(got), 'of', len(near_), 'picture', im.shape)

kerbs = [[np.round(beside(s, side * edge_(s, side)), 2).tolist() for s in np.arange(a, b + .1, 2.)] for a, b, side, *_ in raised]
for s0, s1, side, off, _, _, kerb in MORE('walks'):  # a kerb with grass behind it, open where somebody drives in
    if not kerb or off < .5: continue
    run = []
    for s in MORE.span(s0, s1, 2) + [None]:
        if s is not None and not asphalt.contains(Point(beside(s, side * (edge_(s, side) + .9)))): run.append(np.round(beside(s, side * edge_(s, side)), 2).tolist())
        else:
            if len(run) > 2: kerbs.append(run)
            run = []
# ---------- the centre line: long gaps where one sees far, a solid line in bends and at crossings with short gaps ahead of it, and what was noted
n_ = len(R); turn = np.unwrap(np.arctan2(D[:, 1], D[:, 0])); swing = np.abs((np.roll(turn, -20) - np.roll(turn, 20) + math.pi) % (2 * math.pi) - math.pi); closed = np.zeros(n_, bool)
closed[swing > 80 / 420] = True
for a, b in [(s - 12, s + 12) for s in world['crossings']] + NOTES['solid']: closed[np.arange(at(a), at(a) + int((b - a) / ds)) % n_] = True
def widen(m, by): k = int(by / ds); c = np.cumsum(np.r_[0, np.tile(m, 3).astype(int)]); i = np.arange(n_, 2 * n_); return c[i + k + 1] - c[i - k] > 0
closed = ~widen(~widen(closed, 60), 60 - 25); mode = np.where(closed, 2, np.where(widen(closed, 75), 1, 0))
for a, b, k in NOTES['centre']: mode[at(a):at(b)] = k
for s0, s1, k, *_ in MORE('lines'): mode[[at(s) for s in MORE.span(s0, s1, ds)]] = {'none': 3, 'long': 0, 'short': 1, 'solid': 2}[k]
centre = [[round(i * ds), int(mode[i])] for i in range(n_) if i == 0 or mode[i] != mode[i - 1]]
edges_ = [e for e in NOTES['edges'] if not MORE.covers((e[0] + e[1]) / 2)] + [[a, b, side, 1 if k == 'solid' else 2] for s0, s1, _, *both in MORE('lines') for side, k in zip((1, -1), both) if k != 'none' for a, b in ([(s0, s1)] if s1 > s0 else [(s0, L), (0, s1)])] + [[s - 26, s + 26, side, 2] for s, side in NOTES['bays']]
json.dump({'x0': -HALF, 'n1': HALF, 'step': STEP, 'w': im.shape[1], 'h': im.shape[0], 'range': RANGE, 'tiles': {'size': SIZE, 'px': PX, 'rim': RIM, 'across': ACROSS, 'down': down, 'cols': grid_n, 'x0': -HALF, 'n1': HALF, 'at': [r_ * grid_n + c_ for (r_, c_), _ in got]},
           'kerbs': kerbs, 'pavements': raised, 'bands': [], 'lawns': [], 'aprons': [], 'signs': [], 'things': [], 'flex': [], 'bays': [], 'lines': [], 'teeth': [], 'centre': centre, 'edges': edges_, 'lanes': [], 'arrows': [], 'wedges': [], 'humps': [h for h in NOTES['humps'] if not MORE.covers(h[0])] + [[s, 1.8 if kind == 'tar' else .5] for s, kind in MORE('humps')], 'ways': ways,
           'asphalt': [[s0, tone, wear, bare] for s0, _, _, tone, wear, bare in sorted(MORE('road'))],
           'bollards': [], 'posts': [], 'twins': [], 'poles': [], 'wires': [], 'mown': NOTES['mown'] + [[a, b, side, min(width, 12)] for s0, s1, side, kind, width, _ in MORE('verge') if kind == 'lawn' for a, b in ([(s0, s1)] if s1 > s0 else [(s0, round(L)), (0, s1)])]}, open(OUT + 'streets.json', 'w'), separators=(',', ':'), ensure_ascii=False)
log('done')
