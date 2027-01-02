"""Bake what lies along a loop into small files the game loads.

The loop is long, so the ground is kept only near the road, as squares side by side in one picture ("tiles"); a coarse map shows the rest.
Inputs : data/raw/<loop> (fetch.py), public/data/<loop>/route.json, tools/<loop>/seen.json and the other notes taken by eye
Outputs: public/data/<loop>/world.json, height.bin (of a large map also near.bin), trees.bin, views.bin and the pictures ground, sun, land, wood and wide
"""
import ctypes, json, math, os, re, subprocess, tempfile, time
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
import crossroads
from common import *
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, gaussian_filter1d, maximum_filter, uniform_filter, zoom
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

T0 = time.time()
def log(*a): print(f'[{time.time() - T0:5.1f}s]', *a, flush=True)
HALF, STEP = ABOUT['half'], 6              # the whole map, metres, and its height grid
SIZE, CELL, RIM, NEAR = 256, 2, 1, 190     # squares of ground: metres along a side, metres a point, points repeated from the neighbours, kept within so many metres of the road
STRETCH, SQUARE = 64, 64                   # views.bin: metres of road, metres of a square
route = json.load(open(OUT + 'route.json')); R = np.c_[route['x'], route['n']]; Z = np.array(route['z']); L = route['length']; ds = L / len(R); rtree = cKDTree(R)
line = LineString(np.vstack([R, R[:1]])); NOTES = facts('seen.json', {}); MORE = Noted(L)
CLEARED = MORE('open') + [q[:5] for q in MORE('parks')]  # a park is a lawn with single trees, so its ground is as open as a clearing's
D = np.roll(R, -1, 0) - np.roll(R, 1, 0); D /= np.hypot(*D.T)[:, None]; LEFT = np.c_[-D[:, 1], D[:, 0]]
ELEVATION = 19.072265625  # as on the other loop, so both share one sky
el, lat, dec = math.radians(ELEVATION), math.radians(LAT0), math.radians(23.3)  # end of June
az = 2 * math.pi - math.acos((math.sin(dec) - math.sin(lat) * math.sin(el)) / (math.cos(lat) * math.cos(el))); sdir = np.array([math.sin(az), math.cos(az)])
parts = lambda g: [q for q in getattr(g, 'geoms', [g]) if not q.is_empty and q.geom_type == 'Polygon']
def edges(which):
    e = np.array(NOTES['half'], float); v = np.interp(np.arange(len(R)) * ds, e[:, 0], e[:, which]); return gaussian_filter1d(v, 6, mode='wrap')
left, right = edges(1), edges(2)
def beside(s, side, off): i = int(round(s / ds)) % len(R); return R[i] + LEFT[i] * side * ((left if side > 0 else right)[i] + off)
def patch(s0, s1, side, o0, o1):
    """The land beside the road from s0 to s1, between two distances from the asphalt."""
    ss = MORE.span(s0, s1, 16); a, b = [beside(s, side, o0) for s in ss], [beside(s, side, o1) for s in ss]; return unary_union([shapely.convex_hull(shapely.multipoints([a[k], a[k + 1], b[k], b[k + 1]])) for k in range(len(ss) - 1)])
paths = [Polygon([beside(s, side, i) for s in ss] + [beside(s, side, o) for s in ss[::-1]]).buffer(.02) for s0, s1, side, i, o in NOTES['paths'] for ss in [np.arange(a, min(a + 200, s1) + .1, 2.) for a in np.arange(s0, s1, 200)]]
def paint(shapes, x0, n1, step, w, h, ss=1):
    """[(shape, value)] as a picture of w x h points."""
    im = Image.new('L', (w * ss, h * ss)); d = ImageDraw.Draw(im); k = ss / step
    for g, v in shapes:
        for q in parts(g):
            d.polygon([((x - x0) * k, (n1 - y) * k) for x, y in q.exterior.coords], fill=v)
            for r in q.interiors: d.polygon([((x - x0) * k, (n1 - y) * k) for x, y in r.coords], fill=0)
    return np.asarray(im if ss == 1 else im.resize((w, h), Image.BOX))

# ---------- the open map
land = load('land'); use = load('land_use'); cover = load('land_cover'); water = load('water'); roads = [s for s in load('segment') if s['subtype'] == 'road']; built = load('building'); things = load('infrastructure')
LOOSE = ('unpaved', 'gravel', 'dirt', 'ground', 'sand', 'grass', 'compacted')
surface = lambda s: ((s['road_surface'] or [{}])[0] or {}).get('value')
WIDTH = {'motorway': 12, 'primary': 9, 'secondary': 7, 'tertiary': 6.5, 'unclassified': 5.5, 'residential': 5.2, 'service': 3.4, 'living_street': 5, 'cycleway': 2.4, 'footway': 1.7, 'unknown': 3}
paved_ = [(s['g'].buffer(WIDTH[s['class']] / 2, cap_style='flat'), 255) for s in roads if s['class'] in WIDTH and surface(s) not in LOOSE and not (s['class'] in ('unclassified', 'service', 'unknown') and surface(s) is None and s['g'].length > 160)] + [(g, 255) for g in paths] + [(LineString(q['way']).buffer(q['half']), 255) for q in roads_beside(route)]
dirt_ = [(s['g'].buffer(1.5 if s['class'] == 'track' else .8 if s['class'] == 'path' else 2.4, cap_style='flat'), 255) for s in roads if s['class'] in ('track', 'path') or surface(s) in LOOSE or (s['class'] in ('unclassified', 'service', 'unknown') and surface(s) is None and s['g'].length > 160)] + [(LineString(p).buffer(3, cap_style='flat'), 255) for p in tracks_across(route)]
lakes = [w for w in water if w['g'].geom_type in ('Polygon', 'MultiPolygon') and w['g'].area > 120]; lake = unary_union([w['g'].buffer(0) for w in lakes])

# ---------- height: bare land, evened out, pulled onto the road
n_ = 2 * HALF // STEP + 1; ax = np.arange(n_) * STEP - HALF; X, N = np.meshgrid(ax, -ax); dist, idx = rtree.query(np.c_[X.ravel(), N.ravel()], workers=4); dist, idx = dist.reshape(X.shape).astype('f4'), idx.reshape(X.shape)
sharp = sharpness(idx * ds, L); sharp = float(sharp.flat[0]) if sharp.min() == sharp.max() else gaussian_filter(sharp, 60 / STEP); H = np.zeros(X.shape)  # where hills are sharp ones and where they are evened out, see common.py
if np.max(sharp) > 0: H += sharp * (Land()(X, N) + seen_hills(X, N, R, ds))
if np.min(sharp) < 1: H += (1 - sharp) * (gaussian_filter(Ground()(X, N), 55 / STEP) + seen_hills(X, N, R, ds))
k = np.arange(0, len(R), 10); away = Z[k] - map_coordinates(H, [(HALF - R[k, 1]) / STEP, (R[k, 0] + HALF) / STEP], order=1)
fix = np.zeros(X.shape); wt = np.full(X.shape, 1e-3)
i, j = np.round((HALF - R[k, 1]) / STEP).astype(int), np.round((R[k, 0] + HALF) / STEP).astype(int); np.add.at(fix, (i, j), away); np.add.at(wt, (i, j), 1.)
H += gaussian_filter(fix, 90 / STEP) / (gaussian_filter(wt - 1e-3, 90 / STEP) + 1e-5)
# The road lies a little above the land beside it, with a shallow ditch at its foot.
f = np.clip((dist - 9) / (40 - 12 * sharp), 0, 1); f = f * f * (3 - 2 * f)
level = np.full(X.shape, 5.)  # metres from the middle of the road where the ditch begins: farther out where a path runs along
for s0, s1, side, i_, o_ in NOTES['paths']: q = idx * ds; level[(q > s0) & (q < s1) & (((X - R[idx, 0]) * LEFT[idx, 0] + (N - R[idx, 1]) * LEFT[idx, 1]) * side > 0)] = 4 + o_
BESIDE = roads_beside(route)
def within_road(q, s, side):
    """Whether the road beside a path runs on this side of the loop there."""
    i_ = int(round(s / ds)) - q['from']; return 0 <= i_ < len(q['way']) and ((q['way'][i_] - R[(i_ + q['from']) % len(R)]) @ LEFT[(i_ + q['from']) % len(R)]) * side > 0
