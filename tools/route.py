"""GPX + OpenStreetMap -> one closed centreline with smooth elevation, plus the July ghost.

Heart rate and everything outside the loop are deliberately left out of the output.
Usage: route.py ride.gpx data/raw/osm.json public/data/route.json
"""
import heapq, json, math, re, sys
from datetime import datetime
import numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.spatial import cKDTree
from geo import LAT0, LON0, to_xy

gpx, osm_path, out = sys.argv[1:4]
DS = 2.0  # metres between output points

pts = []
for m in re.finditer(r'<trkpt lat="([\d.]+)" lon="([\d.]+)">(.*?)</trkpt>', open(gpx).read(), re.S):
    b = m[3]
    ele = float(re.search(r'<ele>([-\d.]+)', b)[1])
    t = datetime.strptime(re.search(r'<time>(.*?)</time>', b)[1], '%Y-%m-%dT%H:%M:%SZ').timestamp()
    p = re.search(r'<power>([\d.]+)', b)
    pts.append((*to_xy(float(m[1]), float(m[2])), ele, t, float(p[1]) if p else 0.0))
P = np.array(pts)
D = np.r_[0, np.cumsum(np.hypot(*np.diff(P[:, :2], axis=0).T))]

# --- laps: passes through a gate on the north-west corner
gate = P[np.argmin(abs(D - 9070)), :2]
near = np.hypot(*(P[:, :2] - gate).T) < 25
hits, i = [], 0
while i < len(P):
    if near[i]:
        j = i
        while j < len(P) and near[j]:
            j += 1
        hits.append(i + int(np.argmin(np.hypot(*(P[i:j, :2] - gate).T))))
        i = j
    else:
        i += 1
print('laps:', len(hits) - 1)

# --- GPS average line, only used to pick the right roads and for elevation
N = 526
laps = []
for a, b in zip(hits, hits[1:]):
    s = np.linspace(D[a], D[b], N, endpoint=False)
    laps.append(np.c_[[np.interp(s, D[a:b + 1], P[a:b + 1, c]) for c in range(3)]].T)
gps = np.mean(laps, axis=0)

# --- route the GPS line over the OSM road graph
els = json.load(open(osm_path))['elements']
OK = {'unclassified', 'residential', 'tertiary', 'secondary', 'primary', 'primary_link', 'service', 'cycleway'}
tree = cKDTree(np.vstack([l[:, :2] for l in laps]))
pos, adj = {}, {}
for e in els:
    if e['type'] != 'way' or e.get('tags', {}).get('highway') not in OK:
        continue
    g = [to_xy(q['lat'], q['lon']) for q in e['geometry']]
    named = e['tags']['highway'] in ('unclassified', 'residential', 'tertiary', 'secondary', 'primary')
    dense = [g[0]]
    for u, v in zip(g, g[1:]):  # split long segments so "near GPS" can be judged locally
        n = max(1, int(math.dist(u, v) // 8))
        dense += [(u[0] + (v[0] - u[0]) * k / n, u[1] + (v[1] - u[1]) * k / n) for k in range(1, n + 1)]
    for u, v in zip(dense, dense[1:]):
        ku, kv = (round(u[0], 1), round(u[1], 1)), (round(v[0], 1), round(v[1], 1))
        L = math.dist(u, v)
        if L == 0:
            continue
        d = tree.query([(u[0] + v[0]) / 2, (u[1] + v[1]) / 2])[0]
        w = L * (1 + (d / 6) ** 2) * (1 if named else 1.6)
        adj.setdefault(ku, []).append((kv, w)); adj.setdefault(kv, []).append((ku, w))
        pos[ku], pos[kv] = u, v
nodes = list(pos)
nt = cKDTree(nodes)

def path(a, b):
    dist, prev, q = {a: 0}, {}, [(0, a)]
    while q:
        d, u = heapq.heappop(q)
        if u == b:
            break
        if d > dist[u]:
            continue
        for v, w in adj[u]:
            if d + w < dist.get(v, 1e18):
                dist[v] = d + w; prev[v] = u
                heapq.heappush(q, (d + w, v))
    r = [b]
    while r[-1] != a:
        r.append(prev[r[-1]])
    return r[::-1]

way = [nodes[nt.query(gps[k, :2])[1]] for k in range(0, N, 35)]
line = []
for a, b in zip(way, way[1:] + way[:1]):
    line += path(a, b)[:-1]
# drop out-and-back spurs created by a waypoint landing on a side road
changed = True
while changed:
    changed = False
    for k in range(len(line)):
        if line[k - 1] == line[(k + 1) % len(line)] and len(line) > 4:
            for q in sorted({k, (k + 1) % len(line)}, reverse=True):
                line.pop(q)
            changed = True
            break
L = np.array(line, float)

def resample(xy, ds):
    c = np.vstack([xy, xy[:1]])
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]
    n = int(round(s[-1] / ds))
    q = np.linspace(0, s[-1], n, endpoint=False)
    return np.c_[np.interp(q, s, c[:, 0]), np.interp(q, s, c[:, 1])], s[-1]

R, _ = resample(L, DS)
R = np.c_[gaussian_filter1d(R[:, 0], 3, mode='wrap'), gaussian_filter1d(R[:, 1], 3, mode='wrap')]  # round OSM corners (6 m)
R, length = resample(R, DS)
# start at the gate
R = np.roll(R, -int(np.argmin(np.hypot(*(R - gate).T))), axis=0)

# --- elevation: median of all lap samples close to each point, then smoothed
allp = np.vstack([P[a:b, :3] for a, b in zip(hits, hits[1:])])
at = cKDTree(allp[:, :2])
z = np.array([np.median(allp[at.query(r, k=12)[1], 2]) for r in R])
z = gaussian_filter1d(z, 12, mode='wrap')  # 24 m
off = np.hypot(*(R - gps[cKDTree(gps[:, :2]).query(R)[1], :2]).T)
grade = np.gradient(np.r_[z[-1], z, z[0]], length / len(R))[1:-1] * 100

# --- ghost: laps as distance along the route against time, power for the physics test
rt = cKDTree(R)
ghost = []
for a, b in zip(hits, hits[1:]):
    s = (D[a:b + 1] - D[a]) / (D[b] - D[a]) * length
    t = P[a:b + 1, 3] - P[a, 3]
    ghost.append({'time': int(t[-1]), 'avgPower': round(float(P[a:b, 4].mean())),
                  't': t.astype(int).tolist(), 's': np.round(s, 1).tolist(), 'w': P[a:b + 1, 4].astype(int).tolist()})
json.dump({'name': 'Valakampių žiedas', 'origin': [LAT0, LON0], 'length': round(length, 2), 'ds': length / len(R),
           'x': np.round(R[:, 0], 2).tolist(), 'n': np.round(R[:, 1], 2).tolist(), 'z': np.round(z, 3).tolist(),
           'ghost': ghost}, open(out, 'w'), separators=(',', ':'), ensure_ascii=False)
step = np.hypot(*(np.roll(R, -1, 0) - R).T)
print(f'length {length:.1f} m, points {len(R)}, ele {z.min():.1f}-{z.max():.1f}, climb {np.clip(np.diff(np.r_[z, z[0]]), 0, None).sum():.1f} m')
print(f'grade {grade.min():.1f}..{grade.max():.1f} %, offset from GPS mean {off.mean():.1f} max {off.max():.1f} m, step {step.min():.2f}-{step.max():.2f}, seam dz {abs(z[0]-z[-1]):.3f}')
print('lap times', [g['time'] for g in ghost], 'power', [g['avgPower'] for g in ghost])
