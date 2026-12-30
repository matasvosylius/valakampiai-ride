"""What people and animals leave in the fields beside a loop: hay bales, cows, storks, crows, a tractor, hunting towers, heaps of stones.

The fields and what grows in them were noted from the road (notes.json, `fields`). Where a cow or a bale stands in them is made up, but always
the same. The game leaves out whatever would stand in a tree, a house or another crop (src/world/life.ts). Runs in a second, after roadside.py:

    tools/.venv/bin/python tools/loop/life.py ruda
"""
import json, math, random
from common import OUT, facts, holds

route = json.load(open(OUT + 'route.json')); X, N, L = route['x'], route['n'], route['length']; ds = L / len(X)
world, streets = (json.load(open(OUT + p)) for p in ('world.json', 'streets.json')); notes = facts('notes.json', {})
HALF = {1: world['roadLeft'], -1: world['roadRight']}; out = []

def beside(s, side, off):
    """The place `off` metres from the asphalt on this side, and the way of the ride there."""
    i = int(round(s / ds)) % len(X); a, b = (i - 1) % len(X), (i + 1) % len(X); dx, dn = X[b] - X[a], N[b] - N[a]; l = math.hypot(dx, dn); dx, dn = dx / l, dn / l; d = side * (HALF[side][i] + off)
    return X[i] - dn * d, N[i] + dx * d, math.degrees(math.atan2(dx, dn))
def put(what, s, side, off, turn): e, n, way = beside(s, side, off); out.append([round(e, 1), round(n, 1), round((way + turn) % 360), what])

LOOKED = holds('signs', 'seen')  # somebody looked at every field there: bales, tractors, towers and heaps of stones would have been noted
fields = sorted((f for f in notes.get('fields', []) if f[1] - f[0] >= 40), key=lambda f: f[0]); mown = 0
for a, b, side, what in fields:
    r = random.Random(f'{a}{side}{what}'); long = b - a; seen = LOOKED((a + b) / 2)
    if what in ('grass', 'clover') and long >= 80:
        mown += 1
        if mown % 3 == 0 and not seen:  # baled: in rows, as the machine dropped them
            row, turn = r.uniform(24, 32), r.choice([0, 90])
            for k in range(int(long // row)):
                for j in range(4): put('bale', a + 14 + k * row + r.uniform(-5, 5), side, 26 + j * r.uniform(24, 31), turn + r.uniform(-14, 14))
        elif mown % 3 == 1:  # a pair of storks looks for frogs
            for _ in range(r.choice([1, 2, 2, 3])): put('stork', r.uniform(a + 15, b - 15), side, r.uniform(14, 42), r.uniform(0, 360))
        if mown % 5 == 2 and not seen:  # wrapped in film and set in a row along the edge of the field
            s, off = r.uniform(a + 10, max(a + 11, b - 25)), r.uniform(16, 24)
            for k in range(r.randint(6, 11)): put('film', s + k * 1.42, side, off, 90 + r.uniform(-3, 3))
    if what == 'pasture':
        for _ in range(max(6, min(13, int(long / 11)))): put(r.choice(['cow', 'cow', 'cow', 'red cow', 'lying cow']), r.uniform(a + 6, b - 6), side, 9 + 52 * r.random() ** 1.3, r.uniform(0, 360))
        put('trough', (a + b) / 2, side, 7.5, r.uniform(70, 110))
        for k in range(int(long // 7)): put('fence', a + k * 7, side, 5.6, 0)
        if long > 90: put('stork', (a + b) / 2 + 12, side, 20, r.uniform(0, 360))
    if what == 'ploughed' and long >= 60:
        flock, off = r.uniform(a + 20, b - 20), r.uniform(12, 40)
        for _ in range(r.randint(6, 15)): put('crow', flock + r.gauss(0, 7), side, max(7, off + r.gauss(0, 6)), r.uniform(0, 360))
        if long > 200 and r.random() < .5 and not seen: put('tractor', r.uniform(a + 60, b - 60), side, r.uniform(45, 80), r.choice([0, 180]) + r.uniform(-6, 6))
    if what in ('wheat', 'barley', 'rape', 'fallow', 'ploughed') and long >= 120 and r.random() < .42 and not seen: put('stones', r.uniform(a + 10, b - 10), side, r.uniform(9, 26), r.uniform(0, 360))
    if long >= 110 and r.random() < .30 and not seen: put('tower', r.choice([a + 8, b - 8]), side, r.uniform(34, 70), 180 if side > 0 else 0)
streets['life'] = out
json.dump(streets, open(OUT + 'streets.json', 'w'), separators=(',', ':'), ensure_ascii=False)
print('life', {k: sum(q[3] == k for q in out) for k in sorted({q[3] for q in out})})
