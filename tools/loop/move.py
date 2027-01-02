"""Move the finished files of a loop into the coordinates of another one that it shares a road with, so that join.py can put the two together.

    tools/.venv/bin/python tools/loop/move.py bezdonys-own [folder]

"moved" in loop.json names the loop; "middle" and "half" are those of the other one. No open data is needed for it, only what the tools have made of that: every place goes over
by its latitude and longitude. Along the road everything keeps its metres. Run it right after the loop itself was built (world.py to life.py), as join.py writes into the same
folder; or name another folder where the files lie as they were built.

Outputs: in public/data/<loop> all files of a loop, like those of a large map (near.bin); overview.json and far.bin of the loop's view from above.
"""
import functools, json, math, sys
from common import *
from PIL import Image
from scipy.spatial import cKDTree
print = functools.partial(print, flush=True)

FROM = (sys.argv[1].rstrip('/') if len(sys.argv) > 1 else f"public/data/{ABOUT['moved']}") + '/'; os.makedirs(OUT, exist_ok=True)
read = lambda name: json.load(open(FROM + name)); route, world, streets = read('route.json'), read('world.json'), read('streets.json')
LA, LO = route['origin']; KO = 111320 * math.cos(math.radians(LA)); assert (LA, LO) != (LAT0, LON0), 'these files are in the coordinates of the other loop already: build the loop anew first'
def to(p):
    """A place of the loop as it was built, or a list of them, in the coordinates of the other one."""
    p = np.asarray(p, float); return np.stack([(p[..., 0] / KO + LO - LON0) * KX, p[..., 1] + (LA - LAT0) * KY], -1)
def fro(x, n): return ((x / KX + LON0) - LO) * KO, n - (LA - LAT0) * KY
xy = lambda p: to(p).round(2).tolist()
R = to(np.c_[route['x'], route['n']]); line = shapely.LineString(np.vstack([R, R[:1]])); HALF, STEP = ABOUT['half'], world['step']; assert LARGE and np.abs(R).max() < HALF - 600
json.dump({**route, 'origin': [LAT0, LON0], 'x': R[:, 0].round(2).tolist(), 'n': R[:, 1].round(2).tolist()}, open(OUT + 'route.json', 'w'), separators=(',', ':'), ensure_ascii=False)

# ---------- heights, and the blocks near the road
GRID, was = 2 * HALF // STEP + 1, world['half']; ax = np.arange(GRID) * STEP - HALF; X, Y = np.meshgrid(ax, -ax); u, v = fro(X, Y); H = np.fromfile(FROM + 'height.bin', '<u2').reshape(world['grid'], -1).astype(float)
h = np.round(map_coordinates(H, [(was - v) / STEP, (u + was) / STEP], order=1, mode='nearest')).astype('<u2')
fine = Fine.beside(cKDTree(R).query(np.c_[X.ravel(), Y.ravel()], distance_upper_bound=600)[0].reshape(X.shape), STEP); fine.write(h)

# ---------- pictures in squares
def squares(t, near):
    cols = 2 * HALF // t['size']; at = [r * cols + c for r in range(cols) for c in range(cols) if near(shapely.box(c * t['size'] - HALF, HALF - (r + 1) * t['size'], (c + 1) * t['size'] - HALF, HALF - r * t['size']))]
    return {**t, 'cols': cols, 'x0': -HALF, 'n1': HALF, 'at': at, 'down': math.ceil(len(at) / t['across'])}
