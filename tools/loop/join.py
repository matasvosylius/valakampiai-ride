"""Put a loop together out of two: the stretch it shares with another loop from that one's finished files, and the rest from its own.

    tools/.venv/bin/python tools/loop/join.py ruda-own

A rider can go over from one of the two maps to the other while riding (src/over), so on the road that both have, every tree and every stone has to be the same. Two maps
that are built one after the other never are: each throws its own dice. "join" in loop.json says {"into": the folder of the finished loop, "with": the other loop}.
Both have the same "middle" and "half", so every place has the same numbers in both, and all squares of ground lie on each other. Run it after all the others (life.py, or
move.py for a loop that was built in coordinates of its own).

What lies nearer to the shared road, or within 190 m of it, is the other loop's. Only what is painted on the ground where the two part is this loop's own, as there each has
another road for its main one; with "mend" in loop.json that corner is this loop's in both, but for the lines along the other one's own road. With "both" in loop.json, metres, a rider who comes over the road of one loop can go straight on over the other's, and then both maps have to show
both roads: so far from where the two part, what lies nearer to this loop's own road is its own, and the other loop's files get it too. The shared road may lie anywhere along the other loop, which may also be a way with two ends; then its metres are turned first, so that
they begin where this loop does. Outputs: all files of public/data/<into>, and with "both" those of public/data/<with> but its route.
"""
import functools, json, math
from common import *
from PIL import Image
from scipy.spatial import cKDTree
print = functools.partial(print, flush=True)

INTO, WITH = ABOUT['join']['into'], ABOUT['join']['with']; OLD, NEW = f'public/data/{WITH}/', f'public/data/{INTO}/'; os.makedirs(NEW, exist_ok=True)
read = lambda folder, name: json.load(open(folder + name))
route, other = read(OUT, 'route.json'), read(OLD, 'route.json'); assert route['origin'] == other['origin']
A, B = (np.c_[q['x'], q['n'], q['z']] for q in (route, other)); La, Lb, da, ds = route['length'], other['length'], route['ds'], other['ds']
START = int(np.hypot(*(B[:, :2] - A[0, :2]).T).argmin()); B = np.roll(B, -START, 0); TURN = START * ds  # where this loop begins on the other one: from here on that one counts from there, too
ease = lambda v, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(v, float) - a) / (b - a), 0, 1))

# ---------- the road: metre by metre the other loop's as far as both have it, then this one's
gap = cKDTree(A[:, :2]).query(B[:, :2])[0]; tight = np.hypot(*(np.roll(A[:, :2], -1, 0) - A[:, :2]).T).max() / 2 + .06
turns_ = np.flatnonzero(np.diff(np.r_[False, gap >= tight, False].astype(int))).reshape(-1, 2); first, last = turns_[np.diff(turns_)[:, 0].argmax()].tolist(); assert first > 100 and len(B) - last > 100, 'the two loops have to share their start'
beside_ = shapely.distance(shapely.LineString(np.vstack([A[:, :2], A[:1, :2]])), shapely.points(np.vstack([B[:first - 9, :2], B[last + 9:, :2]]))).max()  # but for the corners themselves, where they begin to part
assert beside_ < .8, f'the road that both have lies {beside_:.1f} m beside itself'
near = lambda p: int(np.hypot(*(A[:, :2] - p[:2]).T).argmin())
i0, i1 = near(B[first - 1]), near(B[last]); own = np.arange(i0 + 1, i1); long = np.r_[0, np.cumsum(np.hypot(*np.diff(np.vstack([B[first - 1, :2], A[own, :2], B[last, :2]]), axis=0).T))]
many = round(long[-1] / ds) - 1; along = np.linspace(0, long[-1], many + 2)[1:-1]; line_ = np.vstack([B[first - 1], A[own], B[last]]); ARM = np.c_[[np.interp(along, long, line_[:, k]) for k in range(3)]].T
sa = np.interp(along, long, np.r_[i0, own, i1] * da)  # where each of its points was on the road as built, metres
N = len(B) - (last - first) + many; L = N * ds; back = (len(B) - N) * ds  # so many metres more has the other loop at the same place behind the stretch of its own
SHARED = np.vstack([B[:first], B[last:]]); shared, arm = cKDTree(SHARED[:, :2]), cKDTree(ARM[:, :2]); S0, S1 = first * ds, (first + many) * ds
ends = [B[first - 1, :2], B[last, :2]]
print(f'{INTO}: {L:.1f} m, begins at {TURN:.0f} of {WITH}, shared up to {S0:.0f} and from {S1:.0f} on, where that is at {(S1 + back + TURN) % Lb:.0f}')

BOTH = ABOUT['join'].get('both', 0); CORE = 120; long_arm = cKDTree(B[first:last, :2]); off_ = lambda m: np.minimum(m, m[::-1])  # metres of road from where the two part
arc, arc_long = off_(along), off_(np.arange(last - first) * ds); LONG = B[first:last, :2][arc_long < BOTH]
def mine(p):
    """How far a place is this loop's own, 0 to 1."""
    p = np.asarray(p, float).reshape(-1, 2); s, (a, i) = shared.query(p)[0], arm.query(p); far = ease(s, 150, 230) * ease(s - a, -40, 40)
    if not BOTH: return far
    l, j = long_arm.query(p); near = ease(BOTH - np.minimum(arc[i], arc_long[j]), 0, 100); return far * (1 - near) + near * ease(np.minimum(s, l) - a, -4, 4)