H = Z[idx] * (1 - f) + H * f - .35 * np.clip((dist - level) / 5, 0, 1) * np.clip((60 - dist) / 40, 0, 1)
# The cars' road beside a path: level across, and even along, as high as it was seen to lie (route.py). It begins and ends as high as the loop, which it leaves there.
for q in BESIDE:
    p, z_ = q['way'], q['z']; by, near_ = cKDTree(p).query(np.c_[X.ravel(), N.ravel()], distance_upper_bound=17)
    on = np.isfinite(by); v_, u_ = np.divmod(np.nonzero(on)[0], n_); by = by[on]; t = np.clip((by - q['half'] - 3) / 9, 0, 1); much = (1 - t * t * (3 - 2 * t)) * np.clip((dist[v_, u_] - 2.5) / 5, 0, 1); H[v_, u_] += (z_[near_[on]] - H[v_, u_]) * much
# So is a railway, up to where the road goes over it.
for p in tracks_across(route):
    p = shapely.get_coordinates(shapely.segmentize(LineString(p), 2)); z_ = gaussian_filter1d(map_coordinates(H, [(HALF - p[:, 1]) / STEP, (p[:, 0] + HALF) / STEP], order=1), 14, mode='nearest'); by, near_ = cKDTree(p).query(np.c_[X.ravel(), N.ravel()], distance_upper_bound=12)
    on = np.isfinite(by); v_, u_ = np.divmod(np.nonzero(on)[0], n_); by = by[on]; t = np.clip((by - 2.4) / 7, 0, 1); much = (1 - t * t * (3 - 2 * t)) * np.clip((dist[v_, u_] - 5) / 14, 0, 1); H[v_, u_] += (z_[near_[on]] - H[v_, u_]) * much
# Slopes, banks and mounds as somebody saw them. What is broad goes into the heights here, what is narrow and near the road into the finer strip beside it (src/world/relief.ts).
WAY = idx * ds; OFF = ((X - R[idx, 0]) * LEFT[idx, 0] + (N - R[idx, 1]) * LEFT[idx, 1]); TO = np.where(OFF > 0, 1, -1); OFF = np.abs(OFF) - np.where(TO > 0, left[idx], right[idx])
ease = lambda v, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1)); within = lambda v, a, b, soft: np.minimum(ease(v, a - soft, a + soft), 1 - ease(v, b - soft, b + soft))
relief = {'banks': [], 'ditches': [], 'mounds': [], 'lays': []}
def slopes(lays, banks):
    """Banks as slopes: they climb (or fall) as steep as grass lies, stay at that height, and the land behind goes on from there. Only a narrow hollow comes up again: a ditch. Where the lie of the land was noted, that says it already."""
    told = lambda s, side: any(q[0] == side and q[1][0][0] - 6 <= s <= q[1][-1][0] + 6 for q in lays); out = []
    for side in (1, -1):
        mine_ = sorted([a, b + L * (b < a), d0, d1, h] for a, b, sd, d0, d1, h in banks if sd == side and not told((a + b) / 2, side)); groups = []
        for q in mine_:
            if groups and q[0] - max(p[1] for p in groups[-1]) < 24: groups[-1].append(q)
            else: groups.append([q])
        for g in groups:
            at_ = sorted({round(s, 1) for a, b, *_ in g for s in ([a + 5, b - 5] if b - a > 14 else [(a + b) / 2])}); across = []
            for s in at_:
                p = [[0, 0]]
                for a, b, d0, d1, h in sorted((q for q in g if q[0] <= s <= q[1]), key=lambda q: q[2]):
                    d0 = max(d0, .4, p[-1][0] + .1); run = min(max(1., abs(h - p[-1][1]) * 1.7), max(1., (d1 - d0) * .8)); p += [[round(d0, 2), p[-1][1]], [round(d0 + run, 2), h]]
                    if d1 > d0 + run + .2: p.append([round(d1, 2), h])
                    if h < 0 and d1 - d0 <= 5: p.append([round(p[-1][0] + max(1., -h * 1.5), 2), 0])
                if len(p) > 1: across.append([s, p])
            if len(across) == 1: across = [[across[0][0] - 1, across[0][1]], [across[0][0] + 1, across[0][1]]]
            if across: out.append([side, across])
    return out
if ABOUT.get('banks') == 'slopes': MORE.all['lays'] = MORE('lays') + slopes(MORE('lays'), MORE('banks')); MORE.all['banks'] = []
own_ = np.random.default_rng(77); ROLL = gaussian_filter(own_.standard_normal(X.shape), 1.5); ROLL /= ROLL.std()  # lawns are never quite even: knolls and hollows some 20 m across
for side, across in MORE('lays'):  # the lie of the land across a stretch: cross-sections, and between them what lies between them
    relief['lays'].append([side, across]); s0, s1 = across[0][0], across[-1][0]; at_s = (WAY - (s0 + s1) / 2 + L / 2) % L - L / 2 + (s0 + s1) / 2; near_ = (TO == side) & (at_s > s0 - 12) & (at_s < s1 + 12) & (dist < 130); q_, d_ = at_s[near_], OFF[near_]
    far = np.array([p[-1][0] for _, p in across], float); tall_ = np.array([np.interp(d_, [0] + [v[0] for v in p], [0] + [v[1] for v in p]) for _, p in across]); k = np.clip(np.searchsorted([s for s, _ in across], q_, 'right') - 1, 0, len(across) - 2); a_, b_ = np.array([s for s, _ in across], float)[k], np.array([s for s, _ in across], float)[k + 1]
    t = ease(q_, a_, b_); cols = np.arange(len(q_)); high = tall_[k, cols] * (1 - t) + tall_[k + 1, cols] * t; end = far[k] * (1 - t) + far[k + 1] * t; much = np.minimum(ease(q_, s0 - 12, s0), 1 - ease(q_, s1, s1 + 12)) * (1 - ease(d_, end, end + 30))
    H[near_] += (Z[idx][near_] + high + .1 * ROLL[near_] * ease(d_, 9, 16) - H[near_]) * much
for s0, s1, side, d0, d1, high in MORE('banks'):
    s1 += L * (s1 < s0)  # across the start of the lap
    if d1 <= 11: relief['banks'].append([s0, s1, side, d0, d1, high]); continue
    soft = min(12, max(5, (d1 - d0) / 4)); mid = (s0 + s1) / 2; H += (Z[idx] + high - H) * within(mid + (WAY - mid + L / 2) % L - L / 2, s0, s1, 10) * within(OFF, max(d0, 1.5) + soft * .6, d1, soft) * ((TO == side) & (dist < d1 + 60))
for s, side, d, long_, wide_, high, kind, *_ in MORE('mounds'):
    if kind != 'grass': continue
    if d + wide_ / 2 <= 11: relief['mounds'].append([s, side, d, long_, wide_, high]); continue
    q = beside(s, side, d); i_ = int(round(s / ds)) % len(R); u, v = (X - q[0]) * D[i_, 0] + (N - q[1]) * D[i_, 1], (X - q[0]) * LEFT[i_, 0] + (N - q[1]) * LEFT[i_, 1]
    r_ = np.clip(np.hypot(u / max(9, long_ / 2), v / max(9, wide_ / 2)), 0, 1); H += high * (1 - r_ * r_) ** 2 * (1 + .5 * r_ * r_)
for s0, s1, side, _, wide_, deep in MORE('verge'):  # the ditch runs where the verge ends towards the field, as far as it is near
    s1 += L * (s1 < s0)
    if any(within_road(q, (s0 + s1) / 2, side) for q in BESIDE): continue  # there the strip is shaped as one with that road
    if deep >= .15: half_ = round(.8 + 1.1 * min(deep, 1.2), 2); relief['ditches'].append([s0, s1, side, round(max(half_ + .5, min(wide_ * .55, 4.6)), 2), half_, deep])
log('slopes', {k_: len(v) for k_, v in relief.items()})
ponds = []
for s, side, d, long_, wide_ in MORE('ponds'):  # small ones that the map leaves out
    q = beside(s, side, d); i_ = int(round(s / ds)) % len(R); a_ = np.arange(0, 2 * np.pi, .25); k_ = 1 + .12 * np.sin(3 * a_ + s) + .07 * np.sin(5 * a_)
    lakes.append({'g': shapely.Polygon(q + D[i_] * (np.cos(a_) * k_ * long_ / 2)[:, None] + LEFT[i_] * (np.sin(a_) * k_ * wide_ / 2)[:, None]), 'small': True})
