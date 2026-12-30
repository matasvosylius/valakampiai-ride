"""Public junctions + the open road map + open terrain -> the centre line of a loop, or of a way from one place to another.

Nobody's ride is in here: the way round is given by the corners it goes through. Writes public/data/<loop>/route.json.
"""
import heapq, json, math, os
from common import *
from scipy.ndimage import distance_transform_edt, gaussian_filter1d
from scipy.spatial import cKDTree

DS = 2.0  # metres between output points
VIA = ABOUT['via']
WEIGHT = {'secondary': 1, 'tertiary': 1, 'residential': 1.3, 'unclassified': 1.6, **ABOUT.get('weight', {})}
ALSO = set(ABOUT.get('also', []))  # single ways of the open map, whatever their class: a bike path, and the few metres that lead onto it

def closed_ways(r):
    """Which way round a road may not be driven, so that the loop keeps to its own side of a road in two halves. With "ways": "driven"."""
    return {w.get('heading') for a in r['access_restrictions'] or [] if a['access_type'] == 'denied' for w in [a.get('when') or {}] if w.get('heading') and not w.get('mode') and not w.get('during')}
adj = {}
for r in load('segment'):
    if r['subtype'] != 'road' or r['class'] not in WEIGHT and r['id'] not in ALSO: continue
    g = [(round(x, 1), round(y, 1)) for x, y in r['g'].coords]; shut = closed_ways(r) if ABOUT.get('ways') == 'driven' else ()
    for u, v in zip(g, g[1:]):
        if u != v: w = math.dist(u, v) * (.9 if r['id'] in ALSO else WEIGHT[r['class']]); adj.setdefault(u, []).extend([(v, w)] * ('forward' not in shut)); adj.setdefault(v, []).extend([(u, w)] * ('backward' not in shut))
nodes = list(adj); near = cKDTree(nodes)
for link in ABOUT.get('links', []):  # a crossing for bikes and the like, that is no road in the open map: from one of its points to another
    p = [nodes[near.query(to_xy(*link[0]))[1]], *[tuple(float(v) for v in np.round(to_xy(*q), 1)) for q in link[1:-1]], nodes[near.query(to_xy(*link[-1]))[1]]]
    for u, v in zip(p, p[1:]): adj.setdefault(u, []).append((v, math.dist(u, v)))

def path(a, b):
    dist, prev, q = {a: 0}, {}, [(0, a)]
    while q:
        d, u = heapq.heappop(q)
        if u == b: break
        if d > dist[u]: continue
        for v, w in adj[u]:
            if d + w < dist.get(v, 1e18): dist[v] = d + w; prev[v] = u; heapq.heappush(q, (d + w, v))
    r = [b]
    while r[-1] != a: r.append(prev[r[-1]])
    return r[::-1]

via = [nodes[near.query(to_xy(*p))[1]] for p in VIA]
line = [p for a, b in zip(via, via[1:] + via[:1]) for p in path(a, b)[:-1]] if not OPEN else [p for a, b in zip(via, via[1:]) for p in path(a, b)[:-1]] + via[-1:]
assert len(set(line)) == len(line), 'the way goes over itself'

def resample(xy, ds):
    c = xy if OPEN else np.vstack([xy, xy[:1]]); s = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]; q = np.linspace(0, s[-1], int(round(s[-1] / ds)), endpoint=False)
    return np.c_[np.interp(q, s, c[:, 0]), np.interp(q, s, c[:, 1])], s[-1]
R, _ = resample(np.array(line), 1.0)
for la, lo, radius in ABOUT.get('rounded', []):  # corners the map draws as a point, where the real road turns in a wider arc
    i = int(np.hypot(*(R - to_xy(la, lo)).T).argmin()); far = lambda k: R[(i + k) % len(R)]; a, b = (v / np.hypot(*v) for v in (far(0) - far(-25), far(25) - far(0))); half = np.arccos(np.clip(a @ b, -1, 1)) / 2; k = int(round(radius * np.tan(half)))
    p, q = far(-k), far(k); c = p + a * np.dot(q - p, a - b * (a @ b)) / (1 - (a @ b) ** 2); u = np.linspace(0, 1, 2 * k + 1)[1:-1, None]; w = np.cos(half)
    arc = ((1 - u) ** 2 * p + 2 * w * u * (1 - u) * c + u * u * q) / ((1 - u) ** 2 + 2 * w * u * (1 - u) + u * u); R = np.roll(np.vstack([np.roll(R, k - 1 - i, 0)[2 * k - 1:], arc]), i + k, 0)
    print(f'rounded at {la}, {lo}: turns {math.degrees(2 * half):.0f} degrees, the corner is cut by {np.hypot(*(arc - c).T).min():.1f} m')
