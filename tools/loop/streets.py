"""Sharp edges of asphalt, pavements and gravel beside a loop, and the small things on them.

Outputs: public/data/<loop>/streets.png   distance to the edge of asphalt (R), footways (G) and gravel or dirt (B), in squares of 32 m that hold any
         public/data/<loop>/streets.json  how to read it, and kerbs, pavements, painted lines and signs
"""
import json, math, time
from concurrent.futures import ProcessPoolExecutor
import crossroads
from common import *
from PIL import Image
from scipy.interpolate import PchipInterpolator
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

T0 = time.time()
def log(*a): print(f'[{time.time() - T0:5.1f}s]', *a, flush=True)
STEP, RANGE, SIZE, RIM = .5, 4.0, 32, 2; PX = int(SIZE / STEP); FULL = PX + 2 * RIM; ACROSS = 4096 // FULL
route = json.load(open(OUT + 'route.json')); world = json.load(open(OUT + 'world.json')); NOTES = facts('seen.json', {}); HALF = world['half']
R = np.c_[route['x'], route['n']]; L = route['length']; ds = L / len(R); rtree = cKDTree(R); line = LineString(np.vstack([R, R[:1]]))
D = np.roll(R, -1, 0) - np.roll(R, 1, 0); D /= np.hypot(*D.T)[:, None]; LEFT = np.c_[-D[:, 1], D[:, 0]]; SIDES = {1: np.array(world['roadLeft']), -1: np.array(world['roadRight'])}; MORE = Noted(L)
at = lambda s: int(round(s / ds)) % len(R); beside = lambda s, off: R[at(s)] + LEFT[at(s)] * off; edge_ = lambda s, side: SIDES[1 if side > 0 else -1][at(s)]
parts = lambda g: [q for q in getattr(g, 'geoms', [g]) if not q.is_empty and q.geom_type == 'Polygon']
LOOKED = holds('signs', 'seen')
LOOSE = ('unpaved', 'gravel', 'dirt', 'ground', 'sand', 'grass', 'compacted')
WIDTH = {'primary': 9, 'secondary': 7, 'tertiary': 6.5, 'unclassified': 5.5, 'residential': 5.2, 'service': 3.6, 'living_street': 5, 'unknown': 3}

ring = lambda w: [R + LEFT * (SIDES[s] * s)[:, None] for s in (1, -1)]
def strip_(a, b, i0, i1):
    k = np.arange(i0, i1 + 1) % len(R); return Polygon(np.r_[a[k], b[k][::-1]]).buffer(0)
a_, b_ = ring(0); loop = unary_union([strip_(a_, b_, i, min(i + 25, len(R))).buffer(.004) for i in range(0, len(R), 25)])
BESIDE = roads_beside(route); cars = unary_union([LineString(q['map']) for q in BESIDE] + [LineString()])  # the cars' road beside a path that the loop follows
near = [s for s in load('segment') if s['subtype'] == 'road' and s['g'].distance(line) < 95]; along = line.buffer(2.5)
streets, drives, tracks, walks, trails, mouths = [], [], [], [], [], []
for s in near:
    g, c, sf = s['g'], s['class'], ((s['road_surface'] or [{}])[0] or {}).get('value'); off = g.difference(along) if g.intersection(along).length > 9 else g
    if not cars.is_empty and g.intersection(cars.buffer(2.5)).length > 9: off = off.difference(cars.buffer(2.5))
    if off.is_empty: continue
    loose = sf in LOOSE or (sf is None and c in ('unclassified', 'service', 'unknown') and g.length > 160); touches = g.distance(line) < .6
    if c in WIDTH and not loose: (drives if c == 'service' else streets).append(off.buffer(WIDTH[c] / 2, cap_style='flat'))
    elif c in WIDTH or c == 'track':
        tracks.append(off.buffer((1.5 if c == 'track' else 2.4), quad_segs=4))
        # Where a gravel road meets the asphalt, its first metres are paved too, so that no gravel is carried onto the road. A loop's `mouths` may say that they are not.
        if holds('mouths', 'loose')(line.project(shapely.shortest_line(line, g).interpolate(0)) / line.length * L):
            if touches: tracks.append(off.intersection(line.buffer(9)).buffer(2.6, quad_segs=4))
        elif touches and c != 'track': mouths.append(off.intersection(line.buffer(15)).buffer(2.6, cap_style='flat'))
        elif touches: mouths.append(off.intersection(line.buffer(6.5)).buffer(2, cap_style='flat'))
    elif c in ('footway', 'cycleway', 'pedestrian') or (c == 'path' and sf in ('paved', 'paving_stones')): walks.append(off.buffer(1.3 if c == 'cycleway' else 1, quad_segs=4))
    elif c == 'path': trails.append(g.buffer(.6, quad_segs=4))