def reaches(g):
    """A river falls on its way, so it is cut into pieces of 150 m at most, each with its own level: that of its banks, evened out over its neighbours."""
    x0, y0, x1, y1 = g.bounds; cut = [q for x in np.arange(x0, x1, 150) for y in np.arange(y0, y1, 150) for q in parts(g.intersection(box(x, y, x + 150, y + 150))) if q.area > 4 and q.distance(line) < 420]
    at = np.array([q.centroid.coords[0] for q in cut]).reshape(-1, 2); bank = [np.concatenate([np.array(p.coords) for p in shapely.get_parts(q.boundary.intersection(g.boundary)) if p.geom_type == 'LineString' and not p.is_empty] or [np.array(q.exterior.coords)]) for q in cut]
    lv = np.array([np.percentile(map_coordinates(H, [(HALF - c[:, 1]) / STEP, (c[:, 0] + HALF) / STEP], order=1), 20) for c in bank]); near_ = np.exp(-((at[:, None] - at[None]) ** 2).sum(2) / 2 / 250 ** 2) * np.array([len(c) for c in bank])
    return list(zip(cut, near_ @ lv / near_.sum(1) - .5)) if len(cut) else []
for w in lakes:
    if w['g'].distance(line) > 420: continue
    if w.get('class') == 'river' and w['g'].length > 2000:
        for q, lv in reaches(w['g'].buffer(0).simplify(.6).intersection(box(-HALF + 20, -HALF + 20, HALF - 20, HALF - 20))):
            wet = paint([(q, 255)], -HALF - STEP / 2, HALF + STEP / 2, STEP, n_, n_) > 0; H[wet] = np.minimum(H[wet], lv - .9); ponds.append({'level': round(float(lv), 2), 'ring': np.round(np.array(q.exterior.coords)[:-1], 1).tolist()})
        continue
    for q in parts(w['g'].buffer(0).simplify(.6).intersection(box(-HALF + 20, -HALF + 20, HALF - 20, HALF - 20))):
        for s0, s1, side, d in MORE('shores'): q = max(parts(q.difference(patch(s0, s1, side, -9, d))), key=lambda g: g.area)  # no nearer to the road than somebody saw it
        if q.area < 120 and 'small' not in w: continue
        c = np.array(q.exterior.coords); lv = float(np.percentile(map_coordinates(H, [(HALF - c[:, 1]) / STEP, (c[:, 0] + HALF) / STEP], order=1), 20)) - .5
        wet = paint([(q, 255)], -HALF - STEP / 2, HALF + STEP / 2, STEP, n_, n_) > 0; H[wet] = np.minimum(H[wet], lv - .9); ponds.append({'level': round(lv, 2), 'ring': np.round(c[:-1], 1).tolist()})

def brook(s, wide_, below, decks=(), others=(), far_=110):
    """A river or a brook where the loop crosses it, as src/world/brook.ts wants it: its middle from the open map with the height of the water, and the bridges. `below`: metres from the road down to the water, or None beside a lake that stands as high."""
    i_ = int(round(s / ds)) % len(R); here = Point(R[i_]); lines = [w['g'] for w in water if w['g'].geom_type.endswith('LineString') and w['g'].distance(here) < 25]; whole = shapely.line_merge(unary_union(lines).intersection(here.buffer(far_)))
    way = min(shapely.get_parts(whole), key=here.distance); P = np.array(shapely.segmentize(way, 3).coords); P = np.array([way.interpolate(t).coords[0] for t in np.linspace(0, way.length, max(2, round(way.length / 3)))]); P = np.c_[gaussian_filter1d(P[:, 0], 1.2, mode='nearest'), gaussian_filter1d(P[:, 1], 1.2, mode='nearest')]
    if len(decks):  # right through the middle of the bridge, and back to its own way farther off
        m_ = int(round((decks[0][0] + decks[0][1]) / 2 / ds)) % len(R); q = P - R[m_]; along, over = q @ D[m_], q @ LEFT[m_]; t = np.clip((np.abs(over) - 7) / 13, 0, 1); P = R[m_] + LEFT[m_] * over[:, None] + D[m_] * (along * t * t * (3 - 2 * t))[:, None]
    k = int(np.hypot(*(P - R[i_]).T).argmin()); lakes_ = [q['level'] for q in ponds if Polygon(q['ring']).distance(LineString(P)) < 2]
    if below is None: level = np.full(len(P), lakes_[0])
    else:
        ground = map_coordinates(H, [(HALF - P[:, 1]) / STEP, (P[:, 0] + HALF) / STEP], order=1); free = rtree.query(P)[0] > 14; ground = gaussian_filter1d(np.interp(np.arange(len(P)), np.flatnonzero(free), ground[free]), 7, mode='nearest')
        fall = -1 if ground[0] > ground[-1] else 1; steep = (.006 if wide_ >= 3 else .02) * 3; step_ = np.clip(np.diff(ground), 0 if fall > 0 else -steep, steep if fall > 0 else 0); level = np.r_[0, np.cumsum(step_)]; level += Z[i_] - below - level[k]
        log('brook at', s, 'from', round(way.length), 'm, water', level[[0, k, -1]].round(2), 'land above it', (ground - level)[[0, k, -1]].round(1))
    walls = []
    for of, a, b in others:  # the bridge of the road beside a path
        for q in roads_beside(route):
            m = (np.arange(len(q['way'])) + q['from']) * ds; m = (m >= a) & (m <= b); w_ = q['way'][m]
            if len(w_) > 1: d_ = np.gradient(w_, axis=0); d_ /= np.hypot(*d_.T)[:, None]; out_ = np.c_[d_[:, 1], -d_[:, 0]]; walls += [[of, np.round(w_ + out_ * (q['half'] + .3), 2).tolist()], [of, np.round(w_ - out_ * (q['half'] + .3), 2)[::-1].tolist()]]
    return {'wide': wide_, 'line': np.round(np.c_[P, level], 2).tolist(), 'decks': [list(q) for q in decks], 'walls': walls}
brooks = [brook(*q) for q in MORE('brooks')]
def bed(x, n, y):
    """Heights `y` of the ground at some places, lower where they lie on the banks of a brook."""
    out = np.array(y, float)
    for q in brooks:
        P = np.array(q['line']); d, i_ = cKDTree(P[:, :2]).query(np.c_[x, n]); out = np.where((d < 25) & (i_ > 4) & (i_ < len(P) - 5), np.minimum(out, P[i_, 2] - .1 + np.maximum(0, d - q['wide'] / 2) * .72), out)
    return out
if brooks: streams = unary_union([LineString([p[:2] for p in q['line']]).buffer(q['wide'] / 2 + .6) for q in brooks]); lake = unary_union([lake, streams])
hmin = float(H.min()); heights_ = np.round((H - hmin) / .01).astype('<u2')
if LARGE: fine = Fine.beside(dist, STEP); fine.write(heights_); H = hmin + fine.read() * .01; log('heights in full near the road', len(fine.at), 'blocks')  # from here on the land is as the game has it
else: heights_.tofile(OUT + 'height.bin')
height_at = lambda x, n: map_coordinates(H, [(HALF - np.asarray(n)) / STEP, (np.asarray(x) + HALF) / STEP], order=1, mode='nearest')
log('heights', H.shape, H.min().round(1), H.max().round(1), 'ponds', len(ponds))

# ---------- houses
B, shapes = [], []; told = MORE('houses'); toldtree = cKDTree([h['at'] for h in told] or [[1e9, 1e9]])
number = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool)
IS = {**{k: number for k in ('storeys', 'storeyHeight', 'pitch', 'parapet', 'over')}, **{k: lambda v: bool(re.fullmatch('#[0-9a-fA-F]{6}', str(v))) for k in ('roofColour', 'colour', 'frames', 'plinth')},
      'door': lambda v: v is False or isinstance(v, list) and len(v) == 2 and all(map(number, v)), 'level': lambda v: isinstance(v, bool), 'attic': lambda v: isinstance(v, bool)}
for h in told:  # a word where a number belongs would make the walls vanish from the game without a word: it is named here, and left out
    for q in [h] + [q for _, q in h.get('parts', [])]:
        for k in [k for k in q if k in IS and not IS[k](q[k])]: print('houses: cannot read', k, repr(q[k]), 'of the house at', h['at']); del q[k]
