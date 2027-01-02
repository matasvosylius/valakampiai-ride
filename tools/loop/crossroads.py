"""The crossroads that were looked at corner by corner, from the junctions.json of the loop.

Every junction there is a small plan of its own, in metres from a point on the loop: x to the right of the ride, y ahead. Where the crossings and
footpaths lie comes from the open map; widths, corner radii, paint, tactile paving and signs were noted by eye. Used by streets.py and roadside.py.
"""
import math
import numpy as np
import shapely
from common import facts
from shapely import affinity
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

KINDS = ['pavers', 'slabs', 'tar', 'setts', 'yellow', 'red', 'rubber', 'turf', 'chips', 'red tar', 'pale setts', 'new tar', 'white stone', 'red pavers', 'pink pavers']
flat = lambda g: [q for q in getattr(g, 'geoms', [g]) if not q.is_empty]
parts = lambda g: [q for q in flat(g) if q.geom_type == 'Polygon']
lines_in = lambda g: [q for q in flat(shapely.line_merge(g) if g.geom_type == 'MultiLineString' else g) if q.geom_type == 'LineString']

def eased(points, most=7):
    """A street given by a few points turns at them in an arc that begins up to `most` metres before."""
    out = [points[0]]
    for a, p, b in zip(points, points[1:], points[2:]):
        u, v = a - p, b - p; m, n = np.hypot(*u), np.hypot(*v)
        if m < .01 or n < .01 or u @ v / m / n < -.996: out.append(p); continue  # nearly straight on
        r = min(most, .45 * m, .45 * n); c, d = p + u / m * r, p + v / n * r; out += [(1 - t) ** 2 * c + 2 * t * (1 - t) * p + t * t * d for t in np.linspace(0, 1, max(2, math.ceil(r / .4)) + 1)]
    return out + [points[-1]]

class Junction:
    def __init__(self, q, R, D, at):
        self.q = q; self.o = R[at(q['s'])]; self.h = D[at(q['s'])] if 'way' not in q else np.array([math.sin(math.radians(q['way'])), math.cos(math.radians(q['way']))]); self.r = np.array([self.h[1], -self.h[0]]); self.deg = math.degrees(math.atan2(self.h[0], self.h[1]))
        self.arms = [dict(a, g=LineString(eased([self.xy(p) for p in a['line']]))) for a in q.get('arms', [])]
        for a in self.arms: a['short'] = shapely.ops.substring(a['g'], 0, a.get('until', 45))
        self.disc = unary_union([Point(self.o).buffer(q.get('r', 20))] + [Polygon([self.xy(p) for p in g]) for g in q.get('zone', [])])
        self.zone = unary_union([self.disc] + [a['short'].buffer(a['width'] / 2 + a.get('beside', 5), cap_style='flat') for a in self.arms])
        self.ground = unary_union([self.zone] + [self.poly(p).buffer(2) for p in q.get('tar', [])])  # a yard or a car park goes on beyond the circle of its plan
    def xy(self, p): return self.o + self.r * p[0] + self.h * p[1]
    def way(self, deg): a = math.radians(deg); return self.r * math.sin(a) + self.h * math.cos(a)  # 0 ahead, 90 to the right
    def poly(self, p): return Polygon([self.xy(v) for v in p]).buffer(0)
    def compass(self, deg): return round((self.deg + deg) % 360, 1)

def load(R, D, at): return [Junction(q, R, D, at) for q in facts('junctions.json', [])]
def loop_crossings(js, length): return sorted((j.q['s'] + z[0]) % length for j in js for z in j.q.get('across', []))

def softened(g, keep):
    """Corners of asphalt are round, and no spike is left where two shapes meet; `keep` stays as it is."""
    less = lambda a, b: exact(shapely.difference, a, b); g = g.buffer(0)
    thin = [q for q in parts(less(g, g.buffer(-.45).buffer(.46))) if .01 < q.area < 6 and q.length > 2]; g = less(g, unary_union(thin)) if thin else g
    for r, most in ((2.4, 3.2), (1.2, 1.2)):
        off = [q for q in parts(less(g, g.buffer(-r, quad_segs=10).buffer(r + .001, quad_segs=10))) if .004 < q.area < most * .5]; on = [q.buffer(.01) for q in parts(less(g.buffer(r, quad_segs=10).buffer(-r, quad_segs=10), g)) if .004 < q.area < most]
        g = unary_union([less(g, unary_union(off))] + on).buffer(0)
    return unary_union([g, keep]).buffer(0)

def on_from(a, by=8):
    """The drawn piece of a side street and a little more, so that it does not end round where the street of the open map takes over."""
    c = np.array(shapely.ops.substring(a['g'], 0, a.get('until', 45) + by).coords); left = a.get('until', 45) + by - LineString(c).length
    return LineString(np.vstack([c, c[-1] + (c[-1] - c[-2]) / max(.01, np.hypot(*(c[-1] - c[-2]))) * left])) if left > .1 else LineString(c)

