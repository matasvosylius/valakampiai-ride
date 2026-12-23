"""Side streets, junction corners, car parks, pavements and kerbs around the loop, from OpenStreetMap.

Outputs: public/data/streets.png   signed distance to the edge of asphalt (R), paved footways (G) and dirt or gravel (B)
         public/data/streets.json  how to read it, plus kerbs, painted lines, parking bays and small street furniture
A distance picture stays sharp close up, where a plain 1 m picture of the roads turns into smudges.
"""
import json, math, time
from concurrent.futures import ThreadPoolExecutor
import numpy as np
import shapely
from scipy.ndimage import gaussian_filter1d
import shapely.affinity
from PIL import Image, ImageDraw
from scipy.spatial import cKDTree
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box
from shapely.ops import unary_union
import bridge
from geo import to_xy

T0 = time.time()
def log(*a): print(f'[{time.time() - T0:5.1f}s]', *a)
STEP, RANGE, MARGIN = 0.5, 4.0, 230
route = json.load(open('public/data/route.json')); world = json.load(open('public/data/world.json'))
R = np.c_[route['x'], route['n']]; L = route['length']; ds = L / len(R); HALF = np.array(world['roadHalf']); SIDES = {1: np.array(world['roadLeft']), -1: np.array(world['roadRight'])}; rtree = cKDTree(R)
osm = json.load(open('data/raw/osm.json'))['elements']
geo = lambda e: [to_xy(q['lat'], q['lon']) for q in e['geometry']]
x0, n0 = np.floor(R.min(0) - MARGIN); x1, n1 = np.ceil(R.max(0) + MARGIN); area = box(x0 - 20, n0 - 20, x1 + 20, n1 + 20)
parts = lambda g: [q for q in getattr(g, 'geoms', [g]) if not q.is_empty and q.geom_type == 'Polygon']
D = np.roll(R, -1, 0) - np.roll(R, 1, 0); D /= np.hypot(*D.T)[:, None]; LEFT = np.c_[-D[:, 1], D[:, 0]]
at = lambda s: int(round(s / ds)) % len(R)
def beside(s, off):
    """Point `off` metres left of the centre line (right when negative)."""
    i = at(s); return R[i] + LEFT[i] * off
def edge_(s, side):
    """Metres from the centre line to the edge of the asphalt on that side."""
    return SIDES[1 if side > 0 else -1][at(s)]

# ---------- shapes
outer, inner_ = R + LEFT * SIDES[1][:, None], R - LEFT * SIDES[-1][:, None]
loop = Polygon(outer, [inner_])
if not loop.is_valid or loop.area > 1e6 or loop.area < 1e4:  # the lap runs clockwise, so left is the outer edge
    loop = Polygon(outer).buffer(0).symmetric_difference(Polygon(inner_).buffer(0))
LOOSE = ('ground', 'dirt', 'unpaved', 'gravel', 'sand', 'compacted', 'fine_gravel', 'grass', 'earth', 'pebblestone')
WIDTH = {'primary': 7.4, 'primary_link': 5.2, 'secondary': 8, 'tertiary': 7, 'unclassified': 6.2, 'residential': 5.4, 'service': 3.4, 'living_street': 5}
ways = [(LineString(geo(e)), e['tags']) for e in osm if e['type'] == 'way' and 'highway' in e['tags'] and len(e['geometry']) > 1]
ways = [(g, t) for g, t in ways if g.intersects(area) and t['highway'] != 'proposed']
# The bridge at 2.67 km is modelled by itself (tools/bridge.py, src/world/bridge.ts); the ground below it is not paved.
deck = LineString([bridge.A, bridge.B])
ways = [(g, t) for g, t in ways if not (t.get('bridge') == 'yes' and g.distance(deck) < 14)]
def width(t):
    if t.get('width', '').replace('.', '').isdigit(): return float(t['width'])
    w = WIDTH[t['highway']]; n = t.get('lanes', '')
    if n.isdigit() and int(n) > 2: w = max(w, 3.3 * int(n))
    if t.get('service') == 'parking_aisle': w = 5.8
    if t.get('name') == 'Rukeliškių g.': w = 6.0
    return w
RAMP = Point(573, -908)  # the street down to O. Milasiaus g.: two lanes now, the map still has one
streets, drives, tracks, walks, trails = [], [], [], [], []
centre_ = Polygon(R).exterior; along = centre_.buffer(2.5)
def off_loop(g):
    """The map's own lines for the loop would widen it; keep only what leads away from it."""
    inside = g.intersection(along).length
    return g if inside < 9 else g.difference(along)
