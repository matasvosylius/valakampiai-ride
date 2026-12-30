"""The crossroads that were looked at corner by corner, from the junctions.json of the loop.

Every junction there is a small plan of its own, in metres from a point on the loop: x to the right of the ride, y ahead. Where the crossings and
footpaths lie comes from the open map; widths, corner radii, paint, tactile paving and signs were noted by eye. Used by streets.py and roadside.py.
"""
import math, sys
import numpy as np
import shapely
from common import CODE, facts, spot
from shapely import affinity
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

KINDS = ['pavers', 'slabs', 'tar', 'setts', 'yellow', 'red', 'rubber', 'turf', 'chips', 'red tar', 'pale setts', 'new tar', 'white stone']
flat = lambda g: [q for q in getattr(g, 'geoms', [g]) if not q.is_empty]
parts = lambda g: [q for q in flat(g) if q.geom_type == 'Polygon']
lines_in = lambda g: [q for q in flat(shapely.line_merge(g) if g.geom_type == 'MultiLineString' else g) if q.geom_type == 'LineString']

class Junction:
    def __init__(self, q, R, D, ds):
        self.q = q; self.o = spot(R, q['s'], ds); self.h = spot(D, q['s'], ds); self.h = self.h / np.hypot(*self.h); self.r = np.array([self.h[1], -self.h[0]]); self.deg = math.degrees(math.atan2(self.h[0], self.h[1]))
        self.arms = [dict(a, g=LineString([self.xy(p) for p in a['line']])) for a in q.get('arms', [])]
        for a in self.arms: a['short'] = shapely.ops.substring(a['g'], 0, a.get('until', 45))
        self.disc = unary_union([Point(self.o).buffer(q.get('r', 20))] + [Polygon([self.xy(p) for p in g]) for g in q.get('zone', [])])
        self.zone = unary_union([self.disc] + [a['short'].buffer(a['width'] / 2 + a.get('beside', 5), cap_style='flat') for a in self.arms])
    def xy(self, p): return self.o + self.r * p[0] + self.h * p[1]
    def way(self, deg): a = math.radians(deg); return self.r * math.sin(a) + self.h * math.cos(a)  # 0 ahead, 90 to the right
    def poly(self, p): return Polygon([self.xy(v) for v in p]).buffer(0)
    def compass(self, deg): return round((self.deg + deg) % 360, 1)

def load(R, D, ds):
    told = facts('junctions.json', [])
    if odd := {f'{t[2]} at {q["s"]}' for q in told for t in q.get('trees', []) if t[2] not in CODE}: sys.exit(f'nobody can draw these trees yet, in junctions.json: {sorted(odd)}')
    return [Junction(q, R, D, ds) for q in told]
def islands(js, line, wide):
    """The islands of stone in the ridden road itself: metres along it from and to, and how far right of its line their left and right edges are. The central island of a roundabout, which the road goes round, is none."""
    out = []
    for j in js:
        for kind, p in j.q.get('paved', []):
            if kind != 'setts': continue
            g = Polygon([j.xy(v) for v in p]).buffer(0); v = np.array(LineString(g.exterior.coords).segmentize(.5).coords); s = shapely.line_locate_point(line, shapely.points(v)); s0, s1 = s.min(), s.max(); near = shapely.line_interpolate_point(line, s); ahead = shapely.line_interpolate_point(line, np.minimum(s + .5, line.length))
            d = np.c_[shapely.get_x(ahead) - shapely.get_x(near), shapely.get_y(ahead) - shapely.get_y(near)]; e = np.c_[v[:, 0] - shapely.get_x(near), v[:, 1] - shapely.get_y(near)]; right = (e[:, 0] * d[:, 1] - e[:, 1] * d[:, 0]) / .5
            if s1 - s0 > 3 and right.min() > -wide and right.max() < wide and right.max() - right.min() < 5: out.append([round(float(v), 1) for v in (s0, s1, right.min(), right.max())])
    return sorted(out)

def loop_crossings(js, length): return sorted((j.q['s'] + z[0]) % length for j in js for z in j.q.get('across', []))

