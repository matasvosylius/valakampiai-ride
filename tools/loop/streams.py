"""The small rivers and brooks that run under the road. The open map has them as a line only, so how wide they are is said by "streams" in loop.json:
metres by name, and under "" for those without one. A river with a bridge that was looked at has [metres, from, to, left, right]: where the bridge begins and ends and how far
it reaches beyond the asphalt; the land falls away from there. Only beside the road, where a rider sees them, not under the long bridges (see bridges.py for the wide rivers), and only where nobody has noted the lie of the land, or with a bridge of their own."""
from common import *
from scipy.ndimage import map_coordinates
from shapely.geometry import Point
from shapely.ops import unary_union

WIDE, REACH, OFFS = ABOUT.get('streams', {}), 60, (1.6, 3, 4.5, 6, 8, 11, 15, 20, 26, 33, 41, 50)

POOLS = {}  # by the place of a brook: the small ponds that were seen where it passes the road, which are a wider part of it

def under(line, lakes, noted, metres, pools=()):
    """Where they pass the road: [metres along it, middle line on both sides as far as no lake is there, width]. `pools`: small ponds, as [metres, outline]."""
    out = []
    if not WIDE: return out
    near = line.buffer(REACH); shapely.prepare(near); named = {}; still = unary_union([w['g'].buffer(0) for w in lakes if w['g'].distance(line) < REACH])
    for w in load('water'):
        if w['class'] in ('stream', 'river') and w['name'] not in ABOUT.get('rivers', []) and w['g'].geom_type == 'LineString' and near.intersects(w['g']): named.setdefault(w['name'] or w['id'], []).append(w)
    for name, ways in named.items():
        g = shapely.line_merge(shapely.union_all([w['g'] for w in ways])); wide = WIDE.get(ways[0]['name'] or '', WIDE.get('', 0)); wide, *deck = wide if isinstance(wide, list) else [wide]
        for p in shapely.get_parts(shapely.intersection(g, line)):
            s = metres(p)
            if not wide or p.geom_type != 'Point' or noted(s) and not deck or any(abs(s - q[0]) < 25 for q in out): continue
            way = min(shapely.get_parts(g.intersection(p.buffer(REACH))), key=lambda q: q.distance(p)).difference(still)
            if way.length <= 8: continue
            own = [g for at, g in pools if abs(at - s) < 12 and g.distance(way) < 6]
            if own: POOLS[s] = unary_union(own); way = unary_union([way] + [q for g in own for q in (g.buffer(-wide / 2), shapely.shortest_line(g.centroid, way)) if not q.is_empty])
            out.append((s, way, wide, deck))
    return out

def with_brooks(lakes, streams, line, half=5.7, dry=lambda s: Point()):
    """The lakes and what of the streams is water: not under the road, which lies on its bank or its bridge, nor on a path beside it (`dry`)."""
    if not streams: return lakes
    return [{**w, 'g': w['g'].buffer(0).difference(line.buffer(half + 1))} if w['g'].distance(line) < half + 1 and w['class'] != 'river' else w for w in lakes] + [{'g': g.buffer(wide / 2, cap_style='flat').difference(line.buffer(half)).difference(dry(s)).union(POOLS.get(s, Point())), 'small': True, 'at': s} for s, g, wide, _ in streams]

def beds(streams, H, Z, beside, HALF, STEP, ds, kept=lambda s, side: 0):
    """Their beds as cross-sections of the land beside the road, for "lays", and how high the water stands: well below the road, and no higher than the land around. `kept`: metres beside the road that a path takes, which no brook washes away."""
    lays, levels = [], {}
    height = lambda p: float(map_coordinates(H, [[(HALF - p[1]) / STEP], [(p[0] + HALF) / STEP]], order=1)[0])
    for s, g, wide, deck in streams:
        road = Z[int(round(s / ds)) % len(Z)]; low = min(height(p) for p in shapely.get_coordinates(g.segmentize(12))); drop = float(np.clip(road - low + .5, 1.1 + .12 * wide, 2.2 + .25 * wide)); levels[s] = road - drop
        for side in (1, -1):
            across = []
            for v in np.arange(s - 36, s + 36.1, 3):
                cut = [[0, 0]]; here = Z[int(round(v / ds)) % len(Z)]
                on = deck[2 if side > 0 else 3] if deck and deck[0] - 1 <= v <= deck[1] + 1 else 0
                path = 0 if on else kept(v, side)
                for o in sorted({*OFFS, on, on + .3}) if on else sorted({*OFFS, round(path, 2), round(path + .4, 2)}) if path else OFFS:
                    p = beside(v, side, o); d = g.distance(Point(p)); bed = levels[s] - 1.4 if d < wide / 2 - .3 else levels[s] - .1 + (d - wide / 2) / 1.5
                    cut.append([o, round(min(height(p), bed if o > (on or max(path, 2)) else 1e9) - here, 2) if o > on else 0] if d < REACH else [o, round(height(p) - here, 2)])
                across.append([round(float(v), 1), cut])
            lays.append([side, across])
    return lays, levels

def beside_beds(banks, streams):
    """The banks that were noted, as far as they do not reach into one of these beds."""
    for s, *_ in streams: banks = [[a, b, *more] for q0, q1, *more in banks for a, b in ((q0, min(q1, s - 37)), (max(q0, s + 37), q1)) if b - a > 6 or (a, b) == (q0, q1)] if any(q[0] - 37 < s < q[1] + 37 for q in banks) else banks
    return banks