RAILS = tracks_across(route); tracks += [LineString(p).buffer(2.6, cap_style='flat') for p in RAILS]
streets += [LineString(q['way']).buffer(q['half'], cap_style='flat') for q in BESIDE]
lots = [o['g'].buffer(0) for o in load('infrastructure') if o['class'] == 'parking' and o['g'].geom_type in ('Polygon', 'MultiPolygon') and o['g'].distance(line) < 95]
def fillet(g, sizes):
    """Round the inward corners of junctions, but leave the islands between lanes alone."""
    for r, most in sizes:
        g = unary_union([g] + [q.buffer(.02) for q in parts(g.buffer(r, quad_segs=8).buffer(-r, quad_segs=8).difference(g)) if .01 < q.area < most]).buffer(0)
    return g
def bay(s, side, deep=3.1, long=20, before=15, after=15):
    """Where a bus pulls off the road: the middle of its stop is at `s`, and the bay is `deep` metres deep for `long` metres, with a slope before and after it."""
    a, b = s - long / 2, s + long / 2; ss = np.r_[a - before, np.arange(a, b + .1, 2.), b + after]
    return Polygon([beside(q, side * (edge_(q, side) - .3)) for q in ss] + [beside(q, side * (edge_(q, side) + (deep if a <= q <= b else 0))) for q in ss[::-1]]).buffer(0)
def deep_(s, side):
    """How far the asphalt of such a bay reaches beyond the edge of the road there."""
    def one(m, k, deep=3.1, long=20, before=15, after=15): return deep * float(np.interp(s, [m - long / 2 - before, m - long / 2, m + long / 2, m + long / 2 + after], [0, 1, 1, 0])) if k == side else 0
    return max(one(*q) for q in NOTES['bays'])
bays = [bay(*q) for q in NOTES['bays']]
def beam(s0, s1, side, inner, outer):
    ss = np.arange(s0, s1 + .1, 2.); return Polygon([beside(s, side * (edge_(s, side) + inner)) for s in ss] + [beside(s, side * (edge_(s, side) + outer)) for s in ss[::-1]]).buffer(0)
paths = [beam(a, min(a + 200, s1), side, i, o).buffer(.02) for s0, s1, side, i, o in NOTES['paths'] for a in np.arange(s0, s1, 200)]  # a path for bikes, right beside the road
def band(s0, s1, side, inner, outer, rough=0, along='road'):
    """A strip along the road between two distances from the asphalt; `rough` frays its outer edge. Along a 'bay' the distances count from the edge of that."""
    edge = (lambda s, side: edge_(s, side) + deep_(s, side)) if along == 'bay' else edge_
    ss = MORE.span(s0, s1, 2); fray = np.interp(np.arange(len(ss)), np.arange(0, len(ss) + 4, 3), np.random.default_rng(int(s0)).uniform(-rough, rough, len(np.arange(0, len(ss) + 4, 3)))); a = [beside(s, side * (edge(s, side) + inner)) for s in ss]; b = [beside(s, side * (edge(s, side) + max(inner + .1, outer + f))) for s, f in zip(ss, fray)]
    return unary_union([shapely.convex_hull(shapely.multipoints([a[k], a[k + 1], b[k], b[k + 1]])) for k in range(len(ss) - 1)]).buffer(.01)
# What was noted by eye: ways into the yards, footpaths behind the grass, and the bare earth beside the asphalt.
lanes_, soil, noted, ways, over, low = [], [], [], [], [], []
JUNCTIONS = crossroads.load(R, D, at); plans = unary_union([j.zone for j in JUNCTIONS]); streetwise = [unary_union([a['short'] for a in j.arms] + [Polygon()]) for j in JUNCTIONS]
for s, side, width, kind, long, _ in MORE('drives'):
    a, b = beside(s % L, side * (edge_(s % L, side) - .3)), beside(s % L, side * (edge_(s % L, side) + max(1.5, long))); way = LineString([a, b])
    flare = lambda w: unary_union([way.buffer(w / 2, cap_style='flat'), LineString([a, a + (b - a) * min(1, 1.6 / max(.1, way.length))]).buffer(w / 2 + .5, cap_style='flat')])
    if any(q.distance(way.interpolate(min(5, way.length))) < 5 and j.zone.contains(Point(a)) for q, j in zip(streetwise, JUNCTIONS)): continue  # that one is a street of a junction
    if width < 5.3: over.append(flare(width))
    if width < 5.3 or kind != 'tar': low += [[*np.round(beside(s % L, side * (edge_(s % L, side) + d)), 2).tolist(), round(width / 2 + .2, 1)] for d in ((0, 2, 4, 6) if width < 5.3 else (0,))]
    if kind == 'tar': lanes_.append(flare(width))
    elif kind == 'gravel' or (kind == 'sand' and holds('sand', 'bare')(s % L)): soil.append(flare(width))
    elif kind == 'grass': soil += [way.parallel_offset(.75, k).buffer(.22) for k in ('left', 'right')]  # two wheel tracks
    else: ways.append([round(width / 2, 2), *(np.round(q, 2).tolist() for q in (beside(s % L, side * (edge_(s % L, side) + .02)), b))])