def sheet(name, t, tn, empty=None, steps=(), scale=1):
    """A picture in squares: read wherever the new points lie on the old ones. Where there was no square it takes the nearest point there is, or `empty`. `steps`: channels that count kinds of something, where nothing lies between two values."""
    im = np.asarray(Image.open(FROM + name)); px, rim = t['px'] // scale, 0 if scale > 1 else t['rim']; full = px + 2 * rim; cell = t['size'] / px; size = t['size']; number = {q: i for i, q in enumerate(t['at'])}
    centre = lambda q: (t['x0'] + (q % t['cols'] + .5) * size, t['n1'] - (q // t['cols'] + .5) * size); tree = cKDTree([centre(q) for q in t['at']]); out = np.zeros((tn['down'] * full, tn['across'] * full, 3), 'u1'); off = (np.arange(full) - rim + .5) * cell; bare = []
    for k, q in enumerate(tn['at']):
        r, c = divmod(q, tn['cols']); U, V = fro(*np.meshgrid(tn['x0'] + c * size + off, tn['n1'] - r * size - off)); cc, rr = np.floor((U - t['x0']) / size).astype(int), np.floor((t['n1'] - V) / size).astype(int); best = np.zeros((full, full, 3)); none = np.ones((full, full), bool)
        for a, b in {*zip(rr.ravel().tolist(), cc.ravel().tolist())}:
            m = (rr == a) & (cc == b); i = number.get(a * t['cols'] + b) if 0 <= b < t['cols'] and a >= 0 else None
            if i is None:
                if empty is not None: best[m] = empty; continue
                i = int(tree.query((t['x0'] + (b + .5) * size, t['n1'] - (a + .5) * size))[1])
            else: none[m] = False
            x, n = centre(t['at'][i]); j, l = divmod(i, t['across']); part = im[j * full:(j + 1) * full, l * full:(l + 1) * full]; at = [((n + size / 2 - V[m]) / cell - .5 + rim).clip(0, full - 1), ((U[m] - x + size / 2) / cell - .5 + rim).clip(0, full - 1)]
            best[m] = np.stack([map_coordinates(part[..., z].astype(float), at, order=0 if z in steps else 1, mode='nearest') for z in range(3)], -1)
        r_, c_ = divmod(k, tn['across']); out[r_ * full:(r_ + 1) * full, c_ * full:(c_ + 1) * full] = np.round(best); bare.append(none.all())
    Image.fromarray(out).save(OUT + name, optimize=True); return bare
t = world['tiles']; tiles = squares(t, lambda b: b.distance(line) < 190)
sheet('ground.png', t, tiles); sheet('sun.png', t, tiles, steps=(2,)); sheet('land.png', t, tiles); sheet('wood.png', t, tiles, steps=(2,), scale=4)
im = np.asarray(Image.open(FROM + 'wide.png')); m = 2 * was / len(im); k = 2 * HALF // 12; e = (np.arange(k) + .5) * 12 - HALF; u, v = fro(*np.meshgrid(e, -e)); at = [(was - v) / m - .5, (u + was) / m - .5]
Image.fromarray(np.dstack([map_coordinates(im[..., z], at, order=int(z == 1), mode='nearest') for z in range(3)])).save(OUT + 'wide.png', optimize=True)
t = streets['tiles']; old = shapely.STRtree([shapely.Polygon(to([(x, n), (x + 32, n), (x + 32, n - 32), (x, n - 32)])) for x, n in ((t['x0'] + q % t['cols'] * 32, t['n1'] - q // t['cols'] * 32) for q in t['at'])]); assert t['size'] == 32
held = lambda b: len(old.query(b.buffer(-.01), predicate='intersects')) > 0; paved = squares(t, lambda b: b.distance(line) < 1500 and held(b)); bare = sheet('streets.png', t, paved, empty=0)
print('squares of ground', len(tiles['at']), 'before', len(world['tiles']['at']), 'of streets', len(paved['at']), 'before', len(t['at'])); assert not any(bare)

# ---------- trees, and which squares can be seen from where
T = np.fromfile(FROM + 'trees.bin', TREE); per = world.get('per', 5); p = np.c_[T['e'], T['n']] / per; q = np.round(to(p) * PER); square = lambda p, half: (np.floor((half - p[:, 1]) / 64) * (2 * half // 64) + np.floor((p[:, 0] + half) / 64)).astype(int)
T['e'], T['n'] = q.T; then, now = square(p, was), square(q / PER, HALF); moved = {}
for a in np.unique(then): n, c = np.unique(now[then == a], return_counts=True); moved[int(a)] = n[c > .03 * c.sum()]  # not for the sake of two or three trees
T[by_square(T['e'], T['n'])].tofile(OUT + 'trees.bin'); v = np.fromfile(FROM + 'views.bin', '<u2'); o, out, many = 0, [], []
while o < len(v): got = [moved[q] for q in v[o + 1:o + 1 + int(v[o])].tolist() if q in moved]; got = np.unique(np.concatenate(got)) if got else []; many.append((int(v[o]), len(got))); out += [len(got), *got]; o += int(v[o]) + 1
np.array(out).astype('<u2').tofile(OUT + 'views.bin'); print('trees', len(T), 'squares in sight of a stretch, before and now', np.mean(many, 0).round())

# ---------- everything that is told in words and numbers
def each(key, f): return lambda d: {**d, **({key: f(d[key])} if key in d else {})}
first = lambda q: [*xy(q[:2]), *q[2:]]; way = lambda q: xy(np.asarray(q)[:, :2]) if len(q[0]) == 2 else [[*xy(r[:2]), *r[2:]] for r in q]; at_ = lambda *ks: lambda q: [xy(v) if k in ks else v for k, v in enumerate(q)]; ends = lambda q: [*xy(q[:2]), *xy(q[2:4]), *q[4:]]
same = lambda q: q
def paving(q):
    """Its pieces are in centimetres from a whole metre."""
    o = np.round(to(q['o'])).astype(int); return {**q, 'o': o.tolist(), 'p': [np.round((to(np.reshape(p, (-1, 2)) / 100 + q['o']) - o) * 100).astype(int).ravel().tolist() for p in q['p']]}
KINDS = {**dict.fromkeys('kerbs lawns edging rails'.split(), way), **dict.fromkeys('signs things bays teeth drops covers drains made lamps masts names sculptures mounds life'.split(), first), 'lines': ends, 'stacks': at_(3), 'paved': paving,
         'poles': lambda q: each('strut', xy)({**q, 'p': xy(q['p'])}), **dict.fromkeys('pavements centre edges humps asphalt wires mown decks'.split(), same)}
FRONT = {'fences': at_(4), 'gates': at_(3, 4), 'hedges': at_(3), 'drives': at_(1, 2), 'plants': first}
odd = [k for k, v in streets.items() if isinstance(v, list) and v and k not in KINDS] + [k for k, v in streets['front'].items() if v and k not in FRONT]; assert not odd, f'nobody has said how these are moved: {odd}'
new = {**streets, **{k: [f(q) for q in streets[k]] for k, f in KINDS.items() if streets.get(k)}, 'front': {k: [FRONT[k](q) for q in v] for k, v in streets['front'].items()}, 'x0': -HALF, 'n1': HALF, 'tiles': paved,
       'w': paved['across'] * (paved['px'] + 2 * paved['rim']), 'h': paved['down'] * (paved['px'] + 2 * paved['rim'])}
assert not isinstance(streets.get('trodden'), list); json.dump(new, open(OUT + 'streets.json', 'w'), separators=(',', ':'), ensure_ascii=False)
def house(q):
    """Its facts tell of some of its walls by where they stand."""
    return each('p', xy)(each('fact', lambda f: each('end', xy)(each('faces', lambda l: [each('at', xy)(v) for v in l])(f)))(q))
assert not any(world.get(k) for k in ('decks', 'brooks')) and not world['river']['rings'], 'bridges and brooks are not moved yet'
json.dump({**world, 'half': HALF, 'grid': GRID, 'near': {'every': Fine.EVERY, 'side': Fine.SIDE, 'at': fine.at}, 'per': PER, 'tiles': tiles, 'ponds': [each('ring', xy)(q) for q in world['ponds']], 'buildings': [house(q) for q in world['buildings']], 'fences': [each('p', xy)(q) for q in world['fences']]},
          open(OUT + 'world.json', 'w'), separators=(',', ':'), ensure_ascii=False)
# ---------- the view from above keeps its pictures and its trees. It is told where their middle lies now, and the rough land beyond makes room for a larger map
VIEW = f"public/assets/overview/{ABOUT['moved']}/"; above = json.load(open(VIEW + 'overview.json'))
if 'at' not in above:
    far = above['far']; side = 2 * far['half'] // far['step'] + 1; F = np.fromfile(VIEW + 'far.bin', '<u2').reshape(side, side).astype(int); g = np.arange(side) * far['step'] - far['half']; X, Y = np.meshgrid(g, -g); DEEP = round(14 / far['scale'])
    F[np.maximum(abs(X), abs(Y)) < above['half']] += DEEP; P = to(np.stack([X, Y], -1)); F[np.abs(P).max(-1) < HALF] -= DEEP; less = max(0, -int(F.min())); low = math.ceil(less * far['scale']); F += round(low / far['scale'])
    F.astype('<u2').tofile(VIEW + 'far.bin'); json.dump({**above, 'half': HALF, 'at': np.round(to([0, 0])).astype(int).tolist(), 'far': {**far, 'low': far['low'] - low}, 'places': [{**q, 'at': np.round(to(q['at'])).astype(int).tolist()} for q in above['places']]}, open(VIEW + 'overview.json', 'w'), separators=(',', ':'), ensure_ascii=False)
print({q: os.path.getsize(OUT + q) // 1000 for q in sorted(os.listdir(OUT))})