def asphalt_of(j, loop, others, cars=Polygon(), stay=Polygon()):
    """The asphalt inside the zone of a junction: the loop, the road of the cars beside a path, the side streets, and each corner rounded with a radius of its own.
    No strip of grass narrower than 1.2 m is left between two shapes of asphalt, unless something was noted there (`stay`)."""
    g = unary_union([loop, cars] + [on_from(a).buffer(a['width'] / 2, cap_style='flat') for a in j.arms] + [j.poly(p) for p in j.q.get('tar', [])]); near = g.intersection(j.zone.buffer(12)); j.setts = []
    def rounded(p, r): new = parts(near.buffer(r, quad_segs=16).buffer(-r, quad_segs=16).difference(near)); return min(new, key=lambda q: q.distance(p) - min(1, q.area / 9)).buffer(.02) if new else Polygon()
    for x, y, r, *inner in j.q.get('corners', []):
        p = Point(j.xy((x, y))); got = rounded(p, r).intersection(p.buffer(max(6, r * 1.8))); g = unary_union([g, got])
        if inner: j.setts.append(got.difference(rounded(p, inner[0]).buffer(.03)).difference(near).buffer(-.05).buffer(.05))  # a strip of setts that only long lorries drive over
    for p in j.q.get('cut', []): g = unary_union([g.difference(j.poly(p)), loop])
    g = unary_union([g, others]).buffer(0); stay = unary_union([stay.intersection(j.ground.buffer(5))] + [j.poly(p) for k in ('cut', 'lawn', 'soil') for p in j.q.get(k, [])]).buffer(.05)
    g = unary_union([g] + [q.buffer(.01) for q in parts(exact(shapely.difference, exact(shapely.difference, g.buffer(.6, quad_segs=4).buffer(-.6, quad_segs=4), g), stay)) if q.area > .3]).buffer(0)
    return softened(g, loop).intersection(j.ground).buffer(.01)

RANK = {'motorway': 7, 'trunk': 6, 'primary': 5, 'secondary': 4, 'tertiary': 3, 'residential': 2, 'unclassified': 2, 'living_street': 1, 'service': 1}
def turns(R, D, L, roads, js, beside):
    """Where the ride turns at a junction: [from, to, whether its own road bends with it, the middle line of the road that goes on]. Between those places the line of the main road counts, not one that follows the ride.

    Which road goes on is told by its class in the open map, then by its name, then by how straight it runs. A plan may say it better: `"main"` is "before" for the road
    on which the ride comes, "after" for the one onto which it turns, and "ride" where the main road itself bends with the ride."""
    n = len(R); ds = L / n; way = np.unwrap(np.arctan2(D[:, 1], D[:, 0])); w = round(12 / ds); swing = np.degrees(np.abs((np.roll(way, -w) - np.roll(way, w) + math.pi) % (2 * math.pi) - math.pi)); hot = swing > 30; out = []
    starts = [i for i in range(n) if hot[i] and not hot[i - 1]]; tree = shapely.STRtree([s['g'] for s in roads]); pt = lambda i: R[i % n]
    joins = [(q['from'] + len(q['way']) * e, e) for q in beside for e in (0, 1)]  # where a path leaves the road or meets it again there is no line to follow either
    for i in starts:
        e = i
        while hot[e % n]: e += 1
        k = i + int(np.argmax([swing[v % n] for v in range(i, e)])); mid = pt(k); near = [roads[q] for q in tree.query(Point(mid).buffer(16)) if roads[q]['class'] in RANK]; ends = {}
        for s in near:
            c = [tuple(np.round(p, 1)) for p in s['g'].coords]
            for m, p in enumerate(c):
                if math.dist(p, mid) < 16: ends.setdefault(p, []).extend((s, m, d) for d in (-1, 1) if 0 <= m + d < len(c))
        plan = min((j for j in js if math.dist(j.o, mid) < 26), key=lambda j: math.dist(j.o, mid), default=None); node = max(ends, key=lambda p: (len(ends[p]), -math.dist(p, mid)), default=None); arms = []
        for s, m, d in ends.get(node, []) if node and len(ends[node]) > 2 else []:
            c = np.array(s['g'].coords)[m::d]; g = LineString(c); v = np.array(g.interpolate(min(22, g.length)).coords[0]) - c[0]; arms.append((s, g, v / max(1e-6, np.hypot(*v))))
        def facing(i0): v = pt(i0) - np.array(node); v /= np.hypot(*v); q = max(arms, key=lambda a: a[2] @ v); return q if q[2] @ v > .8 else None
        if not arms or (come := facing(k - round(24 / ds))) is None or (go := facing(k + round(24 / ds))) is None: continue
        rank = lambda a: RANK[a[0]['class']]; score = lambda a, b: (min(rank(a), rank(b)), 1.5 * (a[0]['name'] is not None and a[0]['name'] == b[0]['name']) + (a[2] @ b[2] < -.8))
        pairs = [(score(a, b), a, b) for x, a in enumerate(arms) for b in arms[x + 1:]]; best = max(pairs, key=lambda q: (q[0], {id(q[1]), id(q[2])} == {id(come), id(go)})); told = plan.q.get('main') if plan else None
        if told in ('before', 'after'): one = come if told == 'before' else go; best = max((q for q in pairs if (q[1] is one) != (q[2] is one) and not {id(q[1]), id(q[2])} == {id(come), id(go)}), key=lambda q: q[0])
        if told == 'ride' or told is None and {id(best[1]), id(best[2])} == {id(come), id(go)}: out.append([(k - w) * ds % L, (k + w) * ds % L, True, None]); continue
        main = LineString(np.vstack([np.array(best[1][1].coords)[::-1], np.array(best[2][1].coords)[1:]])); half = 3.6
        def edge_of(d):
            """From the corner back (-1) or on (1): to where the ride is well off the main road, or runs along its middle."""
            for v in range(0, round(45 / ds)):
                q = Point(pt(k + d * v)); t = main.project(q); a, b = (np.array(main.interpolate(t + o).coords[0]) for o in (-2, 2)); along = abs((b - a) / max(1e-6, np.hypot(*(b - a))) @ D[(k + d * v) % n]); off = main.distance(q)
                if v * ds >= 6 and (off > half + 1.2 and along < .9 or off < .35 and along > .995): return v
            return round(16 / ds)
        a, b = k - edge_of(-1), k + edge_of(1)
        for x0, y0, x1, y1 in plan.q.get('blocks', []) if plan else []:  # a raised junction has no line between the white checks on its ramps
            c = plan.xy(((x0 + x1) / 2, (y0 + y1) / 2)); v = min(range(k - round(40 / ds), k + round(40 / ds)), key=lambda v: math.dist(pt(v), c))
            if math.dist(pt(v), c) < 4.5: a, b = min(a, v), max(b, v)
        out.append([a * ds % L, b * ds % L, False, main])
    for at, last in joins:  # `last`: the path comes back to the road
        a, b = (at - round(2 / ds), at + round(24 / ds)) if last else (at - round(24 / ds), at + round(2 / ds))
        while last and swing[b % n] > 4 and b < at + round(60 / ds): b += 1
        while not last and swing[a % n] > 4 and a > at - round(60 / ds): a -= 1
        out = [q for q in out if not any((q[v] / ds - a) % n < (b - a) for v in (0, 1))] + [[a * ds % L, b * ds % L, False, None]]
    return sorted([[round(a, 1), round(b, 1), own, g] for a, b, own, g in out], key=lambda q: q[0])