WALKS = [[a, b, side, off, w, k, True] for j in JUNCTIONS for k, a, b, side, off, w in j.q.get('along', [])] + MORE('walks'); own_side = {k: unary_union([j.disc for j in JUNCTIONS if k in crossroads.noted_sides(j)] + [Polygon()]) for k in (1, -1)}
by_plan = [g for j in JUNCTIONS for g in [unary_union([q for k, q in crossroads.laid(j, unary_union([loop] + [a['short'].buffer(a['width'] / 2, cap_style='flat') for a in j.arms])) if k not in ('setts', 'yellow', 'red')] + [Polygon()])]]; tips = []
def kept(s0, s1, side, off, width):
    """Where a pavement noted along the loop is laid as it was noted: outside of the plans, and in them where a plan has nothing to put in its place."""
    ss = MORE.span(s0, s1, 1); mid = [beside(s, side * (edge_(s, side) + off + width / 2)) for s in ss]; here = [j for j in range(len(JUNCTIONS)) if side in crossroads.noted_sides(JUNCTIONS[j])]
    def lies(p): q = Point(p); return not any(JUNCTIONS[j].disc.contains(q) and ('own' in JUNCTIONS[j].q or by_plan[j].distance(q) < width / 2 + 1.8) for j in here)
    on = [lies(p) for p in mid]; runs = []; k = 0
    while k < len(on):
        e = k
        while e < len(on) and on[e]: e += 1
        if e - k > 1: runs.append((ss[k], ss[e - 1], mid[k:e]))
        k = e + 1
    return runs
for s0, s1, side, off, width, kind, kerb in WALKS:
    if kind == 'gravel': soil.append(band(s0, s1, side, off, off + width)); continue
    own = kind if kind in crossroads.KINDS else 'slabs'; whole = band(s0, s1, side, .15 if kerb and off < .5 else off, off + width, along=kerb); wide = band(s0, s1, side, -.5, 25)
    if not own_side[side].intersects(whole): noted.append((own, whole)); tips += crossroads.tips([beside(s, side * (edge_(s, side) + off + width / 2)) for s in MORE.span(s0, s1, 1)], width, own); continue
    runs = kept(s0, s1, side, off, width); noted.append((own, whole.difference(own_side[side].intersection(wide).difference(unary_union([band(a, b, side, -.5, 25) for a, b, _ in runs] + [Polygon()])))))
    for *_, mid in runs: tips += crossroads.tips(mid, width, own)
for q in BESIDE:  # a strip of pale grit along both edges of the cars' road beside a path, out of the town
    i_ = [i for i in range(len(q['way'])) if not any(a <= (i + q['from']) * ds < b for a, b in ABOUT.get('beside flat', []))]; rng_ = np.random.default_rng(12); rough_ = np.interp(np.arange(len(q['way'])), np.arange(0, len(q['way']) + 4, 3), rng_.uniform(-.3, .3, len(np.arange(0, len(q['way']) + 4, 3)))); t_ = np.gradient(q['way'], axis=0); t_ = np.c_[-t_[:, 1], t_[:, 0]] / np.hypot(*t_.T)[:, None]
    for k in (1, -1):
        a_, b_ = q['way'] + t_ * k * (q['half'] - .1), q['way'] + t_ * k * (q['half'] + 1.2 + rough_)[:, None]; soil += [shapely.convex_hull(shapely.multipoints([a_[i], a_[i + 1], b_[i], b_[i + 1]])) for i in i_ if i + 1 < len(a_)]
