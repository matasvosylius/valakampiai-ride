"""What the tools of the long loops share: which loop it is, the local frame, the open map, the terrain, the tree heights and the notes taken by eye.

Every tool is told the loop first, by the name of its folder: tools/loop/world.py ruda. What belongs to one loop only is in that folder:
loop.json (where it is and the way it takes), seen.json, notes.json and junctions.json (docs/MAP-DATA.md says what is in them).
"""
import json, math, multiprocessing, os, sys
import numpy as np
import pyarrow.parquet as pq
import rasterio
import shapely
from scipy.ndimage import gaussian_filter, map_coordinates
from shapely import wkb
from shapely.ops import transform

LOOPS = sorted(d for d in os.listdir('tools') if os.path.exists(f'tools/{d}/loop.json'))
if len(sys.argv) < 2 or sys.argv[1] not in LOOPS: sys.exit(f'Say which loop: {sys.argv[0]} {" or ".join(LOOPS)}')
LOOP = sys.argv.pop(1); FACTS = f'tools/{LOOP}/'; ABOUT = json.load(open(FACTS + 'loop.json'))
RAW, OUT = f'data/raw/{LOOP}/', f'public/data/{LOOP}/'
FIELD_PINES = ABOUT.get('pines') == 'field'  # young pines that seeded themselves on old fields
CLASSES = ABOUT.get('classes', ['secondary', 'tertiary', 'residential'])  # the kinds of road of the open map this loop runs along
def facts(name, otherwise):
    """One of the files of this loop; a new loop need not have them all. Where it shares its road with another loop, that one's notes come first (carry.py)."""
    own = json.load(open(FACTS + name)) if os.path.exists(FACTS + name) else otherwise
    if 'shared' not in ABOUT or not os.path.exists(FACTS + 'shared.json'): return own
    more = json.load(open(FACTS + 'shared.json')).get(name.split('.')[0], [])
    if isinstance(more, list): gone = {q['instead'] for q in own if 'instead' in q}; return [q for q in more if q['s'] not in gone] + own  # a plan made anew for a place both pass
    out = {k: more.get(k, []) + own.get(k, []) for k in {**more, **own}}
    if name == 'seen.json': out.update({k: sorted(out[k]) for k in ('half', 'woods')})  # these hold from one place to the next
    return out
def within_spans(key, s):
    """Whether a place along the loop lies in one of the stretches loop.json lists; one without an end goes on to the end of the lap."""
    return any(a <= s and (b is None or s < b) for a, b in ABOUT.get(key, []))
def holds(key, word):
    """A word of loop.json that changes how the tools work, as a question to ask of a place: `"key": "word"` holds for the whole loop, `"key": [[from, to], …]` only there."""
    v = ABOUT.get(key); return (lambda s: within_spans(key, s)) if isinstance(v, list) else lambda s: v == word
HELPERS = {'max_workers': 4, 'mp_context': multiprocessing.get_context('fork')}  # they share what is loaded already; a Mac would otherwise load it all again for each
LAT0, LON0 = ABOUT['middle']  # the middle of the loop
KX, KY = 111320 * math.cos(math.radians(LAT0)), 111132.0
MR = 6378137

def to_xy(lat, lon): return (lon - LON0) * KX, (lat - LAT0) * KY
def to_ll(x, y): return LAT0 + y / KY, LON0 + x / KX

def load(kind):
    """One kind of thing of the Overture map (tools/loop/fetch.py), its shape in metres east and north under 'g'."""
    out = pq.read_table(f'{RAW}ovt_{kind}.parquet').to_pylist()
    if kind == 'segment': gone = set(facts('notes.json', {}).get('no roads', [])); out = [o for o in out if o['id'] not in gone]
    if kind == 'segment' and 'paved' in ABOUT:  # the map says nothing of most side streets there: those are of sand, but for the ones named here
        for o in out:
            if o['subtype'] == 'road' and o['class'] in ('residential', 'unclassified') and not ((o['road_surface'] or [{}])[0] or {}).get('value') and (o.get('names') or {}).get('primary') not in ABOUT['paved']: o['road_surface'] = [{'value': 'gravel'}]
    if kind == 'segment':  # seen to be of sand or gravel, whatever the map says
        loose = set(facts('notes.json', {}).get('loose roads', []))
        for o in out:
            if o['id'] in loose: o['road_surface'] = [{'value': 'gravel'}]
    for o in out:
        o['g'] = transform(lambda lon, lat, *_: ((np.asarray(lon) - LON0) * KX, (np.asarray(lat) - LAT0) * KY), wkb.loads(o['geometry']))
        o['name'] = (o.get('names') or {}).get('primary')
        o['tags'] = dict(o.get('source_tags') or [])
    return out

