"""Take over what was noted along another loop, for the stretches of road that both ride.

    tools/.venv/bin/python tools/loop/carry.py ruda-plus

"shared" in loop.json says which: [[the other loop, from, to], ...], in metres along that one, in the direction it is ridden (across its start too). Run after route.py.
Both roads come from the same open map, so every place is found again on the road itself, metre by metre, and nothing is moved by hand.
A loop that join.py puts together no longer runs along the very line its notes were taken along: that line is in way.json beside them.

Outputs, in the folder of this loop: shared.json, the notes, plans of junctions and long stretches of the other loop, in this one's metres.
common.py puts them together with this loop's own files each time a tool reads them, so what is changed there is changed for both after running this again.
A plan of a junction is left out if this loop turns there where the other one doesn't. "turned" in loop.json lists those to turn round instead: {"loop", "s": the
junction along the other loop, "off": what of the other loop becomes a side street, from the junction to so many metres on (below 0: back), "arm": how that street
is painted and paved, "near": from where to where single things noted along the other loop are taken into the plan, as they are seen from here too}.
"""
import json, math
from common import *
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Point

here = json.load(open(OUT + 'route.json')); R = np.c_[here['x'], here['n']]; L = here['length']; ds = L / len(R); tree = cKDTree(R)
SPAN = 'fences hedges rows woods open fields verge walks road lines rails posts banks stacks shores parks decks cars'.split() + ['lamp rows', 'no fences']  # from, to, ...
SPOT = 'drives trees humps lamps signs shelters things names sculptures mounds made ponds hills'.split() + ['no street signs', 'crossings']  # place, ...
SEEN_SPAN, SEEN_SPOT = 'lit pavements paths edges centre solid rows clearings chevrons posts rails poles mown'.split(), 'crossings humps homes bays towns turns signs things'.split()
out = {'notes': {}, 'junctions': [], 'seen': {}, 'names': []}


def way_of(loop):
    """The line along which the metres in the notes of another loop count."""
    kept = f'tools/{loop}/way.json'; return json.load(open(kept if os.path.exists(kept) else f'public/data/{loop}/route.json'))


class Shared:
    """One stretch of another loop."""
    def __init__(self, loop, a, b):
        about = json.load(open(f'tools/{loop}/loop.json')); there = way_of(loop); la0, lo0 = about['middle']; kx = 111320 * math.cos(math.radians(la0))
        self.move = lambda p: to_xy(la0 + np.asarray(p, float)[..., 1] / KY, lo0 + np.asarray(p, float)[..., 0] / kx)
        self.old = np.column_stack(self.move(np.c_[there['x'], there['n']])); self.a, self.L0 = a, there['length']; self.b = b + self.L0 * (b < a); self.d0 = self.L0 / len(self.old)
        s = np.arange(math.ceil(a / self.d0), math.floor(self.b / self.d0) + 1); p = self.old[s % len(self.old)]; gap, i = tree.query(p); assert gap.max() < 4, f'{loop} and this loop part by {gap.max():.1f} m near {s[gap.argmax()] * self.d0:.0f} m'
        # The nearest point, and how far on along the road between two of them.
        t = np.roll(R, -1, 0)[i] - np.roll(R, 1, 0)[i]; t /= np.hypot(*t.T)[:, None]; at = i * ds + ((p - R[i]) * t).sum(1); self.s, self.at = s * self.d0, np.unwrap(at, period=L); assert (np.diff(self.at) > 0).all(), f'{loop} is ridden the other way there'
        print(f'{loop} {a} to {b}: here {self.at[0] % L:.0f} to {self.at[-1] % L:.0f}, apart by {gap.max():.2f} m at most')
    def inside(self, s): s = s % self.L0; return next((q for q in (s, s + self.L0) if self.a <= q <= self.b), None)
    def to(self, s):
        """A place along the other loop as one along this one, or None."""
        q = self.inside(s); return None if q is None else round(float(np.interp(q, self.s, self.at)) % L, 1)
    def span(self, a, b):
        """The part of a stretch that is shared, or None."""
        b += self.L0 * (b < a)
        for k in (0, self.L0, -self.L0):
            p, q = max(a + k, self.a), min(b + k, self.b)
            if q - p > min(1, (b - a) / 2) or a == b and self.a <= a + k <= self.b: return self.to(p), self.to(q)
        return None
    def point(self, p): return np.round(self.move(p), 2).tolist()
    def off(self, d):
        """A distance that changes along the road, or stays."""
        if not isinstance(d, list): return d
        kept = [[self.to(s), v] for s, v in d if self.inside(s) is not None]; return kept or d[0][1]