for g, t in ways:
    if t['highway'] == 'primary_link' and g.distance(RAMP) < 1: t['width'] = '7.4'
    h, loose = t['highway'], t.get('surface') in LOOSE
    if h in WIDTH: (tracks if loose else drives if h == 'service' and t.get('service') != 'parking_aisle' else streets).append(off_loop(g).buffer(width(t) / 2, cap_style='round' if off_loop(g) is g else 'flat', quad_segs=6))
    elif h == 'track': tracks.append(g.buffer(1.4, quad_segs=4))
    elif h in ('footway', 'cycleway', 'pedestrian') and not loose: walks.append(g.buffer(1.25 if h == 'cycleway' else 0.95, quad_segs=4))
    elif h in ('path', 'footway', 'bridleway'): trails.append(g.buffer(0.7, quad_segs=4))
lots = [(Polygon(geo(e)).buffer(0), e['tags']) for e in osm if e['type'] == 'way' and e['tags'].get('amenity') == 'parking' and len(e['geometry']) > 3]
lots = [(p, t) for p, t in lots if p.intersects(area) and p.area > 60]
def fillet(g, sizes):
    """Round inward corners as real kerbs are. Sharp forks get a small radius, or the wedge between two lanes would fill up."""
    for r, most in sizes:
        added = g.buffer(r, quad_segs=10).buffer(-r, quad_segs=10).difference(g)
        islands = [Polygon(h) for q in parts(g) for h in q.interiors if Polygon(h).area > 7]
        tree = shapely.STRtree(islands)
        fills = lambda q: any(q.area > .6 * islands[k].area for k in tree.query(q.representative_point(), 'intersects'))
        added = [q for q in parts(added) if .01 < q.area < most and not fills(q)]
        g = unary_union([g] + [q.buffer(.02) for q in added]).buffer(0)
    return g
# Grass strips between the road and a car park, with the gaps cars drive through: [from, to, side (+1 left), width]
STRIPS = [(4976, 5043, 1, 1.7), (3809, 3848, -1, 2.4)]
def strip(s0, s1, side, w, inner=0.0):
    ss = np.arange(s0, s1 + .1, 1.); e = np.array([edge_(s, side) for s in ss])
    a = [beside(s, side * (h + inner)) for s, h in zip(ss, e)]; b = [beside(s, side * (h + inner + w)) for s, h in zip(ss, e)]
    return Polygon(a + b[::-1]).buffer(0)
# Where cars turn in from the road; the map draws the car park and the road apart.
ENTRIES = [(4965, 4975, 1, 4.5), (5044, 5052, 1, 4.5), (3860, 3882.5, 1, 5.9)]  # the last one: the bay in front of the restaurant
green = unary_union([strip(*q).buffer(-.8).buffer(.8) for q in STRIPS])
main = fillet(unary_union([loop.buffer(0)] + streets), [(6.5, 32), (2.5, 7), (.8, 3)])
asphalt = fillet(unary_union([main] + drives + [p.buffer(.05) for p, _ in lots] + [strip(*q, inner=-1) for q in ENTRIES]), [(2.6, 6), (1, 2)]).difference(green)
def wide_corner(g, a, b, c, r):
    """Round one corner with radius r: a and c lie on the two kerbs, b beyond their crossing."""
    near = g.intersection(Point(b).buffer(60)); return near.buffer(r, quad_segs=24).buffer(-r, quad_segs=24).intersection(Polygon([a, b, c]))
_far = lambda p, q, d: (np.array(q) + (np.array(q) - np.array(p)) / math.dist(p, q) * d)
_a, _c = beside(2712, -7.2), beside(2640, -3.4); _b = beside(2683, 3)
PLACES = json.load(open('tools/places.json'))  # spots looked at closely, see the names in there
asphalt = unary_union([asphalt] + [Polygon(p).buffer(0) for q in PLACES for p in q.get('asphalt', [])] + [wide_corner(asphalt, _a, _b, _c, 14).buffer(.02)]).buffer(0)
homes = unary_union([Polygon(b['p']).buffer(0) for b in world['buildings']])
asphalt = asphalt.difference(homes.buffer(.3)).intersection(area)
gone = unary_union([Polygon([beside(c[1], -c[2]) if c[0] == 'loop' else c for c in p]).buffer(0) for q in PLACES for p in q.get('gone', [])])  # paths on the map that are not there any more
walk = unary_union(walks).difference(gone).difference(asphalt).difference(homes).intersection(area)
gravel = [Polygon(p).buffer(.6).buffer(-.6) for q in PLACES for p in q.get('gravel', [])]
dirt = unary_union(tracks + trails + gravel).difference(asphalt).intersection(area)
log('asphalt m2', round(asphalt.area), 'of which loop', round(loop.area), 'footways', round(walk.area), 'dirt', round(dirt.area))

