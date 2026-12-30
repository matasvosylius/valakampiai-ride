"""What stands beside a loop: signs, lamps, stops, guard rails, guide posts, power lines.

Taken from the open map as far as it says so; what it leaves out comes from its seen.json (notes taken by eye), or from the usual rules for
signs. Runs in seconds, after world.py and streets.py, and fills in what those two leave open in its world.json and streets.json.
"""
import json, math
import crossroads
from common import *
from PIL import Image
from scipy.ndimage import map_coordinates
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union

world, streets = (json.load(open(OUT + p)) for p in ('world.json', 'streets.json')); NOTES = facts('seen.json', {})
route = json.load(open(OUT + 'route.json')); R = np.c_[route['x'], route['n']]; L = route['length']; ds = L / len(R); rtree = cKDTree(R); line = whole(R); K = per_metre(R, L)
D = ahead(R); LEFT = np.c_[-D[:, 1], D[:, 0]]
HALF = {1: world['roadLeft'], -1: world['roadRight']}; MORE = Noted(L)
at = lambda s: int(round(s / ds)) % len(R); wrap = lambda d: apart(d, L)
def beside(s, side, off): return spot(R, s, ds) + spot(LEFT, s, ds) * side * (HALF[side][at(s)] + off_at(off, s))
def along(p): return line.project(Point(p)) / K
def clear_of_road(p, least):
    """The same place, or as much farther from the loop as it takes to stand `least` metres off its asphalt."""
    i = int(rtree.query(p)[1]); v = np.asarray(p, float) - R[i]; off = v @ LEFT[i]; side = 1 if off > 0 else -1; short = HALF[side][i] + least - abs(off)
    return np.asarray(p, float) + LEFT[i] * side * max(0, short)
things, segments, homes = load('infrastructure'), [s for s in load('segment') if s['subtype'] == 'road'], np.array([np.mean(b['p'], 0) for b in world['buildings'] if b['d'] < 300]); htree = cKDTree(homes)
CAR = ('primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street'); OWN = lambda g: g.intersection(line.buffer(3)).length > .7 * g.length

# ---------- large buildings that the map has no word for: farm sheds in the country, workshops and offices in town
for b in world['buildings']:
    ring = shapely.Polygon(b['p']); s = along(ring.centroid.coords[0])
    if b.get('use') in (None, 'barn', 'hall') and ring.area >= 330: b['use'] = 'hall' if within_spans('halls', s) else 'barn'
for o in load('building'):
    if o['class'] == 'garages':
        for b in world['buildings']:
            if o['g'].contains(Point(np.mean(b['p'], 0))): b['use'] = 'garages'

# ---------- the pieces of road the loop is made of, in the order of the ride
own = []
for o in segments:
    g = o['g']
    if o['class'] not in CLASSES or g.distance(line) > 2 or not OWN(g): continue
    f = lambda t, g=g: along(shapely.line_interpolate_point(g, t, normalized=True)); go = wrap(f(.5 + min(.02, 5 / g.length)) - f(.5)) > 0
    own.append((o, f, go))
limits = {1: [], -1: []}  # by direction: with the ride, against it
for o, f, go in own:
    for q in o.get('speed_limits') or []:
        a, b = q.get('between') or (0, 1); s0, s1 = f(a + 1e-4), f(b - 1e-4); v = q['max_speed']['value']; h = (q.get('when') or {}).get('heading'); s0, s1 = (s0, s1) if go else (s1, s0)
        for d in ((1, -1) if not h else (1,) if (h == 'forward') == go else (-1,)): limits[d].append([s0 if s0 < L - 3 else 0, v])
for d in limits:
    out = []
    for s, v in sorted(limits[d]):
        if not out or out[-1][1] != v: out.append([round(s), v])
    out[0][0] = 0; limits[d] = out
speed = lambda s, d=1: [v for a, v in limits[d] if a <= s % L][-1]
names = []
for o, f, go in sorted(own, key=lambda q: min(q[1](.02), q[1](.98)) if abs(q[1](.02) - q[1](.98)) < L / 2 else max(q[1](.02), q[1](.98))):
    s = min(f(.002), f(.998)) if abs(f(.002) - f(.998)) < L / 2 else max(f(.002), f(.998)); ref = [q['ref'] for q in o.get('routes') or [] if q.get('ref')]; name = o['name'] or (f'Road {ref[0]}' if ref else '')
    if name and (not names or names[-1][1] != name): names.append([round(s), name])
names[0][0] = 0

corners, posts, taken, backs = [], [], [], {}
# Where a crossroads was drawn corner by corner, its own signs stand there and no others.
JUNCTIONS = crossroads.load(R, D, ds); signs, corners, own_rails, own_things, own_cars = crossroads.beside_the_road(JUNCTIONS); taken += [np.array(q[:2]) for q in signs + corners + own_things]; own_signs = len(signs)
PLANS = [(j.disc, j.q.get('kept', False), bool(j.q.get('signs'))) for j in JUNCTIONS]
planned_crossings = crossroads.loop_crossings(JUNCTIONS, L)
LOOKED = ABOUT.get('signs') == 'seen'  # every sign of this loop was noted where it stands, also those on an island or in a pavement
told = lambda s: LOOKED and MORE.covers(s % L)  # on this loop nothing is added by rule where somebody looked
def planned(p, keys=()): q = Point(p); return any(disc.contains(q) and (not kept or has and 'crossing' in keys) for disc, kept, has in PLANS)
def clear(p, r=1.5): return all(math.hypot(p[0] - q[0], p[1] - q[1]) > r for q in taken)
def sign(s, side, keys, off=None, height=2.9, face=None, seen=False):
    """A post at `s`; `face` 1 looks at the ride, -1 at those who come the other way, else at the traffic on its own side. Where the signs were noted, no others are made up."""
    if not seen and MORE.covers(s): return
    face = face or -side
    twin = backs.get((round(s, 1), side, off, -face)) if LOOKED and off is not None else None  # plates back to back on one post
    if twin is not None: i = at(s); out = -D[i] * face; signs.append([*twin, round(math.degrees(math.atan2(out[0], out[1])) % 360, 1), height, keys]); return
    if planned(beside(s, side, off or 1), keys): return
    if off is None: off = 1.9 if speed(s) > 50 else .9
    for d in (0, 2, -2, 4, -4, 7, -7, 11):
        p = beside(s + d, side, off)
        if clear(p, .4 if seen and LOOKED else 1.5): break
    i = at(s + d); taken.append(p); out = -D[i] * face
    signs.append([round(float(p[0]), 2), round(float(p[1]), 2), round(math.degrees(math.atan2(out[0], out[1])) % 360, 1), height, keys]); backs[(round(s, 1), side, off, face)] = signs[-1][:2]

# ---------- where a place begins and ends, and the limits
towns = NOTES['towns']  # [where, the place behind, the place ahead]
for s, behind, ahead in towns:
    for side, leaves, enters in ((-1, behind, ahead), (1, ahead, behind)):  # a sign on the right for each direction, a few metres apart
        if enters: sign(s, side, [f'town:{enters}'], height=2.35, off=2.3)
        if leaves: sign(s + side * -9 if enters else s, side, [f'end:{leaves}'], height=2.35, off=2.3)
near_town = lambda s: any(abs(wrap(s - q[0])) < 60 for q in towns)
for d in (1, -1):
    list_ = limits[d]
    for k, (s, v) in enumerate(list_):
        before = list_[k - 1][1] if d == 1 else v; v = v if d == 1 else before
        if d == -1: before, v = list_[k][1], list_[k - 1][1]
        if before == v or (near_town(s) and v in (50, 90)): continue
        sign(s, -1 if d == 1 else 1, [f'end {before}' if v == 90 else str(v)])