soil += [j.poly(p) for j in JUNCTIONS for p in j.q.get('soil', [])]; over += [j.poly(p) for j in JUNCTIONS for p in j.q.get('over', [])]
# The red running track of a school, six metres wide, as the open map draws its middle line.
tracks_ = sorted([o['g'] for o in load('land_use') if o['class'] == 'track' and o['g'].geom_type == 'LineString' and o['g'].distance(line) < 40], key=lambda g: g.length); noted += [('rubber', g.buffer(3, cap_style='flat')) for g in tracks_]
for s0, s1, side, kind, width, _ in MORE('verge'):
    if kind in ('sand', 'gravel'): soil.append(band(s0, s1, side, -.1, width, .35))
    elif kind == 'chips': noted.append(('chips', band(s0, s1, side, -.05, width, .3).difference(own_side[side].intersection(band(s0, s1, side, -.5, 25)))))
    elif kind == 'paved' and width < 9 and not any(q[2] == side and q[3] < .5 and (s0 + s1) / 2 > q[0] - 1 and (s0 + s1) / 2 < q[1] + 1 for q in MORE('walks')): lanes_.append(band(s0, s1, side, -.1, width).difference(plans))
for s0, s1, _, _, _, bare in MORE('road'):
    if bare >= .2: soil += [band(s0, s1, side, -.1, min(2.2, bare), .3) for side in (1, -1)]
NOTES['pavements'] = [q for q in NOTES['pavements'] if not MORE.covers((q[0] + q[1]) / 2)]
for s0, s1, side, off, width, kind, kerb in WALKS:
    if kerb and kerb != 'bay' and off < .5: NOTES['pavements'].append([s0, s1 if s1 > s0 else s1 + L, side, width, 'own'])  # paved by crossroads.py
homes = unary_union([Polygon(b['p']).buffer(.3) for b in world['buildings'] if b['d'] < 140])
walked = shapely.STRtree([g for k, g in noted if k not in ('chips', 'rubber')]); lots = [crossroads.exact(shapely.difference, g, unary_union([walked.geometries[k] for k in walked.query(g)] + [Polygon()]).buffer(.15)) for g in lots]  # a pavement that was seen is not under a car park of the open map
main = fillet(unary_union([loop] + streets), [(9, 60), (5, 20), (2, 4)]); asphalt = fillet(unary_union([main] + bays + paths + drives + mouths + lots + lanes_), [(3.2, 9), (1, 2)])
# The road is as wide as it was noted, also where a bend is filled in from inside.
# At a crossroads that was looked at corner by corner, only its own plan counts.
off_disc = unary_union([j.disc for j in JUNCTIONS]); others = unary_union(bays + paths + lots + lanes_ + [unary_union(streets + drives).difference(unary_union([off_disc] + [a['short'].buffer(a['width'] / 2 + 2.5) for j in JUNCTIONS for a in j.arms]))]).buffer(0); near_loop = {id(j): loop.intersection(j.ground.buffer(30)) for j in JUNCTIONS}
CARS = unary_union([LineString(q['way']).buffer(q['half'], cap_style='flat') for q in BESIDE] + [Polygon()])
gone_ = unary_union([j.poly(p) for j in JUNCTIONS for p in j.q.get('cut', [])] + [Polygon()]).difference(unary_union([loop, CARS]))  # also where it reaches beyond the ground of its plan
asphalt = unary_union([crossroads.softened(asphalt, loop).difference(unary_union([gone_] + [j.ground for j in JUNCTIONS]))] + [crossroads.asphalt_of(j, near_loop[id(j)], others.intersection(j.ground).difference(unary_union([j.poly(p) for p in j.q.get('cut', [])])), CARS.intersection(j.ground.buffer(30)), unary_union([by_plan[k]] + [walked.geometries[i] for i in walked.query(j.ground)])) for k, j in enumerate(JUNCTIONS)])
asphalt = asphalt.difference(homes)
town = unary_union([line.buffer(48).intersection(Point(beside(s, 0)).buffer(70)) for a, b in ABOUT['town'] for s in range(a, int(L) if b is None else b, 40)])
paths_ = unary_union(walks); wood_lawn = unary_union([band(*q) for q in MORE('parks')] + [Polygon()]); paths_ = paths_.difference(wood_lawn)  # every path through a park was noted by eye
for j in JUNCTIONS:  # a bike path that ends at old red paint
    for l in j.q.get('lines', []):
        i = int(rtree.query(j.xy(np.mean(l['p'], 0)))[1])
        if l.get('tone') == [4] and l.get('w', 0) >= 1 and any(q['from'] <= i < q['from'] + len(q['way']) for q in BESIDE): tips.append([R[i] - D[i] * l['w'] / 2, D[i], 3.2, 'path'])
