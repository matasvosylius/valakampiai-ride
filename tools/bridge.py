"""The road bridge beside the loop at 2.67 km: Antakalnio g. runs level over O. Milasiaus g., which lies in a cutting.

The open terrain data is too coarse for a cutting and shows one shallow dip, so the street above would sag.
Run by tools/world.py; running it by itself updates public/data/height.bin. Doing it twice changes nothing.
"""
import json, math
import numpy as np
from shapely import distance, line_locate_point, points
from shapely.geometry import LineString

A, B, TOP = np.array((606., -922.)), np.array((640., -959.)), 118.55  # deck from A to B, asphalt height
LEN = math.dist(A, B); D = (B - A) / LEN; SHIFT = 1.5  # the deck's middle lies this far right of the mapped line
CLEAR = 16.5  # half width of the street below, verges included
LOWER = LineString([(540, -1005), (563, -984), (597, -960), (615, -948), (636, -935), (662, -922), (690, -909), (726, -897), (778, -884)])
LOW0, LOW1 = 111.0, 116.2
RAMPS = [(LineString([(579, -901), A]), 118.75, TOP - .05), (LineString([B, (648, -972), (664, -998), (673, -1019), (691, -1123)]), TOP - .05, 119.2)]

def carve(H, X, N):
    P = points(X, N); u = (X - A[0]) * D[0] + (N - A[1]) * D[1]
    for line, z0, z1 in RAMPS:
        z = z0 + (z1 - z0) * line_locate_point(line, P) / line.length
        H = np.where((u < 1) | (u > LEN - 1), np.maximum(H, z - np.maximum(0, distance(line, P) - 14) * .5), H)
    t = line_locate_point(LOWER, P) / LOWER.length
    inside = (t > 0) & (t < 1)
    return np.where(inside, np.minimum(H, LOW0 + (LOW1 - LOW0) * t + np.maximum(0, distance(LOWER, P) - CLEAR) * .68), H)

if __name__ == '__main__':
    w = json.load(open('public/data/world.json')); n = w['grid']; r = json.load(open('public/data/route.json'))
    H = np.fromfile('public/data/height.bin', '<u2').reshape(n, n) * w['hscale'] + w['hmin']
    a = np.arange(-w['half'], w['half'] + 1, w['step']); X, N = np.meshgrid(a, a[::-1].copy())
    new = carve(H, X, N); d = distance(LineString(np.c_[r['x'], r['n']]), points(X, N)); hit = np.abs(new - H) > .01
    print('cells changed', hit.sum(), 'lowest', (new - H).min().round(1), 'highest', (new - H).max().round(1), 'nearest to the loop', d[hit].min().round(1) if hit.any() else '-')
    assert not (hit & (d < 9)).any(), 'the bridge must not move the loop'
    np.round((new - w['hmin']) / w['hscale']).astype('<u2').tofile('public/data/height.bin')
