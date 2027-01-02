"""Take over what was noted along one loop for another one that runs along the same road, in the same direction.

    tools/.venv/bin/python tools/loop/reuse.py treniruociu bezdonys 9355 925

Everything between those metres of the older loop goes into the notes of the new one, moved to its own metres and its own frame; what the new
one had there before is replaced, all else in its files stays. The stretch may go across the start of the older loop, as it does here. Needs the route.json of both. Run it again if the new loop begins elsewhere.

    tools/.venv/bin/python tools/loop/reuse.py treniruociu looked 0 5000

takes over what somebody saw along the new road itself and wrote down in metres of their own, see looked.py. `looked/verkiai` is a folder of the
same kind in that one: a list for each part of the road. With `rough` in place of `looked` it takes
the notes of the folder `rough`, in the same metres: there somebody looked only once every 250 m, so that road does not count as `done`.
"""
import json, math, os, sys
import numpy as np
from common import ABOUT, FACTS, KX, KY, LAT0, LON0, OUT, facts
from scipy.spatial import cKDTree

if len(sys.argv) != 4: sys.exit(__doc__)
OLD, A, B = sys.argv[1], float(sys.argv[2]), float(sys.argv[3])

class Way:
    def __init__(self, folder):
        q = json.load(open(f'{folder}/route.json')); self.r = np.c_[q['x'], q['n']]; self.L = q['length']; self.ds = q['ds']; self.origin = q['origin']; self.tree = cKDTree(self.r); self.open = 'open' in q
    def at(self, s): k = s / self.ds; i = int(math.floor(k)); f = k - i; n = len(self.r); return self.r[i % n] * (1 - f) + self.r[(i + 1) % n] * f
    def near(self, p):
        """Metres along the way of the place nearest to p."""
        i = int(self.tree.query(p)[1]); n = len(self.r); best = (1e9, 0)
        for j in (i - 1, i) if not self.open else {min(max(j, 0), n - 2) for j in (i - 1, i)}: a, b = self.r[j % n], self.r[(j + 1) % n]; f = float(np.clip((p - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)); best = min(best, (math.dist(a + (b - a) * f, p), (j + f) * self.ds))
        return best[1] % self.L, best[0]
new = Way(OUT); CLOSE = OLD.split('/')[0] == 'looked'; LOOKED = CLOSE or OLD == 'rough'
if LOOKED:  # the same road, only counted otherwise
    import looked
    old = Way(OUT); list_ = looked.List(OLD if CLOSE else 'looked', new); old.ds = .5; old.L = list_.L; old.r = list_.line(new, old.ds); old.tree = cKDTree(old.r)
else: old = Way(f'public/data/{OLD}')
THEIRS = FACTS + OLD + ('/looked-' if CLOSE else '/') if LOOKED else f'tools/{OLD}/'
if LOOKED and not 0 <= A < B <= old.L: sys.exit(f'those metres end at {old.L:.0f}')
B = A + (B - A) % old.L; KXO = 111320 * math.cos(math.radians(old.origin[0]))
def moved(p): return np.array([(old.origin[1] + p[0] / KXO - LON0) * KX, (old.origin[0] + p[1] / KY - LAT0) * KY])
def metres(s):
    """A place along the old loop, along the new one. The tools put things at the nearest point of the way, so it is that point which is moved."""
    q, off = new.near(moved(old.at(round(s / old.ds) * old.ds))); assert off < 1.5, f'the loops part at {s:.0f} m of {OLD}: {off:.1f} m from each other'; return round(q, 1)
checks = [(s, metres(s)) for s in np.arange(A, B, 50)]; assert all(0 < (b[1] - a[1]) % new.L < 60 for a, b in zip(checks, checks[1:])), 'the two loops do not run the same way round there'
FROM, TO = metres(A), metres(B); on = lambda s: A + (s - A) % old.L; inside = lambda s: on(s) <= B; ours = lambda s: (s - FROM) % new.L <= (TO - FROM) % new.L

if OLD == 'rough' and (met := [q for q in facts('notes.json', {}).get('done', []) if q[0] < TO - 1 and q[1] > FROM + 1]): sys.exit(f'somebody has looked closely at {met[0][0]:.0f} to {met[0][1]:.0f} m already; that stays')

def clip(a, b):
    """Where a stretch begins, and the part of it that lies on the shared road, all in metres that go on across the start of the old loop. Or nothing."""
    u = on(a); u -= old.L * (u > B); lo, hi = max(u, A), min(u + (b - a if b > a else (b - a) % old.L), B); return (u, lo, hi) if hi > lo else None
def spans(rows, off=None):
    out = []
    for q in rows:
        if c := clip(q[0], q[1]):
            u, lo, hi = c; a = q[0]; q = [metres(lo), metres(hi), *q[2:]]
            if off is not None and isinstance(q[off], list): d = [(u + (s - a) % old.L, m) for s, m in q[off]]; there = [(float(np.interp(v, *zip(*d)))) for v in (lo, hi)]; q[off] = [[metres(min(max(s, lo), hi)), there[0] if s < lo else there[1] if s > hi else m] for s, m in d]
            out.append(q)
    return out
points = lambda rows: [[metres(q[0]), *q[1:]] for q in rows if inside(q[0])]
places = lambda rows: [metres(s) for s in rows if inside(s)]
def steps(rows):
    """Values that hold from place to place, with those at both ends of the shared road."""
    s = [q[0] for q in rows]; end = lambda v: [metres(v), *(round(float(np.interp(v % old.L, s, [q[k] for q in rows])), 2) for k in range(1, len(rows[0])))]
    return [end(A)] + [[metres(q[0]), *q[1:]] for q in sorted(rows, key=lambda q: on(q[0])) if A < on(q[0]) < B] + [end(B)]
def across(rows): return [[side, [[metres(s), *more] for s, *more in cut if inside(s)]] for side, cut in rows if sum(inside(q[0]) for q in cut) > 1]
def wires(rows):
    out = []
    for q in rows:
        if not any(inside(p[0]) for p in q['at']): continue
        at = []
        for s, side, off, *more in q['at']:  # a pole beyond the shared road, or away from it, keeps its place on the map
            if isinstance(off, list): p = moved(np.array(off)); at.append([round(new.near(p)[0], 1), side, np.round(p, 1).tolist(), *more])
            elif inside(s): at.append([metres(s), side, off, *more])
            else: p = aside(s, side, off); at.append([round(new.near(p)[0], 1), side, np.round(p, 1).tolist(), *more])
        out.append({**q, 'at': at})
    return out
def facing(fact):
    """Single walls of a house are given by their place on the map."""
    return {**fact, 'faces': [{**w, 'at': np.round(moved(np.array(w['at'], float)), 2).tolist()} for w in fact['faces']]} if isinstance(fact, dict) and 'faces' in fact else fact
def homes(rows):
    """Houses are given by their middle: all of them that lie nearer to the shared road than to the rest of the old loop."""
    out = []
    for q in rows:
        if not inside(old.near(np.array(q['at']))[0]): continue
        there = lambda p, k=2: np.round(moved(np.array(p, float)), k).tolist()
        q = facing({**q, 'at': there(q['at'], 1)})
        if 'parts' in q: q['parts'] = [[[there(p) for p in corners], facing(fact)] for corners, fact in q['parts']]
        out.append(q)
    return out
if LOOKED: h_ = np.array(list_.half(json.load(open(FACTS + (OLD if CLOSE else 'looked') + '/looked-seen.json'))['half']), float); WIDE = {side: np.interp(np.arange(len(old.r)) * old.ds, h_[:, 0], h_[:, k]) for side, k in ((1, 1), (-1, 2))}
else: known = json.load(open(f'public/data/{OLD}/world.json')); WIDE = {1: known['roadLeft'], -1: known['roadRight']}
def aside(s, side, off): d = old.at(s + 1) - old.at(s - 1); d /= np.hypot(*d); return moved(old.at(s) + np.array([-d[1], d[0]]) * side * (WIDE[side][int(round(s / old.ds)) % len(old.r)] + off))
SPANS = {'done', 'rows', 'woods', 'open', 'parks', 'fields', 'verge', 'walks', 'road', 'lines', 'posts', 'rails', 'banks', 'reeds', 'no fences', 'lamp rows', 'shores', 'pavements', 'paths', 'edges', 'centre', 'solid', 'mown', 'lit', 'chevrons'}
AWAY, IDS = {'fences', 'hedges', 'stacks'}, {'loose roads', 'paved roads', 'no roads'}
POINTS = {'drives', 'trees', 'humps', 'lamps', 'signs', 'shelters', 'things', 'names', 'sculptures', 'mounds', 'made', 'ponds', 'hills', 'homes', 'bays', 'towns'}
PLACES = {'turns', 'crossings', 'no stops', 'no street signs'}

def take(key, rows, seen):
    off = {'fences': 3, 'hedges': 3, 'things': 2}.get(key)
    if LOOKED and off: rows = [[*q[:off], max(q[off], .45), *q[off + 1:]] if isinstance(q[off], (int, float)) else q for q in rows]  # what was noted right at the asphalt keeps a hand's breadth from it
    if key == 'houses': return homes(rows)
    if key == 'poles' and not seen: return wires(rows)
    if key in ('lays', 'beaches'): return across(rows)
    if key == 'half' or key == 'woods' and seen: return steps(rows)
    if key in SPANS or key == 'poles': return spans(rows)
    if key in AWAY: return spans(rows, 3)
    if key in POINTS: return points([[facing(v) for v in q] for q in rows])
    if key in PLACES: return places(rows)
    if key in IDS: return rows
    sys.exit(f'nobody has said how to move {key}')
def keep(key, rows, seen):
    """What the new loop has of its own, away from the shared road."""
    if key in IDS or OLD == 'rough' and key in ('houses', 'poles'): return rows  # seen closely from the other road too
    if key == 'houses': return [q for q in rows if not ours(new.near(np.array(q['at']))[0])]
    if key == 'poles' and not seen: return [q for q in rows if not any(ours(p[0]) for p in q['at'])]
    if key in ('lays', 'beaches'): return [q for q in rows if not any(ours(p[0]) for p in q[1])]
    if key in PLACES: return [s for s in rows if not ours(s)]
    return [q for q in rows if not ours((q[0] + ((q[1] - q[0]) % new.L) / 2) % new.L if key in SPANS | AWAY and not (key == 'woods' and seen) else q[0])]
def write(name, data, deep=1):
    def text(v, d):
        if d > deep or not isinstance(v, (list, dict)) or not v: return json.dumps(v, ensure_ascii=False)
        pad = '\n' + ' ' * d
        return '{' + ','.join(pad + json.dumps(k, ensure_ascii=False) + ': ' + text(q, d + 1) for k, q in v.items()) + pad[:-1] + '}' if isinstance(v, dict) else '[' + ','.join(pad + text(q, d + 1) for q in v) + pad[:-1] + ']'
    open(FACTS + name, 'w').write(text(data, 1) + '\n')

order = lambda q: q if not isinstance(q, (list, dict)) else q[0] if isinstance(q, list) and isinstance(q[0], (int, float)) else 0
matched = looked.houses([q for q in json.load(open(THEIRS + 'seen.json'))['homes'] if inside(q[0])], old, WIDE, aside) if CLOSE else None
for name in ('seen.json', 'notes.json'):
    theirs = json.load(open(THEIRS + name)); mine = facts(name, {}); seen = name == 'seen.json'; out = {}
    if matched: theirs['homes' if seen else 'houses'] = matched[1 if seen else 0]
    if LOOKED and theirs.get('half'): theirs['half'] = list_.half(theirs['half'])
    for key in dict.fromkeys([*theirs, *mine]):
        if isinstance(mine.get(key), dict): out[key] = mine[key]; continue  # the bridges, by their place
        got = take(key, theirs.get(key, []), seen) if theirs.get(key) else []; own = [q for q in keep(key, mine.get(key, []), seen) if q not in got]; rows = own + got
        out[key] = sorted(rows, key=order) if all(isinstance(q, (int, float)) or isinstance(q, list) and isinstance(q[0], (int, float)) for q in rows) and key not in ('lays', 'beaches') else rows
        if got: print(f'{name[:-5]:6}{key:14}{len(got):5} taken over, {len(own)} of its own')
    write(name, out, 2)
def turned(q):
    """In a bend the line of a list may point elsewhere than the way does: its plans turn along."""
    if not LOOKED or q['s'] not in list_.ahead: return q
    a = spot(new, metres(q['s'])); by = (list_.ahead[q['s']] - a + 180) % 360 - 180
    if abs(by) < 3: return q
    print(f"the plan at {q['s']} turns by {by:.0f} degrees"); c, s = math.cos(math.radians(by)), math.sin(math.radians(by)); go = lambda p: [round(p[0] * c + p[1] * s, 1), round(p[1] * c - p[0] * s, 1)]
    pair = lambda v: isinstance(v, list) and len(v) == 2 and all(isinstance(k, (int, float)) for k in v)
    def deep(v): return go(v) if pair(v) else [deep(k) for k in v] if isinstance(v, list) else v
    out = {k: deep(v) if k in ('soil', 'tar', 'bare', 'lawn', 'walks', 'paved', 'fences', 'hedges', 'zone') else v for k, v in q.items()}
    for k in ('signs', 'posts', 'trees', 'names', 'things'): out.update({k: [[*go(v[:2]), *([round(v[2] + by, 1)] if k in ('signs', 'names') else v[2:3]), *v[3:]] for v in q[k]]} if k in q else {})
    if 'arms' in q: out['arms'] = [{**v, 'line': deep(v['line'])} if 'line' in v else v for v in q['arms']]
    return out
def spot(way, s): a, b = way.at(s - way.ds), way.at(s + way.ds); return math.degrees(math.atan2(*(b - a)))
plans = [{**turned(q), 's': metres(q['s'])} for q in json.load(open(THEIRS + 'junctions.json')) if inside(q['s'])]; own = [q for q in facts('junctions.json', []) if not ours(q['s'])]
write('junctions.json', sorted(own + plans, key=lambda q: q['s']), 1); print(f'{len(plans)} junctions taken over, {len(own)} of its own; the shared road is now {FROM:.0f} to {TO:.0f} m')