def bent(points, most=50, step=.4):
    """A noted line drawn as a smooth curve through its points; only where it turns by more than `most` degrees it keeps its corner."""
    p = [np.array(q, float) for q in points]
    if len(p) < 3: return p
    round_ = np.hypot(*(p[0] - p[-1])) < .01  # it closes, as the line round an island does
    d = [(b - a) / max(1e-6, np.hypot(*(b - a))) for a, b in zip(p, p[1:])]; sharp = {i for i in range(1, len(p) - 1) if d[i - 1] @ d[i] < math.cos(math.radians(most))}; ways = [None if i in sharp else d[0] if i == 0 else d[-1] if i == len(p) - 1 else (d[i - 1] + d[i]) / np.hypot(*(d[i - 1] + d[i])) for i in range(len(p))]
    if round_: ways[0] = ways[-1] = None if d[-1] @ d[0] < math.cos(math.radians(most)) else (d[-1] + d[0]) / np.hypot(*(d[-1] + d[0]))
    for i, o in ((0, 1), (len(p) - 1, len(p) - 2)):  # the ends go on turning as the line does next to them
        if not round_ and ways[o] is not None: v = d[0 if i == 0 else -1]; ways[i] = 2 * (v @ ways[o]) * v - ways[o]
    out = [p[0]]
    for i in range(len(p) - 1):
        a, b = p[i], p[i + 1]; l = np.hypot(*(b - a)); u, v = (d[i] if ways[i] is None else ways[i]) * l, (d[i] if ways[i + 1] is None else ways[i + 1]) * l; n = 1 if u @ d[i] > .9998 * l and v @ d[i] > .9998 * l else max(1, math.ceil(l / step), math.ceil(math.degrees(math.acos(np.clip(u @ v / max(1e-9, np.hypot(*u) * np.hypot(*v)), -1, 1))) / 9))
        out += [a * (2 * t ** 3 - 3 * t ** 2 + 1) + u * (t ** 3 - 2 * t ** 2 + t) + b * (3 * t ** 2 - 2 * t ** 3) + v * (t ** 3 - t ** 2) for t in np.arange(1, n + 1) / n]
    return out

def run_on(pts, far, by=2.5):
    """A path whose ends lie at the edge of the plan goes on a little, so that no gap is left to what was noted beyond it."""
    p = [np.array(q, float) for q in pts]; on = lambda a, b: a + (a - b) / max(.01, np.hypot(*(a - b))) * by
    return ([on(p[0], p[1])] if np.hypot(*p[0]) > far else []) + p + ([on(p[-1], p[-2])] if np.hypot(*p[-1]) > far else [])

def crossing(j, a, z):
    """The stripes of a zebra crossing on a side street: its middle, the way of the traffic, and how it is paved at the ends."""
    t = a['g'].project(Point(j.xy(z[:2]))); c = np.array(a['g'].interpolate(t).coords[0]); f = np.array(a['g'].interpolate(t + 1).coords[0]) - np.array(a['g'].interpolate(max(0, t - 1)).coords[0]); f /= np.hypot(*f)
    return c, f, z[2] if len(z) > 2 else None, z[3] if len(z) > 3 else 4

