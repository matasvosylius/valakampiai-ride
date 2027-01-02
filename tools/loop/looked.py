"""What somebody saw along a road that is being built, still in the metres of their list of places: for reuse.py, which takes it over.

tools/<loop>/looked/ and the folders in it hold looked-notes.json, looked-seen.json and looked-junctions.json, in the words of the files they go
into, and looked-checked.json with the place on the map ("at") of many of their metres. The houses come without their outlines: here each one gets
the outline of the open map that fits best, by its side, its metres, how far off it stands and how big it is.
"""
import json, math, re
import numpy as np
import shapely
from common import *
from scipy.optimize import linear_sum_assignment

WORST = 2.3  # how badly an outline may fit

class List:
    """The metres of a list, and where they are on the way. Those of a whole lap may go on across its start."""
    def __init__(self, folder, way):
        q = json.load(open(FACTS + folder + '/looked-checked.json')); p = q['places']; rule = q.get('ruler', []); rule = {'rows': rule} if isinstance(rule, list) else rule; arc = rule.get('ruler arc', [])
        rows = [(v['s'], *v['at']) for v in p] + [tuple(v[:3]) for v in rule['rows']] if rule['rows'] else [(v['s'], *v['at']) for v in p]
        if arc: rows = [v for v in rows if not arc[0][0] <= v[0] <= arc[-1][0]] + [tuple(v[:3]) for v in arc]  # round this bend the metres were counted along an arc
        rows = sorted({v[0]: v for v in rows}.values()); at = [way.near(np.array(to_xy(*v[1:]))) for v in rows]; assert max(d for _, d in at) < 9, 'the list belongs to another road'  # a line straight from place to place cuts the bends
        s = np.array([v[0] for v in rows], float); lap = re.search(r'loop ([\d.]+) m', str(q.get('metres'))); self.L = float(lap[1]) if lap else s.max()
        self.s = np.where(s > self.L / 2, s - self.L, s) if lap else s; k = np.argsort(self.s, kind='stable'); self.s, self.mine = self.s[k], np.array([m for m, _ in at])[k]
        self.pieces = 'ruler' in q  # its line goes straight from place to place: right for metres along the road, not for what lies to the left and right of it
        self.ahead = {v['s']: v['way'] for v in p}
    def line(self, way, ds):
        """The same road every so many of its metres. What the list says nothing about lies far away."""
        s = np.arange(0, self.L, ds); s = np.where(s > self.s[-1] + ds, s - self.L, s); return np.array([way.at(float(np.interp(v, self.s, self.mine))) if self.s[0] - 1 <= v else (1e6, 1e6) for v in s])
    def half(self, rows): return [[s, (a + b) / 2, (a + b) / 2] for s, a, b in rows] if self.pieces else rows

def outlines(way, wide, box_):
    """The houses of the open map near a stretch: middle of their corners, from where to where they stand, side, metres off the asphalt, size."""
    out = []; near = shapely.LineString([p for p in way.r[max(0, int(box_[0] / way.ds)):int(box_[1] / way.ds)] if p[0] < 9e5]).buffer(110)
    for o in load('building'):
        if not o['g'].intersects(near) or o['class'] in ('roof', 'storage_tank'): continue
        g = o['g'].buffer(0); g = max(getattr(g, 'geoms', [g]), key=lambda q: q.area); c = np.array(g.simplify(.3).exterior.coords)[:-1]
        if g.area < 9: continue
        mid = c.mean(0); s, _ = way.near(mid); a, b = way.at(max(0, s - 3)), way.at(s + 3); d = (b - a) / np.hypot(*(b - a)); t = (c - way.at(s)) @ d; side = 1 if (mid - way.at(s)) @ [-d[1], d[0]] > 0 else -1
        off = shapely.distance(g, shapely.points(way.r[max(0, int((s - 40) / way.ds)):int((s + 40) / way.ds)])).min() - wide[side][int(s / way.ds)]
        out.append({'at': np.round(mid, 1).tolist(), 's': s, 'from': s + t.min(), 'to': s + t.max(), 'side': side, 'off': float(off), 'area': g.area, 'g': g})
    return out

def houses(rows, way, wide, beside):
    """Those that fit an outline, in the words of `houses`; those that are clearly there and newer than the map, as `homes`."""
    if not rows: return [], []
    B = outlines(way, wide, (min(q[0] for q in rows) - 60, max(q[0] for q in rows) + 60)); cost = np.full((len(rows), len(B)), 99.)
    for i, (s, side, off, _, _, fact) in enumerate(rows):
        for k, b in enumerate(B):
            past = max(0, b['from'] - s, s - b['to'])
            if b['side'] != side or past > 14: continue
            shed = fact.get('look') == 'shed'; odd = shed != (b['area'] < 62) and (b['area'] < 45 or shed and b['area'] > 110)
            cost[i, k] = past / 5 + abs(b['s'] - s) / 14 + 1.3 * abs(math.log((max(b['off'], 1) + 4) / (off + 4))) + .8 * odd
    pairs = {i: k for i, k in zip(*linear_sum_assignment(np.minimum(cost, WORST))) if cost[i, k] < WORST}; found, new = [], []
    for i, k in list(pairs.items()):  # a house that nobody noted cannot stand before the one that was seen: where hills make the measure too long, it is the one in front
        far = lambda q: abs(math.log((max(B[q]['off'], 1) + 4) / (rows[i][2] + 4))); b = B[k]
        front = [q for q, v in enumerate(B) if q not in pairs.values() and v['side'] == b['side'] and v['off'] < b['off'] - 4 and v['area'] >= (40 if rows[i][5].get('look') == 'shed' else 60) and max(0, v['from'] - rows[i][0], rows[i][0] - v['to']) <= 14 and min(v['to'], b['to']) - max(v['from'], b['from']) > .35 * min(v['to'] - v['from'], b['to'] - b['from'])]
        if front and far(q := min(front, key=far)) < far(k) + .05: pairs[i] = q
    for i, q in enumerate(rows):
        s, side, off, w, deep, fact = q
        if i in pairs: found.append({'at': B[pairs[i]]['at'], **fact}); continue
        g = shapely.Polygon([beside(v, side, o) for v, o in ((s - w / 2, off), (s + w / 2, off), (s + w / 2, off + deep), (s - w / 2, off + deep))]).buffer(1); free = not any(g.intersects(b['g']) for b in B) and fact.get('seen') == 'clear'
        print(f"house at {s:.0f} m {'left' if side > 0 else 'right'}, {off} m off:", 'newer than the map' if free else 'LOST, no outline fits it')
        if free: new.append(q)
    print(f'houses {len(rows)}: {len(found)} have an outline in the map, {len(new)} are newer'); return found, new