# ---------- signed distance pictures
# ---------- kerbs and raised pavements on the loop itself, which the map lacks
# Side +1 is left of travel. Which stretches have a kerb or a raised pavement is not in the map; these follow what the place looks like.
KERBED = [(389.5, 417, 1), (2046, 2084, -1), (2088, 2099, 1), (2504, 2904, -1), (2604, 2660, 1), (2674, 2798, 1), (2812, 2904, 1), (353, 427, -1), (3792, 3806, 1), (3884, 3920, 1), (4964, 5088, 1)]
# Side +1 left; the width behind the kerb stones at the start and, where it changes, at the end.
PAVEMENTS = [(389.5, 417, 1, 2.6), (2505, 2600, -1, 1.9), (2600, 2650, -1, 2.5), (2703, 2732, 1, 3.1), (2732, 2742, 1, 3.1, 1.9), (2742, 2796, 1, 1.9), (2814, 2902, 1, 1.6), (2702, 2796, -1, 2.0), (2796, 2902, -1, 1.8), (354, 424, -1, 1.7)]
def beam(s0, s1, side, inner, outer, outer1=None):
    ss = np.arange(s0, s1 + .1, 2.); return Polygon([beside(s, side * (edge_(s, side) + inner)) for s in ss] + [beside(s, side * (edge_(s, side) + (outer if outer1 is None else np.interp(s, [s0, s1], [outer, outer1])))) for s in ss[::-1]]).buffer(0)
