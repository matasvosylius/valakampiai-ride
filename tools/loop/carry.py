"""Take over what was noted along another loop, for the stretches of road that both ride.

    tools/.venv/bin/python tools/loop/carry.py ruda-plus

"shared" in loop.json says which: [[the other loop, from, to], ...], in metres along that one, in the direction it is ridden (across its start too). Run after route.py.
Both roads come from the same open map, so every place is found again on the road itself, metre by metre, and nothing is moved by hand.

Outputs, in the folder of this loop: shared.json, the notes, plans of junctions and long stretches of the other loop, in this one's metres.
common.py puts them together with this loop's own files each time a tool reads them, so what is changed there is changed for both after running this again.
A plan of a junction is left out if this loop turns there where the other one doesn't: it needs a plan of its own.
"""
import json, math
from common import *
from scipy.spatial import cKDTree

here = json.load(open(OUT + 'route.json')); R = np.c_[here['x'], here['n']]; L = here['length']; ds = L / len(R); tree = cKDTree(R)
SPAN = 'fences hedges rows woods open fields verge walks road lines rails posts banks stacks shores parks'.split() + ['lamp rows', 'no fences']  # from, to, ...
SPOT = 'drives trees humps lamps signs shelters things names sculptures mounds made ponds hills'.split() + ['no street signs', 'crossings']  # place, ...
SEEN_SPAN, SEEN_SPOT = 'lit pavements paths edges centre solid rows clearings chevrons posts rails poles mown'.split(), 'crossings humps homes bays towns turns signs things'.split()
out = {'notes': {}, 'junctions': [], 'seen': {}, 'names': []}


class Shared:
    """One stretch of another loop."""
    def __init__(self, loop, a, b):
        about = json.load(open(f'tools/{loop}/loop.json')); there = json.load(open(f'public/data/{loop}/route.json')); la0, lo0 = about['middle']; kx = 111320 * math.cos(math.radians(la0))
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
    left = set(all_) - {'done', 'poles', 'lays', 'houses', 'no roads', 'loose roads', *SPAN, *SPOT}; assert not left, f'nobody knows how to move {left}'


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
for part in ('notes', 'seen'):
    for key, v in out[part].items(): v.sort(key=lambda e: e[0] if isinstance(e, list) and isinstance(e[0], (int, float)) else 0) if key not in ('lays',) else None
del out['names']
with open(FACTS + 'shared.json', 'w') as f: f.write('{\n' + ',\n'.join(f'"{part}": ' + (('{\n' + ',\n'.join(f' {json.dumps(k, ensure_ascii=False)}: [\n' + ',\n'.join('  ' + json.dumps(e, ensure_ascii=False) for e in v) + '\n ]' for k, v in q.items()) + '\n}') if isinstance(q, dict) else '[\n' + ',\n'.join('  ' + json.dumps(e, ensure_ascii=False) for e in q) + '\n]') for part, q in out.items()) + '\n}\n')
print({k: len(v) for k, v in out['notes'].items()}, 'junctions', len(out['junctions']))