class Paint:
    def __init__(self): self.lines, self.teeth = [], []
    def line(self, a, b, w, *tone): self.lines.append([*np.round(a, 2).tolist(), *np.round(b, 2).tolist(), w, *tone])
    def run(self, pts, w, *tone): [self.line(a, b, w, *tone) for a, b in zip(pts, pts[1:])]
    def dashes(self, g, t0, t1, mark, gap, w=.11):
        for t in np.arange(t0, t1 - .3, mark + gap):
            q = shapely.ops.substring(g, t, min(t1, t + mark)); a, b = np.array(q.coords)[[0, -1]]
            self.run([a, b] if q.hausdorff_distance(LineString([a, b])) < .015 else [np.array(p) for p in shapely.segmentize(q, .5).coords], w)
    def within(self, area):
        """Only what lies on asphalt can be painted."""
        out = []; shapely.prepare(area); ways = [LineString([l[:2], l[2:4]]) for l in self.lines]; thick = np.array([max(.01, min(.3, l[4] / 2) - .02) for l in self.lines]); pieces = None
        for l, g, h, fine in zip(self.lines, ways, thick, shapely.contains(area, shapely.buffer(ways, thick, cap_style='square')) if ways else []):
            if fine: out.append(l); continue
            pieces = pieces or Pieces(area); left = g.intersection(pieces.about(np.array(g.centroid.coords[0]), g.length / 2 + 2).buffer(-h))
            out += [[*np.round(q.coords[0], 2).tolist(), *np.round(q.coords[-1], 2).tolist(), *l[4:]] for q in lines_in(left) if q.length > .3]
        self.lines = out; self.teeth = [t for t in self.teeth if area.contains(Point(t[:2]))]
    def big(self, c, f, turn=0):
        """The long arrow of a lane on a main road: straight on, or to the right (1) or left (-1)."""
        q = np.array([f[1], -f[0]]); p = lambda x, y: c + q * x + f * y
        if not turn: self.line(p(0, -2.5), p(0, .8), .15); [self.line(p(-w, .8 + k * .12), p(w, .8 + k * .12), .13) for k in range(9) for w in [.42 * (1 - k / 9)]]; return
        self.line(p(0, -2.5), p(0, .5), .15); self.line(p(0, .5), p(.35 * turn, 1.1), .24); [self.line(p(.35 * turn + d * turn, 1.1 - w), p(.35 * turn + d * turn, 1.1 + w), .12) for d, w in ((.06, .75), (.17, .6), (.28, .42), (.39, .26), (.5, .1))]
    def right(self, c, f): self.big(c, f, 1)
    def left(self, c, f): self.big(c, f, -1)
    def stripes(self, c, f, long, inset, half):
        q = np.array([-f[1], f[0]])
        for o in np.arange(-14.5, 15, 1.0):
            if abs(o) > half: continue
            g = LineString([c + q * o - f * long / 2, c + q * o + f * long / 2]).intersection(inset)
            if g.geom_type == 'LineString' and g.length > 1.2: self.line(*np.array(g.coords)[[0, -1]], .5)
    def blocks(self, a, b, apart=1.0, size=.5):
        """A row of square blocks: the edge of a crossing for bikes."""
        v = b - a; l = np.hypot(*v); v /= l
        for t in np.arange(.4, l - .3, apart): self.line(a + v * t, a + v * (t + size), size)
    def bike(self, c, f, k=1.0):
        q = np.array([f[1], -f[0]]); p = lambda x, y: c + q * x * k + f * y * k; ring = lambda x: [p(x + .32 * math.cos(v), .32 * math.sin(v)) for v in np.linspace(0, 2 * math.pi, 11)]
        for x in (-.55, .55): self.run(ring(x), .07 * k)
        self.run([p(-.55, 0), p(-.3, .5), p(.3, .5), p(0, 0), p(-.55, 0)], .07 * k); self.run([p(0, 0), p(-.35, .62), p(-.5, .62)], .07 * k); self.run([p(.55, 0), p(.25, .68), p(.5, .74)], .07 * k)
    def arrow(self, c, f): q = np.array([f[1], -f[0]]); self.line(c - f * .6, c + f * .4, .12); self.run([c + f * .1 - q * .3, c + f * .6, c + f * .1 + q * .3], .12)
    def warning(self, c, f):
        """The yellow triangle painted on the lane ahead of a crossing, drawn out so that a driver sees it right."""
        q = np.array([f[1], -f[0]]); p = lambda x, y: c + q * x + f * y; self.run([p(-.85, 0), p(.85, 0), p(1, .22), p(.12, 3.1), p(-.12, 3.1), p(-1, .22), p(-.85, 0)], .17, 3); self.line(p(0, 1.05), p(0, 2.15), .24, 3); self.line(p(0, .5), p(0, .78), .24, 3)

def exact(cut, a, b):
    """Some shapes are too fine to be cut exactly. Those are cut to the millimetre."""
    try: return cut(a, b)
    except shapely.errors.GEOSException: pass
    try: return cut(a, b, grid_size=.001)
    except shapely.errors.GEOSException: return cut(shapely.set_precision(a.buffer(0), .001), shapely.set_precision(b.buffer(0), .001))

def beside_noted(paths, noted, asphalt):
    """The footpaths of the map that were not noted already: what runs along a noted one is the same path, what leads away from it joins it."""
    left = unary_union([p for p in parts(paths.difference(noted.buffer(3.2)).buffer(-.35).buffer(.35)) if p.area > 9]); joint = unary_union([left, exact(shapely.intersection, noted, left.buffer(9))]).buffer(1.75).buffer(-1.75)
    return exact(shapely.difference, unary_union([left, joint.intersection(paths).intersection(left.buffer(4))]), noted).difference(asphalt)

def pads(end, out, wide, paved, blind, asphalt, reach=6.5):
    """What lies between the kerb at the end of a crossing and the pavement behind it: paving, and strips one can feel underfoot."""
    q = np.array([-out[1], out[0]]); ray = LineString([end, end + out * reach]); hit = ray.intersection(paved); far = min(ray.project(Point(p)) for g in flat(hit) for p in g.coords) if not hit.is_empty else 1.6
    slab = lambda a, b, w: Polygon([end + out * a - q * w / 2, end + out * b - q * w / 2, end + out * b + q * w / 2, end + out * a + q * w / 2])
    pad = slab(-.8, far + .4, wide).difference(asphalt); feel = []
    if blind: feel = [slab(-.8, .75, wide - .4).difference(asphalt), slab(.75, max(1.4, min(far + 1.6, 4)), .45).difference(asphalt)]
    return pad, feel

def beside_arm(a, side, gap, wide, t0, t1):
    """The middle of a pavement along a street of a plan."""
    g = shapely.ops.substring(a['g'], t0, min(t1, a.get('until', 45))); off = a['width'] / 2 + gap + wide / 2; return shapely.offset_curve(g, off if side == 'L' else -off)

def laid(j, asphalt):
    """What a plan itself lays between the kerbs and the fences, as (kind, shape)."""
    q = j.q; edge = lambda kind, wide, gap, clip: (kind, asphalt.intersection(j.zone.buffer(9)).buffer(gap + wide).difference(asphalt.buffer(gap)).intersection(j.poly(clip)))
    return [(k, beside_arm(a, side, gap, w, t0, t1).buffer(w / 2, cap_style='flat', join_style='round')) for a in j.arms for side, gap, w, k, t0, t1 in a.get('walks', [])] + [edge(k, w, gap, clip) for k, w, gap, clip in q.get('hug', [])] + [('setts', g) for g in getattr(j, 'setts', [])] + [(k, LineString([j.xy(p) for p in run_on(pts, q.get('r', 20) * .72)]).buffer(w / 2, cap_style='flat', join_style='round')) for k, w, pts in q.get('walks', [])] + [(k, j.poly(p)) for k, p in q.get('paved', [])]