# ---------- side roads: who gives way, street names, and a warning on the fast roads before them
ways = {}  # give-way and stop signs the map knows
for t in things:
    if t['class'] not in ('give_way', 'stop') or t['g'].distance(line) > 40: continue
    p = t['g']; o = min((q for q in segments if q['class'] in CAR + ('service',)), key=lambda q: q['g'].distance(p)); g = o['g']; m = g.project(p); a, b = (np.array(shapely.line_interpolate_point(g, x).coords[0]) for x in (max(0, m - 3), min(g.length, m + 3)))
    dir_ = (b - a) / (np.hypot(*(b - a)) or 1) * (1 if t['tags'].get('direction') != 'backward' else -1); right = np.array([dir_[1], -dir_[0]]); q = clear_of_road(np.array(p.coords[0]) + right * 4.2 - dir_ * 2.5, 1.2)
    if planned(q) or told(along(p)) or not clear(q, 6): continue
    signs.append([round(float(q[0]), 2), round(float(q[1]), 2), round(math.degrees(math.atan2(-dir_[0], -dir_[1])) % 360, 1), 2.85, ['stop' if t['class'] == 'stop' else 'yield']]); taken.append(q); ways[round(along(p))] = 1
joins = []
for o in segments:
    g = o['g']
    if o['class'] not in CAR or g.distance(line) > 1.5 or OWN(g): continue
    q = shapely.shortest_line(line, g).coords[0]; s = along(q); a = np.array(q); far = np.array(shapely.line_interpolate_point(g, min(14, g.length / 2) if Point(g.coords[0]).distance(Point(q)) < Point(g.coords[-1]).distance(Point(q)) else max(g.length - 14, g.length / 2)).coords[0]); v = far - a
    if np.hypot(*v) < 4: continue
    v /= np.hypot(*v); side = 1 if v @ LEFT[at(s)] > 0 else -1; joins.append((s, side, v, o))
for s, side, v, o in joins:
    if told(s): continue
    out = LEFT[at(s)] * side; u = v / max(.4, v @ out); base = R[at(s)] + u * (HALF[side][at(s)] + 3.6); q = clear_of_road(base + np.array([-v[1], v[0]]) * 4, 1.2)  # on the right of whoever comes out of the side road
    if not any(abs(wrap(s - w)) < 25 for w in ways) and not any(q[5][0] in ('yield', 'stop') and abs(wrap(s - q[0])) < 25 for q in MORE('signs')) and clear(q, 5) and not planned(q) and not any(j.disc.contains(Point(q)) and any({'yield', 'stop'} & set(g[4]) for g in j.q.get('signs', [])) for j in JUNCTIONS): signs.append([round(float(q[0]), 2), round(float(q[1]), 2), round(math.degrees(math.atan2(v[0], v[1])) % 360, 1), 2.85, ['yield']]); taken.append(q)
    if o['name'] and speed(s) <= 50:
        main = [n for a, n in names if a <= s + 1][-1]; q = R[at(s)] + u * (HALF[side][at(s)] + 1.8) + np.array([v[1], -v[0]]) * 4.6; q = clear_of_road(q, .9)
        if clear(q, 3) and not planned(q) and not any(abs(wrap(s - k)) < 30 for k in MORE('no street signs')): corners.append([round(float(q[0]), 2), round(float(q[1]), 2), [[round(float(v[0]), 3), round(float(v[1]), 3), o['name']]] + ([] if main.startswith('Road') else [[round(float(D[at(s)][0]), 3), round(float(D[at(s)][1]), 3), main]])]); taken.append(q)
turns = [s for s in NOTES['turns']]  # where the loop itself turns off at a junction
for s, side, v, o in sorted(joins, key=lambda q: q[0]):
    if speed(s) < 70 or any(abs(wrap(s - t)) < 60 for t in turns): continue
    both = any(q[1] != side and abs(q[0] - s) < 12 for q in joins)
    for d in (1, -1):
        w = s - d * 210
        if speed(w) < 70 or not (o['class'] != 'residential' or o['g'].length > 200): continue
        sign(w, -d, ['side both' if both else 'side left' if side * d > 0 else 'side right'])
for s in turns:
    for d in (1, -1):
        if speed(s - d * 230) >= 70: sign(s - d * 230, -d, ['crossroads'])