# Lines that run on through several plans, and what is painted along each of them.
def lane_line(q): s, x = zip(*q['at']); ss = np.arange(s[0], s[-1] + 1, 2.); x = PchipInterpolator(s, x)(ss); return LineString([beside(a, -b) for a, b in zip(ss, x)])
LANES = [(q, lane_line(q)) for q in ABOUT.get('lanes', [])]
made = crossroads.build(JUNCTIONS, asphalt, noted, paths_.intersection(town).difference(homes), unary_union(over), lambda s: (beside(s % L, 0), D[at(s % L)]), tips, homes, [g for _, g in LANES])
for q, g in LANES:
    for a, b, *dash in q['marks']:
        a, b = a - q['at'][0][0], min(g.length, b - q['at'][0][0]); made['paint'].dashes(g, a, b, *dash, q.get('w', .12)) if dash else made['paint'].run([np.array(p) for p in shapely.segmentize(shapely.ops.substring(g, a, b).simplify(.01), 8).coords], q.get('w', .12))
for s0, s1, k, *_ in MORE('lines'):  # dashes as long as the gaps between them are single pieces of paint, like those of a plan
    if k == 'even': made['paint'].dashes(LineString(R[[at(s) for s in MORE.span(s0, s1 + 2 * ds, ds)]]), 0, s1 - s0, 1, 1, .12)
for q in BESIDE:  # painted like the road that the loop comes from
    g = LineString(q['way']); clear = 14  # not where it still is the loop's own
    for a, b, centre, edges in q['painted']:
        a, b = max(a, clear), min(b, g.length - clear)
        if b - a < 1: continue
        if centre in ('long', 'short'): made['paint'].dashes(g, a, b, *{'long': (2, 6), 'short': (3, 1.5)}[centre], .12)
        if centre == 'solid': made['paint'].run([np.array(p) for p in shapely.segmentize(shapely.ops.substring(g, a, b).simplify(.03), 12).coords], .12)
        for k in (1, -1) if edges != 'none' else ():
            side_ = shapely.offset_curve(shapely.ops.substring(g, a, b), k * (q['half'] - .22)).simplify(.03)
            for e in crossroads.lines_in(side_.difference(unary_union([s['g'].buffer(3.4) for s in near if s['g'].distance(side_) < 3 and not s['g'].intersection(cars.buffer(2.5)).length > 9]))): made['paint'].run([np.array(p) for p in shapely.segmentize(e, 12).coords], .12) if edges == 'solid' else made['paint'].dashes(e, 0, e.length, 2.7, 2.7)
made['paint'].within(unary_union([asphalt] + [made['by'][k] for k in ('tar', 'new tar', 'red tar')]).buffer(.01))
made['by'] = {k: g.difference(homes) for k, g in made['by'].items()}; trodden = unary_union([g for k, g in made['by'].items() if k != 'chips'])
# A path of the open map that runs along one that was noted is the same path.
walk = unary_union([crossroads.beside_noted(paths_.difference(town), unary_union([g for k, g in noted if k not in ('chips', 'rubber')]), asphalt), trodden]).difference(asphalt).difference(homes); dirt = unary_union(tracks + trails + soil + [made['by'].get('chips', Polygon())]).difference(asphalt).difference(unary_union([j.poly(p) for j in JUNCTIONS for p in j.q.get('lawn', [])]))
raised = []  # pavements behind a kerb, open where a street or a drive comes in
for s0, s1, side, w, *tar in NOTES['pavements']:
    run = None
    for s in np.arange(s0, s1 + .1, 2.):
        shut = asphalt.contains(Point(beside(s, side * (edge_(s, side) + 1.6)))) or s >= s1 - .1 or tar == ['own'] and own_side[side].contains(Point(beside(s, side * edge_(s, side))))
        if not shut and run is None: run = s
        if shut and run is not None:
            if s - run > 6: raised.append([round(run + 1, 1), round(s - 1, 1), side, w] + ([w, 2 if tar == ['own'] else 1] if tar else []))
            run = None
walk = unary_union([walk] + [beam(a, b, c, .1, w) for a, b, c, w, *own in raised if own[1:] != [2]]).difference(asphalt).difference(homes)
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
seen_far = unary_union([a['short'] for j in JUNCTIONS for a in j.arms if a.get('far')] + [Polygon()])  # a street that one looks along, further than the loop's own surroundings reach
mid = lambda r_, c_: ((c_ + .5) * SIZE - HALF, HALF - (r_ + .5) * SIZE)
near_ = [(r_, c_) for r_ in range(grid_n) for c_ in range(grid_n) if rtree.query(mid(r_, c_))[0] < 78 or not seen_far.is_empty and seen_far.distance(Point(mid(r_, c_))) < 24]
with ProcessPoolExecutor(**HELPERS) as ex: got = [q for q in ex.map(square, near_, chunksize=32) if q]
down = math.ceil(len(got) / ACROSS); im = np.zeros((down * FULL, ACROSS * FULL, 3), 'u1')
for i, (_, px) in enumerate(got): r_, c_ = divmod(i, ACROSS); im[r_ * FULL:(r_ + 1) * FULL, c_ * FULL:(c_ + 1) * FULL] = px
Image.fromarray(im).save(OUT + 'streets.png', optimize=True); log('squares', len(got), 'of', len(near_), 'picture', im.shape)