# The map draws a bend as a few straight pieces. A driver's line through it is round: by a few metres at a corner in town, more on the open road.
soft = [np.c_[[gaussian_filter1d(R[:, k], w, mode=ENDS) for k in (0, 1)]].T for w in (4, 14)]
tight = gaussian_filter1d((np.hypot(*(soft[1] - R).T) > .9).astype(float), 25, mode=ENDS)[:, None]
f = np.clip(tight * 4, 0, 1); R = soft[1] * (1 - f) + soft[0] * f
R, length = resample(R, DS)
if 'start' in ABOUT: R = np.roll(R, -int(np.hypot(*(R - to_xy(*ABOUT['start'])).T).argmin()), 0)  # metre 0, wherever the list of places begins

# Height: the surveys are coarse and a road is even, so nothing shorter than some 300 m is believed, or some 80 m where the land is known better.
def over(h):
    """The surveys look through a long bridge and see the river under it: from bank to bank the road goes straight across."""
    s = np.arange(len(R)) * length / len(R)
    for a, b in BRIDGES: k = (s > a - BANK) & (s < b + BANK); h[k] = np.interp(s[k], [a - BANK, b + BANK], np.interp([a - BANK, b + BANK], s, h))
    return h
def long_bridges(least=60):
    way = whole(R); near = way.buffer(3); k = per_metre(R, length); out = []
    for r in load('segment'):
        if r['subtype'] != 'road' or r['class'] not in WEIGHT or not r['road_flags'] or r['g'].distance(way) > 2 or r['g'].intersection(near).length < .7 * r['g'].length: continue
        for f in r['road_flags']:
            if 'is_bridge' in f['values']: out.append(sorted(way.project(r['g'].interpolate(t, normalized=True)) / k for t in f.get('between') or (0, 1)))
    return [q for q in sorted(out) if q[1] - q[0] >= least]
BRIDGES, BANK = long_bridges() if ABOUT.get('bridges') == 'level' else [], 35
sharp = sharpness(np.arange(len(R)) * DS, length); z = np.zeros(len(R))
if sharp.max() > 0: z += sharp * gaussian_filter1d(over(Land()(*R.T)) + seen_hills(*R.T, R, DS), 20 / DS, mode=ENDS)
if sharp.min() < 1: z += (1 - sharp) * gaussian_filter1d(over(Ground()(*R.T)), 80, mode=ENDS)
if 'like' in ABOUT:  # where another loop takes the same road, its heights have been held against the real road already
    q = json.load(open(f"public/data/{ABOUT['like']}/route.json")); la, lo = q['origin']; theirs = whole(np.c_[to_xy(la + np.array(q['n']) / KY, lo + np.array(q['x']) / (111320 * math.cos(math.radians(la))))])
    p = shapely.points(R); shared = shapely.distance(theirs, p) < 1.5; w = np.clip(distance_transform_edt(shared) * DS / 200, 0, 1); w = w * w * (3 - 2 * w)
    z = z * (1 - w) + w * np.interp(shapely.line_locate_point(theirs, p), np.arange(len(q['z'])) * q['ds'], q['z']); print(f"{shared.sum() * DS:.0f} m of it are as high as in {ABOUT['like']}")
grade = (np.gradient(z, length / len(R)) if OPEN else np.gradient(np.r_[z[-1], z, z[0]], length / len(R))[1:-1]) * 100
lines = {'open': [round(whole(R).project(shapely.Point(to_xy(*p))) / per_metre(R, length), 1) for p in ABOUT['open']]} if OPEN else {}

os.makedirs(OUT, exist_ok=True)
json.dump({'name': ABOUT['name'], 'origin': [LAT0, LON0], 'length': round(length, 2), 'ds': length / len(R), **lines, 'x': np.round(R[:, 0], 2).tolist(), 'n': np.round(R[:, 1], 2).tolist(),
           'z': np.round(z, 3).tolist(), 'ghost': []}, open(OUT + 'route.json', 'w'), separators=(',', ':'), ensure_ascii=False)
off = whole(np.array(line)); o = shapely.distance(off, shapely.points(R))
turn = np.abs(np.diff(np.unwrap(np.arctan2(*np.diff(R if OPEN else np.vstack([R, R[:6]]), axis=0)[:, ::-1].T)))); r_ = 5 * DS / np.convolve(turn, np.ones(5), 'same').clip(1e-6)
print(f'length {length:.0f} m, {len(R)} points, {z.min():.1f}-{z.max():.1f} m, climb {np.clip(np.diff(z if OPEN else np.r_[z, z[0]]), 0, None).sum():.0f} m, grade {grade.min():.1f}..{grade.max():.1f} %, off the map line {o.mean():.2f} at most {o.max():.1f} m, tightest bend {r_.min():.0f} m at {r_.argmin() * DS:.0f}', *([f"start line at {lines['open'][0]} m, finish line at {lines['open'][1]} m"] if OPEN else []), *[f'bridge {a:.0f}-{b:.0f} m, {np.interp(a, np.arange(len(R)) * DS, z):.1f} m to {np.interp(b, np.arange(len(R)) * DS, z):.1f} m high' for a, b in BRIDGES])