def asphalt_of(j, loop, others):
    """The asphalt inside the zone of a junction: the loop, the side streets, and each corner rounded with a radius of its own."""
    g = unary_union([loop] + [a['short'].buffer(a['width'] / 2, cap_style='flat') for a in j.arms] + [j.poly(p) for p in j.q.get('tar', [])]); near = g.intersection(j.zone.buffer(12)); j.setts = []
    def rounded(p, r): new = parts(near.buffer(r, quad_segs=16).buffer(-r, quad_segs=16).difference(near)); return min(new, key=lambda q: q.distance(p) - min(1, q.area / 9)).buffer(.02) if new else Polygon()
    for x, y, r, *inner in j.q.get('corners', []):
        p = Point(j.xy((x, y))); got = rounded(p, r).intersection(p.buffer(max(6, r * 1.8))); g = unary_union([g, got])
        if inner: j.setts.append(got.difference(rounded(p, inner[0]).buffer(.03)).difference(near).buffer(-.05).buffer(.05))  # a strip of setts that only long lorries drive over
    for p in j.q.get('cut', []): g = unary_union([g.difference(j.poly(p)), loop])
    return unary_union([g, others]).intersection(j.zone).buffer(.01)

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
        for t in np.arange(t0, t1 - .3, mark + gap): self.line(np.array(g.interpolate(t).coords[0]), np.array(g.interpolate(min(t1, t + mark)).coords[0]), w)
    def big(self, c, f, turn=0):
        """The long arrow of a lane on a main road: straight on, or to the right (1) or left (-1)."""
        q = np.array([f[1], -f[0]]); p = lambda x, y: c + q * x + f * y
        if not turn: self.line(p(0, -2.5), p(0, .8), .15); [self.line(p(-w, .8 + k * .12), p(w, .8 + k * .12), .13) for k in range(9) for w in [.42 * (1 - k / 9)]]; return
        self.line(p(0, -2.5), p(0, .5), .15); self.line(p(0, .5), p(.35 * turn, 1.1), .24); [self.line(p(.35 * turn + d * turn, 1.1 - w), p(.35 * turn + d * turn, 1.1 + w), .12) for d, w in ((.06, .75), (.17, .6), (.28, .42), (.39, .26), (.5, .1))]
    def right(self, c, f): self.big(c, f, 1)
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

def beside_noted(paths, noted, asphalt):
    """The footpaths of the map that were not noted already: what runs along a noted one is the same path, what leads away from it joins it."""
    left = unary_union([p for p in parts(paths.difference(noted.buffer(3.2)).buffer(-.35).buffer(.35)) if p.area > 9]); joint = unary_union([left, noted.intersection(left.buffer(9))]).buffer(1.75).buffer(-1.75)
    return unary_union([left, joint.intersection(paths).intersection(left.buffer(4))]).difference(noted).difference(asphalt)

def pads(end, out, wide, paved, blind, asphalt, reach=6.5):
    """What lies between the kerb at the end of a crossing and the pavement behind it: paving, and strips one can feel underfoot."""
    q = np.array([-out[1], out[0]]); ray = LineString([end, end + out * reach]); hit = ray.intersection(paved); far = min(ray.project(Point(p)) for g in flat(hit) for p in g.coords) if not hit.is_empty else 1.6
    slab = lambda a, b, w: Polygon([end + out * a - q * w / 2, end + out * b - q * w / 2, end + out * b + q * w / 2, end + out * a + q * w / 2])
    pad = slab(-.8, far + .4, wide).difference(asphalt); feel = []
    if blind: feel = [slab(-.8, .75, wide - .4).difference(asphalt), slab(.75, max(1.4, min(far + 1.6, 4)), .45).difference(asphalt)]
    return pad, feel