# Bends that need slowing down for.
A, B = np.roll(D, 10, 0), np.roll(D, -10, 0)
if OPEN: A[:10], B[-10:] = D[0], D[-1]
turn = np.arcsin(np.clip(A[:, 0] * B[:, 1] - A[:, 1] * B[:, 0], -1, 1)); sharp = np.abs(turn) > 40 / 130; run, bends = None, []
for i in range(len(R)):
    if sharp[i] and run is None: run = i
    if not sharp[i] and run is not None:
        bends.append((run * ds, i * ds, np.sign(turn[(run + i) // 2]))); run = None
for a, b, way in bends:
    if speed(a) < 70 or any(a - 80 < t < b + 80 for t in turns): continue
    sign(a - 170, -1, ['bend left' if way > 0 else 'bend right']); sign(b + 170, 1, ['bend right' if way > 0 else 'bend left'])
for a, b, n in NOTES['chevrons']:  # red and white arrows on the outside of a sharp bend, for both directions
    way = np.sign((D[at(a)][0] * D[at(b)][1] - D[at(a)][1] * D[at(b)][0]))
    for k in range(n):
        s = a + (b - a) * (k + 1) / (n + 1)
        for face in (1, -1): sign(s + face * 2, int(-way), [f"chevron {'left' if way * face > 0 else 'right'}"], 2.0, 1.15, face)
for s, side, off, face, height, keys in NOTES['signs']: sign(s, side, keys, off, height, face)
STOPS_ = [t['g'].coords[0] for t in things if t['class'] == 'bus_stop' and t['g'].distance(line) < 30]
for s, side, off, face, height, keys in MORE('signs'):
    keys = [k for k in keys if k != 'bus' or off > 12 or not any(math.dist(beside(s % L, side, off), q[:2]) < 25 for q in STOPS_)]  # the sign of a stop comes with the stop, where the open map knows one
    if keys: sign(s % L, side, keys, off, height, face, True)

# ---------- pedestrian crossings are drawn from the list; stops
stops, shelter, bench, bins = [], [], [], []
SEEN_ = [(s % L, side, off) for s, side, off, _, _, keys in MORE('signs') if 'bus' in keys and off <= 12]  # where the sign of a stop was seen to stand
for t in things:
    if t['class'] != 'bus_stop' or t['g'].distance(line) > 25: continue
    s = along(t['g']); side = 1 if (np.array(t['g'].coords[0]) - R[at(s)]) @ LEFT[at(s)] > 0 else -1; seen_ = min((q for q in SEEN_ if q[1] == side and abs(wrap(q[0] - s)) < 25), key=lambda q: abs(wrap(q[0] - s)), default=None)
    stops.append([round(seen_[0]), side, t['name'] or '', seen_[2]] if seen_ else [round(s), side, t['name'] or ''])  # most have no name in the map, and none is made up
    for key, list_ in (('shelter', shelter), ('bench', bench), ('bin', bins)):
        near_ = lambda what, far=25: [q for q in MORE(what) if q[1] == side and abs(wrap(q[0] - s)) < far]
        own_ = [q for q in near_('things') if q[3] == key] or (key != 'bin' and [q for q in near_('shelters', 30) if q[3] != 'none']) or (key == 'bin' and [q for q in near_('made') if 'bin' in str(q[5]).split()])  # noted by eye already
        if t['tags'].get(key) == 'yes' and not own_: list_.append(stops[-1][0])
here = lambda s, far=60: [q for q in MORE('shelters') if abs(wrap(q[0] - s)) < far]
stops = [q for q in stops if not any(abs(wrap(q[0] - s)) < 30 for s in MORE('no stops'))]
stops = sorted(q for q in stops if not (MORE.covers(q[0]) and here(q[0]) and min(h[2] for h in here(q[0])) > 12))  # one stands in a side street
shelter = [s for s in shelter if not MORE.covers(s)]

# ---------- guide posts in bends and at culverts on the fast roads, small things, guard rails
spots = []
for a, b, step, only in NOTES['posts']:  # on one side, or 0 for both
    for s in np.arange(a, b, step):
        if MORE.covers(s) or any(abs(wrap(s - q[0])) < 9 for q in joins): continue
        for side in (only,) if only else (1, -1): spots.append([s + (side < 0) * .5, side, .95, 'marker'])
for a, b, way in bends:
    if speed(a) < 70 or told(a): continue
    for s in np.arange(a - 20, b + 20, 14): spots.append([s, -1 if way > 0 else 1, .95, 'marker'])
spots += NOTES['things']
POSTS = {'marker': 'marker', 'red-white': 'marker' if LOOKED else 'striped post', 'grey-white': 'grey post', 'stone': 'stone'}
for a, b, step, only, kind in MORE('posts'):
    for k in range(int((b - a) % L // step) + 1):
        s = (a + k * step) % L
        if any(abs(wrap(s - q[0])) < 6 for q in joins): continue
        for side in (only,) if only else (1, -1): spots.append([s, side, .95, POSTS[kind]])
SHELTER = {'glass': 'steel shelter', 'steel': 'grey shelter', 'wood': 'wood shelter', 'brick': 'brick shelter', 'panels': 'panel shelter'}
spots += [[s % L, side, max(off, 1) + .8, SHELTER[kind], *colour] for s, side, off, kind, *colour in MORE('shelters') if kind != 'none']
NAMES = {'big bin': 'container', 'tyre': 'tyres', 'logs': 'logs', 'log pile': 'logs', 'bus shelter': 'steel shelter', 'notice board': 'board', 'roadside cross': 'cross', 'letterbox': 'letterboxes', 'post box': 'letterboxes', 'car': 'parked car'}
KNOWN = 'bench bin container recycling board billboard cross shrine boulder stone well transformer cabinet flag mirror bales logs tractor trailer swings greenhouse mast tyres stump carving letterboxes'.split() + ['water tower', 'wheelie bin', 'stork nest', 'picnic table', 'climbing frame', 'parked car', 'grey box', 'transformer tower', 'dark containers', 'satellite dish', 'fountain', 'statue', 'flower bed', 'pallets', 'field stone', 'black bin', 'half tyre', 'silo', 'chimney', 'gas box', 'beehives', 'low post', 'statue small', 'flower bowl', 'grave', 'camera pole', 'gazebo', 'washing line', 'trampoline', 'ball bush', 'oak pillars', 'price tower', 'pumps', 'direction board', 'brushwood', 'heap', 'pole barrier', 'culvert', 'bare trunk', 'war memorial', 'pine shrine', 'striped mast', 'pollard', 'factory chimney', 'steel chimney', 'tank', 'steel box', 'meter box', 'small cabinet', 'tall cabinet', 'letterbox', 'pipe end', 'wood chips', 'log wall', 'info pillar', 'advertising pillar', 'gantry', 'silos', 'cyclones', 'conveyor', 'lattice pylon', 'substation', 'steep hut', 'hydrant', 'cable drums', 'portable toilet']
cars, odd = own_cars, {}; mouths = [a['short'] for j in JUNCTIONS for a in j.arms]
for s, side, off, what, *colour in MORE('things'):
    what = NAMES.get(what, what)
    # Two old words for what is now noted apart.
    if what == 'wood chips': MORE.all.setdefault('mounds', []).append([s, side, off, 32, 11, 4.6, 'chips', *colour]); continue
    if what == 'log wall': MORE.all.setdefault('stacks', []).append([s - 13, s + 13, side, off, 6, 'logs', *colour]); continue
    if LOOKED and what == 'marker': spots.append([s % L, side, off, what]); continue
    if what not in KNOWN: odd[what] = odd.get(what, 0) + 1; continue
    if what == 'ball bush': MORE.all.setdefault('trees', []).append([s, side, off, 'ball', 1.7, 1.7]); continue
    if what == 'direction board' and planned(beside(s % L, side, off)): continue
    if what == 'parked car' and any(a.distance(Point(beside(s % L, side, off))) < 6.5 for a in mouths): continue
    if what == 'parked car': p = beside(s % L, side, off); d = D[at(s % L)] if int(s) % 2 else -LEFT[at(s % L)] * side; cars.append([*np.round(p, 2).tolist(), *np.round(d, 3).tolist(), 1]); continue
    spots.append([s % L, side, off, what, *colour])
if odd: sys.exit(f'things nobody can draw yet: {odd}')
out = []
for s, side, off, what, *colour in spots:
    p = beside(s, side, off); i = at(s); to = -LEFT[i] * side  # looks at the road
    if what == 'marker' and not clear(p, 1): continue
    taken.append(p); out.append([round(float(p[0]), 2), round(float(p[1]), 2), round(math.degrees(math.atan2(to[0], to[1])) % 360, 1), what] + ([side] if what == 'marker' else [1, *colour] if colour else []))
for t in things:
    if t['subtype'] == 'pedestrian' and t['class'] in ('artwork', 'information') and t['g'].distance(line) < 30 or t['class'] in ('water_tower', 'communication_tower') and t['g'].geom_type == 'Point' and t['g'].distance(line) < 200:
        p = clear_of_road(t['g'].coords[0], 1.5); q = R[at(along(t['g']))] - p
        if t['class'] == 'water_tower' and any(q[3] == 'water tower' and math.dist(p, beside(q[0] % L, q[1], q[2])) < 30 for q in MORE('things')): continue
        if LOOKED and t['class'] == 'communication_tower' and any('mast' in q[3] and math.dist(p, beside(q[0] % L, q[1], q[2])) < 30 for q in MORE('things')): continue
        if t['class'] == 'artwork' and any(math.dist(p, beside(s % L, side, off)) < 14 for s, side, off, *_ in MORE('sculptures')): continue  # somebody looked at it more closely
        out.append([round(float(p[0]), 2), round(float(p[1]), 2), round(math.degrees(math.atan2(q[0], q[1])) % 360, 1), {'artwork': 'carving', 'information': 'board', 'water_tower': 'water tower', 'communication_tower': 'mast'}[t['class']]])
# One-off things put together from simple parts (src/world/made.ts). They look the way they were seen to: degrees from the way of the ride.
made = [[*np.round(beside(s % L, side, off), 2).tolist(), round((math.degrees(math.atan2(*D[at(s % L)])) + look) % 360, 1), parts] for s, side, off, look, parts, *_ in MORE('made')] + [[*np.round(j.xy((x, y)), 2).tolist(), j.compass(deg), parts] for j in JUNCTIONS for x, y, deg, parts, *_ in j.q.get('made', [])]
if LOOKED:  # trees that died standing: a grey trunk and what is left of its boughs
    for s, side, off, kind, high, wide in MORE('trees'):
        if kind != 'dead': continue
        own = np.random.default_rng(int(s * 10)); foot = round(.05 + high * .009, 2); lean = own.uniform(-.03, .03, 2) * high; parts_ = [['bar', 'wood', '#8b8377', foot, 0, -.3, 0, round(lean[0] * .5, 2), round(high * .5, 2), round(lean[1] * .5, 2)], ['bar', 'wood', '#968e81', round(foot * .6, 3), round(lean[0] * .5, 2), round(high * .5, 2), round(lean[1] * .5, 2), round(lean[0], 2), high, round(lean[1], 2)]]
        for k in range(int(8 + high)):
            t = own.uniform(.28, .97); a = own.uniform(0, 2 * math.pi); far = wide / 2 * own.uniform(.5, 1) * (1.15 - t); x, z = lean * t; parts_.append(['bar', 'wood', '#857d70', round(.012 + .012 * (1 - t), 3), round(x, 2), round(high * t, 2), round(z, 2), round(x + math.cos(a) * far, 2), round(high * t + own.uniform(-.12, .2) * far, 2), round(z + math.sin(a) * far, 2)])
        made.append([*np.round(beside(s % L, side, off), 2).tolist(), 0, parts_])
noted_ = unary_union([LineString([beside(s, side, off) for s in MORE.span(a, b, 4)]).buffer(4) for a, b, side, off in MORE('rails')] + [Polygon()])  # the same rail is not drawn twice, once from the open map and once as it was noted
rails = [np.round(np.array(g.coords), 2).tolist() for t in things if t['class'] == 'guard_rail' and t['g'].distance(line) < 30 for g in crossroads.lines_in(t['g'].difference(noted_)) if g.length > 4 or g.equals(t['g'])]
beside_path = lambda a, b, side: any(q[2] == side and q[0] - 60 < a and b < q[1] + 20 for q in NOTES['paths'])
# Between the road and the path beside it runs a rail, open wherever somebody turns off.
barriers = []
for s0, s1, side, inner, outer in NOTES['paths']:
    gaps = [q[0] for q in joins] + [s for s, k in ((along(o['g'].coords[0]), o['g']) for o in segments if o['g'].geom_type == 'LineString' and o['class'] in ('track', 'service', 'path', 'footway', 'unknown') and o['g'].distance(line) < 5 and not OWN(o['g'])) if s0 < s < s1]; run = []
    for s in np.arange(s0 + 14, s1 - 10, 4):
        if any(abs(wrap(s - g)) < 9 for g in gaps) or len(run) > 45 or MORE.covers(s):
            if len(run) > 2: barriers.append(run)
            run = run[-1:] if len(run) > 45 and not MORE.covers(s) else []
            if not run: continue
        run.append(np.round(beside(s, side, inner + .45), 2).tolist())
    if len(run) > 2: barriers.append(run)
rails += [[np.round(beside(s, side, off), 2).tolist() for s in np.arange(a, b + .1, 2)] for a, b, side, off in NOTES['rails'] if not MORE.covers((a + b) / 2)]
rails += [[np.round(beside(s, side, off), 2).tolist() for s in MORE.span(a, b, 2)] for a, b, side, off in MORE('rails') if not beside_path(a, b, side)]
for a, b, side, off in MORE('rails'):  # the same light rail where it was noted
    if not beside_path(a, b, side): continue
    run = [np.round(beside(s, side, off), 2).tolist() for s in MORE.span(a, b, 4)]
    barriers += [run[k:k + 46] for k in range(0, len(run) - 2, 45)]

rails = own_rails + [q for q in rails if not planned(q[len(q) // 2])]; barriers = [q for q in barriers if not planned(q[len(q) // 2])]; out += own_things

# ---------- high-voltage lines with the pylons of the map, and the low lines that were noted
pylons, feet = [], [t for t in things if t['class'] in ('power_tower', 'power_pole')]
for t in things:
    if t['class'] not in ('power_line', 'minor_line') or t['g'].distance(line) > 400 or 'line' in t['tags']: continue
    on = sorted(((t['g'].project(q['g']), q['g'].coords[0]) for q in feet if q['g'].distance(t['g']) < 3), key=lambda q: q[0]); d = [line.distance(Point(q[1])) for q in on]
    kv = int(t['tags'].get('voltage', '10000').split(';')[0]); kv = kv if kv > 100 else kv * 1000; run = []
    for i, q in enumerate(on):
        # One more on either end, so that the wires lead somewhere.
        if min(d[max(0, i - 1):i + 2]) < 330: run.append(np.round(q[1], 1).tolist())
        elif len(run) > 1: pylons.append([kv // 1000, int(t['tags'].get('cables', 3)), run]); run = []
        else: run = []
    if len(run) > 1: pylons.append([kv // 1000, int(t['tags'].get('cables', 3)), run])
poles, wires = [], []
def odd_word(list_, word): print(f'{list_}: nobody can draw {word!r} yet')
for a, b, side, off, step, kind in NOTES['poles']:
    if MORE.covers((a + b) / 2): continue
    n = max(1, round((b - a) / step))
    for k in range(n + 1): poles.append({'p': np.round(beside(a + (b - a) * k / n, side, off), 2).tolist(), 'kind': kind}); taken.append(np.array(poles[-1]['p']))
    wires += [[len(poles) - n - 1 + k, len(poles) - n + k] for k in range(n)]
for row in MORE('poles'):  # each as [distance, side, metres off, lamp, strut], in the order of the wires; the metres can also be the place itself, [east, north]
    last = None
    if row['kind'] not in ('wood', 'concrete', 'stub'): odd_word('poles', row['kind']); row['kind'] = 'wood'
    for s, side, off, lamp, strut, *own_kind in row['at']:  # one pole of another kind than the rest of its line can say so
        i = at(s % L); p = np.array(off, float) if isinstance(off, list) else beside(s % L, side, off); to = -LEFT[i] * side; o = {'p': np.round(p, 2).tolist(), 'kind': (own_kind or [row['kind']])[0], 'high': row.get('height', 9), 'wires': row.get('wires', 4), **({'colour': row['colour']} if row.get('colour') and (own_kind or [row['kind']])[0] == 'concrete' else {})}
        if lamp: o['lamp'] = round(math.degrees(math.atan2(to[0], to[1])) % 360, 1)
        if strut == 2: o['legs'] = 2
        elif strut: o['strut'] = np.round(p - to * .4 + D[i] * 2.6 if strut == 1 else p + D[i] * strut[0] - to * strut[1], 2).tolist()  # or as it was seen: metres along the ride, and away from the road
        k = next((k for k, q in enumerate(poles) if math.dist(q['p'], p) < .7), len(poles))  # where two lines meet they hang on one pole
        if k == len(poles): poles.append(o); taken.append(p)
        if last is not None and math.dist(poles[last]['p'], p) < 95: wires.append([last, k])
        last = k
lamps, twins = [], []
for s, side, off, kind, *tall_ in MORE('lamps') + [[a + k * step, side, off, kind] for a, b, step, side, off, kind, *_ in MORE('lamp rows') for k in range(int((b - a) % L // step) + 1)]:
    p = beside(s % L, side, off); i = at(s % L); to = -LEFT[i] * side; taken.append(p)
    if kind == 'twin': twins.append([round(float(p[0]), 2), round(float(p[1]), 2), tall_[0] if LOOKED and tall_ and tall_[0] > 11 else 11, *tall_[1:]]); continue  # an arm to each side, between two carriageways
    lamps.append([round(float(p[0]), 2), round(float(p[1]), 2), round(math.degrees(math.atan2(to[0], to[1])) % 360, 1), kind])
for a, b, step, side, off, kind in NOTES['lit']:
    if MORE.covers((a + b) / 2): continue
    for s in np.arange(a, b, step):
        for d in (0, 1.5, -1.5, 3, -3, 5):
            p = beside(s + d, side, off)
            if clear(p, .9): break
        taken.append(p); i = at(s + d); to = -LEFT[i] * side; lamps.append([round(float(p[0]), 2), round(float(p[1]), 2), round(math.degrees(math.atan2(to[0], to[1])) % 360, 1), kind])

# ---------- deep wood on both sides, away from houses: there one hears the birds
canopy = Canopy(); ss = np.arange(0, L, 20); tall = np.ones(len(ss), bool)
for side in (1, -1):
    p = np.array([[beside(s, side, o) for o in (8, 14, 20, 28, 36)] for s in ss]); tall &= canopy(p[..., 0], p[..., 1]).mean(1) > 6
tall &= htree.query([R[at(s)] for s in ss])[0] > 90; wild, run = [], None
for s, on in zip(np.r_[ss, L], np.r_[tall, False]):
    if on and run is None: run = s
    if not on and run is not None:
        if s - run > 260: wild.append([round(run), round(s)])
        run = None

# ---------- the front of the yards: fences and hedges as they were noted, open where somebody drives in
front = {'fences': [], 'gates': [], 'hedges': [], 'drives': streets.pop('ways', None) or streets.get('front', {}).get('drives', []), 'plants': []}; r2 = lambda p: np.round(p, 2).tolist()
WIDE = {'track': 3.2, 'path': 1.4, 'footway': 2, 'service': 4.2, 'cycleway': 2.6}
ways_ = shapely.unary_union([o['g'].buffer(WIDE.get(o['class'], 6) / 2 + .3, cap_style='flat') for o in segments if o['g'].distance(line) < 60 and not OWN(o['g'])])
cuts = shapely.unary_union(([] if LOOKED else [ways_])
                           + [LineString([beside(s % L, side, -.5), beside(s % L, side, max(long, 2) + 6)]).buffer(width / 2 + .1, cap_style='flat') for s, side, width, _, long, _ in MORE('drives')]
                           + [shapely.Polygon(b['p']).buffer(.2) for b in world['buildings'] if b['d'] < 60])
def pieces(a, b, side, off, step, most):
    """The line from a to b beside the road, open at every way in, in pieces of at most so many lengths; its outside looks at the road. With each: whether it begins and ends a run."""
    whole = LineString([beside(s, side, off) for s in MORE.span(a, b, 2)][::side]).simplify(.04); left = whole.difference(cuts)
    if LOOKED: across = whole.intersection(ways_); left = left.difference(shapely.unary_union([g for g in getattr(across, 'geoms', [across]) if g.length < 9]))  # a way that runs along the fence is no way through it
    for run in getattr(left, 'geoms', [left]):
        if run.is_empty or run.length < .8: continue
        n = max(1, round(run.length / step)); p = [np.array(run.interpolate(k / n, normalized=True).coords[0]) for k in range(n + 1)]; k = 0
        while k < n:
            m = n if n - k < most * 1.4 else k + most; yield p[k:m + 1], (k == 0) + 2 * (m == n); k = m
FENCES = ('mesh', 'chain', 'pickets', 'boards', 'slats', 'pillars', 'iron', 'sheet', 'concrete', 'wall', 'rail', 'churchyard', 'pillar boards', 'gabion', 'noise wall', 'blinds', 'railing')
for a, b, side, off, kind, high, colour, *second in MORE('fences'):
    if kind not in FENCES: odd_word('fences', kind); kind = 'boards'
    for p, ends in pieces(a, b, side, off, 2 if kind in ('concrete', 'wall') else 3 if kind in ('pillars', 'pillar boards') else 3.7 if kind == 'churchyard' else 2.5, 10): front['fences'].append([kind, high, colour, ends, [r2(q) for q in p], *second[:1]])
for a, b, side, off, kind, high, wide in MORE('hedges'):
    for p, _ in pieces(a, b, side, off, 1, 16): front['hedges'].append([kind, high, wide, [r2(q) for q in p]])
KEPT = {'mesh': '#3c4a42', 'boards': '#7a5c40', 'pickets': '#7a5c40', 'pillar boards': '#7a5c40', 'iron': '#26282a', 'sheet': '#5a4032', 'slats': '#33363a'}
for s, side, width, _, long, gate in MORE('drives'):
    if gate == 'none': continue
    if gate not in FENCES: odd_word('gates', gate); continue
    by = [q for q in MORE('fences') if q[2] == side and ((s - q[0] + 7) % L) <= ((q[1] - q[0]) % L) + 14]; f = min(by, key=lambda q: abs(q[3] - long)) if by else None
    off, high, colour = (f[3], f[5] if f[4] != 'churchyard' else 2, f[6] if f[4] == gate or f[4] in ('chain', 'pickets', 'slats', 'pillar boards') and gate in ('mesh', 'boards') else KEPT[gate]) if f else (max(1, long), 1.6, KEPT[gate]); u = [beside((s + k * width / 2) % L, side, off) for k in (-1, 1)][::side]; front['gates'].append([gate, high, colour, *map(r2, u)])
for s, side, off, kind, high, wide in MORE('trees'):
    if bushy(kind, high): front['plants'].append([*r2(beside(s % L, side, off)), bushy(kind, high), high, wide])
    elif kind in ('thuja', 'apple', 'ball'): p = beside(s % L, side, off); front['plants'].append([*r2(p), 'bush' if kind == 'ball' else kind, high, wide])
    elif FIELD_PINES and (kind == 'pine' or kind.endswith('spruce') and high >= 3.5): continue
    elif LOOKED and kind == 'willow' and high < 2.5: i = at(s % L); p = beside(s % L, side, off); front['hedges'].append(['thicket', high, wide, [r2(p - D[i] * .4), r2(p + D[i] * .4)]])  # a bush
    elif LOOKED and kind != 'dead' and high < 2.5 and not kind.endswith(('pine', 'spruce')): front['plants'].append([*r2(beside(s % L, side, off)), 'young', high, wide])
    elif high < {'pine': 4.5, 'spruce': 4.5, 'young': 2.5}.get(kind, 0): p = beside(s % L, side, off); front['plants'].append([*r2(p), kind, high, wide])  # too small for the wood
for a, b, side, off, step, kind, high in MORE('rows'):
    if kind in ('thuja', 'apple'): front['plants'] += [[*r2(beside((a + k * step) % L, side, off)), kind, high, round(high * (.32 if kind == 'thuja' else .9), 1)] for k in range(int((b - a) % L // step) + 1)]
    if bushy(kind, high): front['plants'] += [[*r2(beside((a + k * step) % L, side, off)), bushy(kind, high), round(high * (.9 + .05 * (k * 3 % 5)), 1), round(min(high * .75, max(step * 2.2, 2.5)), 1)] for k in range(int((b - a) % L // step) + 1)]
# A low wood is no row of thin trees: a thicket, or young pines and spruces so close that one sees nothing between them.
for a, b, side, off, kinds, tall, thick in MORE('woods'):
    if tall > 8: continue
    if sum(v for k, v in kinds.items() if k in ('pine', 'spruce')) >= .5 * sum(kinds.values()):
        step = max(1.6, tall * .55); kind = max(kinds, key=kinds.get)
        if FIELD_PINES and kind == 'pine': continue
        for row in range(3): front['plants'] += [[*r2(beside((a + (k + .5 * (row % 2)) * step) % L, side, off + .3 * tall + row * step * .9)), kind, round(tall * (.8 + .08 * ((k * 7 + row * 3) % 5)), 1), round(tall * .75, 1)] for k in range(int((b - a) % L // step))]
    elif thick >= .6:
        for deep in (2.5, 8.5, 15.5):
            for p, _ in pieces(a, b, side, off + deep, 1, 16): front['hedges'].append(['thicket', round(tall * .85, 1), 6.5, [r2(q) for q in p]])
for b in world['buildings']:
    b.pop('yard', None); c = np.mean(b['p'], 0); i = int(rtree.query(c)[1]); s = i * ds; side = 1 if (c - R[i]) @ LEFT[i] > 0 else -1
    if b['d'] > 60 or not MORE.covers(s): continue
    lines = [q[3] for q in MORE('fences') + MORE('hedges') if q[2] == side and ((s - q[0] + 5) % L) <= ((q[1] - q[0]) % L) + 10 and q[3] < b['d']]
    at_house = lambda list_: [q for q in list_ if q[2] == side and ((s - q[0]) % L) <= ((q[1] - q[0]) % L)]
    free = max([.8] + [q[3] + q[4] + .3 for q in at_house(MORE('walks')) if q[3] < 6] + [q[4] for q in at_house(MORE('verge')) if q[3] in ('sand', 'gravel', 'chips', 'paved') and q[4] < 9])  # behind the footpath and the sand
    if ABOUT.get('signs') == 'seen' and not lines and any(q[3] in ('fallow', 'ploughed', 'pasture') for q in at_house(MORE('fields'))): free = max(free, b['d'] - HALF[side][at(s)] - 6)  # a field was seen before the house, no garden
    if lines or b['d'] < 42 or within_spans('yards', s): b['yard'] = [round(min(lines), 1), 1] if lines else [round(min(free, max(.8, b['d'] - HALF[side][at(s)] - .5)), 1), 0]
crossroads.yard_fronts(JUNCTIONS, front)
# Where a fence was noted on a wall of the map, that wall is only its foot.
seen_ = shapely.union_all([LineString(f[4]).buffer(6) for f in front['fences'] if len(f[4]) > 1])
gone_ = shapely.union_all([shapely.convex_hull(shapely.MultiPoint([beside(s % L, side, d) for s in np.arange(s0, s1 + 1, 10) for d in (d0, d1)])) for s0, s1, side, d0, d1 in MORE('no fences')])  # the open map has one there, but nobody saw it
world['fences'] = [f for f in world['fences'] if gone_.intersection(LineString(f['p'])).length < 5]
if ABOUT.get('signs') == 'seen':  # every fence near the road was noted by eye, so the map only tells of those behind the houses
    near_road = line.buffer(20); parts_ = []
    for f in world['fences']:
        rest = LineString(f['p']).difference(near_road)
        parts_ += [{**f, 'p': [r2(q) for q in g.coords]} for g in (getattr(rest, 'geoms', None) or [rest]) if g.length > 3]
    world['fences'] = parts_
water_ = unary_union([Polygon(q['ring']).buffer(.5) for q in world.get('ponds', [])]) if ABOUT.get('streams') else Polygon()  # no fence or lamp stands in a brook
if not water_.is_empty: world['fences'] = [{**f, 'p': [r2(q) for q in g.coords]} for f in world['fences'] for g in crossroads.lines_in(LineString(f['p']).difference(water_)) if g.length > 2]
for f in world['fences']:
    if f['k'] == 'wall' and seen_.intersection(LineString(f['p'])).length > 15: f['h'] = .45
front['fences'] = [f for f in front['fences'] if LineString(f[4]).length > .05]
if ABOUT.get('signs') == 'seen': front['gates'] = [g for g in front['gates'] if math.dist(g[3], g[4]) > .05]  # Kazlų Rūda has five gates without width, which nobody sees
print('front', {k: len(v) for k, v in front.items()})

# ---------- writing on shops and boards, carved figures, heaps, stacks of wood
round2 = lambda *v: [round(float(q), 2) for q in v]; homes_ = [(shapely.Polygon(b['p']), b) for b in world['buildings'] if b['d'] < 200]; walls_ = shapely.STRtree([q[0] for q in homes_])
SIGNS = {'letters': 'letters', 'board': 'board', 'totem': 'totem', 'post': 'post', 'banner': 'banner', 'board on two posts': 'post', 'board on one post': 'post', 'board on posts': 'post', 'pylon': 'totem', 'plate': 'board', 'flag': 'banner', 'street plate on one post': 'post', 'road sign plate': 'board', 'board on three dark steel posts': 'post', 'direction board on two steel posts': 'post'}
names_, taken_faces = [], {}
def on_wall(p, face, wide, up):
    """The same place moved to just before the nearest wall that looks the same way, and the way that wall looks; or None if there is none."""
    a = math.radians(face); out = np.array([math.sin(a), math.cos(a)]); best = None
    for k in walls_.query(Point(p).buffer(7)):
        ring = np.array(shapely.geometry.polygon.orient(homes_[k][0]).exterior.coords)
        for q, r in zip(ring[:-1], ring[1:]):
            d = r - q; l = np.hypot(*d)
            if l < max(1, wide * .55): continue
            d /= l; n = np.array([d[1], -d[0]])
            if n @ out < .82: continue
            v = np.asarray(p) - q; u, far = v @ d, v @ n
            if not -4 < far < 2.6 or not -2 < u < l + 2: continue
            u = min(max(u, min(wide, l) / 2 + .1), l - min(wide, l) / 2 - .1); score = abs(far) + abs(u - v @ d)
            if best is None or score < best[0]: best = (score, q + d * u + n * .06, math.degrees(math.atan2(n[0], n[1])) % 360)
    return best and best[1:]
for row in MORE('names'):
    try:
        s, side, off, up, wide, high, look, what = row; what = dict(what); kind = SIGNS.get(what.get('kind', 'board'))
        if not kind: odd_word('names', what['kind']); kind = 'board'
        i = at(s % L); p = beside(s % L, side, off); face = (math.degrees(math.atan2(*D[i])) + look) % 360; o = {'kind': kind, 'lines': [[str(q[0]), *q[1:3]] for q in what.get('lines', [])]}
        for key in ('bg', 'logo', 'font', 'stripe'):
            if what.get(key): o[key] = what[key]
        if what.get('hangs'): o['wall'] = 1  # something else holds it
        elif kind in ('letters', 'board', 'banner') and up > .4:
            hit = on_wall(p, face, wide, up)
            if hit: p, face = hit; o['wall'] = 1
        if kind == 'totem':  # noted from both sides: each entry is one face
            twin = next((q for q in taken_faces.get('totem', []) if np.hypot(*(q[0] - p)) < .8 and abs((q[1] - face + 540) % 360 - 180) > 140), None)
            if twin: o['one'] = twin[2]['one'] = 1
            taken_faces.setdefault('totem', []).append((p, face, o))
        names_.append([*round2(*p, up, wide, high, face), round(max(3, HALF[side][i] + off), 1), o])
    except Exception as e: print('names: cannot read', row, repr(e))
names_ += [[*round2(*j.xy((x, y)), up, wide, high, j.compass(deg)), round(max(3, abs(x)), 1), dict(what, kind=SIGNS[what.get('kind', 'board')])] for j in JUNCTIONS for x, y, up, wide, high, deg, what in j.q.get('boards', [])]
sculptures = []
for row in MORE('sculptures'):
    try:
        s, side, off, words, high, colour, look = (*row, None, None, None)[:7] if len(row) < 7 else row[:7]; i = at(s % L); p = beside(s % L, side, off); face = math.degrees(math.atan2(*D[i])) + look if look is not None else math.degrees(math.atan2(*(-LEFT[i] * side)))
        sculptures.append([*round2(*p, face % 360), words, high or 0, colour])
    except Exception as e: print('sculptures: cannot read', row, repr(e))
mounds, stacks = [], []
for s, side, off, long, wide, high, kind, *colour in MORE('mounds'):
    if kind == 'grass': continue  # part of the land, see world.py
    if kind not in ('earth', 'sand', 'chips', 'gravel', 'manure', 'rubble'): odd_word('mounds', kind); kind = 'earth'
    i = at(s % L); mounds.append([*round2(*beside(s % L, side, off), math.degrees(math.atan2(*D[i])) % 360, long, wide, high), kind, *colour[:1]])
for a, b, side, off, high, kind, *colour in MORE('stacks'):
    if kind not in ('logs', 'planks', 'pallets', 'firewood'): odd_word('stacks', kind); kind = 'logs'
    run = LineString([beside(s, side, off) for s in MORE.span(a % L, b % L, 2)][::side]).simplify(.05); stacks.append([kind, high, (colour or [None])[0], [r2(q) for q in run.coords]])
print('names', len(names_), 'on walls', sum('wall' in q[7] for q in names_), 'sculptures', len(sculptures), 'mounds', len(mounds), 'stacks', len(stacks))

# ---------- in town, nothing stands on the asphalt or in the way of those who walk
under = crossroads.Underfoot(streets, np.asarray(Image.open(OUT + 'streets.png'))); in_town = lambda p: any(np.hypot(*(np.asarray(p[:2]) - j.o)) < 48 for j in JUNCTIONS); moved = 0
ANYWHERE = ABOUT.get('unseen') == 'map'  # where the junctions come from the open map, nobody has planned what stands beside them
def step_aside(list_, get=lambda q: q, road=.45, walk=.1, but=lambda q: False):
    global moved
    for q in list(list_):
        p = get(q)
        if but(q) or not (ANYWHERE or in_town(p)) or under.clear(p, road, walk): continue
        to = under.aside(p, road, walk); moved += 1
        if ANYWHERE and not in_town(p):  # it stays on its own side of the road
            i = int(rtree.query(p[:2])[1]); side_ = np.sign((np.asarray(p[:2]) - R[i]) @ LEFT[i]); beside_ = lambda v: ((np.asarray(v) - R[i]) @ LEFT[i]) * side_ > HALF[int(side_)][i] + .3
            if to is None or not beside_(to): to = next((np.round(v, 2).tolist() for r in np.arange(.5, 16, .5) for a in np.arange(0, 6.28, .3) if under.clear(v := np.asarray(p[:2]) + r * np.array([math.cos(a), math.sin(a)]), road, walk) and beside_(v)), None)
        if to is None and list_ is poles: continue  # the wires count them
        if to is None: list_.remove(q); print('LOST: no room for', q, 'at', round(along(p[:2]), 1)) if LOOKED else None
        else: p[:2] = to
for q in list(lamps):
    if not water_.contains(Point(q[:2])): continue
    ahead_ = D[int(rtree.query(q[:2])[1])]; to = next((p for k in (5, -5, 9, -9, 14, -14) if not water_.contains(Point(p := np.asarray(q[:2]) + ahead_ * k))), None)
    if to is None: lamps.remove(q)
    else: q[:2] = np.round(to, 2).tolist()
islands_ = unary_union([j.poly(p) for j in JUNCTIONS for kind, p in j.q.get('paved', []) if kind == 'setts'] + [Polygon()])  # of stone, in the middle of a road
ON_ISLAND = lambda q: bool({'keep right', 'pass both'} & set(q[4])) or islands_.contains(Point(q[:2]))
DRIVES = [q for q in front['drives'] if along(q[1]) < ABOUT.get('shared', L)] if LOOKED else []; under.pave(DRIVES)
if LOOKED: step_aside(signs, road=.4, walk=-9, but=ON_ISLAND); step_aside(corners, road=.4, walk=-9); step_aside(lamps, road=.4, walk=-9); step_aside(poles, lambda q: q['p'], road=.4, walk=-9); under.pave([]); step_aside(out, road=.5, walk=-9, but=lambda q: ANYWHERE and 'barrier' in q[3])
else: step_aside(signs, walk=-.45); step_aside(corners, walk=-.3); step_aside(lamps, road=.6); step_aside(poles, lambda q: q['p'], road=.6) if len(poles) else None; step_aside(out, walk=-.2)
if ANYWHERE: step_aside(names_, road=.3, walk=-9, but=lambda q: 'wall' in q[7] or q[7]['kind'] == 'letters')
under.pave(DRIVES); step_aside(front['plants'], road=.8, walk=.4); under.pave([])
FRESH = ABOUT.get('shared', L)  # from there on everything was taken over from another loop, and looked at there
def cleared(list_, points, wide):
    """A fence or a hedge in the way moves back from the road by as much as it takes, or has a gap there."""
    global moved
    for q in list(list_):
        p = q[points]
        if not any(in_town(v) and not under.clear(v, .3 + wide(q), .05 + wide(q)) or ANYWHERE and along(v) < FRESH and under(v)[0] > .1 for v in p): continue
        list_.remove(q); moved += 1; run = []
        for v in p + [None]:
            if v is not None:
                i = int(rtree.query(v)[1]); away = np.asarray(v, float) - R[i]; off = np.hypot(*away); away /= max(.01, off); far = off > 12 and under(v)[1] < 0  # on the edge of a car park
                to = next((np.round(np.asarray(v) + away * k, 2).tolist() for k in np.arange(0, 2.6, .2) if far or under.clear(np.asarray(v) + away * k, .3 + wide(q), .05 + wide(q))), None)
                if to is not None: run.append(to); continue
            if len(run) > 1: list_.append([*q[:points], run, *q[points + 1:]])
            run = []
cleared(front['fences'], 4, lambda q: 0); cleared(front['hedges'], 3, lambda q: q[2] / 2 * .8); print('stepped aside', moved)
if ANYWHERE:  # and no guard rail runs on across a street that joins
    for q in list(rails):
        p = np.array(shapely.segmentize(LineString([v[:2] for v in q]), 1).coords); on = np.array([under(v)[0] > .75 for v in p])
        if not on.any(): continue
        rails.remove(q); print('guard rail opened at', round(along(p[int(np.argmax(on))]), 1), 'by', int(on.sum()), 'm')
        for run in np.split(np.arange(len(p)), np.flatnonzero(np.diff(on.astype(int))) + 1):
            if not on[run[0]] and len(run) > 3: rails.append(np.round(p[run], 2).tolist())
# Trees too: a planted one moves a little, and none grows through a car park or a drive.
under.pave(front['drives'] if LOOKED else [])
on_sand = shapely.union_all([j.poly(p).buffer(1.4) for j in JUNCTIONS for p in j.q.get('soil', [])]) if ABOUT.get('signs') == 'seen' else Point(1e9, 1e9)  # nor on the bare sand of a side road
trees = np.fromfile(OUT + 'trees.bin', TREE); at_ = np.c_[trees['e'], trees['n']] / PER; keep = np.ones(len(trees), bool); felled = [(j.xy(q[:2]), q[2]) for j in JUNCTIONS for q in j.q.get('felled', [])]; own = cKDTree([j.xy(q[:2]) for j in JUNCTIONS for q in j.q.get('trees', [])] or [[1e9, 1e9]])
for i in sorted({int(i) for j in JUNCTIONS for i in np.flatnonzero(np.hypot(*(at_ - j.o).T) < 60)}):
    p = at_[i]; car = any(math.hypot(p[0] - q[0], p[1] - q[1]) < 3 for q in cars)
    if not car and under.clear(p, .7, .25): continue
    to = None if car or trees['w'][i] == 0 and trees['k'][i] not in (7, 12, 13) and under(p)[0] > .5 else under.aside(p, .7, .25, 2.6)
    if to is None: keep[i] = False
    else: trees['e'][i], trees['n'][i] = np.round(np.array(to) * PER)
keep &= ~np.any([np.hypot(*(at_ - p).T) < r for p, r in felled] + [np.zeros(len(trees), bool)], axis=0) | (own.query(at_)[0] < 1) | (trees['w'] > 0) & (trees['h'] >= 90); keep &= ~shapely.contains_xy(on_sand, at_) | (own.query(at_)[0] < 1)
if ABOUT.get('signs') == 'seen':  # a single tree that was seen there stands at its edge instead
    for i in np.flatnonzero(~keep & (trees['w'] > 0)):
        if any(math.dist(at_[i], p) < r for p, r in felled): continue
        spots = [at_[i] + d * np.array([math.cos(t), math.sin(t)]) for d in np.arange(.4, 4.6, .4) for t in np.arange(0, 6.28, .4)]
        to = next((p for p in spots if not on_sand.contains(Point(p)) and under.clear(p, .7, .25)), None)
        if to is not None: trees['e'][i], trees['n'][i] = np.round(np.array(to) * PER); keep[i] = True
        elif ABOUT.get('signs') == 'seen': print('LOST: a tree on paving at', round(along(at_[i]), 1))
if LOOKED:  # a tree that was seen moves out of a wall, a pavement or the road; the game would leave it out there
    land = land_of(world)
    high = lambda p: float(map_coordinates(land, [[(world['half'] - p[1]) / world['step']], [(p[0] + world['half']) / world['step']]], order=1, mode='nearest')[0])
    walls = shapely.STRtree([shapely.Polygon(b['p']) for b in world['buildings']]); put = 0
    round_ = [np.array([math.cos(a), math.sin(a)]) for a in np.arange(0, 6.28, .5)]
    def roomy(p, r): return under.clear(p, min(r, 3.5), max(.3, min(r, 3.5) - .1)) and all(under.clear(np.asarray(p) + (r - 2) * q, 2, 2) if r > 3.5 else under.clear(np.asarray(p) + r * q, .02, .02) for q in round_)  # the picture of the streets knows distances up to 4 m, and none in a square without paving
    def fits(p, r=.5): i = int(rtree.query(p)[1]); g = Point(p); return not water_.contains(g) and roomy(p, r) and abs((np.asarray(p) - R[i]) @ LEFT[i]) > max(HALF[1][i], HALF[-1][i]) + .7 and not len(walls.query(g, 'dwithin', 1.25)) and not on_sand.contains(g)
    LOW = {0: .7, 3: 1.6, 4: 1, 5: 1.4, 9: 1.2, 10: 1.2, 11: 1.1, 12: 1, 13: 1.25, 15: 1.2, 16: 1.8}  # by kind of tree: how much of the half width of the crown there is down there
    wet = np.flatnonzero(keep & ((trees['w'] == 0) | (rtree.query(np.c_[trees['e'], trees['n']] / PER)[0] > 60))); in_ = water_.buffer(-.8); shapely.prepare(in_); keep[wet[shapely.contains_xy(in_, np.c_[trees['e'], trees['n']][wet] / PER)]] = False  # none stands in the water: those seen beside the road move out of it below
    for i in np.flatnonzero(keep & (trees['w'] == 0) & (trees['k'] == 0) & (trees['h'] < 50)):  # a young pine from the map of tree heights
        p = np.array([trees['e'][i], trees['n'][i]]) / PER
        if rtree.query(p)[0] < 75 and not roomy(p, 3.2): keep[i] = False
    for i in np.flatnonzero(keep & (trees['w'] == 0) & ((trees['k'] != 0) & (trees['h'] < 45) | (trees['k'] == 8) & (trees['h'] < 130))):  # and a young one with leaves, and a maple, whose boughs hang low
        p = np.array([trees['e'][i], trees['n'][i]]) / PER; r = 2.75 if trees['h'][i] >= 45 else 1.85
        if rtree.query(p)[0] < 90 and not under.clear(p, r, r): keep[i] = False
    for i in np.flatnonzero(keep & (trees['w'] > 0)):
        p = np.array([trees['e'][i], trees['n'][i]]) / PER; k_ = int(trees['k'][i]); r = min(6.3, max(.65, trees['w'][i] / 20 * LOW.get(k_, 0) + .15))  # one with boughs lower than somebody on a bicycle keeps them off the paving
        if rtree.query(p)[0] > 60 or fits(p, r): continue
        seen_ = np.flatnonzero(keep & (trees['w'] > 0)); near = np.c_[trees['e'], trees['n']][seen_[seen_ != i]] / PER; near = near[np.hypot(*(near - p).T) < 9]; apart_ = lambda q: not len(near) or np.hypot(*(near - q).T).min() > 1.6
        spots = [np.round((p + d * np.array([math.cos(a), math.sin(a)])) * PER) / PER for d in np.arange(0, 9 if r > 2.5 else 6, .4) for a in (np.arange(0, 6.28, .35) if d else (0,))]  # rounded as they are written
        to, r_ = next(((q, r_) for r_ in (r, r * .8, r * .6, .5) for q in spots if fits(q, r_) and apart_(q)), (None, .5))
        if r_ < r and k_ == 13: trees['k'][i] = 7; to = next((q for r_ in (2, 1.3, .5) for q in spots if fits(q, r_) and apart_(q)), to); trees['w'][i] = min(int(trees['w'][i]), max(int(trees['h'][i] * .55), 45) if trees['h'][i] < 95 else 255)  # no room for low boughs: the street tree, whose crown begins above people's heads, and a small one is slim
        elif r_ <= r * .6 and k_ in (3, 16) and trees['h'][i] >= 60: trees['k'][i] = 14  # nor for those of a spruce: one with a bare stem
        elif r_ < r: trees['w'][i] = max(round(trees['w'][i] * r_ / r), min(int(trees['w'][i]), int(trees['h'][i]) // 2))  # or they are cut back, to no less than three tenths of its height
        if to is None: print('LOST: no room for a tree at', round(along(p), 1)); continue
        trees['y'][i] = np.clip(round(trees['y'][i] + high(to) - high(p)), 0, 65535); trees['e'][i], trees['n'][i] = np.round(np.array(to) * PER); put += 1
    print('trees moved out of walls and paving', put)
trees = trees[keep]; trees[by_square(trees['e'], trees['n'])].tofile(OUT + 'trees.bin'); print('trees taken away', int((~keep).sum()))

if stones := crossroads.islands(JUNCTIONS, line, 4.5): world['islands'] = stones
world.update({'crossings': sorted([round(s, 1) for s in planned_crossings] + [s for s in world['crossings'] if all(abs(wrap(s - q)) > 14 for q in planned_crossings)]), 'streets': names, 'limits': limits[1], 'stops': stops, 'lamps': [], 'wild': wild, 'shelters': shelter, 'benches': bench, 'bins': bins})
streets.update({'signs': signs, 'corners': corners, 'things': out, 'made': made, 'rails': rails, 'barriers': barriers, 'pylons': pylons, 'poles': poles, 'wires': wires, 'lamps': lamps, **({'masts': twins} if twins else {}), 'front': front, 'bays': cars, 'names': names_, 'sculptures': sculptures, 'mounds': mounds, 'stacks': stacks})
for name, o in (('world', world), ('streets', streets)): json.dump(o, open(f'{OUT}{name}.json', 'w'), separators=(',', ':'), ensure_ascii=False)
print('signs', len(signs), 'corners', len(corners), 'things', len(out), 'rails', len(rails), 'barriers', len(barriers), sum(len(q) for q in barriers) * 4, 'pylons', [(k, len(p)) for k, _, p in pylons], 'lamps', len(lamps), 'stops', stops, 'bends', [(round(a), round(b)) for a, b, _ in bends], 'wild', sum(b - a for a, b in wild))
print('streets', names); print('limits', limits[1])