def notes(sh, all_, to):
    """Everything of a notes.json that lies on the shared stretch."""
    add = lambda key, e: to.setdefault(key, []).append(e)
    for a, b in all_.get('done', []):
        q = sh.span(a, b)
        if q: add('done', list(q))
    for key in SPAN:
        for a, b, *more in all_.get(key, []):
            q = sh.span(a, b)
            if q: add(key, [*q, *([more[0], sh.off(more[1]), *more[2:]] if key in ('fences', 'hedges', 'stacks') else more)])
    for key in SPOT:
        for e in all_.get(key, []):
            q = sh.to(e[0] if isinstance(e, list) else e)
            if q is not None: add(key, [q, *e[1:]] if isinstance(e, list) else q)
    for s, wide, below, *more in all_.get('brooks', []):
        if (q := sh.to(s)) is None: continue
        decks, others = (more + [[], []])[:2]; add('brooks', [q, wide, below, [[sh.to(a), sh.to(b), *m] for a, b, *m in decks], [[of, sh.to(a), sh.to(b)] for of, a, b in others]])
    for line in all_.get('poles', []):
        at = [[sh.to(p[0]), p[1], sh.point(p[2]) if isinstance(p[2], list) else p[2], *p[3:]] for p in line['at'] if sh.inside(p[0]) is not None]
        if at: add('poles', {**line, 'at': at})
    for side, across in all_.get('lays', []):
        kept = [[sh.to(s), p] for s, p in across if sh.inside(s) is not None]
        if len(kept) > 1: add('lays', [side, kept])
    for h in all_.get('houses', []):
        h = dict(h); mid = np.array(h['at'] if 'at' in h else np.mean(h['parts'][0][0], 0), float)
        d, i = near_old(sh, mid)
        if d > 260 or sh.inside(i * sh.d0) is None: continue
        h['at'] = sh.point(h['at']) if 'at' in h else None
        if h['at'] is None: del h['at']
        faced = lambda q: {**q, 'faces': [{**f, 'at': sh.point(f['at'])} for f in q['faces']]} if 'faces' in q else q
        if 'parts' in h: h['parts'] = [[[sh.point(c) for c in ring], *(faced(m) if isinstance(m, dict) else m for m in more)] for ring, *more in h['parts']]
        add('houses', faced(h))
    for key in ('no roads', 'loose roads'):
        for e in all_.get(key, []): to.setdefault(key, []).append(e) if e not in to.get(key, []) else None
    left = set(all_) - {'done', 'poles', 'brooks', 'lays', 'houses', 'no roads', 'loose roads', *SPAN, *SPOT}; assert not left, f'nobody knows how to move {left}'


def near_old(sh, p):
    """The nearest point of the other loop to a place in its own metres east and north."""
    q = np.array(sh.move(p)); d = np.hypot(*(sh.old - q).T); return float(d.min()), int(d.argmin())


for loop, a, b in ABOUT['shared']:
    sh = Shared(loop, a, b); read = lambda name: json.load(open(f'tools/{loop}/{name}'))
    notes(sh, read('notes.json'), out['notes']); seen = read('seen.json'); to = out['seen']
    for key in SEEN_SPAN:
        for e in seen[key]:
            q = sh.span(e[0], e[1])
            if q: to.setdefault(key, []).append([*q, *e[2:]])
    for key in SEEN_SPOT:
        for e in seen[key]:
            q = sh.to(e[0] if isinstance(e, list) else e)
            if q is not None: to.setdefault(key, []).append([q, *e[1:]] if isinstance(e, list) else q)
    # What holds from one place to the next: the values where the stretch begins and ends belong to it too.
    half = seen['half']; ends = lambda s, k: float(np.interp(s % sh.L0, [h[0] for h in half], [h[k] for h in half])); inner = sorted(q for h in half for q in (h[0], h[0] + sh.L0) if sh.a < q < sh.b)
    to.setdefault('half', []).extend([sh.to(q), round(ends(q, 1), 2), round(ends(q, 2), 2)] for q in (sh.a, *inner, sh.b))
    woods = seen['woods']; first = next(w for w in reversed(woods) if w[0] <= sh.a % sh.L0); to.setdefault('woods', []).append([sh.to(sh.a), *first[1:]]); to['woods'] += [[sh.to(q), *w[1:]] for w in woods for q in (w[0], w[0] + sh.L0) if sh.a < q < sh.b]
    for j in read('junctions.json'):
        s = sh.to(j['s'])
        if s is None: continue
        way = lambda P, s, step: (lambda i: (P[(i + 5) % len(P)] - P[(i - 5) % len(P)]) @ [1, 1j])(int(round(s / step)))
        turned = max(abs(math.degrees(np.angle(way(sh.old, j['s'] + k, sh.d0) / way(R, s + k, ds)))) for k in (-26, 0, 26))
        if turned > 15: print(f"  left out: {j['name']} at {s} m, where the road goes another way ({turned:.0f} degrees)"); continue
        out['junctions'].append({**j, 's': s, **({'along': [[q[0], sh.to(q[1]), sh.to(q[2]), *q[3:]] for q in j['along']]} if 'along' in j else {})})