def build(js, asphalt, noted, other, wide_open, side_of, ridden):
    """Everything between the kerbs and the fences: kerb lines, paving by kind, dropped kerbs and paint. `noted` are the pavements along the loop
    as (kind, shape), `other` the footpaths of the map, `wide_open` the places where a drive crosses the pavement without breaking it."""
    paint = Paint(); by = {k: [] for k in KINDS}; drops, kerbs, covers, drains = [], [], [], []; zones = unary_union([j.zone for j in js])
    for kind, g in noted: by[kind].append(g.difference(asphalt.difference(wide_open)))
    main = unary_union([g for _, g in noted]); by['pavers'].append(beside_noted(other.difference(zones), main, asphalt))
    def beside(a, side, gap, wide, t0, t1):
        g = shapely.ops.substring(a['g'], t0, min(t1, a.get('until', 45))); off = a['width'] / 2 + gap + wide / 2; return shapely.offset_curve(g, off if side == 'L' else -off).buffer(wide / 2, cap_style='flat', join_style='round')
    for j in js:
        q = j.q; edge = lambda kind, wide, gap, clip: (kind, asphalt.intersection(j.zone.buffer(9)).buffer(gap + wide).difference(asphalt.buffer(gap)).intersection(j.poly(clip)))
        hand = [(k, beside(a, side, gap, w, t0, t1)) for a in j.arms for side, gap, w, k, t0, t1 in a.get('walks', [])] + [edge(k, w, gap, clip) for k, w, gap, clip in q.get('hug', [])] + [('setts', g) for g in j.setts] + [(k, LineString([j.xy(p) for p in run_on(pts, q.get('r', 20) * .72)]).buffer(w / 2, cap_style='flat', join_style='round')) for k, w, pts in q.get('walks', [])] + [(k, j.poly(p)) for k, p in q.get('paved', [])]
        for k, g in hand: by[k].append(g if k == 'setts' else g.difference(asphalt))
        for a in j.arms:  # a street or a way in that is paved with stones itself
            if 'surface' in a: by[a['surface']].append(a['short'].buffer(a['width'] / 2 + 3, cap_style='flat').intersection(asphalt).difference(shapely.ops.substring(a['g'], 0, a.get('from', 6)).buffer(9, cap_style='flat')).difference(side_strip(q['s'], side_of)).difference(ridden))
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
                if kind == 'solid': paint.run([np.array(g.interpolate(t).coords[0]) for t in np.r_[np.arange(t0, t1, 4.), t1]], .11)
                else: paint.dashes(g, t0, t1, *{'long': (2, 6), 'short': (3, 1.5), 'even': (1, 1)}[kind])
        for x0, y0, x1, y1, deg in q.get('teeth', []):
            a, b, tip = j.xy((x0, y0)), j.xy((x1, y1)), j.way(deg); n = max(1, round(np.hypot(*(b - a)) / 1.0))
            for i in range(n + 1): paint.teeth.append([*np.round(a + (b - a) * i / n, 2).tolist(), *np.round(tip, 3).tolist()])
        for l in q.get('lines', []): paint.run([j.xy(p) for p in l['p']], l.get('w', .12), *l.get('tone', [])) if 'dash' not in l else paint.dashes(LineString([j.xy(p) for p in l['p']]), 0, LineString([j.xy(p) for p in l['p']]).length, *l['dash'], l.get('w', .12))
        for x0, y0, x1, y1 in q.get('blocks', []): paint.blocks(j.xy((x0, y0)), j.xy((x1, y1)))
        for what, x, y, deg in q.get('marks', []): getattr(paint, what)(j.xy((x, y)), j.way(deg))
        covers += [[*np.round(j.xy(c[:2]), 2).tolist(), c[2] if len(c) > 2 else .36] for c in q.get('covers', [])]; drains += [[*np.round(j.xy(c[:2]), 2).tolist(), j.compass(c[2])] for c in q.get('drains', [])]
        bare = unary_union([j.poly(c) for c in q.get('bare', [])] + [a['short'].buffer(a['width'] / 2 + 1, cap_style='flat') for a in j.arms if not a.get('kerb', True)] + [Polygon()])
        kerbs += lines_in(asphalt.boundary.intersection(j.zone.buffer(-.05)).difference(bare))
    # What lies on top cuts what is below, so that no two kinds share a place.
    top = Polygon(); out = {}
    for k in ('yellow', 'red', 'red tar', 'rubber', 'turf', 'setts', 'pale setts', 'slabs', 'tar', 'new tar', 'pavers', 'chips', 'white stone'):
        if not by[k] and k in KINDS[9:]: out[k] = Polygon(); continue  # not on every loop
        g = unary_union(by[k]).difference(top); out[k] = unary_union([p for p in parts(g.buffer(-.02).buffer(.02)) if p.area > .12]); top = unary_union([top, out[k].buffer(.005)])
        if k == 'white stone': out[k] = ragged(out[k])
    return {'paint': paint, 'by': out, 'kerbs': kerbs, 'drops': drops, 'covers': covers, 'drains': drains, 'zones': zones}