def tips(pts, wide, kind, both=(True, True)):
    """The two ends of a strip of paving along some points: [place, the way it points, width, kind]."""
    p = [np.array(q) for q in pts]; on = lambda a, b: (a - b) / max(1e-6, np.hypot(*(a - b))); far = lambda q: next((v for v in q[1:] if np.hypot(*(v - q[0])) > .8), q[-1])
    return ([[p[0], on(p[0], far(p)), wide, kind]] if both[0] else []) + ([[p[-1], on(p[-1], far(p[::-1])), wide, kind]] if both[1] else [])

def tips_of(j):
    """The ends of what a plan lays, but for those at the border of what was looked at."""
    out = []
    for a in j.arms:
        for side, gap, w, k, t0, t1 in a.get('walks', []):
            g = beside_arm(a, side, gap, w, t0, t1); g = max(lines_in(g), key=lambda q: q.length, default=None)
            if g is not None and g.length > 1: out += tips(g.coords, w, k, (True, t1 < a.get('until', 45) - 8))
    for k, w, pts in j.q.get('walks', []): out += tips([j.xy(p) for p in run_on(pts, j.q.get('r', 20) * .72)], w, k)
    return out

class Pieces:
    """A large shape in small squares, so that what lies round about a place is found quickly."""
    def __init__(self, g, small=200):
        self.at = []; left = [g.buffer(0)]
        while left:
            g = left.pop()
            if g.is_empty: continue
            a, b, c, d = g.bounds
            if max(c - a, d - b) < small: self.at.append(g); continue
            left += [shapely.clip_by_rect(g, a, b, (a + c) / 2, d), shapely.clip_by_rect(g, (a + c) / 2, b, c, d)] if c - a > d - b else [shapely.clip_by_rect(g, a, b, c, (b + d) / 2), shapely.clip_by_rect(g, a, (b + d) / 2, c, d)]
        self.tree = shapely.STRtree(self.at)
    def about(self, p, far): x, y = p; return unary_union([shapely.clip_by_rect(self.at[k], x - far, y - far, x + far, y + far).buffer(0) for k in self.tree.query(shapely.box(x - far, y - far, x + far, y + far))] + [Polygon()]).buffer(.001)

def carried_on(ends, by, asphalt, homes, reach=15):
    """No pavement ends in the grass a few steps before a street or before the next pavement: it goes straight on until it meets one. Gives the shapes to add, by kind, and where a kerb has to be let into the ground."""
    laid_ = Pieces(unary_union([g for k, g_ in by.items() if k not in ('chips', 'setts') for g in g_])); kerbs, walls = Pieces(asphalt), Pieces(homes); more, drops = [], []
    for p, out, w, k in sorted(ends, key=lambda e: tuple(np.round(e[0], 1))):
        q = np.array([-out[1], out[0]]); start = p + out * .25; asphalt, homes = kerbs.about(p, reach + 5), walls.about(p, reach + 5); paved = unary_union([laid_.about(p, reach + 5)] + [g for _, g in more if g.distance(Point(p)) < reach + 5])
        if asphalt.buffer(.15).contains(Point(start)) or paved.contains(Point(p + out * .4)): continue
        hits = []
        for o in (0, w * .35, -w * .35):
            ray = LineString([start + q * o, start + q * o + out * reach])
            for what, g in (('kerb', asphalt), ('paving', paved)):
                got = ray.intersection(g)
                if not got.is_empty: hits.append((ray.project(shapely.shortest_line(Point(ray.coords[0]), got).interpolate(1, normalized=True)), what))
        if not hits: continue
        far, what = min(hits); last = max(h for h, _ in hits if h < far + 2.5); strip = Polygon([p - out * .3 - q * w / 2, start + out * (last + .4) - q * w / 2, start + out * (last + .4) + q * w / 2, p - out * .3 + q * w / 2])
        if strip.intersection(homes).area > .3: continue
        strip = strip.difference(asphalt); more.append((k, strip))
        if what == 'kerb': drops.append([*np.round(start + out * far, 2).tolist(), round(w / 2 + .3, 2)])
    return more, drops

def along_edge(way, asphalt, near):
    """A noted edge line that bends round a corner where the map has the corner somewhere else: it runs beside the edge of the asphalt that there is. The line as it was if it lies on asphalt."""
    g = LineString(way); off = g.difference(asphalt.buffer(.3))
    if len(way) < 3 or off.length < max(2, .15 * g.length): return way
    rims = [q for q in lines_in(shapely.line_merge(unary_union(lines_in(asphalt.buffer(-.3).boundary.intersection(near.buffer(4)))))) if q.length > g.length * .6]
    if not rims: return way
    rim = min(rims, key=lambda q: q.distance(off.interpolate(.5, normalized=True) if off.geom_type == 'LineString' else off.centroid)); a, b = sorted(rim.project(Point(p)) for p in (way[0], way[-1]))
    return [np.array(p) for p in shapely.segmentize(shapely.ops.substring(rim, a, b).simplify(.01), .5).coords] if .6 * g.length < b - a < 2 * g.length else way

def worn_red(paint, spots, ends, asphalt):
    """Old red paint where a path or a pavement comes down to a street: as wide as that, from the edge of the asphalt on. `ends` as in `tips`; one of kind 'path' lies on the asphalt itself."""
    for c, wide, way in spots:
        p, out, w, kind = min(ends, key=lambda e: math.dist(e[0], c), default=(c, None, 0, None))
        if out is None or math.dist(p, c) > 8: paint.run(way, wide, 4); continue
        q = np.array([-out[1], out[0]])
        for u in np.arange(-w / 2 + .125, w / 2, .25):
            a = p + q * u; on = 0.
            if kind != 'path':
                hit = LineString([a - out, a + out * 8]).intersection(asphalt)
                if hit.is_empty: continue
                on = min(math.dist(v, a - out) for v in shapely.get_coordinates(hit)) - 1
            paint.line(a + out * (on + .05), a + out * (on + wide), .25, 4)