def turned(about):
    """A junction that both loops pass, but each its own way: the plan of the other one, seen from this one."""
    loop, s0 = about['loop'], about['s']; facts_ = json.load(open(f'tools/{loop}/loop.json')); there = way_of(loop); la0, lo0 = facts_['middle']; kx = 111320 * math.cos(math.radians(la0))
    j = next(q for q in json.load(open(f'tools/{loop}/junctions.json')) if q['s'] == s0); old = np.column_stack(to_xy(la0 + np.array(there['n']) / KY, lo0 + np.array(there['x']) / kx)); d0 = there['length'] / len(old); n_ = len(old)
    way = lambda P: (lambda d: d / np.hypot(*d.T)[:, None])(np.roll(P, -1, 0) - np.roll(P, 1, 0)); Do, Dn = way(old), way(R); i0 = int(round(s0 / d0)) % n_; o, h = old[i0], Do[i0]; r = np.array([h[1], -h[0]])
    i1 = int(tree.query(o)[1]); O, H = R[i1], Dn[i1]; Q = np.array([H[1], -H[0]]); spin = math.degrees(math.atan2(*h) - math.atan2(*H))  # what is added to every direction
    world = lambda p: o + r * p[0] + h * p[1]; here_ = lambda p: np.round([(p - O) @ Q, (p - O) @ H], 2).tolist(); P = lambda p: [*here_(world(p)), *p[2:]]; T = lambda deg: round((deg + spin + 180) % 360 - 180, 1); ring = lambda ps: [P(p) for p in ps]
    blade = lambda b: [*(lambda v: np.round([v @ Q, v @ H], 3).tolist())(r * b[0] + h * b[1]), *b[2:]]; on = LineString(np.vstack([R, R[:1]])); q = {'s': round(i1 * ds, 1), 'name': j['name'], 'r': j.get('r', 20), 'own': [1, -1]}
    # The side street that this loop rides now is no side street any more, and its crossings lie across the ridden road.
    along = lambda p: round((p - O) @ H, 1) if abs((p - O) @ H) < 4 else round((float(tree.query(p)[1]) * ds - i1 * ds + L / 2) % L - L / 2, 1); q['arms'], q['across'] = [], []
    for a in j.get('arms', []):
        line = [world(p) for p in a['line']]
        gaps = [on.distance(LineString(line).interpolate(k)) for k in range(12, int(min(60, LineString(line).length)), 6)]
        if max(gaps) < 4.5: q['across'] += [[along(world(z[:2])), *z[2:]] for z in a.get('zebra', [])]; print('  ridden now:', {k: v for k, v in a.items() if k in ('width', 'mid', 'walks')}); continue
        q['arms'].append({**a, 'line': ring(a['line']), **({'zebra': [P(z) for z in a['zebra']]} if 'zebra' in a else {})})
    far, step = about['off'], 4 if about['off'] > 0 else -4; street = [old[int(round((s0 + k) / d0)) % n_] for k in range(0, far + step, step)]; street = [O] + [p for p in street if on.distance(Point(p)) > 3]; crossings = [(s0 + z[0], z[1:]) for z in j.get('across', [])]
    mine = {'line': [here_(p) for p in street], 'until': abs(far), **about['arm']}; q['arms'].append(mine)
    for s, more in crossings:
        p = old[int(round(s / d0)) % n_]
        if on.distance(Point(p)) < 3: q['across'].append([along(p), *more])
        else: mine.setdefault('zebra', []).append([*here_(p), *more])
    KNOWN = {'corners': P, 'covers': P, 'trees': P, 'plants': P, 'felled': P, 'posts': P, 'names': lambda e: [*here_(world(e)), [blade(b) for b in e[2]]], 'signs': lambda e: [*here_(world(e)), T(e[2]), *e[3:]], 'made': lambda e: [*here_(world(e)), T(e[2]), *e[3:]],
             'cars': lambda e: [*here_(world(e)), T(e[2]), *e[3:]], 'drains': lambda e: [*here_(world(e)), T(e[2]), *e[3:]], 'marks': lambda e: [e[0], *here_(world(e[1:3])), T(e[3])], 'boards': lambda e: [*here_(world(e)), *e[2:5], T(e[5]), *e[6:]], 'teeth': lambda e: [*here_(world(e[:2])), *here_(world(e[2:4])), T(e[4])], 'blocks': lambda e: [*here_(world(e[:2])), *here_(world(e[2:4]))],
             'walks': lambda e: [*e[:2], ring(e[2]), *e[3:]], 'hug': lambda e: [*e[:3], ring(e[3])], 'paved': lambda e: [e[0], ring(e[1])], 'lines': lambda e: {**e, 'p': ring(e['p'])}, 'fences': lambda e: [*e[:3], ring(e[3]), *e[4:]], 'hedges': lambda e: [*e[:3], ring(e[3]), *e[4:]], 'graves': None, **{k: ring for k in ('bare', 'tar', 'cut', 'over', 'lawn', 'soil', 'rails', 'zone')}}
    for key, v in j.items():
        if key in ('s', 'name', 'r', 'own', 'arms', 'across'): continue
        if key == 'graves': q[key] = ring(v)
        elif key in KNOWN: q[key] = [KNOWN[key](e) for e in v]
        else: q[key] = v; assert isinstance(v, (int, bool)), key
    # What was noted along the other loop round about, outside the plan.
    if 'near' in about:
        a, b = about['near']; notes_ = json.load(open(f'tools/{loop}/notes.json')); half = json.load(open(f'tools/{loop}/seen.json'))['half']; edge = lambda s, side: float(np.interp(s, [v[0] for v in half], [v[1 if side > 0 else 2] for v in half]))
        def spot(s, side, off): i = int(round(s / d0)) % n_; return here_(old[i] + np.array([-Do[i][1], Do[i][0]]) * side * (edge(s, side) + off))
        inside = [e for e in out['notes'].get('trees', [])]
        for s, side, off, *more in notes_.get('trees', []):
            if a <= s <= b: q.setdefault('trees' if more[1] >= 4.5 and more[0] not in ('thuja', 'apple', 'ball') else 'plants', []).append([*spot(s, side, off), *more])
        for s, side, off, what, *colour in notes_.get('things', []):
            if a <= s <= b and what not in ('parked car',) and not colour: q.setdefault('posts', []).append([*spot(s, side, off), what])
        for key in ('fences', 'hedges'):
            for s, e, side, off, *more in notes_.get(key, []):
                if a <= s and e <= b and not isinstance(off, list): q.setdefault(key, []).append([*more[:3], [spot(k, side, off) for k in np.linspace(s, e, max(2, int((e - s) / 4)))][::side], *([more[3]] if len(more) > 3 else [])])
    return q


out['junctions'] += [turned(q) for q in ABOUT.get('turned', [])]; out['junctions'].sort(key=lambda j: j['s'])
for part in ('notes', 'seen'):
    for key, v in out[part].items(): v.sort(key=lambda e: e[0] if isinstance(e, list) and isinstance(e[0], (int, float)) else 0) if key not in ('lays',) else None
del out['names']
with open(FACTS + 'shared.json', 'w') as f: f.write('{\n' + ',\n'.join(f'"{part}": ' + (('{\n' + ',\n'.join(f' {json.dumps(k, ensure_ascii=False)}: [\n' + ',\n'.join('  ' + json.dumps(e, ensure_ascii=False) for e in v) + '\n ]' for k, v in q.items()) + '\n}') if isinstance(q, dict) else '[\n' + ',\n'.join('  ' + json.dumps(e, ensure_ascii=False) for e in q) + '\n]') for part, q in out.items()) + '\n}\n')
print({k: len(v) for k, v in out['notes'].items()}, 'junctions', len(out['junctions']))