def ragged(shape):
    """Loose stones have no straight edge."""
    rng = np.random.default_rng(5); rough = lambda ring: (lambda p: np.vstack([p, p[:1]]))(np.array(ring.segmentize(.22).coords)[:-1] + rng.normal(0, .05, (len(ring.segmentize(.22).coords) - 1, 2)))
    return unary_union([Polygon(rough(p.exterior), [rough(q) for q in p.interiors]).buffer(0) for p in parts(shape)])

def side_strip(s, side_of): return LineString([side_of(s + d)[0] for d in range(-40, 41, 2)]).buffer(3.6)  # the loop itself stays asphalt, round a bend too, and where it is wider than that (`ridden`)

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
    drives = ()  # the paved drives to the houses, [half width, from, to]: they are not in the picture, and count as asphalt
    def __init__(self, info, image): self.i, self.im = info, image; self.t = t = info['tiles']; self.at = {k: i for i, k in enumerate(t['at'])}; self.full = t['px'] + 2 * t['rim']
    def __call__(self, p):
        a, w = self.picture(p); return max([a] + [min(h, (h - abs((p[1] - y) * de - (p[0] - x) * dn)), (t := (p[0] - x) * de + (p[1] - y) * dn), l - t) for h, x, y, de, dn, l in self.drives if abs(p[0] - x) < l + 9 and abs(p[1] - y) < l + 9]), w
    def pave(self, drives): self.drives = [(h, *a, (b[0] - a[0]) / l, (b[1] - a[1]) / l, l) for h, a, b in drives if (l := math.dist(a, b)) > 0]
    def picture(self, p):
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
        rails += [[r2(j, p) for p in line] for line in q.get('rails', [])]; things += [[*r2(j, (x, y)), j.compass(180), what, *([1, *colour] if colour else [])] for x, y, what, *colour in q.get('posts', [])]; cars += [[*r2(j, (x, y)), *np.round(j.way(deg), 3).tolist(), 1] for x, y, deg in q.get('cars', [])]
        if 'graves' in q:
            yard = j.poly(q['graves']); x0, y0, x1, y1 = Polygon(q['graves']).bounds; own = np.random.default_rng(5)
            for x in np.arange(x0, x1, 3.3):
                for y in np.arange(y0, y1, 2.5):
                    p = (x + own.uniform(-.2, .2), y + own.uniform(-.25, .25))
                    if own.random() < .82 and yard.contains(Point(j.xy(p))): things.append([*r2(j, p), j.compass(270 + own.uniform(-4, 4)), 'grave'])
    return signs, names, rails, things, cars

def yard_fronts(js, front):
    """Fences, hedges and small trees round the corner itself. They take the place of those of the same kind that were noted along the road."""
    for j in js:
        q = j.q
        for what, points in (('fences', 4), ('hedges', 3)):
            own = [(f[0], LineString([j.xy(p) for p in f[3]])) for f in q.get(what, [])]
            for f in list(front[what]):
                same = lambda p: any(f[0] == kind and line.distance(Point(p)) < 4.5 for kind, line in own)
                if any(same(p) for p in f[points]):
                    front[what].remove(f); left = [p for p in f[points] if not same(p)]
                    if len(left) > 1: front[what].append([*f[:points], left, *f[points + 1:]])
            for f in q.get(what, []):
                line = LineString([j.xy(p) for p in f[3]]); n = max(1, round(line.length / (f[5] if len(f) > 5 else 2.5 if what == 'fences' else 1))); p = [np.round(line.interpolate(k / n, normalized=True).coords[0], 2).tolist() for k in range(n + 1)]; most = 10 if what == 'fences' else 16
                for k in range(0, n, most): front[what].append([*f[:3], *([3] if what == 'fences' else []), p[k:k + most + 1], *(f[4:5] if what == 'fences' else [])])
        front['plants'] += [[*np.round(j.xy((x, y)), 2).tolist(), kind, high, wide] for x, y, kind, high, wide in q.get('plants', [])]
