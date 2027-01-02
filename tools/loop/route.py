"""Public junctions + the open road map + open terrain -> the closed centre line of a loop.

Nobody's ride is in here: the way round is given by the corners it goes through. Writes public/data/<loop>/route.json.
"""
import heapq, json, math, os
from common import *
from scipy.ndimage import gaussian_filter1d
from scipy.spatial import cKDTree
from shapely.geometry import LineString

DS = 2.0  # metres between output points
VIA = ABOUT['via']
WEIGHT = {'secondary': 1, 'tertiary': 1, 'residential': 1.3, 'unclassified': 1.6, **ABOUT.get('weight', {})}
ALSO = set(ABOUT.get('also', []))  # single ways of the open map, whatever their class: a bike path, and the few metres that lead onto it

adj, ways = {}, {}  # `ways`: which of them a piece belongs to
for r in load('segment'):
    if r['subtype'] != 'road' or r['class'] not in WEIGHT and r['id'] not in ALSO: continue
    g = [(round(x, 1), round(y, 1)) for x, y in r['g'].coords]
    for u, v in zip(g, g[1:]):
        if u != v: w = math.dist(u, v) * (.9 if r['id'] in ALSO else WEIGHT[r['class']]); adj.setdefault(u, []).append((v, w)); adj.setdefault(v, []).append((u, w)); ways[u, v] = ways[v, u] = r['id']
nodes = list(adj); near = cKDTree(nodes)

def path(a, b, roads=False):
    """The shortest way; `roads`: without those single ones."""
    dist, prev, q = {a: 0}, {}, [(0, a)]
    while q:
        d, u = heapq.heappop(q)
        if u == b: break
        if d > dist[u]: continue
        for v, w in adj[u]:
            if roads and ways[u, v] in ALSO: continue
            if d + w < dist.get(v, 1e18): dist[v] = d + w; prev[v] = u; heapq.heappush(q, (d + w, v))
    r = [b]
    while r[-1] != a: r.append(prev[r[-1]])
    return r[::-1]

via = [nodes[near.query(to_xy(*p))[1]] for p in VIA]
line = [p for a, b in zip(via, via[1:] + via[:1]) for p in path(a, b)[:-1]]
assert len(set(line)) == len(line), 'the way goes over itself'

def resample(xy, ds):
    c = np.vstack([xy, xy[:1]]); s = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]; q = np.linspace(0, s[-1], int(round(s[-1] / ds)), endpoint=False)
    return np.c_[np.interp(q, s, c[:, 0]), np.interp(q, s, c[:, 1])], s[-1]
R, _ = resample(np.array(line), 1.0)
for la, lo, radius in ABOUT.get('rounded', []):  # corners the map draws as a point, where the real road turns in a wider arc
    i = int(np.hypot(*(R - to_xy(la, lo)).T).argmin()); far = lambda k: R[(i + k) % len(R)]; a, b = (v / np.hypot(*v) for v in (far(0) - far(-25), far(25) - far(0))); half = np.arccos(np.clip(a @ b, -1, 1)) / 2; k = int(round(radius * np.tan(half)))
    p, q = far(-k), far(k); c = p + a * np.dot(q - p, a - b * (a @ b)) / (1 - (a @ b) ** 2); u = np.linspace(0, 1, 2 * k + 1)[1:-1, None]; w = np.cos(half)
    arc = ((1 - u) ** 2 * p + 2 * w * u * (1 - u) * c + u * u * q) / ((1 - u) ** 2 + 2 * w * u * (1 - u) + u * u); R = np.roll(np.vstack([np.roll(R, k - 1 - i, 0)[2 * k - 1:], arc]), i + k, 0)
    print(f'rounded at {la}, {lo}: turns {math.degrees(2 * half):.0f} degrees, the corner is cut by {np.hypot(*(arc - c).T).min():.1f} m')
# The map draws a bend as a few straight pieces. A driver's line through it is round: by a few metres at a corner in town, more on the open road.
soft = [np.c_[[gaussian_filter1d(R[:, k], w, mode='wrap') for k in (0, 1)]].T for w in (4, 14)]
tight = gaussian_filter1d((np.hypot(*(soft[1] - R).T) > .9).astype(float), 25, mode='wrap')[:, None]
f = np.clip(tight * 4, 0, 1); R = soft[1] * (1 - f) + soft[0] * f
R, length = resample(R, DS)

# Height: the surveys are coarse and a road is even, so nothing shorter than some 300 m is believed, or some 80 m where the land is known better.
sharp = sharpness(np.arange(len(R)) * DS, length); z = np.zeros(len(R))
if sharp.max() > 0: z += sharp * gaussian_filter1d(Land()(*R.T) + seen_hills(*R.T, R, DS), 20 / DS, mode='wrap')
if sharp.min() < 1: z += (1 - sharp) * (gaussian_filter1d(Ground()(*R.T), 80, mode='wrap') + seen_hills(*R.T, R, DS))
for s, _, *more in facts('notes.json', {}).get('humps', []):  # a flat hump that is noted with its height: the road goes up its ramps, 1.5 m long, and down again
    if len(more) > 1: z += more[1] * np.clip(1 - (np.abs((np.arange(len(R)) * length / len(R) - s + length / 2) % length - length / 2) - more[0]) / 1.5, 0, 1)
grade = np.gradient(np.r_[z[-1], z, z[0]], length / len(R))[1:-1] * 100