kerbs = [[np.round(beside(s, side * edge_(s, side)), 2).tolist() for s in np.arange(a, b + .1, 2.)] for a, b, side, w, *own in raised if own[1:] != [2]]
# Where a kerb was noted it follows the edge of the asphalt, also a little way into every drive.
beside_kerb = unary_union([band(s0, s1, side, -.4, 2.1, along=kerb) for s0, s1, side, *_, kerb in WALKS if kerb]).difference(plans.buffer(-.05))
stones = crossroads.lines_in(shapely.line_merge(unary_union(crossroads.lines_in(asphalt.boundary.intersection(beside_kerb)) + made['kerbs']))); kerbs += [np.round(shapely.segmentize(q.simplify(.015), 4).coords, 2).tolist() for q in stones if q.length > 3]
def heading(p):
    """Which way the street runs that a piece of paving belongs to, in degrees."""
    i = int(rtree.query(p)[1]); v = D[i]
    if np.hypot(*(R[i] - p)) > 11:
        near__ = min(((a['g'].distance(Point(p)), a['g']) for j in JUNCTIONS if j.zone.distance(Point(p)) < 1 for a in j.arms), key=lambda q: q[0], default=(99, None))
        if near__[0] < 11: t = near__[1].project(Point(p)); a, b = (np.array(near__[1].interpolate(max(0, t + k)).coords[0]) for k in (-1.5, 1.5)); v = (b - a) / max(1e-6, np.hypot(*(b - a)))
    return math.degrees(math.atan2(v[0], v[1]))
paved = [q for k, g in made['by'].items() for q in crossroads.pieces(g, k, heading)]
# The old slabs in a park just lie in the grass, and where a path is edged with stones only on its far side (`'far'`), the verge grows over the near one.
unedged = unary_union([wood_lawn.difference(unary_union([band(s0, s1, side, off - .3, off + width + .3) for s0, s1, side, off, width, *_, kerb in WALKS if kerb]))] + [band(s0, s1, side, off - .3, off + .3) for s0, s1, side, off, _, _, kerb in WALKS if kerb == 'far']
                       + [band(s0, s1, side, off - .3, off + width + .3) for s0, s1, side, off, width, kind, kerb in WALKS if kind == 'tar' and not kerb and LOOKED(s0 % L)])  # a path of asphalt just ends in the grass
rim = unary_union([g for k, g in made['by'].items() if k not in ('setts', 'chips', 'white stone')]).buffer(.02).boundary.difference(asphalt.buffer(.45)).difference(unedged); edging = [np.round(q.simplify(.03).coords, 2).tolist() for q in crossroads.lines_in(rim) if q.length > 1.2]
log('kerb stones', round(sum(LineString(k).length for k in kerbs)), 'm, paving', {k: round(g.area) for k, g in made['by'].items()}, 'in', sum(len(q['p']) for q in paved), 'pieces, edging', round(sum(LineString(k).length for k in edging)), 'm, lines', len(made['paint'].lines))
# ---------- the centre line: long gaps where one sees far, a solid line in bends and at crossings with short gaps ahead of it, and what was noted
n_ = len(R); turn = np.unwrap(np.arctan2(D[:, 1], D[:, 0])); swing = np.abs((np.roll(turn, -20) - np.roll(turn, 20) + math.pi) % (2 * math.pi) - math.pi); closed = np.zeros(n_, bool)
closed[swing > 80 / 420] = True
for a, b in [(s - 12, s + 12) for s in crossroads.loop_crossings(JUNCTIONS, L)] + NOTES['solid']: closed[np.arange(at(a), at(a) + int((b - a) / ds)) % n_] = True
def widen(m, by): k = int(by / ds); c = np.cumsum(np.r_[0, np.tile(m, 3).astype(int)]); i = np.arange(n_, 2 * n_); return c[i + k + 1] - c[i - k] > 0
closed = ~widen(~widen(closed, 60), 60 - 25); mode = np.where(closed, 2, np.where(widen(closed, 75), 1, 0))
for q in BESIDE: mode[np.arange(q['from'], q['from'] + len(q['way'])) % n_] = 3  # a path has none, unless one was seen
for a, b, k in NOTES['centre']: mode[at(a):at(b)] = k
for s0, s1, k, *_ in MORE('lines'): mode[[at(s) for s in MORE.span(s0, s1, ds)]] = {'none': 3, 'long': 0, 'short': 1, 'solid': 2, 'even': 3}[k]
# At a corner the line of the ride ends at the mouth of the street, and there are none along the edges either: what is painted on the road that goes on, its plan says.
TURNS = crossroads.turns(R, D, L, near, JUNCTIONS, BESIDE)
for a, b, own, _ in TURNS:
    if not own: mode[np.arange(at(a), at(a) + round((b - a) % L / ds) + 1) % n_] = 3