is_mine = lambda p: bool(mine([p])[0] > .5)
# With "mend" the other loop's notes were taken over from this one, but where the two part each noted the corner for itself, this loop more closely. So what stands right there is this loop's.
CORNER = 60 if ABOUT['join'].get('mend') else 0; at_corner = lambda p: min(math.dist(p, e) for e in ends) < CORNER; stands_mine = lambda p: is_mine(p) or at_corner(p)
def given(p):
    """How far the other loop gets what is there from this one."""
    p = np.asarray(p, float).reshape(-1, 2); d, i = arm.query(p); return mine(p) * ease(BOTH - arc[i], 0, 100) * ease(600 - d, 0, 100)
def given_painted(p, lines=False):
    """The same for what is painted: at the corner that this loop's notes know better all of it is the same in both, but for the lines along the other loop's own road."""
    p = np.asarray(p, float).reshape(-1, 2); off = np.array([np.hypot(*(p - e).T) for e in ends]); corner = off[1] < CORE
    return ((given(p) > .5) & (off.min(0) > CORE) | corner & bool(CORNER)) & ~(lines & corner & (long_arm.query(p)[0] < 5))
def painted_(p, lines=False):
    """The same for what is painted on the ground: this loop's own also round the places where the two part, and all along its own road from there.
    Lines lead a long way towards such a place, so they are its own for longer. All the rest beside the shared road is the other loop's again as soon as the corner is past, and so is the street the other loop rides on."""
    p = np.asarray(p, float).reshape(-1, 2); s, a, l = (t.query(p)[0] for t in (shared, arm, long_arm)); d = np.min([np.hypot(*(p - e).T) for e in ends], 0)
    return (mine(p) > .5) | (d < CORE) & ~((l < np.minimum(s, a)) & (d > 60)) & (lines | ~((s < 25) & (s < a) & (d > 35))) | (a < 30) & (a < s)
is_mine_painted = lambda p, lines=False: bool(painted_([p], lines)[0])