# Where the loop follows a path for bikes: the road beside it, which the cars keep to, point by point beside those of the loop.
def road_beside(a, b):
    """The road from one end of a path to the other, `a` and `b` being places in `line`: where cars are while a bike is at each point of the loop. In between both get on evenly from one place to the next that lie side by side."""
    n = len(line); road = LineString(path(line[a % n], line[b % n], True)); i0, i1 = (int(np.hypot(*(R - line[k % n]).T).argmin()) for k in (a, b)); i1 += len(R) * (i1 < i0)
    k = np.arange(i0, i1 + 1); m = shapely.line_locate_point(road, shapely.points(R[k % len(R)])); m[0], m[-1] = 0, road.length; m = gaussian_filter1d(np.maximum.accumulate(m), 12, mode='nearest')
    ends = np.minimum(np.arange(len(k)), np.arange(len(k))[::-1]); f = np.clip(ends / 40, 0, 1); m = m * f + np.linspace(0, road.length, len(k)) * (1 - f); m[0], m[-1] = 0, road.length; m = np.maximum.accumulate(m)
    p = shapely.get_coordinates(shapely.line_interpolate_point(road, m)); p = gaussian_filter1d(p, 2, axis=0, mode='nearest'); p[0], p[-1] = R[i0 % len(R)], R[i1 % len(R)]
    noted = [(int(round(s / DS)) - i0, far) for s, far in facts('seen.json', {}).get('beside off', []) if i0 < s / DS < i1]; nearer = []
    if noted:  # seen to run closer to the path than the open map has it, or farther off
        gap = np.hypot(*(p - R[k % len(R)]).T); nearer = [[int(q), 0 if far is None else round(float(gap[q] - far), 2)] for q, far in noted]; p = p - (p - R[k % len(R)]) / np.maximum(gap, .1)[:, None] * gaussian_filter1d(np.interp(np.arange(len(k)), *zip([0, 0], *nearer, [len(k) - 1, 0])), 6, mode='nearest')[:, None]  # no kinks where one noted place follows another
    # How high it lies, and how deep the ditch between the two is: as noted, else as deep as such ditches are there. None where loop.json says so, nor where a brook goes through.
    told = [(s / DS - i0, up) for s, up in facts('seen.json', {}).get('beside level', [])]; soft = lambda v, w: gaussian_filter1d(v, w, mode='nearest'); up = soft(np.interp(np.arange(len(k)), *zip(*told)), 10) if told else np.zeros(len(k)); high = z[k % len(R)]; high = high + (soft(high + up, 4) - high) * np.clip(ends / 10, 0, 1)
    left = (p[len(k) // 2] - R[k[len(k) // 2] % len(R)]) @ np.array([[0, -1], [1, 0]]) @ (R[(k[len(k) // 2] + 1) % len(R)] - R[k[len(k) // 2] % len(R)]) > 0; deep = np.full(len(k), .6)
    for s0, s1, side, _, _, d in facts('notes.json', {}).get('verge', []):
        if (side > 0) == left and d >= .15: deep[(k * DS >= s0) & (k * DS < s1)] = min(1, .5 + d)
    for a, b in ABOUT.get('beside flat', []): deep[(k * DS >= a) & (k * DS < b)] = 0
    print(f'path from {i0 * DS:.0f} to {i1 * DS:.0f}: the road beside it is {road.length:.0f} m long, {np.median(np.hypot(*(p - R[k % len(R)]).T)):.1f} m away, at most {np.hypot(*(p - R[k % len(R)]).T).max():.1f}')
    return {'from': int(i0), 'half': facts('seen.json', {}).get('beside', [3.5])[0], 'x': np.round(p[:, 0], 2).tolist(), 'n': np.round(p[:, 1], 2).tolist(), 'z': np.round(high, 3).tolist(), 'deep': np.round(soft(deep, 4), 2).tolist(), **({'nearer': nearer} if nearer else {}), **({'isles': isles} if (isles := facts('seen.json', {}).get('beside isles', [])) else {})}
on = [ways[u, v] in ALSO for u, v in zip(line, line[1:] + line[:1])]; beside, k = [], 0
while k < len(on):
    e = k
    while e < len(on) and on[e]: e += 1
    if e > k and sum(math.dist(line[q], line[(q + 1) % len(line)]) for q in range(k, e)) > 300: beside.append(road_beside(k, e))
    k = e + 1

os.makedirs(OUT, exist_ok=True)
json.dump({'name': ABOUT['name'], 'origin': [LAT0, LON0], 'length': round(length, 2), 'ds': length / len(R), 'x': np.round(R[:, 0], 2).tolist(), 'n': np.round(R[:, 1], 2).tolist(),
           'z': np.round(z, 3).tolist(), 'ghost': [], **({'beside': beside} if beside else {})}, open(OUT + 'route.json', 'w'), separators=(',', ':'), ensure_ascii=False)
off = LineString(line + line[:1]); o = shapely.distance(off, shapely.points(R))
turn = np.abs(np.diff(np.unwrap(np.arctan2(*np.diff(np.vstack([R, R[:6]]), axis=0)[:, ::-1].T)))); r_ = 5 * DS / np.convolve(turn, np.ones(5), 'same').clip(1e-6)
print(f'length {length:.0f} m, {len(R)} points, {z.min():.1f}-{z.max():.1f} m, climb {np.clip(np.diff(np.r_[z, z[0]]), 0, None).sum():.0f} m, grade {grade.min():.1f}..{grade.max():.1f} %, off the map line {o.mean():.2f} at most {o.max():.1f} m, tightest bend {r_.min():.0f} m at {r_.argmin() * DS:.0f}')