LAID = ('arms', 'paved', 'tar', 'corners', 'walks', 'across', 'cut', 'hug', 'lines', 'soil', 'along', 'lawn')  # a plan that says nothing of these only tells what stands there, a shop front or a car wash: the edge of the road is none of its business
def build(js, asphalt, noted, other, wide_open, side_of, tips=(), homes=Polygon(), lanes=()):
    """Everything between the kerbs and the fences: kerb lines, paving by kind, dropped kerbs and paint. `lanes` are lines that run through several plans. `noted` are the pavements along the loop
    as (kind, shape), `other` the footpaths of the map, `wide_open` the places where a drive crosses the pavement without breaking it."""
    paint = Paint(); by = {k: [] for k in KINDS}; drops, kerbs, covers, drains = [], [], [], []; reds = []; zones = unary_union([j.zone for j in js]); everywhere, pieces = asphalt, Pieces(asphalt)
    kept = asphalt.difference(wide_open); fine = Pieces(kept)
    for kind, g in noted: a, b, c, d = g.bounds if not g.is_empty else (0, 0, 0, 0); by[kind].append(g.difference(fine.about(((a + c) / 2, (b + d) / 2), max(c - a, d - b) / 2 + 3)))
    main = unary_union([g for _, g in noted]); by['pavers'].append(beside_noted(other.difference(zones), main, asphalt))
    for j in js:
        a, b, c, d = unary_union([j.ground] + [q['g'] for q in j.arms]).bounds; asphalt = pieces.about((((a + c) / 2, (b + d) / 2)), max(c - a, d - b) / 2 + 30)
        q = j.q; hand = laid(j, asphalt)
        for k, g in hand: by[k].append(g if k == 'setts' else g.difference(asphalt))
        for a in j.arms:  # a street or a way in that is paved with stones itself
            if 'surface' in a: by[a['surface']].append(a['short'].buffer(a['width'] / 2 + 3, cap_style='flat').intersection(asphalt).difference(shapely.ops.substring(a['g'], 0, a.get('from', 6)).buffer(9, cap_style='flat')).difference(side_strip(j)))
        around = unary_union([g for k, g in hand if k != 'setts'] + [g for _, g in noted if g.intersects(j.zone)]).difference(asphalt)
        by['pavers'].append(beside_noted(other.intersection(j.zone), around, asphalt))
        zebras = [crossing(j, a, z) + (a,) for a in j.arms for z in a.get('zebra', [])] + [(j.o + j.h * 0, None, z[1] if len(z) > 1 else None, 4, z[0]) for z in q.get('across', [])]
        for c, f, blind, long, a in zebras:
            if f is None: c, f = side_of(q['s'] + a)
            else: paint.stripes(c, f, long, asphalt.buffer(-.25), a['width'] / 2 + 2.2) if a.get('painted', not q.get('plain')) else None
            across = np.array([-f[1], f[0]])
            for k in (1, -1):
                far = 14 if isinstance(a, (int, float)) else a['width'] / 2 + 5; ends = []
                for aside in (0, -long / 3, long / 3):  # where the middle runs past a rounded corner, one of its edges still meets the kerb
                    b = c + f * aside; ends = [np.array(p.coords[0]) for p in flat(LineString([b, b + across * k * far]).intersection(asphalt.boundary)) if p.geom_type == 'Point']
                    if ends: break
                if not ends: continue
                end = min(ends, key=lambda p: np.hypot(*(p - b))); pad, feel = pads(end, across * k, long, around, blind, asphalt); drops.append([*np.round(end, 2).tolist(), round(long / 2 + .1, 2)])
                by['pavers'].append(pad); [by[blind].append(g) for g in feel]
        for a in j.arms:
            g = a['g']
            for kind, t0, t1 in a.get('mid', []):
                if kind == 'solid': paint.run([np.array(p) for p in shapely.segmentize(shapely.ops.substring(g, t0, t1).simplify(.004), 12).coords], .11)
                else: paint.dashes(g, t0, t1, *{'long': (2, 6), 'short': (3, 1.5), 'even': (1, 1)}[kind])
        for x0, y0, x1, y1, deg in q.get('teeth', []):
            a, b, tip = j.xy((x0, y0)), j.xy((x1, y1)), j.way(deg); n = max(1, round(np.hypot(*(b - a)) / 1.0))
            for i in range(n + 1): paint.teeth.append([*np.round(a + (b - a) * i / n, 2).tolist(), *np.round(tip, 3).tolist()])
        for l in q.get('lines', []):
            way = bent([j.xy(p) for p in l['p']]); g = LineString(way)
            if any(g.within(q.buffer(.8)) for q in lanes): continue
            if l.get('tone') == [4] and l.get('w', .12) >= 1: reds.append((np.array(g.interpolate(.5, normalized=True).coords[0]), l['w'], way)); continue
            if 'dash' not in l and 'tone' not in l: way = along_edge(way, asphalt, j.zone)
            paint.run(way, l.get('w', .12), *l.get('tone', [])) if 'dash' not in l else paint.dashes(g, 0, g.length, *l['dash'], l.get('w', .12))
        for x0, y0, x1, y1 in q.get('blocks', []): paint.blocks(j.xy((x0, y0)), j.xy((x1, y1)))
        for what, x, y, deg in q.get('marks', []): getattr(paint, what)(j.xy((x, y)), j.way(deg))
        covers += [[*np.round(j.xy(c[:2]), 2).tolist(), c[2] if len(c) > 2 else .36] for c in q.get('covers', [])]; drains += [[*np.round(j.xy(c[:2]), 2).tolist(), j.compass(c[2])] for c in q.get('drains', [])]
        bare = unary_union([j.poly(c) for c in q.get('bare', [])] + [a['short'].buffer(a['width'] / 2 + 1, cap_style='flat') for a in j.arms if not a.get('kerb', True)] + [Polygon()])
        if any(q.get(k) for k in LAID): kerbs += lines_in(asphalt.boundary.intersection(j.ground.buffer(-.05)).difference(bare))
    asphalt = everywhere; ends = [*tips, *(e for j in js for e in tips_of(j))]; worn_red(paint, reds, ends, asphalt); more, let_in = carried_on([e for e in ends if e[3] != 'path'], by, kept, homes); drops += let_in; [by[k].append(g) for k, g in more]
    # What lies on top cuts what is below, so that no two kinds share a place.
    top = Polygon(); out = {}
    for k in ('yellow', 'red', 'red pavers', 'pink pavers', 'red tar', 'rubber', 'turf', 'setts', 'pale setts', 'slabs', 'tar', 'new tar', 'pavers', 'chips', 'white stone'):
        if not by[k] and k in KINDS[9:]: out[k] = Polygon(); continue  # not on every loop
        g = unary_union(by[k]).difference(top); out[k] = unary_union([p for p in parts(g.buffer(-.02).buffer(.02)) if p.area > .12]); top = unary_union([top, out[k].buffer(.005)])
        if k == 'white stone': out[k] = ragged(out[k])
    return {'paint': paint, 'by': out, 'kerbs': kerbs, 'drops': drops, 'covers': covers, 'drains': drains, 'zones': zones}