def fact_of(p, h):
    """What was noted about a house, in the words of house-facts.ts."""
    f = {k: v for k, v in h.items() if k in ('seen', 'look', 'storeys', 'attic', 'storeyHeight', 'roof', 'pitch', 'cover', 'roofColour', 'wall', 'colour', 'level', 'frames', 'accent', 'plinth', 'rails', 'windows', 'panels', 'parapet', 'boxes', 'faces', 'fence', 'over', 'door')}
    if h.get('extras'): f['extras'] = h['extras']
    c = p.centroid; to = R[int(rtree.query([c.x, c.y])[1])] - [c.x, c.y]
    if h.get('blind'): f['blind'] = [round(math.degrees(math.atan2(to[0], to[1])) % 360)]
    if h.get('ridge') in ('along', 'across'):
        q = np.array(p.minimum_rotated_rectangle.exterior.coords); e = q[1:3] - q[:2]; a, b = sorted(e, key=lambda v: -np.hypot(*v)); road = D[int(rtree.query([c.x, c.y])[1])]
        lengthwise = abs(a @ road) / np.hypot(*a) > .7071
        if lengthwise != (h['ridge'] == 'along') and np.hypot(*b) > .5 * np.hypot(*a): f['turn'] = True
    return f
for s, side, off, wide_, deep_, fact_ in NOTES['homes']:  # built since the map was drawn
    g = Polygon([beside(v, side, d_) for v, d_ in ((s - wide_ / 2, off), (s + wide_ / 2, off), (s + wide_ / 2, off + deep_), (s - wide_ / 2, off + deep_))])
    built.append({**{k: None for k in built[0]}, 'g': g}); told.append({'at': np.mean(g.exterior.coords[:-1], 0).tolist(), **fact_})
for h in [h for h in told if 'parts' in h]:  # a house of several wings that the map draws as one
    h['gone'] = True
    for corners, fact_ in h['parts']:
        built.append({**{k: None for k in built[0]}, 'g': Polygon(corners)}); wing = {**{k: v for k, v in h.items() if k not in ('parts', 'gone')}, **fact_, 'at': np.mean(corners, 0).tolist()}; told.append(wing)
        if 'faces' in wing: wing['faces'] = [f for f in wing['faces'] if Polygon(corners).exterior.distance(Point(f['at'])) < 1]  # each wing has its own walls
toldtree = cKDTree([h['at'] for h in told] or [[1e9, 1e9]]); number, skipped = 0, False  # what nobody noted of a house is made up from its number
for b in built:
    g = b['g'].buffer(0); q = max(parts(g), key=lambda p: p.area) if parts(g) else None; d = b['g'].distance(line)
    if q is None or q.area < 9 or d > 450 or (d > 210 and q.area < 220) or b['class'] in ('roof', 'storage_tank') or d < 3.6: continue
    p = q.simplify(.3); c = list(p.exterior.coords)[:-1]; a = p.area; kind = b['class'] or ''
    lv = b['num_floors'] or (5 if kind == 'apartments' and a > 380 else 3 if kind == 'apartments' else 3 if kind == 'school' else 2 if a > 900 else 1 if a < 75 else 1.4 if a < 320 else 1)
    boxy = a / max(1, p.minimum_rotated_rectangle.area); z = height_at([v[0] for v in c], [v[1] for v in c]).min()
    o = {'p': np.round(c, 2).tolist(), 'h': round(lv * 2.9 + .4, 1), 'z': round(float(z), 2), 'roof': 'gable' if boxy > .8 and a < 420 and lv <= 3 else 'flat', 'd': round(d)}
    if kind in ('church', 'greenhouse', 'industrial', 'school', 'apartments', 'commercial', 'agricultural'): o['use'] = kind
    mean = np.mean(c, 0); far_, at_h = toldtree.query(mean)
    if far_ < 1.5:
        if told[at_h].get('gone') == 'later': number += 1; skipped = True  # its number stays empty, so that all others go on looking as they did
        if told[at_h].get('gone'): continue
        o['fact'] = fact_of(p, told[at_h])
        if told[at_h].get('storeys'): o['h'] = round(told[at_h]['storeys'] * told[at_h].get('storeyHeight', 2.9) + .4, 1)
    if skipped: o['n'] = number; skipped = False
    number += 1; B.append(o); shapes.append(p)
homes = unary_union([p.buffer(1.6) for p in shapes]); log('houses', len(B), 'within 60 m', sum(q['d'] < 60 for q in B))

# ---------- what covers the land, coarsely and everywhere
W8 = 2 * HALF // 8; forest = [(o['g'], 255) for o in land if o['class'] == 'forest']; C = Canopy()
xc = np.arange(W8) * 8 - HALF + 4; X8, N8 = np.meshgrid(xc, -xc); trees8 = np.stack(list(ThreadPoolExecutor(4).map(lambda i_: np.mean([C(X8[i_] + a, N8[i_] + b) for a in (-3, 0, 3) for b in (-3, 0, 3)], 0), range(W8))))
KIND = {'crop': 1, 'grass': 2, 'shrub': 2, 'barren': 2, 'urban': 3, 'wetland': 2, 'forest': 2}
lay = paint([(o['g'], KIND.get(o['subtype'], 2)) for o in sorted(cover, key=lambda o: o['subtype'] == 'crop') if o['subtype'] in KIND] + [(o['g'], 1) for o in use if o['class'] == 'farmland'] + [(o['g'], 2) for o in use if o['class'] in ('meadow', 'grass', 'cemetery', 'pitch')]
            + [(o['g'].buffer(6), 3) for o in use if o['class'] == 'residential' and o['g'].area < 2e5], -HALF, HALF, 2, W8 * 4, W8 * 4)
# Fields: between tracks, ditches and roads each farmer grows one thing. What grows where is not known, so that part is made up.
seams = unary_union([s['g'].buffer(3) for s in roads if s['class'] != 'footway'] + [w['g'].buffer(2.5) for w in water if w['g'].geom_type == 'LineString'])
rng = np.random.default_rng(11); seeds = rng.uniform(-HALF, HALF, (1500, 2)); turn = np.array([[.8, .6], [-.6 * .45, .8 * .45]])
free = (lay == 1) & (paint([(seams, 255)], -HALF, HALF, 2, W8 * 4, W8 * 4) == 0)
from scipy.ndimage import label
spot, count = label(free); sizes = np.bincount(spot.ravel()); X2 = np.arange(W8 * 4) * 2 - HALF + 1; order = cKDTree(seeds @ turn.T)
field = np.zeros(lay.shape, 'u1'); own = rng.integers(0, 1 << 30, count + 1)
for a in range(0, W8 * 4, 512):
    q = spot[a:a + 512]; m = q > 0; y, x = np.nonzero(m); P = np.c_[X2[x], -X2[y + a]]; part = order.query(P @ turn.T, workers=4)[1]; s = q[m]; big = sizes[s] * 4 > 9e4
    roll = ((own[s] + np.where(big, part * 7919, 0)) % 100) / 100; field[a:a + 512][m] = np.select([roll < .40, roll < .56, roll < .74, roll < .86], [1, 2, 3, 4], 7)
field[(lay == 1) & ~free] = 6; field[(lay != 1) & (np.repeat(np.repeat(trees8, 4, 0), 4, 1) < 1) & (lay == 2)] = 7  # 1 wheat, 2 barley, 3 rape, 4 maize, 5 bare soil, 6 the grassy seam between two fields, 7 meadow
field[lay == 3] = 0
CROP = {'wheat': 1, 'barley': 2, 'rape': 3, 'maize': 4, 'clover': 7, 'ploughed': 5, 'grass': 7, 'pasture': 7, 'fallow': 7}
if MORE('fields'):
    # From far to near, so that a field seen from close by wins over one that reaches it from another stretch of the loop.
    said = paint([(patch(s0, s1, side, d0, d1), CROP[crop]) for d0, d1 in ((160, 240), (100, 162), (55, 102), (25, 57), (2, 27)) for s0, s1, side, crop in MORE('fields')], -HALF, HALF, 2, W8 * 4, W8 * 4)
    # Tall corn can look like low trees from space, so in a field of the open map the note counts wherever something was going to be sown.
    felled = paint([(patch(s0, s1, side, d0, d1), 1) for s0, s1, side, d0, d1 in CLEARED], -HALF, HALF, 2, W8 * 4, W8 * 4) > 0  # what somebody saw cleared is as they saw it, whatever the open map says
    field = np.where((said > 0) & (felled | ((field > 0) & (field != 6)) | ((lay == 2) & (np.repeat(np.repeat(trees8, 4, 0), 4, 1) < 2))), said, field)