# ---------- heights
wa, wb = read(OUT, 'world.json'), read(OLD, 'world.json'); xa, xb = read(OUT, 'streets.json'), read(OLD, 'streets.json'); assert (wa['half'], wa['grid'], wa.get('per')) == (wb['half'], wb['grid'], wb.get('per'))
assert not BOTH or wb.get('with') != INTO, f'{WITH} has got its part of {INTO} already: take its files as they were built'
HALF, STEP, GRID = wb['half'], wb['step'], wb['grid']; ax = np.arange(GRID) * STEP - HALF
def land(folder, w):
    coarse = np.fromfile(folder + 'height.bin', '<u2').reshape((GRID - 1) // Fine.EVERY + 1, -1).astype(float); f = Fine(GRID, w['near']['at']); out = f.spread(coarse); q = np.fromfile(folder + 'near.bin', '<u2').reshape(-1, Fine.SIDE, Fine.SIDE)
    for v, (a, b) in zip(q, f.spots()): out[a, b] = v[:out[a, b].shape[0], :out[a, b].shape[1]]
    return out * w['hscale'] + w['hmin']
Ha, Hb = land(OUT, wa), land(OLD, wb)
at = lambda H, p: (lambda q: map_coordinates(H, [(HALF - q[:, 1]) / STEP, (q[:, 0] + HALF) / STEP], order=1, mode='nearest'))(np.asarray(p, float).reshape(-1, 2))
# Where the two part the road of its own lies on the other loop's land, as a side street does there. From there on it goes over into its own height, and its land with it.
far = np.minimum(along, along[-1] - along); z = at(Hb, ARM[:, :2]); keep = ease(far, 130, 420)
soft = gaussian_filter(np.r_[np.full(40, B[first - 1, 2]), z, np.full(40, B[last, 2])], 6)[40:-40]; z = soft * (1 - keep) + ARM[:, 2] * keep; lift = z - ARM[:, 2]; ARM[:, 2] = z
R = np.vstack([B[:first], ARM, B[last:]]); all_ = cKDTree(R[:, :2]); reach_ = cKDTree(np.vstack([R[:, :2], LONG]))  # `reach_`: and the other loop's road as far as both maps show it
X, Y = np.meshgrid(ax, -ax); p = np.c_[X.ravel(), Y.ravel()]; to, which = arm.query(p, distance_upper_bound=900); on = np.isfinite(to); part = np.zeros(len(p)); part[on] = mine(p[on]); raised = np.zeros(len(p)); raised[on] = lift[which[on]] * (1 - ease(to[on], 30, 260))
part, raised = part.reshape(X.shape), raised.reshape(X.shape); H = Hb * (1 - part) + (Ha + raised) * part; hmin = round(float(H.min()), 3)
road = all_.query(p, distance_upper_bound=600)[0].reshape(X.shape); fine = Fine.beside(road, STEP)
def write(folder, H, low, fine):
    h = np.round((H - low) * 100).clip(0, 65535).astype('<u2'); h[::Fine.EVERY, ::Fine.EVERY].tofile(folder + 'height.bin')
    np.concatenate([np.pad(q, [(0, Fine.SIDE - m) for m in q.shape], 'edge') for q in (h[a, b] for a, b in fine.spots())]).astype('<u2').tofile(folder + 'near.bin')
write(NEW, H, hmin, fine)
print('land put together, its own', round(float(part.mean()) * (2 * HALF / 1000) ** 2, 1), 'km2, the road raised by', lift.min().round(2), 'to', lift.max().round(2))
json.dump({**{k: v for k, v in other.items() if k not in ('beside', 'open')}, 'name': ABOUT['name'], 'length': round(L, 2), 'ds': ds, 'x': R[:, 0].round(2).tolist(), 'n': R[:, 1].round(2).tolist(), 'z': R[:, 2].round(3).tolist()}, open(NEW + 'route.json', 'w'), separators=(',', ':'), ensure_ascii=False)

# ---------- metres along the road
def turn(w, x):
    """All metres of the other loop, counted from where this one begins."""
    if not START: return
    cut = lambda v: round(v, 1); on = lambda s: cut((s - TURN) % Lb); holds = lambda l: sorted([[0, *next((q for q in reversed(l) if q[0] <= TURN), l[-1])[1:]]] + [[on(q[0]), *q[1:]] for q in l if on(q[0]) > 0], key=lambda q: q[0]) if l else l
    def pieces(l):
        out = []
        for s0, s1, *more in l: a, b = on(s0), on(s1); out += [[a, b, *more]] if a < b else [[a, cut(Lb), *more], [0, b, *more]]
        return [q for q in out if q[1] > q[0]]
    def whole(q): s = q[1][-1][0]; off = on(s) - s; return [q[0], [[cut(v[0] + off), v[1]] for v in q[1]]]  # one across the start begins below 0
    spots = lambda l: [[on(q[0]), *q[1:]] for q in l]
    for k in ('roadHalf', 'roadLeft', 'roadRight'): w[k] = np.roll(w[k], -START).tolist()
    for k in ('streets', 'limits'): w[k] = holds(w[k])
    for k in ('wild', 'islands'): w[k] = pieces(w.get(k, []))
    for k in ('lamps', 'crossings', 'shelters', 'benches', 'bins'): w[k] = [on(s) for s in w.get(k, [])]
    w['stops'] = spots(w['stops']); w['relief'] = {k: [whole(q) for q in v] if k == 'lays' else (spots if k == 'mounds' else pieces)(v) for k, v in w['relief'].items()}
    for k in ('centre', 'asphalt'): x[k] = holds(x[k])
    for k in ('pavements', 'edges', 'mown', 'decks', 'turns'): x[k] = pieces(x.get(k, []))
    x['humps'] = spots(x['humps'])
def from_a(s):
    """A place along the loop as it was built on its own, or None where that is not used."""
    return round(float(np.interp(s, sa, S0 + np.arange(many) * ds)), 1) if sa[0] <= s <= sa[-1] else None
def from_b(s): return s if s < S0 else s - back if s >= S1 + back - .01 else None
tidy = lambda s: int(s) if float(s).is_integer() else round(s, 1)
def spots(a, b): return sorted([[tidy(from_b(q[0])), *q[1:]] for q in b if from_b(q[0]) is not None] + [[from_a(q[0]), *q[1:]] for q in a if from_a(q[0]) is not None], key=lambda q: q[0])
def plain(a, b): return [q[0] for q in spots([[s] for s in a], [[s] for s in b])]
def steps(a, b):
    """What holds from one place to the next. In the last metres before the roads part nothing new begins."""
    holds_ = lambda l, s: next((q for q in reversed(l) if q[0] <= s), l[-1])[1:]
    if not a or not b: return spots(a, b)
    out = [q for q in b if q[0] < S0 - 6] + [[tidy(S0), *holds_(a, sa[0])]] + [[from_a(q[0]), *q[1:]] for q in a if sa[0] < q[0] <= sa[-1]] + [[tidy(S1), *holds_(b, S1 + back)]] + [[tidy(q[0] - back), *q[1:]] for q in b if q[0] > S1 + back]
    return [q for i, q in enumerate(out) if i == 0 or q[1:] != out[i - 1][1:]]
def spans(a, b):
    out = []
    for s0, s1, *more in b:
        if s0 < S0: out.append([s0, tidy(min(s1, S0)), *more])
        if s1 > S1 + back: out.append([tidy(max(s0, S1 + back) - back), tidy(s1 - back), *more])
    for s0, s1, *more in a:
        lo, hi = max(s0, sa[0]), min(s1, sa[-1])
        if hi - lo > 1: out.append([from_a(lo), from_a(hi), *more])
    return sorted((q for q in out if q[1] - q[0] > .3), key=lambda q: q[0])

turn(wb, xb)

# ---------- squares of ground
SQ = lambda t, i: divmod(t['at'][i], t['cols'])
def corner(t, i): r, c = SQ(t, i); return c * t['size'] + t['x0'], t['n1'] - r * t['size']
def sheets(name, ta, tb, tn, scale=1, folders=(OUT, OLD, NEW), own=None):
    """One picture in squares out of two, point by point."""
    a, b = (np.asarray(Image.open(f + name)) for f in folders[:2]); own = own or (painted_ if name == 'streets.png' else lambda p: mine(p) > .5); px, rim = tn['px'] // scale, 0 if scale > 1 else tn['rim']; full = px + 2 * rim; cell = tn['size'] / px; out = np.zeros((tn['down'] * full, tn['across'] * full, 3), 'u1'); inside = lambda im, t, i: (lambda r, c: im[r * full:(r + 1) * full, c * full:(c + 1) * full])(*divmod(i, t['across']))
    pa, pb = ({q: i for i, q in enumerate(t['at'])} for t in (ta, tb)); off = (np.arange(full) - rim + .5) * cell
    for k, q in enumerate(tn['at']):
        r, c = divmod(k, tn['across']); x0, n1 = corner(tn, k); there = q in pa, q in pb
        if not all(there): best = inside(a, ta, pa[q]) if there[0] else inside(b, tb, pb[q])
        else:
            # Only a square that both have a part in is looked at point by point.
            some = off[np.linspace(0, full - 1, 9).astype(int)]; u, v = np.meshgrid(x0 + some, n1 - some); m = own(np.c_[u.ravel(), v.ravel()])
            if m.any() and not m.all():
                u, v = np.meshgrid(x0 + off, n1 - off); m = own(np.c_[u.ravel(), v.ravel()])
                best = np.where(m.reshape(full, full)[..., None], inside(a, ta, pa[q]), inside(b, tb, pb[q]))
            else: best = inside(a, ta, pa[q]) if m.all() else inside(b, tb, pb[q])
        out[r * full:(r + 1) * full, c * full:(c + 1) * full] = best
    Image.fromarray(out).save(folders[2] + name, optimize=True)
def frame(ta, tb, keeps, across):
    """The squares there are now, in one picture. `keeps`: whether one that only one of the two has is still needed."""
    at_ = sorted(q for q in set(ta['at']) | set(tb['at']) if keeps(q)); return {**tb, 'across': across(len(at_)), 'down': 0, 'at': at_}
def shaped(t): t['down'] = math.ceil(len(t['at']) / t['across']); return t
ta, tb = wa['tiles'], wb['tiles']; full = tb['px'] + 2 * tb['rim']; line = shapely.LineString(np.vstack([R[:, :2], R[:1, :2]])); line = shapely.union_all([line, *shapely.points(LONG)]) if BOTH else line; many_ = lambda n: max(2048 // full, math.ceil(n / (4096 // full)))
square = lambda t, q: (lambda r, c: shapely.box(c * t['size'] + t['x0'], t['n1'] - (r + 1) * t['size'], (c + 1) * t['size'] + t['x0'], t['n1'] - r * t['size']))(*divmod(q, t['cols']))
tiles = shaped(frame(ta, tb, lambda q: square(tb, q).distance(line) < 190, many_))
for name in ('ground.png', 'sun.png', 'land.png'): sheets(name, ta, tb, tiles)
sheets('wood.png', ta, tb, tiles, 4)
a, b = (np.asarray(Image.open(f + 'wide.png')) for f in (OUT, OLD)); assert a.shape == b.shape; m = 2 * HALF / a.shape[0]; e_ = (np.arange(a.shape[0]) + .5) * m - HALF; u, v = u_w, v_w = np.meshgrid(e_, -e_); p = np.c_[u.ravel(), v.ravel()]
to = arm.query(p, distance_upper_bound=1500)[0]; w = np.zeros(len(p), bool); w[np.isfinite(to)] = mine(p[np.isfinite(to)]) > .5; Image.fromarray(np.where(w.reshape(u.shape)[..., None], a, b)).save(NEW + 'wide.png', optimize=True)

sta, stb = xa['tiles'], xb['tiles']
def needed(q):
    r, c = divmod(q, stb['cols']); m = ((c + .5) * stb['size'] + stb['x0'], stb['n1'] - (r + .5) * stb['size']); return (q in in_a if is_mine_painted(m) else q in in_b or q in in_a and is_edge(m)) and reach_.query(m)[0] < 260
is_edge = lambda p: any(is_mine_painted((p[0] + x, p[1] + y)) for x in (-20, 0, 20) for y in (-20, 0, 20)); in_a, in_b = set(sta['at']), set(stb['at']); streets = shaped(frame(sta, stb, needed, lambda n: stb['across'])); sheets('streets.png', sta, stb, streets)
print('squares of ground', len(tiles['at']), 'of streets', len(streets['at']))

# ---------- trees, and which squares can be seen from where
Ta, Tb = np.fromfile(OUT + 'trees.bin', TREE), np.fromfile(OLD + 'trees.bin', TREE); where = lambda T: np.c_[T['e'], T['n']] / PER
theirs = cKDTree(B[first:last, :2]); pb = where(Tb); near_ = all_.query(pb)[0]; fromb = (mine(pb) <= .5) & ((near_ < 900) | (theirs.query(pb)[0] > 175)); pa = where(Ta); froma = mine(pa) > .5
if BOTH: froma &= ~shapely.contains_xy(shapely.union_all([shapely.Polygon(q['ring']).buffer(0) for q in wa['ponds']]).buffer(-.5), pa)  # the loops of before had some trees in the water
def on_street(p, high):
    """What stands on the asphalt, or closer to it than a tree or a bush may: the edge of a street isn't the same to the centimetre in both."""
    im = np.asarray(Image.open(NEW + 'streets.png'))[..., 0]; full = streets['px'] + 2 * streets['rim']; c, r = (np.floor(v / streets['size']).astype(int) for v in (p[:, 0] - streets['x0'], streets['n1'] - p[:, 1]))
    k = np.full(streets['cols'] * (r.max() + 1), -1); q = np.array(streets['at']); q = q[q < len(k)]; k[q] = np.arange(len(q)); k = k[r * streets['cols'] + c]; on = k >= 0; k, r, c, e, n = k[on], r[on], c[on], *p[on].T; step = streets['size'] / streets['px']
    x, y = (e - streets['x0'] - c * streets['size']) / step + streets['rim'] - .5, (streets['n1'] - n - r * streets['size']) / step + streets['rim'] - .5; i, j = np.floor(x).astype(int), np.floor(y).astype(int); u, v = x - i, y - j
    one = lambda a, b: im[k // streets['across'] * full + j + b, k % streets['across'] * full + i + a].astype(float); deep = ((one(0, 0) * (1 - u) + one(1, 0) * u) * (1 - v) + (one(0, 1) * (1 - u) + one(1, 1) * u) * v) / 255 - .5
    out = np.zeros(len(p), bool); out[on] = deep * 2 * xb['range'] > np.where(high[on], -.52, -.82); print('too close to a street', int(out.sum())); return out
def grown(T, p, H_, w, onto=H, low=hmin): T = T.copy(); T['y'] = np.round((T['y'] / 100 + w['hmin'] - at(H_, p) + at(onto, p) - low) * 100).clip(0, 65535); return T
T = np.r_[grown(Tb[fromb], pb[fromb], Hb, wb), grown(Ta[froma], pa[froma], Ha, wa)]; T = T[~on_street(where(T), T['w'] > 0)]; T = T[by_square(T['e'], T['n'])]; T.tofile(NEW + 'trees.bin'); print('trees', len(T), 'its own', int(froma.sum()), 'left out', int((~fromb).sum()))
def views(folder):
    v, o, out = np.fromfile(folder + 'views.bin', '<u2'), 0, []
    while o < len(v): out.append(v[o + 1:o + 1 + int(v[o])]); o += int(v[o]) + 1
    return out
LEG = 64; va, vb = views(OUT), views(OLD); theirs_ = lambda s: vb[int((s + TURN) % Lb // LEG) % len(vb)]; seen = []; filled = set(((HALF - T['n'] / PER) // 64 * (2 * HALF // 64) + (T['e'] / PER + HALF) // 64).astype(int) % 65536)
for k in range(math.ceil(L / LEG)):
    legs = []
    for s in (k * LEG + 1, min(L, (k + 1) * LEG) - 1):
        if s < S0 + 400: legs.append(theirs_(min(s, S0)))
        if s >= S1 - 400: legs.append(theirs_(max(s, S1) + back))
        if BOTH and abs(s - S1) < 400: legs.append(theirs_(S1 + back - 100))  # whoever rides straight on there
        if S0 <= s < S1: legs.append(va[int(np.interp(s, S0 + np.arange(many) * ds, sa) // LEG) % len(va)])
    seen.append([v for v in np.unique(np.concatenate(legs)) if v in filled])
def write_views(folder, legs): np.array([v for q in legs for v in (len(q), *q)]).astype('<u2').tofile(folder + 'views.bin')
write_views(NEW, seen)

# ---------- everything that is told in words and numbers
mid = lambda pts: tuple(np.asarray(pts, float).reshape(-1, 2).mean(0))
def places(a, b, spot, paint=''):
    test = {'': is_mine, 'stands': stands_mine, 'paint': is_mine_painted, 'lines': lambda p: is_mine_painted(p, True)}[paint]
    return [q for q in b if not test(spot(q)) and all_.query(spot(q))[0] < 1500] + [q for q in a if test(spot(q))]
first_ = lambda q: (q[0], q[1]); PER_ROAD = lambda a, b, key: np.r_[np.array(b[key])[:first], np.interp(sa, np.arange(len(A)) * da, a[key]), np.array(b[key])[last:]].round(2).tolist()
def lays(a, b):
    out = []
    for q, to_ in ((b, from_b), (a, from_a)):
        for side, across in q:
            got = [[tidy(to_(s)), p_] for s, p_ in across if to_(s) is not None]
            for run in ([v for v in got if v[0] <= S0], [v for v in got if S0 < v[0] < S1], [v for v in got if v[0] >= S1]):
                if len(run) > 1: out.append([side, run])
    return out
# Every house keeps the number its looks were made up from (src/world/buildings.ts), also from when this loop was a map of its own.
before = {}
if os.path.exists(FACTS + 'numbers.json'): before = {tuple(k): i for k, i in read(FACTS, 'numbers.json')}
tree_ = cKDTree([k for k in before]) if before else None; numbers = list(before.values())
def number(q, i):
    if tree_ is None: return i
    d, k = tree_.query(mid(q['p'])); return numbers[k] if d < 3 else i
houses = [{**q, 'i': q.get('i', i)} for i, q in enumerate(wb['buildings']) if not is_mine(mid(q['p']))] + [{**q, 'i': number(q, i)} for i, q in enumerate(wa['buildings']) if is_mine(mid(q['p']))]
reach = max(q['d'] for q in wa['buildings'])
for q in houses:
    d = float(reach_.query(np.asarray(q['p'], float))[0].min())
    if d > q['d'] + 40: q['d'] = round(d)  # it lies at the stretch that only the other loop has
houses = [q for q in houses if q['d'] <= reach + 1]
world = {**wb, 'near': {'every': Fine.EVERY, 'side': Fine.SIDE, 'at': fine.at}, 'hmin': hmin, 'tiles': tiles, 'buildings': houses, **{k: PER_ROAD(wa, wb, k) for k in ('roadHalf', 'roadLeft', 'roadRight')},
         'ponds': places(wa['ponds'], wb['ponds'], lambda q: mid(q['ring'])), 'fences': places(wa['fences'], wb['fences'], lambda q: mid(q['p'])),
         'relief': {k: (lays if k == 'lays' else spots if k == 'mounds' else spans)(wa['relief'].get(k, []), wb['relief'].get(k, [])) for k in wb['relief']},
         'streets': steps(wa['streets'], wb['streets']), 'limits': steps(wa['limits'], wb['limits']), 'stops': spots(wa['stops'], wb['stops']), 'wild': spans(wa['wild'], wb['wild']), 'islands': spans(wa.get('islands', []), wb.get('islands', [])),
         **{k: plain(wa.get(k, []), wb.get(k, [])) for k in ('lamps', 'crossings', 'shelters', 'benches', 'bins')}}
brooks = [q for q in wb.get('brooks', []) if all_.query(np.array(q['line'])[:, :2])[0].min() < 60] + [q for q in wa.get('brooks', []) if is_mine(mid(np.array(q['line'])[:, :2]))]; world.pop('brooks', None)
if brooks: world['brooks'] = brooks
assert not any(all_.query(np.array(q['p'])[:, :2])[0].min() < 200 for w in (wa, wb) for q in w.get('decks', [])), 'bridges are not taken over yet'; world.pop('decks', None)
if not world['islands']: world.pop('islands')
json.dump(world, open(NEW + 'world.json', 'w'), separators=(',', ':'), ensure_ascii=False)

line_mid = lambda q: mid(np.asarray(q, float)[:, :2]); out = {**xb, 'w': streets['across'] * (streets['px'] + 2 * streets['rim']), 'h': streets['down'] * (streets['px'] + 2 * streets['rim']), 'tiles': streets}
bare = {sta['at'][i] for i in xa['trodden']} if isinstance(xa.get('trodden'), list) else set(sta['at']) if xa.get('trodden') else set(); bare_b = {stb['at'][i] for i in xb['trodden']} if isinstance(xb.get('trodden'), list) else set(stb['at']) if xb.get('trodden') else set()
centre_ = lambda q: (lambda r, c: ((c + .5) * stb['size'] + stb['x0'], stb['n1'] - (r + .5) * stb['size']))(*divmod(q, stb['cols']))
out['trodden'] = [i for i, q in enumerate(streets['at']) if q in (bare if is_mine_painted(centre_(q)) else bare_b)]
if not out['trodden']: out.pop('trodden')
elif xa.get('trodden') is xb.get('trodden') is True: out['trodden'] = True
PAINTED = {'kerbs': line_mid, 'lines': lambda q: ((q[0] + q[2]) / 2, (q[1] + q[3]) / 2), 'teeth': first_, 'edging': line_mid, 'drops': first_, 'covers': first_, 'drains': first_}
PLACED = {'bays': first_, 'lawns': line_mid, 'signs': first_, 'things': first_, 'courts': lambda q: ((q[0] + q[2]) / 2, (q[1] + q[3]) / 2), 'tracks': line_mid, 'corners': first_, 'made': first_, 'rails': line_mid, 'barriers': line_mid, 'lamps': first_, 'masts': first_, 'names': first_,
          'sculptures': first_, 'graves': first_, 'mounds': first_, 'stacks': lambda q: mid(q[3]), 'life': first_}
for k, spot in PAINTED.items(): out[k] = places(xa.get(k, []), xb.get(k, []), spot, 'lines' if k in ('lines', 'teeth') else 'paint')
for k, spot in PLACED.items(): out[k] = places(xa.get(k, []), xb.get(k, []), spot, 'stands')
def laid(a, b, test=painted_, reach=1500):
    """Paving comes in groups of one pattern and one direction, and a group has pieces all along a loop. So it is taken over piece by piece."""
    out = []
    for groups, own in ((b, False), (a, True)):
        for q in groups:
            m = np.array([np.reshape(p_, (-1, 2)).mean(0) for p_ in q['p']]) / 100 + q['o']; take = (test(m) == own) & (all_.query(m)[0] < reach)
            if take.any(): out.append({**q, 'p': [p_ for p_, yes in zip(q['p'], take) if yes]})
    return out
out['paved'] = laid(xa.get('paved', []), xb.get('paved', []))
# The last ones of the lawns are parks and cemeteries, `tidy` says how many. They stay the last.
cared = [q['lawns'][len(q['lawns']) - q.get('tidy', 0):] for q in (xa, xb)]; kept_ = places(*cared, line_mid); out['lawns'] = places(*(q['lawns'][:len(q['lawns']) - q.get('tidy', 0)] for q in (xa, xb)), line_mid) + kept_; out['tidy'] = len(kept_)
out['life'] = [q for q in out['life'] if all_.query(q[:2])[0] < 140]  # those farther off stand by the other loop's own road
for k in ('pavements', 'edges', 'mown', 'decks'): out[k] = spans(xa.get(k, []), xb.get(k, []))
for k in ('centre', 'asphalt'): out[k] = steps(xa[k], xb[k])
out['humps'] = spots(xa['humps'], xb['humps'])
# Where the ride turns from one road into another. One of these may lie across the start line.
over = [q for q in xb.get('turns', []) if q[1] < q[0]]; out['turns'] = spans(xa.get('turns', []), [q for q in xb.get('turns', []) if q not in over]) + [[tidy(from_b(q[0])), *q[1:]] for q in over]
for k in ('tracks', 'decks', 'masts', 'graves', 'turns', 'tidy'):
    if not out[k]: out.pop(k)
# Poles by their numbers, as the wires tell between which two they hang. A wire of the other loop goes on to the nearest pole of this one.
def hung(a, b, test, reach=1500):
    kept, poles, wires = {}, [], []
    for name, q, own in (('b', b, False), ('a', a, True)):
        for i, pole in enumerate(q['poles']):
            if test(pole['p']) == own and all_.query(pole['p'])[0] < reach: kept[name, i] = len(poles); poles.append(pole)
    for name, q in (('b', b), ('a', a)):
        for i, k, *more in q['wires']:
            one, two = (kept.get((name, j)) for j in (i, k))
            if one is None and two is None: continue
            if None in (one, two):
                lost = q['poles'][k if two is None else i]['p']; d, near__ = min((math.dist(lost, w_['p']), j) for j, w_ in enumerate(poles))
                if d > 12 or near__ in (one, two): continue
                one, two = (one, near__) if two is None else (near__, two)
            if [one, two, *more] not in wires: wires.append([one, two, *more])
    return poles, wires
out['poles'], out['wires'] = hung(xa, xb, is_mine)
out['pylons'] = xb['pylons'] + [q for q in xa['pylons'] if is_mine(mid(q[2])) and not any(min(math.dist(u_, v_) for u_ in q[2] for v_ in w_[2]) < 30 for w_ in xb['pylons'])]
SPOT = {'fences': lambda q: mid(q[4]), 'gates': lambda q: mid(q[3:5]), 'hedges': lambda q: mid(q[3]), 'drives': lambda q: mid(q[1:3]), 'plants': first_}; out['front'] = {k: (places(xa['front'].get(k, []), v, SPOT[k], 'stands') if k in SPOT else v) for k, v in xb['front'].items()}
mended = {}
if ABOUT['join'].get('mend'):
    # Where the other loop's notes were taken over from this one (carry.py, in whole pieces of road), a fence that leads straight away from the road became a point there and two signs on one post became one. They are noted in both, so here they stand.
    cloth = lambda l, k: shapely.union_all([shapely.LineString(q[k]) for q in l]).buffer(1.2)
    for k, at_ in (('fences', 4), ('hedges', 3)):
        have = cloth(out['front'][k], at_); more = [q for q in xa['front'][k] if (lambda g: g.length > 2 and g.difference(have).length > .5 * g.length)(shapely.LineString(q[at_])) and not stands_mine(SPOT[k](q)) and all_.query(SPOT[k](q))[0] < 120]; out['front'][k] = out['front'][k] + more; mended[k] = more
    for k, kind in (('signs', lambda q: q[4]), ('things', lambda q: q[3])):
        more = [q for q in xa[k] if not stands_mine(q[:2]) and all_.query(q[:2])[0] < 120 and not any(kind(q) == kind(w_) and math.dist(q[:2], w_[:2]) < 6 for w_ in out[k])]; out[k] = out[k] + more; mended[k] = more
    print('mended', {k: [SPOT[k](q) if k in SPOT else q for q in v][:40] for k, v in mended.items()})
odd = set(out['front']) - set(SPOT); print('taken over as it is:', {k: (len(v) if hasattr(v, '__len__') else v) for k, v in out['front'].items() if k in odd}, [k for k in xb if k not in {*PAINTED, *PLACED, 'paved', 'pavements', 'edges', 'mown', 'decks', 'centre', 'asphalt', 'humps', 'poles', 'wires', 'pylons', 'front', 'trodden', 'tidy', 'turns', 'tiles', 'w', 'h'} and xb[k] not in ([], xa.get(k))])
json.dump(out, open(NEW + 'streets.json', 'w'), separators=(',', ':'), ensure_ascii=False)
print({q: os.path.getsize(NEW + q) // 1000 for q in sorted(os.listdir(NEW))})

# ---------- the other loop's files, as far as both maps show this one's own road
if BOTH:
    wc, xc = read(OLD, 'world.json'), read(OLD, 'streets.json'); near_arm = ARM[:, :2][arc < BOTH]; p = np.c_[X.ravel(), Y.ravel()]
    some = arm.query(p, distance_upper_bound=620)[0].reshape(X.shape); share = np.zeros(X.shape); m = np.isfinite(some); share[m] = given(np.c_[X[m], Y[m]]); Hc = Hb + (H - Hb) * share; write(OLD, Hc, wb['hmin'], Fine(GRID, wb['near']['at']))
    print('the other loop gets', round(float((share > .5).sum()) * STEP ** 2 / 1e6, 2), 'km2, its land changes by', (Hc - Hb).min().round(2), 'to', (Hc - Hb).max().round(2))
    is_given = lambda q: bool(given([q])[0] > .5); points = shapely.MultiPoint(near_arm); also = lambda a, b, spot, test=is_given: [q for q in b if not test(spot(q))] + [q for q in a if test(spot(q))]
    its = {q for q in tb['at']} | {q for q in tiles['at'] if square(tb, q).distance(points) < 190}; more = shaped(frame(tiles, tb, lambda q: q in its, many_))
    for name in ('ground.png', 'sun.png', 'land.png', 'wood.png'): sheets(name, tiles, tb, more, 4 if name == 'wood.png' else 1, (NEW, OLD, OLD), lambda p_: given(p_) > .5)
    a, b = (np.asarray(Image.open(f + 'wide.png')) for f in (NEW, OLD)); w = given(np.c_[u_w.ravel(), v_w.ravel()]) > .5; Image.fromarray(np.where(w.reshape(u_w.shape)[..., None], a, b)).save(OLD + 'wide.png', optimize=True)
    middle = lambda q: (lambda r, c: ((c + .5) * stb['size'] + stb['x0'], stb['n1'] - (r + .5) * stb['size']))(*divmod(q, stb['cols'])); drawn, given_ = set(streets['at']), lambda q: bool(given_painted([middle(q)])[0])
    rows = shaped(frame(streets, stb, lambda q: q in drawn and given_(q) or q in in_b and not (given_(q) and q not in drawn), lambda n: stb['across'])); sheets('streets.png', streets, stb, rows, 1, (NEW, OLD, OLD), given_painted)
    pa, pb = where(T), where(Tb); ga, gb = given(pa) > .5, given(pb) > .5; Tc = np.r_[Tb[~gb], grown(T[ga], pa[ga], H, world, Hc, wb['hmin'])]; Tc = Tc[by_square(Tc['e'], Tc['n'])]; Tc.tofile(OLD + 'trees.bin')
    filled = set(((HALF - Tc['n'] / PER) // 64 * (2 * HALF // 64) + (Tc['e'] / PER + HALF) // 64).astype(int) % 65536); legs = []; forks_ = [(S0 + TURN) % Lb or Lb, (S1 + back + TURN) % Lb]; ours = [seen[int(S0 // LEG)], seen[int(S1 // LEG)]]
    for k, q in enumerate(vb): legs.append([v for v in np.unique(np.concatenate([q] + [o for f, o in zip(forks_, ours) if abs(k * LEG + LEG / 2 - f) < 500])) if v in filled])
    write_views(OLD, legs)
    road_ = cKDTree(np.vstack([B[:, :2], near_arm])); stands = also(houses, [{**q, 'i': q.get('i', i)} for i, q in enumerate(wc['buildings'])], lambda q: mid(q['p']))
    for q in stands:
        if is_given(mid(q['p'])): q['d'] = round(float(road_.query(np.asarray(q['p'], float))[0].min()))
    wc.update({'with': INTO, 'tiles': more, 'buildings': stands, 'ponds': also(world['ponds'], wc['ponds'], lambda q: mid(q['ring'])), 'fences': also(world['fences'], wc['fences'], lambda q: mid(q['p']))}); json.dump(wc, open(OLD + 'world.json', 'w'), separators=(',', ':'), ensure_ascii=False)
    now = {**xc, 'w': rows['across'] * (rows['px'] + 2 * rows['rim']), 'h': rows['down'] * (rows['px'] + 2 * rows['rim']), 'tiles': rows}; assert not isinstance(xc.get('trodden'), list)
    for k, spot in PAINTED.items(): now[k] = also(out.get(k, []), xc.get(k, []), spot, lambda q, l=k in ('lines', 'teeth'): bool(given_painted([q], l)[0]))
    is_given_ = lambda q: is_given(q) or at_corner(q)
    for k, spot in PLACED.items(): now[k] = also(out.get(k, []), xc.get(k, []), spot, is_given_) + mended.get(k, [])
    cared = [q['lawns'][len(q['lawns']) - q.get('tidy', 0):] for q in (out, xc)]; kept_ = also(*cared, line_mid); now['lawns'] = also(*(q['lawns'][:len(q['lawns']) - q.get('tidy', 0)] for q in (out, xc)), line_mid) + kept_; now['tidy'] = len(kept_)
    now['paved'] = laid(out['paved'], xc.get('paved', []), given_painted, 1e9); now['poles'], now['wires'] = hung(out, xc, is_given, 1e9); now['front'] = {k: (also(out['front'].get(k, []), v, SPOT[k], is_given_) + mended.get(k, []) if k in SPOT else v) for k, v in xc['front'].items()}
    for k in PLACED | PAINTED | {'tidy': 0}:
        if not now[k] and k not in xc: now.pop(k)
    print('it had and has', {k: (len(xc.get(k) or []), len(v)) for k, v in now.items() if isinstance(v, list) and len(v) != len(xc.get(k) or [])}, {k: (len(xc['front'][k]), len(v)) for k, v in now['front'].items()}, 'houses', (len(wb['buildings']), len(stands)), 'trees', (len(Tb), len(Tc)), 'squares', (len(tb['at']), len(more['at'])), (len(stb['at']), len(rows['at'])))
    json.dump(now, open(OLD + 'streets.json', 'w'), separators=(',', ':'), ensure_ascii=False)