def ragged(shape):
    """Loose stones have no straight edge."""
    rng = np.random.default_rng(5); rough = lambda ring: (lambda p: np.vstack([p, p[:1]]))(np.array(ring.segmentize(.22).coords)[:-1] + rng.normal(0, .05, (len(ring.segmentize(.22).coords) - 1, 2)))
    return unary_union([Polygon(rough(p.exterior), [rough(q) for q in p.interiors]).buffer(0) for p in parts(shape)])

def side_strip(j): return LineString([j.xy((0, -40)), j.xy((0, 40))]).buffer(3.6)  # the loop itself stays asphalt

def noted_sides(j):
    """On which sides of the loop the plan replaces the pavements noted along it: wherever a street leaves, if it does not say so itself."""
    return j.q['own'] if 'own' in j.q else sorted({-1 if j.r @ (np.array(a['g'].interpolate(12).coords[0]) - j.o) > 0 else 1 for a in j.arms})

def pieces(shape, kind, heading):
    """A paved area cut into small pieces, along the street it belongs to, that can follow the ground: whole centimetres from a corner, by the angle of the pattern."""
    out = {}; size = 3.6 if kind == 'tar' else 2.4
    for p in parts(shape):
        for q in (parts(p.intersection(box(x, y, x + 40, y + 40))) for x in np.arange(p.bounds[0], p.bounds[2], 40) for y in np.arange(p.bounds[1], p.bounds[3], 40)):
            for g in q:
                c = g.representative_point(); turn = round(heading((c.x, c.y)) / 3) * 3 % 180; level = affinity.rotate(g.simplify(.02), turn, origin=(0, 0)); a0, b0, a1, b1 = level.bounds
                for a in np.arange(math.floor(a0 / size) * size, a1, size):
                    for b in np.arange(math.floor(b0 / size) * size, b1, size):
                        for f in parts(level.intersection(box(a, b, a + size, b + size))):
                            if f.area > .02: out.setdefault(turn, []).append(np.array(shapely.geometry.polygon.orient(affinity.rotate(f, -turn, origin=(0, 0))).exterior.coords)[:-1])
    got = []
    for turn, list_ in out.items():
        o = np.floor(np.min([q.min(0) for q in list_], 0)); got.append({'k': KINDS.index(kind), 'a': turn, 'o': o.astype(int).tolist(), 'p': [np.round((q - o) * 100).astype(int).ravel().tolist() for q in list_]})
    return got