def merc(x, n):
    la, lo = LAT0 + np.asarray(n) / KY, LON0 + np.asarray(x) / KX
    return np.radians(lo) * MR, np.arcsinh(np.tan(np.radians(la))) * MR

class Canopy:
    """Heights of trees in metres, about 0.7 m from point to point."""
    def __init__(self):
        self.h = np.load(RAW + 'canopy.npy', mmap_mode='r'); self.l, self.b, self.r, self.t = np.load(RAW + 'canopy_bounds.npy').ravel()[:4]
        self.px = (self.r - self.l) / self.h.shape[1]
    def __call__(self, x, n, order=1):
        mx, my = merc(x, n); v, u = (self.t - my) / self.px - .5, (mx - self.l) / self.px - .5
        a, c = max(0, int(v.min()) - 2), max(0, int(u.min()) - 2); part = np.asarray(self.h[a:int(v.max()) + 3, c:int(u.max()) + 3], 'f4') / 4
        return map_coordinates(part, [v - a, u - c], order=order, mode='nearest')

class Ground:
    """Height of the bare land above the sea.

    Two open surveys, one from 2000 (Terrarium tiles) and one from about 2013 (Copernicus GLO-30). Both see much of the woods as ground, so the
    trees are taken off again: half of their height from the first, all of it from the second, as the two fit the open land around best.
    """
    CELL = 29  # points of the tree map in one of the 20 m squares used here
    def __init__(self):
        z = np.load(RAW + 'terrain.npz'); self.h = z['z'].astype('f8'); self.z, self.x0, self.y0 = (int(v) for v in z['tile'])
        with rasterio.open(RAW + 'copernicus.tif') as d: self.c, self.bb, self.res = d.read(1).astype('f8'), d.bounds, d.res
        self.t = t = Canopy(); k = self.CELL; a, b = (v // k for v in t.h.shape); m = np.stack([np.asarray(t.h[i * k:i * k + k, :b * k], 'f4').reshape(k, b, k).mean((0, 2)) for i in range(a)]) / 4
        self.trees = [gaussian_filter(m, 45 / 20), gaussian_filter(m, 22 / 20)]
    def surveys(self, x, n):
        """What each survey says, the older one first, and the trees round about, looked at widely and closely."""
        x, n = np.asarray(x, float), np.asarray(n, float); la, lo = to_ll(x, n); k = 2.0 ** self.z; mx, my = merc(x, n); c = self.t.px * self.CELL
        first = map_coordinates(self.h, [((1 - np.arcsinh(np.tan(np.radians(la))) / math.pi) / 2 * k - self.y0) * 256 - .5, ((lo + 180) / 360 * k - self.x0) * 256 - .5], order=1, mode='nearest')
        second = map_coordinates(self.c, [(self.bb.top - la) / self.res[1] - .5, (lo - self.bb.left) / self.res[0] - .5], order=1, mode='nearest')
        a, b = (map_coordinates(q, [(self.t.t - my) / c - .5, (mx - self.t.l) / c - .5], order=1, mode='nearest') for q in self.trees)
        return first, second, a, b
    def __call__(self, x, n): first, second, a, b = self.surveys(x, n); return (first - .5 * a + second - b) / 2

class Land:
    """The same for a loop with "hills": "sharp" in its loop.json: small hills stay hills.

    Evening out what the surveys get wrong takes the short hills away as well. But they get different things wrong: the newer one takes stands of trees for hills, the older one
    is coarse. So the land is taken apart into hills of like length, and one is believed as far as both surveys show it. Where it is open the newer one says how high it is, and
    a little is added again to the short ones, which both of them blur; under trees the older one counts for more. Held against 47 places looked at along the Bezdonys loop.
    """
    STEP = 10  # metres from point to point
    LONG, AGAIN = (15, 30, 60, 120, 240), (1.6, 1.5, 1.3, 1.05)  # half the length of the hills, more or less, and how much the open ones are blurred
    def __init__(self):
        g = Ground(); self.half = ABOUT['half'] + 300; a = np.arange(-self.half, self.half + 1, self.STEP); X, N = np.meshgrid(a, -a); old, new, wide, near = g.surveys(X, N); even = lambda q, m: gaussian_filter(q, m / self.STEP)
        p_, q_ = ([even(v, m) for m in self.LONG] for v in (old - .5 * wide, new - near)); self.h = q_[-1]
        for k, (m, again) in enumerate(zip(self.LONG[1:], self.AGAIN)):
            p, q = p_[k] - p_[k + 1], q_[k] - q_[k + 1]; t = np.clip((even(near, m) - 1.5) / 6.5, 0, 1); t = t * t * (3 - 2 * t); by, look = .85 * (1 - t) + .35 * t, 1.7 * m
            alike = np.clip(2.8 * even(p * q, look) / (even(p * p, look) + even(q * q, look) + 1e-3), 0, 1); self.h = self.h + (q * by + p * (1 - by)) * alike * (again * (1 - t) + t)
    def __call__(self, x, n): return map_coordinates(self.h, [(self.half - np.asarray(n, float)) / self.STEP, (np.asarray(x, float) + self.half) / self.STEP], order=1, mode='nearest')
def seen_hills(x, n, R, ds):
    """What the surveys miss of a hollow, or put there too much, where the road was seen to climb otherwise: `hills` in the notes, as [place, metres, reach]. In metres, to be added."""
    at = [(R[int(s / ds) % len(R)], up, reach) for s, up, reach in facts('notes.json', {}).get('hills', [])]
    return sum((up * np.exp(-((x - q[0]) ** 2 + (n - q[1]) ** 2) / 2 / reach ** 2) for q, up, reach in at), np.zeros(np.shape(x)))
def sharpness(s, L):
    """How far the hills at some places along the loop are sharp ones, 0 to 1: all of them, or only those of the stretches that "hills" lists, with 100 m to either side in which one goes over into the other."""
    if ABOUT.get('hills') == 'sharp': return np.ones(np.shape(s))
    out = np.zeros(np.shape(s))
    for a, b in ABOUT.get('hills', []): t = np.clip(((b - a) / 2 - np.abs((s - (a + b) / 2 + L / 2) % L - L / 2)) / 200 + .5, 0, 1); out = np.maximum(out, t * t * (3 - 2 * t))
    return out

class Away(float):
    """A distance from the road that changes along it: [[metres along the loop, distance], ...]. Counts as its middle value wherever one number is enough."""
    def __new__(cls, points, L): o = super().__new__(cls, sum(p[1] for p in points) / len(points)); o.points = points; o.L = L; return o
    def there(self, s): a = self.points[0][0]; return float(np.interp((s - a + self.L / 2) % self.L - self.L / 2, [p[0] - a for p in self.points], [p[1] for p in self.points]))
def off_at(off, s): return off.there(s) if isinstance(off, Away) else off

class Noted:
    """notes.json: what somebody saw along the road, metre by metre, in the words of docs/MAP-DATA.md. Where it says nothing (outside `done`), seen.json and the usual rules hold."""
    def __init__(self, length):
        self.L = length; self.all = facts('notes.json', {}); self.done = self.all.get('done', [])
        for key in ('fences', 'hedges', 'stacks'):
            for e in self.all.get(key, []):
                if isinstance(e[3], list): e[3] = Away(e[3], length)
    def __call__(self, key): return self.all.get(key, [])
    def covers(self, s): return any(a <= s % self.L < b for a, b in self.done)
    def span(self, a, b, step):
        """Points from a to b along the loop, also across its start."""
        long = (b - a) % self.L; n = max(1, round(long / step)); return [(a + long * k / n) % self.L for k in range(n + 1)]

def roads_beside(route):
    """Where the loop follows a path for bikes: the road beside it, as route.py found it. Its middle point by point, how high it lies, half of its width, how its centre and its edges are painted, all along or from place to place, and where the open map has it."""
    half, centre, sides, *parts = facts('seen.json', {}).get('beside', [3.5, 'long', 'none']); out = []; ds = route['length'] / len(route['x'])
    for q in route.get('beside', []):
        way = np.c_[q['x'], q['n']]; i = np.arange(len(way)); on = np.c_[route['x'], route['n']][(q['from'] + i) % len(route['x'])]; far = np.r_[0, np.cumsum(np.hypot(*np.diff(way, axis=0).T))]; to = lambda s: float(np.interp(s / ds - q['from'], i, far))
        back = np.interp(i, *zip([0, 0], *q['nearer'], [len(i) - 1, 0])) if 'nearer' in q else np.zeros(len(i)); off = way - on
        painted = [(to(a), to(b), c, e) for a, b, c, e in parts[0]] if parts else [(0, far[-1], centre, sides)]
        out.append({'from': q['from'], 'way': way, 'z': np.array(q['z']) if 'z' in q else None, 'half': half, 'painted': painted, 'map': way + off / np.maximum(np.hypot(*off.T), .1)[:, None] * back[:, None]})
    return out

def tracks_across(route):
    """The railway where the loop crosses it, as the open map has it: the middle of every track, a point every few metres, as far as it can be seen from the road. notes.json says where ("tracks")."""
    spots = facts('notes.json', {}).get('tracks', [])
    if not spots: return []
    R = np.c_[route['x'], route['n']]; ds = route['length'] / len(R); round_ = shapely.unary_union([shapely.Point(R[int(s / ds)]).buffer(far) for s, far in spots]); out = []
    for s in load('segment'):
        if s['subtype'] == 'rail' and s['g'].distance(round_) < 1: out += [np.round(shapely.segmentize(g.simplify(.05), 12).coords, 2).tolist() for g in shapely.get_parts(shapely.line_merge(s['g'].intersection(round_))) if g.geom_type == 'LineString' and g.length > 8]
    return out

GARDEN = ('thuja', 'apple', 'lilac', 'ball', 'gold bush', 'red bush')  # what somebody planted: drawn one by one, not as a tree of the wood
def bushy(kind, tall):
    """The kind of a spruce or a pine that has branches down to the grass: those noted so, and lone ones that are still young. They stand among the bushes, not among the trees."""
    if FIELD_PINES and (kind in ('pine', 'dense pine') or kind in ('spruce', 'dense spruce') and tall >= 3.5): return None  # there they are trees, of a kind of their own
    if kind.startswith('dense '): return kind[6:]
    return kind if kind == 'spruce' and 4.5 <= tall <= 12 or kind == 'pine' and 4.5 <= tall <= 8 else None


# trees.bin counts metres in steps of which this many make one, so that the farthest tree still fits into two bytes. All of them divide a square of 64 m evenly.
PER = next(k for k in (5, 3.125, 2.5, 1.5625) if ABOUT['half'] * k < 32700)
TREE = [('e', '<i2'), ('n', '<i2'), ('y', '<u2'), ('h', 'u1'), ('k', 'u1'), ('f', 'u1'), ('w', 'u1')]
def by_square(e, n):
    """The order of the trees in trees.bin: square by square, as src/world/stock.ts counts them, rows from the north. Takes steps as they are written, for a tree on a border belongs to one square only."""
    plot = round(64 * PER); return np.lexsort((np.asarray(e, int) // plot, -np.asarray(n, int) // plot))

LARGE = ABOUT['half'] > 6144  # so large that the heights of the land are kept in full only near the road, see Fine
if ABOUT['half'] % 768: sys.exit('"half" in loop.json has to be a multiple of 768 m, so that every kind of square fits')
class Fine:
    """Heights of a large map: a point every 24 m, and near the road one every 6 m, in blocks of 384 m. src/world/heights.ts reads them. The ground far from the road is drawn no finer than that anyway."""
    EVERY, SIDE, NEAR = 4, 64, 400
    def __init__(self, n, at): self.n, self.at, self.cols = n, at, -(-n // self.SIDE)
    @classmethod
    def beside(cls, dist, step):
        """The blocks of a map, from the distance of each of its points to the road."""
        n = len(dist); return cls(n, [r * -(-n // cls.SIDE) + c for r in range(0, -(-n // cls.SIDE)) for c in range(0, -(-n // cls.SIDE)) if dist[r * cls.SIDE:(r + 1) * cls.SIDE + 1, c * cls.SIDE:(c + 1) * cls.SIDE + 1].min() < cls.NEAR])
    def spots(self):
        for q in self.at: r, c = divmod(q, self.cols); yield slice(r * self.SIDE, (r + 1) * self.SIDE), slice(c * self.SIDE, (c + 1) * self.SIDE)
    def spread(self, coarse):
        """All points from every fourth, on the same triangles as in the game."""
        i = np.arange(self.n); a = np.minimum(i // self.EVERY, len(coarse) - 2); f = (i - a * self.EVERY) / self.EVERY; r, c, v, u = a[:, None], a[None], f[:, None], f[None]
        nw, ne, sw, se = coarse[r, c], coarse[r, c + 1], coarse[r + 1, c], coarse[r + 1, c + 1]; return np.where(u + v <= 1, nw + (ne - nw) * u + (sw - nw) * v, se + (sw - se) * (1 - u) + (ne - se) * (1 - v))
    def write(self, h):
        """`h` in centimetres. A block at the edge of the map is filled up with its last row."""
        h[::self.EVERY, ::self.EVERY].astype('<u2').tofile(OUT + 'height.bin'); np.concatenate([np.pad(q, [(0, self.SIDE - m) for m in q.shape], 'edge') for q in (h[a, b] for a, b in self.spots())]).astype('<u2').tofile(OUT + 'near.bin')
    def read(self):
        out = self.spread(np.fromfile(OUT + 'height.bin', '<u2').reshape((self.n - 1) // self.EVERY + 1, -1).astype(float)); near = np.fromfile(OUT + 'near.bin', '<u2').reshape(-1, self.SIDE, self.SIDE)
        for q, (a, b) in zip(near, self.spots()): out[a, b] = q[:out[a, b].shape[0], :out[a, b].shape[1]]
        return out
def land_of(world):
    """The heights of world.py as the game has them, in centimetres above the lowest point, one every six metres."""
    return Fine(world['grid'], world['near']['at']).read() if 'near' in world else np.fromfile(OUT + 'height.bin', '<u2').reshape(world['grid'], world['grid'])
