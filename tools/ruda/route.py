"""Public junctions + the open road map + open terrain -> the closed centre line of the Kazlų Rūda loop.

Nobody's ride is in here: the way round is given by the corners it goes through. Writes public/data/ruda/route.json.
"""
import heapq, json, math, os
from common import *
from scipy.ndimage import gaussian_filter1d
from scipy.spatial import cKDTree
from shapely.geometry import LineString

DS = 2.0  # metres between output points
# From the middle of Kazlų Rūda north past Jūrė, west to Judrarūdė, down through Bagotoji to Bartininkai, and back east.
VIA = [(54.75394, 23.49707), (54.75618, 23.49658), (54.76656, 23.48941), (54.77933, 23.49006), (54.79439, 23.49274), (54.80676, 23.4718), (54.81012, 23.45352), (54.81276, 23.43468),
       (54.79917, 23.41368), (54.78333, 23.3757), (54.76094, 23.35526), (54.7459, 23.34626), (54.73288, 23.34087), (54.73495, 23.36426), (54.74167, 23.41041), (54.75003, 23.45687),
       (54.75053, 23.48684), (54.75152, 23.49176), (54.75254, 23.49572), (54.75355, 23.49556)]
WEIGHT = {'secondary': 1, 'tertiary': 1, 'residential': 1.3, 'unclassified': 1.6}

adj = {}
for r in load('segment'):
    if r['subtype'] != 'road' or r['class'] not in WEIGHT: continue
    g = [(round(x, 1), round(y, 1)) for x, y in r['g'].coords]
    for u, v in zip(g, g[1:]):
        if u != v: w = math.dist(u, v) * WEIGHT[r['class']]; adj.setdefault(u, []).append((v, w)); adj.setdefault(v, []).append((u, w))
nodes = list(adj); near = cKDTree(nodes)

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
line = [p for a, b in zip(via, via[1:] + via[:1]) for p in path(a, b)[:-1]]
assert len(set(line)) == len(line), 'the way goes over itself'

def resample(xy, ds):
    c = np.vstack([xy, xy[:1]]); s = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]; q = np.linspace(0, s[-1], int(round(s[-1] / ds)), endpoint=False)
    return np.c_[np.interp(q, s, c[:, 0]), np.interp(q, s, c[:, 1])], s[-1]
R, _ = resample(np.array(line), 1.0)
# The map draws a bend as a few straight pieces. A driver's line through it is round: by a few metres at a corner in town, more on the open road.
soft = [np.c_[[gaussian_filter1d(R[:, k], w, mode='wrap') for k in (0, 1)]].T for w in (4, 14)]
tight = gaussian_filter1d((np.hypot(*(soft[1] - R).T) > .9).astype(float), 25, mode='wrap')[:, None]
f = np.clip(tight * 4, 0, 1); R = soft[1] * (1 - f) + soft[0] * f
R, length = resample(R, DS)

# Height: the surveys are coarse and a road is even, so nothing shorter than some 300 m is believed.
z = gaussian_filter1d(Ground()(*R.T), 80, mode='wrap')
grade = np.gradient(np.r_[z[-1], z, z[0]], length / len(R))[1:-1] * 100

os.makedirs(OUT, exist_ok=True)
json.dump({'name': 'Kazlų Rūdos žiedas', 'origin': [LAT0, LON0], 'length': round(length, 2), 'ds': length / len(R), 'x': np.round(R[:, 0], 2).tolist(), 'n': np.round(R[:, 1], 2).tolist(),
           'z': np.round(z, 3).tolist(), 'ghost': []}, open(OUT + 'route.json', 'w'), separators=(',', ':'), ensure_ascii=False)
off = LineString(line + line[:1]); o = shapely.distance(off, shapely.points(R))
turn = np.abs(np.diff(np.unwrap(np.arctan2(*np.diff(np.vstack([R, R[:6]]), axis=0)[:, ::-1].T)))); r_ = 5 * DS / np.convolve(turn, np.ones(5), 'same').clip(1e-6)
print(f'length {length:.0f} m, {len(R)} points, {z.min():.1f}-{z.max():.1f} m, climb {np.clip(np.diff(np.r_[z, z[0]]), 0, None).sum():.0f} m, grade {grade.min():.1f}..{grade.max():.1f} %, off the map line {o.mean():.2f} at most {o.max():.1f} m, tightest bend {r_.min():.0f} m at {r_.argmin() * DS:.0f}')