_q = np.array([bridge.D[1], -bridge.D[0]]); _on = lambda u, v: bridge.A + bridge.D * u + _q * (v + bridge.SHIFT)
# Ground just under the ends of the bridge deck counts as paved, so nothing grows through it.
DECK_ENDS = [Polygon([_on(a, -11), _on(b, -11), _on(b, 11), _on(a, 11)]) for a, b in ((-5, 9), (bridge.LEN - 9, bridge.LEN + 5))]
# Raised pavement round the corners of the junction at 2.68 km, cut into small pieces that can follow the ground.
CORNERS = [([(566.5, -897), (575, -905), (571, -913), (557, -938), (550, -938), (545, -900), beside(2703, 13), beside(2703, 6)], 3.1), ([beside(2703, -4), beside(2683, 0), beside(2650.5, 0), beside(2650.5, -9), beside(2668, -17), beside(2690, -20), beside(2703, -12)], 2.5)]
beams = unary_union([beam(a, b, c, 0, *w) for a, b, c, *w in PAVEMENTS]).buffer(.02)
aprons = [asphalt.buffer(w).difference(asphalt.buffer(.14)).intersection(Polygon(clip)).difference(beams).buffer(-.03).buffer(.03) for clip, w in CORNERS]
def along_kerb(clip, w):
    """A strip of slabs that follows the kerb: [east, north, east and north of the way out] every half metre."""
    line = asphalt.boundary.intersection(Polygon(clip)); line = shapely.line_merge(line) if line.geom_type != 'LineString' else line; got = []
    for g in getattr(line, 'geoms', [line]):
        if g.length < 4: continue
        n = int(g.length / .5); p = np.array([g.interpolate(k / n, normalized=True).coords[0] for k in range(n + 1)]); t = np.gradient(gaussian_filter1d(p, 1.5, axis=0, mode='nearest'), axis=0); t /= np.hypot(*t.T)[:, None]; o = np.c_[t[:, 1], -t[:, 0]]
        if asphalt.contains(Point(p[n // 2] + o[n // 2] * .4)): o = -o
        got.append({'w': w, 'p': np.round(np.c_[p, o], 3).tolist()})
    return got
EXTRA = [(asphalt.buffer(a['w']).difference(asphalt.buffer(.14)).intersection(Polygon(a['clip'])).difference(beams).buffer(-.03).buffer(.03), a.get('turn', 35)) for q in PLACES for a in q.get('aprons', [])]
paved = [Polygon(p).buffer(0) for q in PLACES for p in q.get('paved', [])]  # drives and paths of small stones
bands = [b for q in PLACES for clip in q.get('kerb', []) for b in along_kerb(clip, q['band'])]
band_shapes = [Polygon([(e + oe * .1, n + on * .1) for e, n, oe, on in b['p']] + [(e + oe * b['w'], n + on * b['w']) for e, n, oe, on in b['p'][::-1]]).buffer(0) for b in bands]
walk = unary_union([walk] + aprons + [g for g, _ in EXTRA] + paved + band_shapes + [beam(a, b, c, .1, *w) for a, b, c, *w in PAVEMENTS] + DECK_ENDS).difference(asphalt)

W, H = int((x1 - x0) / STEP), int((n1 - n0) / STEP)
def distance(shape):
    shape = unary_union(parts(shape))
    # Only places within reach of an edge need the exact distance.
    im = Image.new('1', (W, H)); d = ImageDraw.Draw(im); px = lambda c: [((x - x0) / STEP, (n1 - n) / STEP) for x, n in c]
    for q in parts(shape.buffer(RANGE + 1, quad_segs=3)):
        d.polygon(px(q.exterior.coords), fill=1)
        for h in q.interiors: d.polygon(px(h.coords), fill=0)
    j, i = np.nonzero(np.asarray(im)); P = np.c_[x0 + (i + .5) * STEP, n1 - (j + .5) * STEP]
    line = shapely.get_coordinates(shapely.segmentize(shape.boundary, .06))
    dist = np.minimum(cKDTree(line).query(P, distance_upper_bound=RANGE, workers=2)[0], RANGE)
    shapely.prepare(shape); inside = shapely.contains_xy(shape, P[:, 0], P[:, 1])
    out = np.full((H, W), -RANGE); out[j, i] = np.where(inside, dist, -dist); return out
with ThreadPoolExecutor(3) as pool: sdf = list(pool.map(distance, (asphalt, walk, dirt)))
Image.fromarray(np.dstack([np.clip(np.round((s / RANGE * .5 + .5) * 255), 0, 255) for s in sdf]).astype('u1')).save('public/data/streets.png', compress_level=6)
log('picture', W, 'x', H)
out = {'x0': float(x0), 'n1': float(n1), 'step': STEP, 'w': W, 'h': H, 'range': RANGE}

# ---------- kerbs: along car parks and the main road, beside pavements, and on the stretches of the loop that have one
near_lots = [p for p, _ in lots if rtree.query(p.centroid.coords[0])[0] < 130]
edge = asphalt.boundary.simplify(.04)
zone = unary_union([p.buffer(.6) for p in near_lots] + [green.buffer(.4), Point(beside(2650, 0)).buffer(130)] + [w.buffer(.7) for w in walks if w.distance(loop) < 60] + [Polygon(clip) for q in PLACES for clip in q.get('kerb', []) + [a['clip'] for a in q.get('aprons', [])]] + [LineString(p).buffer(.9, cap_style='flat') for q in PLACES for p in q.get('stones', [])] + [beam(a, b, c, -.6, .6) for a, b, c in KERBED])
bare = unary_union([beam(0, L - 1, k, -.5, .35) for k in (1, -1)]).difference(unary_union([beam(a, b, c, -.7, .7) for a, b, c in KERBED] + [green.buffer(.4)]))
kerb = edge.intersection(zone).difference(bare).difference(unary_union([t.buffer(.4) for t in tracks]))
kerb = shapely.line_merge(kerb) if kerb.geom_type != 'LineString' else kerb
out['kerbs'] = [np.round(np.array(q.coords), 2).tolist() for q in getattr(kerb, 'geoms', [kerb]) if q.length > 1.2]
out['pavements'] = PAVEMENTS
out['bands'] = bands; out['lawns'] = [p for q in PLACES for p in q.get('lawns', [])]
def pieces(shape, turn, size=1.2):
    """[[east, north, east and north of the nearest asphalt], ...] for each piece, and the outer rim."""
    edge_line = asphalt.boundary; c = shape.centroid; flat = shapely.affinity.rotate(shape.simplify(.03), turn, origin=c); a0, b0, a1, b1 = flat.bounds; got = []
    def tag(pts):
        foot = [edge_line.interpolate(edge_line.project(Point(q))) for q in pts]; return [[round(v, 2) for v in (*q, f.x, f.y)] for q, f in zip(pts, foot)]
    for a in np.arange(a0, a1, size):
        for b in np.arange(b0, b1, size):
            got += [q for q in parts(flat.intersection(box(a, b, a + size, b + size))) if q.area > .004]
    back = [shapely.affinity.rotate(q, -turn, origin=c) for q in got]
    rim = shape.boundary.difference(asphalt.buffer(.3)); rim = shapely.line_merge(rim) if rim.geom_type != 'LineString' else rim; rim = getattr(rim, 'geoms', [rim])
    return {'turn': turn, 'm': [tag(list(shapely.geometry.polygon.orient(q).exterior.coords)[:-1]) for q in back], 'rim': [tag(list(shapely.segmentize(q, 1.2).coords)) for q in rim if q.length > .3]}
out['aprons'] = [pieces(q, turn) for a, turn in [(a, 35) for a in aprons] + EXTRA for q in parts(a) if q.area > 1]
log('kerbs', len(out['kerbs']), 'm', round(sum(LineString(q).length for q in out['kerbs'])))

# ---------- parking bays along the outside of each car park, keeping the lanes the map draws through it free
rng = np.random.default_rng(11); bays, lines, taken = [], [], []
lanes = unary_union([g.buffer(2.5) for g, t in ways if t['highway'] in ('service', 'track', 'unclassified', 'residential')] + [loop.buffer(1.7), green.buffer(.05)] + [strip(*q, inner=-1).buffer(1.2) for q in ENTRIES])
shapely.prepare(lanes); drivable = asphalt.buffer(.3); shapely.prepare(drivable)
# Rows along the grass strip by the road, nose to the kerb, which the map's outline of the car park is too rough to give: [from, to, side, share taken, metres from the road]
for s0, s1, side, busy, off in [(4977, 5042, 1, .24, 1.75), (3861, 3881.5, 1, .3, .75)]:
    for k, s in enumerate(np.arange(s0, s1 - 2.4, 2.5)):
        e, f = beside(s, side * (edge_(s, side) + off)), beside(s + 2.5, side * (edge_(s, side) + off)); u = (f - e) / 2.5; v = np.array([-u[1], u[0]]) * side
        taken.append(Polygon([e + v * .05, f + v * .05, f + v * 4.9, e + v * 4.9])); mid = (e + f) / 2 + v * 2.55; flip = -1 if rng.random() < .8 else 1
        bays.append([*np.round(mid, 2).tolist(), *np.round(v * flip, 3).tolist(), int(rng.random() < busy)])
        if not k: lines.append([*e + v * .1, *e + v * 4.9, .11])
        lines.append([*(f + v * .1), *(f + v * 4.9), .11])
for p, t in sorted(((p, t) for p, t in lots if rtree.query(p.centroid.coords[0])[0] < 130), key=lambda q: -q[0].area):
    s_lot = rtree.query(p.centroid.coords[0])[1] * ds; busy = .30 if 4900 < s_lot < 5080 else .6 if 5085 < s_lot < 5130 else .20 if 3900 < s_lot < 4100 else .22 if 3780 < s_lot < 3900 else .25
    free = p.difference(green).difference(loop.buffer(1.0)); ring = [q for q in parts(free.buffer(-.5).buffer(.5).simplify(1.2))]
    for q in ring:
        roomy = q.buffer(.45); shapely.prepare(roomy)
        c = np.array(shapely.geometry.polygon.orient(q).exterior.coords); order = np.argsort([-np.hypot(*(c[k + 1] - c[k])) for k in range(len(c) - 1)])
        for k in order:
            a, b = c[k], c[k + 1]; ln = np.hypot(*(b - a)); u = (b - a) / max(ln, 1e-6); v = np.array([-u[1], u[0]])  # v points into the lot
            if ln < 7: continue
            m = int((ln - .8) // 2.5); off = (ln - m * 2.5) / 2; prev = False
            for j in range(m):
                e = a + u * (off + j * 2.5); quad = lambda y0, y1, x0_=.0, x1_=2.5: Polygon([e + u * x0_ + v * y0, e + u * x1_ + v * y0, e + u * x1_ + v * y1, e + u * x0_ + v * y1])
                bay = quad(.15, 5.0); ok = roomy.contains(bay) and not lanes.intersects(bay.buffer(-.15)) and not any(bay.buffer(-.1).intersects(o) for o in taken) and drivable.contains(quad(5, 9.2, .3, 2.2))
                if ok:
                    taken.append(bay); mid = e + u * 1.25 + v * 2.6; flip = -1 if rng.random() < .75 else 1
                    bays.append([*np.round(mid, 2).tolist(), *np.round(v * flip, 3).tolist(), int(rng.random() < busy)])
                    if not prev: lines.append([*e + v * .2, *e + v * 5.0, .11])
                    lines.append([*(e + u * 2.5 + v * .2), *(e + u * 2.5 + v * 5.0), .11])
                prev = ok
log('bays', len(bays), 'cars', sum(b[4] for b in bays))

# A car on some of the private drives by the road, near the house end.
homes_ = [Polygon(b['p']) for b in world['buildings'] if b['d'] < 90]; htree = shapely.STRtree(homes_); private = 0
for g, t in ways:
    if t['highway'] != 'service' or t.get('service') in ('parking_aisle', 'drive-through') or not 9 < g.length < 90 or g.distance(loop) > 30: continue
    a, b = g.coords[0], g.coords[-1]; end = max((a, b), key=lambda q: Point(q).distance(loop)); back = g.length if end == b else 0; into = np.sign(g.length / 2 - back)
    spot = np.array(g.interpolate(back + into * 3.2).coords[0]); tail = np.array(g.interpolate(back + into * 6.5).coords[0]); u = (spot - tail) / np.hypot(*(spot - tail))
    body = LineString([spot - u * 2.3, spot + u * 2.3]).buffer(1.05, cap_style='flat')
    if rng.random() > .45 or rtree.query(spot)[0] < 9 or rtree.query(spot)[0] > 75: continue
    if any(homes_[k].intersects(body) for k in htree.query(body)) or any(o.intersects(body) for o in taken) or main.buffer(.3).intersects(body): continue
    taken.append(body); private += 1; bays.append([*np.round(spot, 2).tolist(), *np.round(u, 3).tolist(), 1])
log('cars on drives', private)

# ---------- give-way lines where named streets meet the loop: rows of small triangles pointing at whoever has to wait
teeth = []
for g, t in ways:
    if t['highway'] not in ('residential', 'unclassified', 'primary_link') or t.get('oneway') == 'yes' or t.get('name') in ('Svajonių g.', 'Vaidilutės g.', 'Lizdeikos g.', 'Valakupių g.'): continue
    for end in (0, 1):
        e = np.array(g.coords[0 if end == 0 else -1]); d, i = rtree.query(e)
        if d > 2 or g.length < 18: continue
        ahead = np.array(g.interpolate(9 if end == 0 else g.length - 9).coords[0]); hw = edge_(i * ds, 1 if (ahead - R[i]) @ LEFT[i] > 0 else -1)
        q = np.array(g.interpolate(hw + 1.7 if end == 0 else g.length - hw - 1.7).coords[0]); f = np.array(g.interpolate(hw + 6 if end == 0 else g.length - hw - 6).coords[0])
        o = (f - q) / np.hypot(*(f - q)); r = np.array([o[1], -o[0]]) ; w = width(t) / 2  # o points away from the loop
        if t.get('name') in ('Lakštingalų g.', 'Meškeriotojų g.'): continue  # a Stop sign or a yield sign, and no line
        for x in np.arange(.35, w - .2, .75):  # the half that drives toward the loop is on its own right
            c = q + r * -x; teeth.append([*np.round(c, 2).tolist(), *np.round(o, 3).tolist()])
        for y in np.arange(2, min(38, g.length - 14), 4):
            if width(t) >= 5.8 and t['highway'] != 'primary_link':
                a0 = np.array(g.interpolate(hw + y if end == 0 else g.length - hw - y).coords[0]); a1 = np.array(g.interpolate(hw + y + 3 if end == 0 else g.length - hw - y - 3).coords[0]); lines.append([*a0, *a1, .11])
inset = asphalt.intersection(Point(589, -908).buffer(60)).buffer(-.3)  # both zebras lie here
def zebra(c, along_, w):
    c, a = np.array(c, float), np.array(along_, float) / math.hypot(*along_); q = np.array([-a[1], a[0]])
    for o in np.arange(-w / 2 + .5, w / 2 - .2, 1.0):
        g = LineString([c + q * o - a * 2, c + q * o + a * 2]).intersection(inset)
        if g.geom_type == 'LineString' and g.length > 1: lines.append([*g.coords[0], *g.coords[-1], .5])
zebra((589, -908), bridge.D, 12.6); zebra((601.5, -901), (.15, 1), 5.2); zebra((573.4, -911.9), (-.44, -.9), 8.6)
def dashes(pts, mark, gap, w, *colour):
    g = LineString(pts)
    for d in np.arange(0, g.length - .3, mark + gap):
        a, b = g.interpolate(d), g.interpolate(min(g.length, d + mark)); lines.append([a.x, a.y, b.x, b.y, w, *colour])
dashes([(569.2, -915.6), (553.6, -945.3)], 1.5, 1.5, .11)
# Through the mouth of the junction: the edge of the lane turning right, and the middle of the road.
dashes([beside(2702, -3.9), (567.6, -887.6), (573.6, -889.3), (580.2, -889.9), (585.8, -888.6)], 1, 1, .14)
dashes([beside(s, -.2 - .5 * math.sin((s - 2673) / 17 * math.pi)) for s in np.arange(2674, 2690.1, 2)], 1.5, 1.5, .12)
for x in np.arange(.5, 4.4, .75): teeth.append([*np.round(beside(2671.5, -x), 2).tolist(), *np.round(-D[at(2671.5)], 3).tolist()])  # Valakupiu g. gives way to Lizdeikos g.
for q in PLACES:
    teeth += q.get('teeth', [])
    for l_ in q.get('lines', []):
        p_ = [beside(s, -l_['loop'][2]) for s in np.arange(l_['loop'][0], l_['loop'][1] + .1, 2)] if 'loop' in l_ else l_['p']; hue = [l_['c']] if 'c' in l_ else []
        dashes(p_, *l_['dash'], l_['w'], *hue) if 'dash' in l_ else lines.extend([*a, *b, l_['w'], *hue] for a, b in zip(p_, p_[1:]))
spot = lambda q: ([*np.round(beside(q[1], -q[2]), 2).tolist(), *q[3:]] if q[0] == 'loop' else q)
out['signs'] = [spot(v) for q in PLACES for v in q.get('signs', [])]; out['things'] = [spot(v) for q in PLACES for v in q.get('things', [])]
# Tyre marks in the wide mouth of Lakstingalu g.
for r_, a0, a1, c_ in ((4.1, 20, 330, (786.5, -385)), (4.7, 60, 250, (786.8, -385.2)), (11, 95, 160, (787, -394)), (12.4, 95, 155, (787.4, -394.3))):
    arc = [(c_[0] + r_ * math.cos(math.radians(a)), c_[1] + r_ * math.sin(math.radians(a))) for a in range(a0, a1 + 1, 6)]; lines += [[*a, *b, .16, 2] for a, b in zip(arc, arc[1:])]
# Faded yellow zigzag of the bus stop.
zig = [beside(s, edge_(s, 1) - (.4 if k % 2 else 1.9)) for k, s in enumerate(np.arange(2714, 2741, 3.0))]
lines += [[*a, *b, .11, 1] for a, b in zip(zig, zig[1:])]
# ---------- striped no-parking areas at the car-park bend: [from, to, side, inner edge, outer edge at both ends, slant]
HATCH = [(3997, 4031, 1, 4.35, 12.5, 5.0, 2.1), (3999, 4017, -1, 4.55, 12.5, 7.5, -2.1)]
for s0, s1, side, inner, o0, o1, slant in HATCH:
    ss = np.arange(s0, s1 + .1, 1.0); rim = [beside(s, side * (o0 + (o1 - o0) * (s - s0) / (s1 - s0))) for s in ss]
    zone = Polygon([beside(s, side * inner) for s in ss] + rim[::-1]).buffer(0)
    bays = [q for q in bays if zone.distance(Point(q[0], q[1])) > 2.6]
    lines = [q for q in lines if zone.distance(LineString([q[:2], q[2:4]])) > .3]
    stripes = [LineString([beside(s, side * inner), beside(np.clip(s + slant * 9, s0 - 20, s1 + 20), side * (inner + 9))]) for s in np.arange(s0 - 20, s1 + 20, 2.9)]
    for g in stripes + [LineString([beside(s, side * inner) for s in ss]), LineString(rim)]:
        for q in getattr(g.intersection(zone.buffer(.05)).intersection(asphalt), 'geoms', [g.intersection(zone.buffer(.05)).intersection(asphalt)]):
            c = list(getattr(q, 'coords', [])) if not q.is_empty else []
            lines += [[*a, *b, .22 if len(c) == 2 else .15] for a, b in zip(c, c[1:]) if math.dist(a, b) > .3]
out['flex'] = [np.round(beside(s, edge_(s, 1) + min(1.55, .35 + max(0, s - 3980) * .06)), 2).tolist() for s in np.arange(3974, 4032, 3.0)] + [np.round(beside(s, -(edge_(s, -1) + 1.75)), 2).tolist() for s in np.arange(4000, 4018, 3.2)]
out['bridge'] = {'a': bridge.A.tolist(), 'dir': [round(float(v), 5) for v in bridge.D], 'len': round(bridge.LEN, 2), 'top': bridge.TOP, 'shift': bridge.SHIFT}
# The number of parked cars was agreed on: fewer than in reality, so that they don't take over the picture.
CARS = 47
full = [k for k, b in enumerate(bays) if b[4]]; rng.shuffle(full)
for k in full[CARS:]: bays[k][4] = 0
log('bays', len(bays), 'cars in the end', sum(b[4] for b in bays))
out['bays'] = bays; out['lines'] = [[round(float(v), 2) for v in q] for q in lines]; out['teeth'] = teeth

# ---------- lines on the loop itself
joins = sorted({round(rtree.query(g.coords[k])[1] * ds) for g, t in ways for k in (0, -1) if t['highway'] in ('residential', 'unclassified', 'primary_link') and t.get('name') not in ('Svajonių g.', 'Vaidilutės g.', 'Lizdeikos g.', 'Valakupių g.') and rtree.query(g.coords[k])[0] < 2})
mode = np.zeros(int(L) + 1, int)
for s in joins + [1252, 2680, 3182]: mode[max(0, s - 45):s + 45] = 1
for s in world['crossings']: mode[s - 26:s + 26] = 2
mode[2648:2806] = 3; mode[3800:3862] = 1; mode[3866:3902] = 2; mode[2560:2622] = 1; mode[2622:2660] = 2; mode[3935:4030] = 1; mode[755:785] = 2; mode[2505:2529] = 2; mode[1262:2066] = 3; mode[3227:3290] = 1; mode[3992:4034] = 2; mode[3752:3785] = 2
for s in (430, 742, 1136, 1252, 2534, 2906, 3182, 4611): mode[s - 5:s + 5] = 3
mode[272:287] = 1; mode[287:303] = 2; mode[303:376] = 3  # short dashes lead through the wide mouth of Meškeriotojų g., see tools/places.json
out['centre'] = [[int(i), int(mode[i])] for i in range(len(mode)) if i == 0 or mode[i] != mode[i - 1]]
out['lanes'] = [{'s0': 2691, 's1': 2748, 'x': .08, 'w': .11}, {'s0': 2691, 's1': 2748, 'x': .32, 'w': .11}, {'s0': 2748, 's1': 2806, 'x': .2, 'w': .12},
                {'s0': 2691, 's1': 2698, 'x': -3.8, 'w': .12}, {'s0': 2698.7, 's1': 2747, 'x': -3.8, 'w': .15, 'dash': [3, 1]}, {'s0': 2703, 's1': 2797, 'x': 3.9, 'w': .15},
                {'s0': 3808, 's1': 3836, 'x': 2.85, 'w': .14}, {'s0': 3838, 's1': 3862, 'x': 2.85, 'w': .12, 'dash': [1, 1]},
                # Valakupiu g.: one lane in the middle, a dashed cycle strip on either side.
                *({'s0': a, 's1': b, 'x': x, 'w': .12, 'dash': d} for a, b, d in ((1275, 1314, [3, 1]), (1318, 2040, [1.5, 3]), (2043, 2066, [3, 1])) for x in (-1.35, 1.35))]
out['arrows'] = [[s, x, -1, k] for s in (2697.5, 2719) for x, k in ((-1.8, 'left'), (-5.5, 'right'))]
out['wedges'] = [[2731.5, -5.5, 1], [2741.5, 5.4, -1], [2778.5, 5.4, -1]]  # long hollow triangles where a lane gives way: [distance, metres right, way the tip points]
out['humps'] = [[270, 4.0], [419, 4.0], [3730, 4.0], [4920, 4.0], [5265.5, 1.5]]

# ---------- posts and poles
out['bollards'] = [np.round(beside(s, -(edge_(s, -1) + .45)), 2).tolist() for s in np.arange(3850, 3862, 2.8)]
out['posts'] = [np.round(beside(s, k * (edge_(s, k) + .9)), 2).tolist() for s in (254, 268, 505, 1009, 4767, 5264) for k in (1, -1)] + [np.round(beside(s, -(edge_(s, -1) + 1.1)), 2).tolist() for s in (3254, 3505, 4266)] + [np.round(beside(s, k * (edge_(s, k) + o)), 2).tolist() for s, k, o in ((310.5, -1, .8), (4958, 1, .9), (4984, -1, 1.0), (4992, -1, 1.0))] + [[-230.2, 798.8], [-184.4, 801.4], [-180.9, 798.3]]
out['twins'] = [np.round(beside(s, edge_(s, 1) + 1.0), 2).tolist() for s in (4981, 5011, 5039)]
pole = lambda s, k, o, strut: {'p': np.round(beside(s, k * (edge_(s, k) + o)), 2).tolist(), **({'strut': np.round(beside(s + strut, k * (edge_(s, k) + o + .3)), 2).tolist()} if strut else {})}
out['poles'] = [pole(4040, 1, 3.4, 0), pole(4078, 1, 3.2, -2.6), pole(4086, -1, 3.0, 2.6), pole(4122, -1, 3.2, 0), pole(4160, -1, 3.2, 0), pole(4198, -1, 3.2, 0)]
out['wires'] = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5]]
# Grass that is cut, from the notes taken at the roadside: [from, to, side, metres from the asphalt]. Each note speaks for the road up to the next one.
notes = [q for q in json.load(open('tools/roadsides.json')) if not q.get('none')]; at_ = sorted({q['s'] for q in notes}); cut = []
for q in notes:
    w_ = max([z['to'] for z in q['zones'] if z['what'] == 'lawn'] + [0])
    if not w_: continue
    i = at_.index(q['s']); back = (q['s'] - at_[i - 1]) % L / 2; ahead = (at_[(i + 1) % len(at_)] - q['s']) % L / 2
    cut.append([round(q['s'] - min(75, back)), round(q['s'] + min(75, ahead)), 1 if q['side'] == 'L' else -1, min(w_, 30)])
out['mown'] = cut
log('cut verges', len(cut))
json.dump(out, open('public/data/streets.json', 'w'), separators=(',', ':'))
log('done')