for q, _ in LANES:
    if q.get('centre'): mode[at(q['at'][0][0]):at(q['at'][-1][0])] = 3
even = np.zeros(n_, bool)
for s0, s1, k, *_ in MORE('lines'): even[[at(s) for s in MORE.span(s0, s1, ds)]] |= k == 'even'
for i in range(1, n_):  # no line is painted for less than 7 m
    if even[i]: continue
    if mode[i] != mode[i - 1] and (e := next((k for k in range(i, min(n_, i + round(7 / ds))) if mode[k] != mode[i]), None)): mode[i:e] = 3 if 3 in (mode[i - 1], mode[e]) and mode[i - 1] != mode[e] else mode[i - 1]
centre = [[round(i * ds), int(mode[i])] for i in range(n_) if i == 0 or mode[i] != mode[i - 1]]
edges_ = [e for e in NOTES['edges'] if not MORE.covers((e[0] + e[1]) / 2)] + [[a, b, side, 1 if k == 'solid' else 2] for s0, s1, _, *both in MORE('lines') for side, k in zip((1, -1), both) if k != 'none' for a, b in ([(s0, s1)] if s1 > s0 else [(s0, L), (0, s1)])] + [[q[0] - 26, q[0] + 26, q[1], 2] for q in NOTES['bays'] if len(q) == 2]
for a, b, own, _ in TURNS:
    for a, b in ([(a, b)] if a < b else [(a, L), (0, b)]) if not own else (): edges_ = [[*q, *e[2:]] for e in edges_ for q in ((e[0], min(e[1], a)), (max(e[0], b), e[1])) if q[1] - q[0] > .5]
# Where only a part of the loop has bare sand, it is told square by square, as the picture is cut.
own_ = lambda r_, c_: holds('sand', 'bare')(rtree.query([(c_ + .5) * SIZE - HALF, HALF - (r_ + .5) * SIZE])[1] * ds)
TRODDEN = [i_ for i_, ((r_, c_), _) in enumerate(got) if own_(r_, c_)] if isinstance(ABOUT.get('sand'), list) else ABOUT.get('sand') == 'bare'
json.dump({'x0': -HALF, 'n1': HALF, 'step': STEP, 'w': im.shape[1], 'h': im.shape[0], 'range': RANGE, **({'trodden': TRODDEN} if TRODDEN else {}), 'tiles': {'size': SIZE, 'px': PX, 'rim': RIM, 'across': ACROSS, 'down': down, 'cols': grid_n, 'x0': -HALF, 'n1': HALF, 'at': [r_ * grid_n + c_ for (r_, c_), _ in got]},
           'kerbs': kerbs, 'pavements': raised, 'bands': [], 'lawns': [np.round(g.simplify(.5).exterior.coords, 1).tolist() for j in JUNCTIONS for g in crossroads.parts(j.disc.buffer(4))] + [np.round(j.poly(j.q['graves']).buffer(6, join_style='mitre').exterior.coords, 1).tolist() for j in JUNCTIONS if 'graves' in j.q] + [np.round(p.simplify(.4).exterior.coords, 1).tolist() for q in MORE('parks') for p in crossroads.parts(band(*q).buffer(3, join_style='mitre'))], 'tidy': sum('graves' in j.q for j in JUNCTIONS) + sum(len(crossroads.parts(band(*q).buffer(3, join_style='mitre'))) for q in MORE('parks')), 'aprons': [], 'signs': [], 'things': [], 'flex': [], 'bays': [], 'lines': made['paint'].lines, 'teeth': made['paint'].teeth, 'courts': crossroads.fields(JUNCTIONS, tracks_), 'paved': paved, 'edging': edging, 'drops': made['drops'] + low, 'covers': made['covers'], 'drains': made['drains'], 'centre': centre, 'edges': edges_, 'turns': [[a, b, int(own)] for a, b, own, _ in TURNS], 'lanes': [], 'arrows': [], 'wedges': [], 'humps': [h for h in NOTES['humps'] if not MORE.covers(h[0])] + [[s, half[0] if half else 1.8 if kind == 'tar' else .5, *([1] if kind == 'bands' else [])] for s, kind, *half in MORE('humps')], 'ways': ways,
           'asphalt': [[s0, tone, wear, bare] for s0, _, _, tone, wear, bare in sorted(MORE('road'))],
           **({'tracks': RAILS} if RAILS else {}), **({'decks': [[a, b, c] for a, b, c, *_ in MORE('decks')]} if MORE('decks') else {}), 'bollards': [], 'posts': [], 'twins': [], 'poles': [], 'wires': [], 'mown': NOTES['mown'] + [[a, b, side, min(width, 30 if FIELD_PINES else 12)] for s0, s1, side, kind, width, _ in MORE('verge') if kind == 'lawn' for a, b in ([(s0, s1)] if s1 > s0 else [(s0, round(L)), (0, s1)])]}, open(OUT + 'streets.json', 'w'), separators=(',', ':'), ensure_ascii=False)
