"""The long bridges near a loop: the one the road itself goes over, those that go over the road, and others in sight of it.

The surveys of the land see no bridge, only the river or the road below. Where bridges are and how wide they are comes from the outlines in the open map,
how high they lie from the road at both ends. What they look like (piers, railings) is told by the "bridges" of notes.json, by the name in the map.
Only for a loop with "bridges": "level" in its loop.json. Used by route.py, world.py and streets.py.
"""
from common import *
from scipy.ndimage import gaussian_filter1d
from shapely.geometry import LineString

ON, BANK, CLEAR, THICK = ABOUT.get('bridges') == 'level', 35, 5.1, .9  # metres before a bridge from where the road runs straight onto it; free height over a road; depth of a deck
DRIVEN = ('motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential')
LOOKS = facts('notes.json', {}).get('bridges', {})  # by the name in the map; "wide" there wins over the outline, which can leave out the footways
_outlines = None
def outlines():
    """The bridges the map has an outline of, with the road over each as a line: [{name, g, line, wide}]."""
    global _outlines
    if _outlines is None:
        roads = [r for r in load('segment') if r['subtype'] == 'road' and r['class'] in DRIVEN and any('is_bridge' in f['values'] for f in r['road_flags'] or [])]; _outlines = []
        for o in load('infrastructure'):
            if o['subtype'] != 'bridge' or not o['g'].geom_type.endswith('Polygon'): continue
            cut = [q for q in (r['g'].intersection(o['g'].buffer(.5)) for r in roads) if q.geom_type == 'LineString' and q.length >= 30]
            if cut: line = max(cut, key=lambda q: q.length); _outlines.append({'name': o['name'], 'road': next(r['name'] for r in roads if r['g'].intersects(o['g'])), 'g': o['g'], 'line': line, 'wide': LOOKS.get(o['name'], {}).get('wide', round(o['g'].area / line.length, 1))})
    return _outlines

def own(R, L):
    """Where the road of the loop itself runs over a long bridge: [from, to, width, name], in metres along it."""
    if not ON: return []
    way = whole(R); k = per_metre(R, L); near = way.buffer(3); out = []
    for o in outlines():
        if o['line'].distance(way) < 2 and o['line'].intersection(near).length > .7 * o['line'].length: a, b = sorted(way.project(shapely.Point(p)) / k for p in (o['line'].coords[0], o['line'].coords[-1])); out.append([round(a, 1), round(b, 1), o['wide'], o['name'] or o['road']])
    return sorted(out)

def over(R, L):
    """Where a bridge leads over the road of the loop: [metres along it, that bridge]."""
    if not ON: return []
    way = whole(R); mine = [q[:2] for q in own(R, L)]; k = per_metre(R, L); out = []
    for o in outlines():
        x = o['line'].intersection(way)
        if x.geom_type == 'Point' and not any(a - 5 < way.project(x) / k < b + 5 for a, b in mine): out.append([way.project(x) / k, o])
    return out

def flat(R, L):
    """The stretches of the loop where the surveys are wrong about the road: [from, to]."""
    return [q[:2] for q in own(R, L)] + [[s - 12, s + 12] for s, _ in over(R, L)]

def others(R, L, Z, far=450):
    """The bridges in sight that the loop doesn't go over: the line of each as [east, north, height of the asphalt], its width and its name. Those of one road follow each other with one even slope."""
    if not ON: return []
    way = whole(R); mine = own(R, L); ds = L / len(R); above = {id(o): Z[int(round(s / ds)) % len(R)] + CLEAR + THICK for s, o in over(R, L)}; land = Ground(); out = []
    list_ = [o for o in outlines() if o['line'].distance(way) < far and not (o['line'].distance(way) < 2 and o['line'].intersection(way.buffer(3)).length > .7 * o['line'].length)]
    for road in {o['road'] for o in list_}:
        here = sorted((o for o in list_ if o['road'] == road), key=lambda o: o['line'].distance(way)); first = here[0]['line']; u = np.array(first.coords[-1]) - first.coords[0]; u /= np.hypot(*u); o_ = np.array(first.coords[0]); along = lambda p: float((np.array(p) - o_) @ u); known = []
        for o in here:
            c = [np.array(p) for p in o['line'].coords]
            if along(c[0]) > along(c[-1]): c = c[::-1]
            o['c'] = c
            if id(o) in above: known += [(along(c[0]), above[id(o)]), (along(c[-1]), above[id(o)])]
        for o in here:  # how high a bank lies says the newer survey, some way behind the end of the bridge
            for p, way_ in ((o['c'][0], -1), (o['c'][-1], 1)):
                if not any(abs(along(p) - t) < 120 for t, _ in known): known.append((along(p), float(np.median(land.surveys(*(p + u * way_ * np.arange(12, 70, 8)[:, None]).T)[1]))))
        t_, h_ = zip(*sorted(known))
        for o in here: out.append({'name': o['name'] or road, 'road': road, 'wide': o['wide'], 'g': o['g'], 'p': [[round(float(p[0]), 2), round(float(p[1]), 2), round(float(np.interp(along(p), t_, h_)), 2)] for p in o['c']]})
    return out