if brooks: field[(paint([(LineString([p[:2] for p in q['line']]).buffer(q['wide'] / 2 + 5), 1) for q in brooks], -HALF, HALF, 2, W8 * 4, W8 * 4) > 0) & (field > 0)] = 7  # nobody sows the banks of a brook
if FIELD_PINES:  # nobody sows maize where old fields run wild; its number stands for the reeds in the wet hollows
    field[field == 4] = 2; water_ = shapely.union_all([Polygon(q['ring']).buffer(-1.5) for q in ponds]); reeds = paint([(patch(*q).difference(water_), 1) for q in MORE('reeds')], -HALF, HALF, 2, W8 * 4, W8 * 4) if MORE('reeds') else field * 0
    field[reeds > 0] = 4
    field[field == 3] = 1  # nor rape: that number is the clean sand of a beach
    if MORE('beaches'): field[paint([(Polygon([beside(s % L, side, d) for s, d in ring]).buffer(0), 1) for side, ring in MORE('beaches')], -HALF, HALF, 2, W8 * 4, W8 * 4) > 0] = 3
f8 = field[2::4, 2::4]; g8 = np.clip((trees8 - 1.5) / 4, 0, 1)
if LARGE: q_ = np.arange(2 * HALF // 12) * 1.5 + .25; g8 = map_coordinates(g8, np.meshgrid(q_, q_, indexing='ij'), order=1, mode='nearest'); f8 = field[3::6, 3::6]  # a point every 12 m instead of 8, so that the picture stays as small
Image.fromarray(np.dstack([f8 * 32, (g8 * 255).astype('u1'), np.zeros_like(f8)])).save(OUT + 'wide.png', optimize=True)
log('forest', (g8 > .5).mean().round(2), 'fields', [(field == i_).mean().round(3) for i_ in range(8)])

# ---------- what can be seen from the road
n4 = 2 * HALF // 4 + 1; a4 = np.arange(n4) * 4 - HALF; X4, N4 = np.meshgrid(a4, -a4); top4 = np.stack(list(ThreadPoolExecutor(4).map(lambda i_: C(X4[i_], N4[i_]), range(n4)))).astype('f4'); top4 = np.where(top4 > 2, gaussian_filter(top4, .5), top4 * 0).astype('f4')
ON_BEHIND = holds('woods', 'full')  # every noted wood goes on behind its first two rows, where the map of heights is too coarse to know
DEEP = lambda d, tall, shares: d >= 20 and tall >= 17 and shares.get('pine', 0) + shares.get('spruce', 0) >= .5  # a wood seen behind a clearing goes on behind its first trees, also where the map took all of it for felled
on4 = lambda items: paint(items, -HALF - 2, HALF + 2, 4, n4, n4)
top4[on4([(patch(s0, s1, side, d0, d1), 1) for s0, s1, side, d0, d1 in CLEARED]) > 0] = 0; top4 = np.maximum(top4, on4([(patch(s0, s1, side, max(d, 1.2), d + (42 if DEEP(d, tall, shares) else 8)), int(tall * .85)) for s0, s1, side, d, shares, tall, _ in MORE('woods')])).astype('f4')  # so that these hide and show what they do in truth
g4 = height_at(X4, N4).astype('f4'); every = np.arange(0, len(R), 6); eye = np.c_[R[every], Z[every] + 2.4].astype('f8'); stretch = (every * ds // STRETCH).astype('i4'); count = math.ceil(L / STRETCH); side = 2 * HALF // SQUARE
lib = os.path.join(tempfile.mkdtemp(), 'see.so'); subprocess.run(['gcc', '-O3', '-ffast-math', '-shared', '-fPIC', '-o', lib, 'tools/loop/see.c', '-lm'], check=True); see = ctypes.CDLL(lib).look
p_ = lambda a: a.ctypes.data_as(ctypes.c_void_p); d_ = ctypes.c_double
def turn_(w):
    far, sq = np.zeros((n4, n4), 'f4'), np.zeros((count, side, side), 'u1')
    see(p_(g4), p_(top4), n4, d_(HALF), d_(4), p_(eye), p_(stretch), len(eye), 1100, d_(2300), d_(.055), d_(3.0), p_(far), p_(sq), side, len(eye) * w // 4, len(eye) * (w + 1) // 4); return far, sq
got = list(ThreadPoolExecutor(4).map(turn_, range(4))); far4 = np.max([q[0] for q in got], 0); squares = np.max([q[1] for q in got], 0)
far4 = maximum_filter(far4, 3)
out = []
for s in squares: w = np.flatnonzero(s); out += [len(w), *w]
(np.array(out) % 65536).astype('<u2').tofile(OUT + 'views.bin'); log('forest in sight', ((far4 > 0) & (top4 > 3)).sum() * 16 / 1e6, 'km2, squares in sight of a stretch', (squares > 0).sum((1, 2)).mean().round(), 'most', (squares > 0).sum((1, 2)).max())

# ---------- the ground near the road, square by square
grid_n = 2 * HALF // SIZE; at = [(r_, c_) for r_ in range(grid_n) for c_ in range(grid_n) if box(c_ * SIZE - HALF, HALF - (r_ + 1) * SIZE, (c_ + 1) * SIZE - HALF, HALF - r_ * SIZE).distance(line) < NEAR]
PX = SIZE // CELL; FULL = PX + 2 * RIM; ACROSS = max(2048 // FULL, math.ceil(len(at) / (4096 // FULL))); M = 32  # points around a square that are worked out too, for what reaches in from outside
near_ = lambda items, b: [(g, v) for g, v in items if g.intersects(b)]
UNSOWN = [(patch(s0, s1, side, 0, width), 255) for s0, s1, side, kind, width, _ in MORE('verge') if width > 5 and kind in ('lawn', 'meadow')] + [(patch(*q[:5]), 255) for q in MORE('parks')] + [(j.zone, 255) for j in crossroads.load(R, D, lambda s: int(round(s / ds)) % len(R))]  # grass, where the open map has a field
OPEN_ = [(patch(s0, s1, side, d0, d1), 255) for s0, s1, side, d0, d1 in CLEARED] + [(patch(s0, s1, side, 0, d - .8), 255) for s0, s1, side, d, *_ in MORE('woods') if d > 2]
MOSSY = [(patch(s0, s1, side, .5, width), 255) for s0, s1, side, kind, width, _ in MORE('verge') if kind == 'moss']  # moss and needles from the trunks to the edge of the road
def square(rc):
    r_, c_ = rc; x0, n1 = c_ * SIZE - HALF, HALF - r_ * SIZE; w = PX + 2 * M; ex, en = x0 - M * CELL, n1 + M * CELL; around = box(ex, en - w * CELL, ex + w * CELL, en)
    xs = ex + (np.arange(w) + .5) * CELL; ns = en - (np.arange(w) + .5) * CELL; Xq, Nq = np.meshgrid(xs, ns)
    can = np.mean([C(Xq + a, Nq + b) for a in (-.5, .5) for b in (-.5, .5)], 0); road, i_ = rtree.query(np.c_[Xq.ravel(), Nq.ravel()]); road = road.reshape(Xq.shape)
    can[(road < 4.4) | (paint(near_(OPEN_, around), ex, en, CELL, w, w) > 0)] = 0; woods = np.clip(gaussian_filter((can > 2).astype('f4'), 1.2) * 1.5 - .25, 0, 1)
    if (moss := near_(MOSSY, around)): woods = np.maximum(woods, gaussian_filter((paint(moss, ex, en, CELL, w, w) > 0).astype('f4'), .8))
    paved = paint(near_(paved_, around), ex, en, CELL, w, w, 4) / 255.; dirt = paint(near_(dirt_, around), ex, en, CELL, w, w, 4) / 255. * .8
    # where the late sun gets through, marching through the crowns towards the sun
    g0 = height_at(Xq, Nq) + .3; tau = np.zeros_like(g0)
    for s in np.arange(2, 90, 2.5):
        x, n = Xq + sdir[0] * s, Nq + sdir[1] * s; ray = g0 + s * math.tan(el); c = C(x, n); gz = height_at(x, n); top = gz + c
        tau += 2.5 * np.where(ray < gz, 5, np.where((ray < top) & (c > 3), np.where(ray > gz + c * .52, .085, .016), 0))
    sky = 1 - .62 * gaussian_filter(np.clip(can / 14, 0, 1), 3); light = np.exp(-tau)
    fi = np.clip(((HALF - Nq) / 2).astype(int), 0, field.shape[0] - 1), np.clip(((Xq + HALF) / 2).astype(int), 0, field.shape[1] - 1); crop = field[fi].copy(); crop[((road < 7.5) | (paint(near_(UNSOWN, around), ex, en, CELL, w, w) > 0)) & ~(FIELD_PINES & (crop == 3) & (road > 3.4))] = 0
    wide = uniform_filter(woods, 9); grown = maximum_filter(woods, footprint=[[0, 1, 0], [1, 1, 1], [0, 1, 0]])
    depth = distance_transform_edt(~((grown < .39) | (paved > .47) | (road < 5))) * CELL if ((grown < .39) | (paved > .47) | (road < 5)).any() else np.full(Xq.shape, 60.)
    hs = paint(near_([(p, 255) for p in shapes], around.buffer(70)), ex, en, CELL, w, w) > 0; house = distance_transform_edt(~hs) * CELL if hs.any() else np.full(Xq.shape, 255.); crop[house < 12] = 0
    k0 = M - RIM; cut = lambda a: a[k0:k0 + FULL, k0:k0 + FULL]; by = lambda *a: (np.dstack([cut(q) for q in a])).clip(0, 255).astype('u1')
    # what kind of wood it is, on 8 m squares: tall pines let one look in between their trunks
    c4 = can[M:-M, M:-M].reshape(PX // 4, 4, PX // 4, 4); share = (c4 > 3).mean((1, 3)); tall = np.where(share > .15, (c4 > 13).mean((1, 3)) / share.clip(.1), 0)
    n8 = map_coordinates(NOISE, [(HALF - Nq[M:-M:4, M:-M:4]) / 60, (Xq[M:-M:4, M:-M:4] + HALF) / 60], order=1, mode='wrap'); broad = np.clip(.1 + .55 * WOODS[2][i_.reshape(Xq.shape)[M:-M:4, M:-M:4]] + .2 * n8, 0, 1) * (share > .1)
    # How open the floor is beside the road was seen.
    j_ = i_.reshape(Xq.shape)[M:-M:4, M:-M:4]; left_ = (Xq[M:-M:4, M:-M:4] - R[j_, 0]) * LEFT[j_, 0] + (Nq[M:-M:4, M:-M:4] - R[j_, 1]) * LEFT[j_, 1] > 0; where = np.where(left_, FLOOR[1][j_], FLOOR[-1][j_]); near4 = road[M:-M:4, M:-M:4] < 90; known_ = ~np.isnan(where) & near4
    if FIELD_PINES: leaves = np.where(left_, LEAVES[1][j_], LEAVES[-1][j_]); broad = np.where(np.isnan(leaves) | ~near4, broad, leaves * (share > .1))  # the bushes under them are of the same kind as the trees
    fr = map_coordinates(far4, [(HALF - Nq[M + 1:-M:4, M + 1:-M:4]) / 4, (Xq[M + 1:-M:4, M + 1:-M:4] + HALF) / 4], order=0)
    s_ = lambda v, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
    return by(paved * 255, woods * 255, dirt * 255), by(light * 255, sky * 255, crop * 32), by(depth * 4, wide * 255, house * 2), np.dstack([np.where(known_, 1 - np.nan_to_num(where), .4 * s_(tall, .55, .8)) * 255, s_(broad, .2, .45) * 255, np.ceil(fr / 16)]).clip(0, 255).astype('u1')
at_ = np.arange(len(R)) * ds; W_ = np.array(NOTES['woods'], float); FLOOR = {1: np.full(len(R), np.nan), -1: np.full(len(R), np.nan)}
for s0, s1, side, kind, _, _ in MORE('verge'):  # where somebody mows, no thicket stands behind either
    if kind == 'lawn': FLOOR[side][[int(round(s / ds)) % len(R) for s in MORE.span(s0, s1, ds)]] = .12
for s0, s1, side, _, _ in MORE('parks'): FLOOR[side][[int(round(s / ds)) % len(R) for s in MORE.span(s0, s1, ds)]] = 0
for s0, s1, side, _, _, _, thick in MORE('woods'): FLOOR[side][[int(round(s / ds)) % len(R) for s in MORE.span(s0, s1, ds)]] = thick
LEAVES = {1: np.full(len(R), np.nan), -1: np.full(len(R), np.nan)}
for s0, s1, side, _, shares, _, _ in MORE('woods'): LEAVES[side][[int(round(s / ds)) % len(R) for s in MORE.span(s0, s1, ds)]] = sum(v for k, v in shares.items() if k not in ('pine', 'spruce', 'larch', 'dense pine', 'dense spruce', 'dead')) / sum(shares.values())
at_ = np.arange(len(R)) * ds; WOODS = [None] + [gaussian_filter1d(np.interp(at_, W_[:, 0], W_[:, k]), 60, mode='wrap') for k in (1, 2)]  # shares of spruce and of broad leaves along the road
NOISE = gaussian_filter(rng.standard_normal((256, 256)), 1.6, mode='wrap'); NOISE /= NOISE.std()
with ProcessPoolExecutor(**HELPERS) as ex: done = list(ex.map(square, at, chunksize=4))
rows_ = math.ceil(len(at) / ACROSS)
for k_, (name, px) in enumerate((('ground', FULL), ('sun', FULL), ('land', FULL), ('wood', PX // 4))):
    im = np.zeros((rows_ * px, ACROSS * px, 3), 'u1')
    for i_, q in enumerate(done): r_, c_ = divmod(i_, ACROSS); im[r_ * px:(r_ + 1) * px, c_ * px:(c_ + 1) * px] = q[k_]
    Image.fromarray(im).save(OUT + name + '.png', optimize=True)
tiles = {'size': SIZE, 'px': PX, 'rim': RIM, 'across': ACROSS, 'down': rows_, 'cols': grid_n, 'x0': -HALF, 'n1': HALF, 'at': [r_ * grid_n + c_ for r_, c_ in at]}
log('squares of ground', len(at), 'picture', ACROSS * FULL, rows_ * FULL)

# ---------- trees: real tops of the tree map near the road, an even planting of the woods in sight farther off
asphalt = unary_union([g for g, _ in paved_ if g.distance(line) < 260]); bare = unary_union([asphalt.buffer(.6), unary_union([g for g, _ in dirt_ if g.distance(line) < 260]), homes, lake.buffer(1)] + [Polygon([beside(s, side, 0) for s in (a, b)] + [beside(s, side, deep) for s in (b, a)]) for a, b, side, deep in NOTES['clearings']] + [patch(s0, s1, side, d0, d1) for s0, s1, side, d0, d1 in CLEARED] + [patch(s0, s1, side, 0, d) for s0, s1, side, d, *_ in MORE('woods') if d > 1.5]); bare_ = unary_union([asphalt.buffer(.5), homes])
taken, G_ = {}, 6.0
def place(pts, gaps):
    ok = []
    for (x, y, h, d), g in zip(pts, gaps):
        a, b_, m = int(x // G_), int(y // G_), int(g // G_) + 1
        if any((px - x) ** 2 + (py - y) ** 2 < g * g for u in range(a - m, a + m + 1) for v in range(b_ - m, b_ + m + 1) for px, py in taken.get((u, v), ())): continue
        taken.setdefault((a, b_), []).append((x, y)); ok.append((x, y, h, d))
    return ok
def tops(rc):
    """Tops of the tree map in one square, highest first, then more places in the closed wood between them."""
    r_, c_ = rc; x0, n1 = c_ * SIZE - HALF, HALF - r_ * SIZE; m = 6; w = SIZE + 2 * m; xs = x0 - m + np.arange(w) + .5; ns = n1 + m - np.arange(w) - .5; Xq, Nq = np.meshgrid(xs, ns); c = C(Xq, Nq); s = gaussian_filter(c, 1.1)
    d = rtree.query(np.c_[Xq.ravel(), Nq.ravel()])[0].reshape(Xq.shape); fr = map_coordinates(far4, [(HALF - Nq) / 4, (Xq + HALF) / 4], order=0)
    b = paint([(bare.intersection(box(x0 - 9, n1 - SIZE - 9, x0 + SIZE + 9, n1 + 9)), 255)], x0 - m, n1 + m, 1, w, w) > 0
    ok = (s > 3.5) & ~b & (d > 5.6) & (d < 170) & ((fr > 0) | (d < 45)); ok[:m] = ok[-m:] = False; ok[:, :m] = ok[:, -m:] = False; own = np.random.default_rng(r_ * 1000 + c_)
    pk = np.argwhere(ok & (s >= maximum_filter(s, 5) - 1e-6)); more = np.argwhere(ok); more = more[own.random(len(more)) < .22]
    f_ = lambda q: np.c_[xs[q[:, 1]] + own.uniform(-.5, .5, len(q)), ns[q[:, 0]] + own.uniform(-.5, .5, len(q)), s[q[:, 0], q[:, 1]], d[q[:, 0], q[:, 1]]]
    return f_(pk), f_(more)
with ProcessPoolExecutor(**HELPERS) as ex: found = list(ex.map(tops, at, chunksize=4))
peaks = np.vstack([q[0] for q in found]); more = np.vstack([q[1] for q in found]); peaks = peaks[np.argsort(-peaks[:, 2])]; rng.shuffle(more)
A = place(peaks, np.clip(peaks[:, 2] * .1 + 1, 2.4, 5.5)); npk = len(A); A += place(more, np.where(more[:, 3] < 45, np.clip(more[:, 2] * .13 + 1, 2.8, 5.5), np.clip(more[:, 2] * .19 + 1, 3.6, 5.5))); nn = len(A)
def rows(gap_, d0, d1):
    a, b_ = np.meshgrid(np.arange(-HALF + 2, HALF - 2, gap_ * .87), np.arange(-HALF + 2, HALF - 2, gap_)); b_ = b_ + (np.arange(a.shape[1]) % 2) * gap_ / 2; x, y = (a + rng.uniform(-.32, .32, a.shape) * gap_).ravel(), (b_ + rng.uniform(-.32, .32, a.shape) * gap_).ravel()
    i_, j_ = np.clip(np.round((HALF - y) / 4).astype(int), 0, n4 - 1), np.clip(np.round((x + HALF) / 4).astype(int), 0, n4 - 1); m = (far4[i_, j_] > 0) & (top4[i_, j_] > 3); x, y, h = x[m], y[m], top4[i_[m], j_[m]]; d = rtree.query(np.c_[x, y], workers=4)[0]; m = (d >= d0) & (d < d1); return np.c_[x, y, h, d][m]
A = np.vstack([np.array(A), rows(5.2, 170, 700), rows(8.4, 700, 9e9)]); hgt = A[:, 2] * rng.uniform(.92, 1.12, len(A))
nz = map_coordinates(NOISE, [(HALF - A[:, 1]) / 30, (A[:, 0] + HALF) / 30], order=1, mode='wrap'); wet = np.array([1e3] * len(A)) if lake.is_empty else shapely.distance(shapely.points(A[:, :2]), unary_union([w['g'] for w in water if w['class'] in ('river', 'stream')] + [lake]))
hb = cKDTree([q['p'][0] for q in B]).query(A[:, :2])[0]; near_i = rtree.query(A[:, :2], workers=4)[1]; share = WOODS[2][near_i]
leafy = (rng.random(len(A)) < np.clip(share + .22 * nz + .4 * np.exp(-wet / 30) + .25 * (hb < 28) + .1 * (A[:, 3] < 12), .02, .95)).astype('u1')  # 0 pine, 1 broad leaves, then as in forest.ts: 3 spruce
nz2 = map_coordinates(NOISE, [(HALF - A[:, 1]) / 42 + 90, (A[:, 0] + HALF) / 42 + 40], order=1, mode='wrap'); leafy[(leafy == 0) & (rng.random(len(A)) < np.clip(WOODS[1][near_i] / np.clip(1 - share, .15, 1) + .3 * nz2, .02, .97))] = 3
# Where the kinds of tree were noted, by side of the road, that is what grows there, up to 110 m from it.
CODE = {'pine': 0, 'spruce': 3, 'larch': 14, 'birch': 4, 'oak': 6, 'linden': 1, 'maple': 8, 'ash': 1, 'chestnut': 8, 'willow': 5, 'poplar': 11, 'aspen': 11, 'alder': 10, 'young': 5, 'apple': 5, 'dead': 0, 'thuja': 3}
ALONE = {**CODE, 'linden': 7, 'ash': 7, 'maple': 13, 'chestnut': 13, 'willow': 12}  # those that stand in the open grow broad and round
if FIELD_PINES: ALONE.update(linden=13, ash=13)
mine = np.where((A[:, 0] - R[near_i, 0]) * LEFT[near_i, 0] + (A[:, 1] - R[near_i, 1]) * LEFT[near_i, 1] > 0, 1, -1); luck = np.clip(rng.random(len(A)) + .16 * nz, 0, .9999)
for s0, s1, side, _, shares, tall, thin in MORE('woods'):
    q = near_i * ds; here = np.flatnonzero((mine == side) & (A[:, 3] < 110) & (((q - s0) % L) <= ((s1 - s0) % L)))
    if not len(here): continue
    kinds, w = zip(*sorted(shares.items())); leafy[here] = np.array([CODE[k] for k in kinds])[np.searchsorted(np.cumsum(w) / sum(w), luck[here]).clip(0, len(w) - 1)]
    k = np.clip(tall / np.percentile(hgt[here], 75), .85, 2.); hgt[here] *= 1 + (k - 1) * np.clip((60 - A[here, 3]) / 30, 0, 1)  # as tall as they looked, the map only knows the mean
    if thin <= .1 and tall >= 16 and shares.get('pine', 0) >= .6: low_ = here[(A[here, 3] < 60) & (hgt[here] < .7 * tall)]; hgt[low_] = tall * np.random.default_rng(int(s0)).uniform(.74, 1, len(low_))  # tall pines with nothing but grass under them
if FIELD_PINES: leafy[(leafy == 3) & (hgt >= 14)] = 14
# Trees somebody planted in a row along the road.
T_ = []
for s0, s1, side, off, step, kind, tall in NOTES['rows']:
    for s in np.arange(s0, s1, step):
        s += rng.uniform(-.4, .4); p = next((q for q in (beside(s, side, off + more_) for more_ in (0, .8, 1.6, 2.6, 3.6)) if not bare_.contains(Point(q))), None)
        if p is None: continue
        T_.append([*p, tall * rng.uniform(.85, 1.12), kind])
T_ = [[*t, 0] for t in T_ if not MORE.covers(int(rtree.query(t[:2])[1]) * ds)]
for s0, s1, side, off, step, kind, tall in MORE('rows'):
    if kind in GARDEN or bushy(kind, tall): continue  # these stand in the gardens, see roadside.py
    long = (s1 - s0) % L
    if FIELD_PINES and (kind == 'dense pine' or kind == 'pine' and tall <= 9): ALONE[kind] = 15
    elif FIELD_PINES and kind == 'pine' and tall <= 13: ALONE[kind] = 9  # not yet bare to the crown
    else: ALONE['pine'] = CODE['pine']; ALONE['dense spruce'] = 16
    if FIELD_PINES: ALONE['spruce'] = 14 if tall >= 14 else 3
    across = round(min(tall * .68, max(step * 2.2, 3.2)) if kind == 'dense spruce' else min(tall * .45, max(step * 2.2, 2)), 1) if FIELD_PINES else 0  # with its width a tree is known to have been seen
    for k in range(int(long // step) + 1): p = beside((s0 + k * step + rng.uniform(-.4, .4)) % L, side, off); T_.append([*p, tall * rng.uniform(.88, 1.1), ALONE[kind], across])
for s, side, off, kind, tall, wide in MORE('trees'):
    if FIELD_PINES and (kind == 'dense pine' or kind == 'pine' and tall <= 9): T_.append([*beside(s % L, side, off), max(tall, 1.5), 9 if kind == 'pine' and tall >= 5.5 else 15, wide]); continue  # a bare foot from 5.5 m on, unless it was seen dense
    if FIELD_PINES and kind.endswith('spruce') and tall >= 3.5: T_.append([*beside(s % L, side, off), tall, 16 if kind == 'dense spruce' or tall < 14 else 14, wide]); continue  # green down to the grass
    if kind not in (*GARDEN, 'dead') and not bushy(kind, tall) and tall >= (4.5 if kind in ('pine', 'spruce') else 2.5): T_.append([*beside(s % L, side, off), tall, ALONE[kind], wide])
for j in crossroads.load(R, D, lambda s: int(round(s / ds)) % len(R)): T_ += [[*j.xy((x, y)), tall, ALONE[kind], wide] for x, y, kind, tall, wide in j.q.get('trees', []) if kind not in GARDEN]
if FIELD_PINES:  # a low wood of them is no row of thin trees: they stand so close that one sees nothing between them
    ALONE['pine'] = CODE['pine']
    for s0, s1, side, off, kinds, tall, thick in MORE('woods'):
        if tall > 8 or max(kinds, key=kinds.get) != 'pine' or sum(v for k, v in kinds.items() if k in ('pine', 'spruce')) < .5 * sum(kinds.values()): continue
        step = max(1.6, tall * .55)
        for row in range(3): T_ += [[*beside((s0 + (k + .5 * (row % 2)) * step) % L, side, off + .3 * tall + row * step * .9), max(1.5, tall * (.8 + .08 * ((k * 7 + row * 3) % 5))), 15, tall * .75] for k in range(int(((s1 - s0) % L) // step))]
T_ = np.array(T_, float).reshape(-1, 5); gone = cKDTree(np.vstack([T_[:, :2], [1e9, 1e9]])).query(A[:, :2])[0] < 4.5; A, hgt, leafy = A[~gone], hgt[~gone], leafy[~gone]
wide = np.r_[np.zeros(len(A)), T_[:, 4]]; A = np.vstack([A, np.c_[T_[:, :3], rtree.query(T_[:, :2])[0]]]); hgt = np.r_[hgt, T_[:, 2]]; leafy = np.r_[leafy, T_[:, 3].astype('u1')]
# The edge of a noted wood stands where it was seen: two rows of trees where the map leaves a hole, and young ones between them where it was thick.
stand = cKDTree(A[:, :2]); E_ = []; own = np.random.default_rng(31)
for s0, s1, side, d, shares, tall, thick in MORE('woods'):
    kinds, w = zip(*sorted(shares.items())); w = np.array(w) / sum(w); long = (s1 - s0) % L
    deep = DEEP(d, tall, shares); behind = tuple((back, 4.6, 0) for back in (9.4, 14.4, 19.6, 25, 30.6, 36.4)) if deep else ((9.4, 4.8, 0), (14.4, 5, 0), (19.6, 5.2, 0)) if ON_BEHIND(s0 % L) else ()
    ends = [q for q in MORE('open') if q[2] == side and q[3] > d + 3]; farther = [q for q in MORE('woods') if q[2] == side and q[3] > d + 3]; within = lambda s, q: (s - q[0]) % L <= (q[1] - q[0]) % L
    for back, step, small in ((0, 4.4, 0), (4.6, 5.2, 0)) + (((.2, 3.4, 1),) if thick >= .45 else ()) + behind:
        for k in np.arange(own.uniform(0, step), long, step):
            s = (s0 + k + own.uniform(-.7, .7)) % L; off = max(d, 1.2) + back + own.uniform(.1, 2.2); p = beside(s, side, off)
            if back > 5 and not deep:  # as far in as it was seen to go, or as the map of heights knows of trees; not into the gap before another wood
                to = min([q[3] for q in ends + farther if within(s, q)] or [0])
                if off > to - 1 if to else C(p[0] + np.array([-3., 0, 3, 0, 0]), p[1] + np.array([0., -3, 0, 3, 0])).max() < 4: continue
            gap = 1.7 if small else 3.3
            if small and own.random() > thick or (bare if back > 5 else bare_).contains(Point(p)) or stand.query(p)[0] < gap or any((q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 < gap * gap for q in E_[-90:]): continue
            kind = CODE[own.choice(kinds, p=w)]
            if FIELD_PINES and kind in (0, 3): kind = (3 if own.random() < .65 else 15) if small else 14 if kind == 3 and tall >= 14 else kind  # under conifers grow young conifers, and the tall spruces of a wood are bare below
            E_.append([*p, own.uniform(2.4, 5.5) if small else tall * own.uniform(.78, 1.06), kind if not small or kind in (3, 4) or FIELD_PINES and kind == 15 else 3 if ON_BEHIND(s0 % L) and kind == 0 and own.random() < .6 else 1])
E_ = np.array(E_, float).reshape(-1, 4); log('edge of the woods', len(E_)); wide = np.r_[wide, np.zeros(len(E_))]; A = np.vstack([A, np.c_[E_[:, :3], rtree.query(E_[:, :2])[0]]]); hgt = np.r_[hgt, E_[:, 2]]; leafy = np.r_[leafy, E_[:, 3].astype('u1')]
far = np.ceil(map_coordinates(far4, [(HALF - A[:, 1]) / 4, (A[:, 0] + HALF) / 4], order=0) / 16).clip(0, 255); far[A[:, 3] < 45] = far[A[:, 3] < 45].clip(8)
row = np.zeros(len(A), TREE)
row['e'], row['n'], row['y'], row['h'], row['k'], row['f'] = np.round(A[:, 0] * PER), np.round(A[:, 1] * PER), np.round((bed(A[:, 0], A[:, 1], height_at(A[:, 0], A[:, 1])) - hmin) * 100), np.round(hgt * 6).clip(0, 255), leafy, far; row['w'] = np.round(wide * 10).clip(0, 255); row[by_square(row['e'], row['n'])].tofile(OUT + 'trees.bin')
log('trees', len(A), 'tops', npk, 'near', nn, 'within 60 m', int((A[:, 3] < 60).sum()), 'kinds', dict(zip(*(q.tolist() for q in np.unique(leafy, return_counts=True)))), 'height near the road', np.percentile(hgt[A[:, 3] < 40], [10, 50, 90]).round(1))

# ---------- things along the road
by = [s for s in roads if s['class'] in CLASSES and s['g'].distance(line) < 2]; tree = shapely.STRtree([s['g'] for s in by]); mids = shapely.points((R + np.roll(R, -1, 0)) / 2); name = []
for i_, p in enumerate(mids):
    c = tree.query(p.buffer(6)); heads = []
    for q in c:
        g = by[q]['g']; t = g.project(p); a, b = g.interpolate(max(0, t - 2)), g.interpolate(t + 2); v = np.array([b.x - a.x, b.y - a.y]); heads.append(g.distance(p) + 6 * (1 - abs(v @ D[i_]) / max(1e-6, np.hypot(*v))))
    name.append(by[c[int(np.argmin(heads))]]['name'] if len(c) else None)
streets, i0 = [], 0
for i_ in range(1, len(name) + 1):
    if i_ == len(name) or name[i_] != name[i0]:
        if (i_ - i0) * ds > 30 or not streets: streets.append([round(i0 * ds), name[i0]])
        i0 = i_
log('names on the map', streets)
fences = [{'k': t['class'], 'p': np.round(np.array(t['g'].simplify(.3).coords), 1).tolist()} for t in things if t['class'] in ('fence', 'hedge', 'wall') and t['g'].geom_type == 'LineString' and t['g'].distance(line) < 60]
json.dump({'half': HALF, 'step': STEP, 'inner': 1024, 'grid': n_, **({'near': {'every': fine.EVERY, 'side': fine.SIDE, 'at': fine.at}} if LARGE else {}), **({'per': PER} if PER != 5 else {}), 'hmin': round(hmin, 3), 'hscale': .01, 'sun': {'azimuth': math.degrees(az), 'elevation': ELEVATION}, 'river': {'level': round(hmin - 6, 2), 'rings': []}, 'ponds': ponds, **({'brooks': brooks} if brooks else {}), 'relief': relief, 'tiles': tiles, 'buildings': B,
           'roadHalf': np.maximum(left, right).round(2).tolist(), 'roadLeft': left.round(2).tolist(), 'roadRight': right.round(2).tolist(), 'streets': [], 'lamps': [], 'crossings': sorted([s for s in NOTES['crossings'] if not MORE.covers(s)] + MORE('crossings')), 'stops': [], 'fences': fences},  # streets, lamps and stops come from roadside.py
          open(OUT + 'world.json', 'w'), separators=(',', ':'), ensure_ascii=False); log('done', {q: os.path.getsize(OUT + q) // 1000 for q in sorted(os.listdir(OUT))})
