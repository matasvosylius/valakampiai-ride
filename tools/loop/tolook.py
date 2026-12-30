"""The list of places along a loop that somebody has to look at, and what has been looked at so far: tools/<loop>/checked.json.

    tools/.venv/bin/python tools/loop/tolook.py treniruociu 125                                 all of it
    tools/.venv/bin/python tools/loop/tolook.py treniruociu 125 54300 5030 checked-verkiai.json   from metre to metre, also across the start, in a file of its own

One place every so many metres, and one for every road or track that joins, each with its position, the compass direction of the ride and four views: ahead,
back, left, right. A view is "open" until somebody has compared it and writes down what they found. What was written down already stays.
"""
import json, math, sys
import numpy as np
import shapely
from common import *
from shapely.geometry import LineString, Point

step = float(sys.argv[1]) if len(sys.argv) > 1 else 125; FROM, TO, FILE = (float(sys.argv[2]), float(sys.argv[3]), sys.argv[4]) if len(sys.argv) > 4 else (0, 0, 'checked.json')
q = json.load(open(OUT + 'route.json')); R, L = np.c_[q['x'], q['n']], q['length']; line = LineString(np.vstack([R, R[:1]])); K = line.length / L
def place(s):
    a, b = (np.array(line.interpolate(((s + d) % L) * K).coords[0]) for d in (-3, 3)); m = line.interpolate((s % L) * K); la, lo = to_ll(m.x, m.y)
    return [round(float(la), 5), round(float(lo), 5)], round(math.degrees(math.atan2(*(b - a))) % 360)
VIEWS = ('ahead', 'back', 'left', 'right'); before = facts(FILE, {'places': []}); todo = [[round(s), 'road', []] for s in np.arange(0, L - step / 2, step)]
joins = {}
for o in load('segment'):
    if o['subtype'] != 'road' or o['class'] in ('footway', 'steps', 'pedestrian', 'bridleway') or o['g'].distance(line) > 8: continue
    for end in (o['g'].coords[0], o['g'].coords[-1]):
        p = Point(end[:2]); inner = o['g'].interpolate(14 if end == o['g'].coords[0] else max(0, o['g'].length - 14))
        if line.distance(p) < 5 and (line.distance(inner) > 6 or o['g'].length < 14): joins.setdefault(round(line.project(p) / K / 6), []).append((line.project(p) / K, f'{o["name"] or "no name"} ({o["class"]}, {((o["road_surface"] or [{}])[0] or {}).get("value") or "surface not known"})'))
for k in sorted(joins): todo.append([round(np.mean([s for s, _ in joins[k]])), 'junction', sorted({w for _, w in joins[k]})])
if TO != FROM: todo = [t for t in todo if (t[0] - FROM) % L <= (TO - FROM) % L]
known = {(p['what'], p['s']): p for p in before['places']}; out = []
for s, what, arms in sorted(todo, key=lambda t: t[0]):
    at, way = place(s); p = {'s': s, 'at': at, 'way': way, 'what': what, **({'arms': arms} if arms else {}), **{v: 'open' for v in VIEWS}}; old = known.pop((what, s), None)
    if old: p.update({k: v for k, v in old.items() if k not in ('at', 'way', 'arms')})
    out.append(p)
out += [p for p in known.values() if any(p.get(v, 'open') != 'open' for v in VIEWS)]; out.sort(key=lambda p: p['s'])
for a, b, said in before.get('taken over', []):
    for p in out:
        if a <= p['s'] <= b: p.update({v: said for v in VIEWS if p[v] == 'open'})
with open(FACTS + FILE, 'w') as f: f.write('{\n "taken over": ' + json.dumps(before.get('taken over', []), ensure_ascii=False) + ',\n "places": [\n  ' + ',\n  '.join(json.dumps(p, ensure_ascii=False) for p in out) + '\n ]\n}\n')
left = [p for p in out if any(p[v] == 'open' for v in VIEWS)]; print(f'{len(out)} places, {sum(p["what"] == "junction" for p in out)} of them junctions; {len(left)} still to be looked at, {sum(p["what"] == "junction" for p in left)} of them junctions')