def banks(H, X, N, decks, keep):
    """The road between and behind such bridges lies on a bank as high as they are, that goes down to the land by 1 m in 45. `keep`: 1 where the land must stay as it is, on and beside the loop's own road."""
    before = H.copy()
    for road in {d['road'] for d in decks}:
        mine = sorted((d for d in decks if d['road'] == road), key=lambda d: (d['p'][0][0], d['p'][0][1])); streets = [r['g'] for r in load('segment') if r['subtype'] == 'road' and r['name'] == road]; feet = [(np.array(d['p'][k][:2]), d['p'][k][2], d['wide']) for d in mine for k in (0, -1)]
        lines = shapely.union_all(streets).difference(shapely.union_all([d['g'].buffer(1) for d in mine]))
        for g in getattr(lines, 'geoms', [lines]):
            ends = [(g.project(shapely.Point(p)), h, w) for p, h, w in feet if g.distance(shapely.Point(p)) < 3]
            if not ends: continue
            x0, y0, x1, y1 = g.bounds; box_ = (X > x0 - 30) & (X < x1 + 30) & (N > y0 - 30) & (N < y1 + 30); P = shapely.points(X[box_], N[box_]); d = shapely.distance(g, P); t = shapely.line_locate_point(g, P)
            if len(ends) > 1: a, b = min(ends), max(ends); top = np.interp(t, [a[0], b[0]], [a[1], b[1]]); wide = a[2]
            else: s, h, wide = ends[0]; top = h - np.abs(t - s) / 45
            H[box_] = np.where(keep[box_], H[box_], np.maximum(H[box_], top - .06 - np.maximum(0, d - wide / 2 - .8) / 1.6))
    level = 1.3 + .87 * abs(float(X[0, 1] - X[0, 0]))  # so far from the middle of a path that no corner of the ground on its slabs is one of the bank
    for d in decks:  # a footpath goes under a bridge as level as the road beside it, and the bank rises behind it
        ways = [r['g'].intersection(d['g'].buffer(55)) for r in load('segment') if r['subtype'] == 'road' and r['class'] in ('footway', 'cycleway', 'path', 'pedestrian') and r['g'].intersects(d['g']) and not any('is_bridge' in f['values'] for f in r['road_flags'] or [])]
        ways = shapely.union_all([g for g in ways if g.length > 4])
        if ways.is_empty: continue
        x0, y0, x1, y1 = ways.buffer(12).bounds; box_ = (X > x0) & (X < x1) & (N > y0) & (N < y1)
        H[box_] = np.maximum(before[box_], np.minimum(H[box_], before[box_] + np.maximum(0, shapely.distance(ways, shapely.points(X[box_], N[box_])) - level) / 1.3))
    for d in decks:  # and under a bridge nothing reaches up to it
        x0, y0, x1, y1 = d['g'].bounds; box_ = (X > x0) & (X < x1) & (N > y0) & (N < y1); inside = shapely.contains_xy(d['g'], X[box_], N[box_]); line = LineString([p[:2] for p in d['p']]); top = np.interp(shapely.line_locate_point(line, shapely.points(X[box_], N[box_])), [0, line.length], [d['p'][0][2], d['p'][-1][2]]); H[box_] = np.where(inside, np.minimum(H[box_], top - THICK - .7), H[box_])
    return H

class River:
    """How high the water of a river stands: it falls evenly along its middle line, by what the newer survey says of the water itself."""
    STEP = 40
    def __init__(self, lines, land):
        g = shapely.line_merge(shapely.union_all(lines)); self.line = max(getattr(g, 'geoms', [g]), key=lambda q: q.length); t = np.arange(0, self.line.length, self.STEP); p = shapely.get_coordinates(shapely.line_interpolate_point(self.line, t)); h = land.surveys(*p.T)[1]
        if np.polyfit(t, h, 1)[0] > 0: h, t, self.line = h[::-1], t, self.line.reverse()
        h = np.minimum.accumulate(np.array([np.median(h[max(0, i - 6):i + 7]) for i in range(len(h))])); self.t, self.h = t, gaussian_filter1d(h, 8, mode='nearest')
    def __call__(self, x, n): return np.interp(shapely.line_locate_point(self.line, shapely.points(x, n)), self.t, self.h)