class Underfoot:
    """What the picture of the streets says about a place: metres inside the asphalt and inside a pavement, negative outside."""
    def __init__(self, info, image): self.i, self.im = info, image; self.t = t = info['tiles']; self.at = {k: i for i, k in enumerate(t['at'])}; self.full = t['px'] + 2 * t['rim']
    def __call__(self, p):
        t = self.t; c, r = int((p[0] - t['x0']) // t['size']), int((t['n1'] - p[1]) // t['size']); i = self.at.get(r * t['cols'] + c)
        if i is None: return -4., -4.
        x, y = (p[0] - t['x0'] - c * t['size']) / self.i['step'] + t['rim'], (t['n1'] - p[1] - r * t['size']) / self.i['step'] + t['rim']; a, b = divmod(i, t['across']); v = (self.im[a * self.full + int(y), b * self.full + int(x), :2] / 255. - .5) * 2 * self.i['range']
        return float(v[0]), float(v[1])
    def clear(self, p, road=.45, walk=.1): a, w = self(p); return a < -road and w < -walk
    def aside(self, p, road=.45, walk=.1, most=5):
        """The nearest place where something may stand; None if there is none."""
        for r in np.arange(0, most, .25):
            for k in range(max(1, int(r * 12))):
                q = np.array(p[:2]) + r * np.array([math.cos(k / max(1, int(r * 12)) * 2 * math.pi), math.sin(k / max(1, int(r * 12)) * 2 * math.pi)])
                if self.clear(q, road, walk): return np.round(q, 2).tolist()

def fields(js, tracks):
    """White lines on sports grounds, as [east, north, east, north, width]: what a plan lists, and the lanes of a running track 6 m wide."""
    out = []
    def run(pts, w): out.extend([*np.round(a, 2).tolist(), *np.round(b, 2).tolist(), w] for a, b in zip(pts, pts[1:]))
    for j in js:
        for w, *pts in j.q.get('courts', []): run([j.xy(p) for p in pts], w)
    for k, g in enumerate(tracks):  # where one joins another, it is the other's lanes that go on
        for off in (-2.94, -1.76, -.59, .59, 1.76, 2.94):
            for l in lines_in(shapely.offset_curve(g, off).difference(unary_union([q.buffer(3, cap_style='flat') for q in tracks[:k]] + [Polygon()]))): run(np.array(shapely.segmentize(l.simplify(.03), 6).coords), .06)
    return out

def beside_the_road(js):
    """What stands at the crossroads: signs as [east, north, compass, height, plates], name posts, rails and small things."""
    r2 = lambda j, p: np.round(j.xy(p), 2).tolist(); signs, names, rails, things, cars = [], [], [], [], []
    for j in js:
        q = j.q; signs += [[*r2(j, (x, y)), j.compass(deg), high, keys] for x, y, deg, high, keys in q.get('signs', [])]
        names += [[*r2(j, (x, y)), [[*np.round(j.r * a + j.h * b, 3).tolist(), name] for a, b, name in blades]] for x, y, blades in q.get('names', [])]
        rails += [[r2(j, p) for p in line] for line in q.get('rails', [])]; things += [[*r2(j, (x, y)), j.compass(180), what] for x, y, what in q.get('posts', [])]; cars += [[*r2(j, (x, y)), *np.round(j.way(deg), 3).tolist(), 1] for x, y, deg in q.get('cars', [])]
    return signs, names, rails, things, cars

def graves_of(js, trees):
    """The plots of a cemetery as [east, north, compass heading their front looks to, width, depth]: in rows with narrow paths between them, clear of the paths that were noted and of the trees."""
    out = []; stems = shapely.STRtree(shapely.points(trees)) if len(trees) else None
    for j in js:
        if 'graves' not in j.q: continue
        yard = j.poly(j.q['graves']).buffer(-.3); free = yard.difference(unary_union([j.poly(p).buffer(.35) for k in ('soil', 'tar') for p in j.q.get(k, [])])); shapely.prepare(free)
        x0, y0, x1, y1 = Polygon(j.q['graves']).bounds; own = np.random.default_rng(5); x = x0 + .5
        while x < x1:
            deep = own.uniform(2.35, 2.7); y = y0 + own.uniform(0, 1.5)
            while y < y1:
                wide = own.choice([1.3, 2.2, 3., 3.8], p=[.2, .42, .28, .1]) * own.uniform(.93, 1.07); a = x + own.uniform(-.12, .12); g = j.poly([(a, y), (a + deep, y), (a + deep, y + wide), (a, y + wide)])
                if free.contains(g) and (stems is None or not len(stems.query(g, predicate='dwithin', distance=.45))):
                    if own.random() < .93: out.append([*np.round(j.xy((a, y + wide / 2)), 2).tolist(), j.compass(270 + own.uniform(-1.6, 1.6)), round(float(wide), 2), round(float(deep), 2)])
                    y += wide + (own.uniform(.12, .35) if own.random() < .7 else own.uniform(.6, 1.5))
                else: y += .5
            x += deep + own.uniform(.95, 1.35)
    return out

def end_of(line, p):
    """The end of a fence that is next to a post of another one, if the two are to be joined there."""
    e = min((line.coords[0], line.coords[-1]), key=lambda c: math.dist(c, p)); return np.round(e, 2).tolist() if .1 < math.dist(e, p) < 4 else None
def yard_fronts(js, front):
    """Fences, hedges and small trees round the corner itself. They take the place of those of the same kind that were noted along the road."""
    for j in js:
        q = j.q
        for what, points in (('fences', 4), ('hedges', 3)):
            own = [(f[0], LineString([j.xy(p) for p in f[3]])) for f in q.get(what, [])]
            for f in list(front[what]):
                mine = [line for kind, line in own if kind == f[0]]; beside_ = lambda p: next((line for line in mine if line.distance(Point(p)) < 4.5 and .2 < line.project(Point(p)) < line.length - .2), None)
                lies = [beside_(p) for p in f[points]]
                if not any(line is not None for line in lies): continue
                front[what].remove(f); runs, run = [], []
                for i, p in enumerate(f[points]):
                    if lies[i] is not None: runs.append(run); run = []; continue
                    if not run and i and (e := end_of(lies[i - 1], p)) is not None: run.append(e)  # both go on into each other, with no gap
                    run.append(p)
                    if i + 1 < len(lies) and lies[i + 1] is not None and (e := end_of(lies[i + 1], p)) is not None: run.append(e)
                front[what] += [[*f[:points], r, *f[points + 1:]] for r in [*runs, run] if len(r) > 1 and LineString(r).length > .5]
            for f in q.get(what, []):
                line = LineString([j.xy(p) for p in f[3]]); n = max(1, round(line.length / (f[5] if len(f) > 5 else 2.5 if what == 'fences' else 1))); p = [np.round(line.interpolate(k / n, normalized=True).coords[0], 2).tolist() for k in range(n + 1)]; most = 10 if what == 'fences' else 16
                for k in range(0, n, most): front[what].append([*f[:3], *([3] if what == 'fences' else []), p[k:k + most + 1], *(f[4:5] if what == 'fences' else [])])
        front['plants'] += [[*np.round(j.xy((x, y)), 2).tolist(), kind, high, wide] for x, y, kind, high, wide in q.get('plants', []) + [t for t in q.get('trees', []) if t[2] in ('thuja', 'apple', 'gold bush', 'red bush')]]
        front['hedges'] += [['lilac', high, round(min(wide, 3), 1), [np.round(j.xy((x - wide * .25, y)), 2).tolist(), np.round(j.xy((x + wide * .25, y)), 2).tolist()]] for x, y, kind, high, wide in q.get('trees', []) if kind == 'lilac']