# No tree stands in a track, a drive, a yard or on a path, nor within a metre of one. Those of the tree map go, those that somebody noted move aside.
# One that was seen in the strip of grass between the road and its pavement stays in it, as narrow as it is.
T = np.fromfile(OUT + 'trees.bin', TREE); at_t = np.c_[T['e'], T['n']] / PER; close = np.flatnonzero(cKDTree(R).query(at_t)[0] < 170); FREE = 1.25
ways_ = [LineString([beside(s % L, side * (edge_(s % L, side) - .3)), beside(s % L, side * (edge_(s % L, side) + max(1.5, long)))]).buffer(width / 2, cap_style='flat') for s, side, width, kind, long, _ in MORE('drives')]
hard = [q for g in (asphalt, walk, dirt) for q in crossroads.Pieces(g, 30).at] + [q for g in ways_ for q in crossroads.parts(g)]; hard_ = shapely.STRtree(hard); inside = np.unique(close[hard_.query(shapely.points(at_t[close]), predicate='dwithin', distance=FREE)[0]])
seen_t = [beside(s % L, side * (edge_(s % L, side) + off)) for s, side, off, *_ in MORE('trees')] + [j.xy(q[:2]) for j in JUNCTIONS for q in j.q.get('trees', [])] + [beside((s0 + k * step) % L, side * (edge_((s0 + k * step) % L, side) + off)) for s0, s1, side, off, step, *_ in MORE('rows') for k in range(int((s1 - s0) % L // step) + 1)]
strip_t = [beside(s % L, side * (edge_(s % L, side) + off)) for s, side, off, *_ in MORE('trees') if any(sd == side and (s - a) % L <= (b - a) % L and off < o_ + .3 for a, b, sd, o_, *_ in MORE('walks'))] if ABOUT.get('strips') else []
strip_t = cKDTree(np.array(strip_t + [[1e9, 1e9]])); seen_t = cKDTree(np.array(seen_t + [[1e9, 1e9]])); stay = np.ones(len(T), bool); moved = []
for i in inside:
    p = at_t[i]; stay[i] = False
    if seen_t.query(p)[0] > .8: continue
    round_ = unary_union([hard[k] for k in hard_.query(Point(p).buffer(6))]); ring = [p + r * np.array([math.cos(a), math.sin(a)]) for r in np.arange(.2, 4.2, .2) for a in np.arange(0, 2 * math.pi, math.pi / 12)]
    if strip_t.query(p)[0] < .8:
        road_ = unary_union([q for q in polys[0] if q.distance(Point(p)) < 6]); there = lambda q, far, room: road_.distance(Point(q)) >= far and round_.distance(Point(q)) >= room
        steps = sorted((p + np.array([x, y]) / PER for x in range(-5, 6) for y in range(-5, 6)), key=lambda q: math.dist(p, q))[:60]  # where trees.bin has a place
        tight = next((q for far, room in ((.8, .5), (.75, .35), (.72, .2)) for q in steps if there(q, far, room)), None)
        if tight is not None: stay[i] = True; T['e'][i], T['n'][i] = np.round(tight[0] * PER), np.round(tight[1] * PER); moved.append(round(float(np.hypot(*(tight - p))), 1)); continue
    to = next((q for room in ((FREE, .6) if ABOUT.get('strips') else (FREE,)) for q in ring if round_.distance(Point(q)) >= room), None)
    if to is None and ABOUT.get('strips'): print('LOST: no room for a noted tree', p.round(1).tolist(), 'at', round(float(rtree.query(p)[1]) * ds, 1))
    if to is not None: stay[i] = True; T['e'][i], T['n'][i] = np.round(to[0] * PER), np.round(to[1] * PER); moved.append(round(float(np.hypot(*(to - p))), 1))
log('trees on paving: gone', int((~stay).sum()), 'moved aside', len(moved), 'by at most', max(moved, default=0)); T = T[stay]; T[by_square(T['e'], T['n'])].tofile(OUT + 'trees.bin')
log('done')
