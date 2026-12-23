"""Draw the baked trees and ground cover from above, for comparing with an aerial photo."""
import json, sys
import numpy as np
from PIL import Image, ImageDraw
from geo import *
lon0, lat0, lon1, lat1 = map(float, sys.argv[1:5]); out = sys.argv[5]
r = json.load(open('public/data/route.json')); t = np.fromfile('public/data/trees.bin', '<f4').reshape(-1, 6)
O = (25.3056, 54.7365); ex = lambda lon: (lon - O[0]) * KX; ny = lambda lat: (lat - O[1]) * KY
x0, x1, n0, n1 = ex(lon0), ex(lon1), ny(lat0), ny(lat1); S = 1200 / (x1 - x0); W, H = 1200, int((n1 - n0) * S)
g = Image.open('public/data/ground.png').convert('RGB'); c = g.crop((int(1024 + x0), int(1024 - n1), int(1024 + x1), int(1024 - n0))).resize((W, H))
d = ImageDraw.Draw(c); P = lambda x, n: ((x - x0) * S, (n1 - n) * S)
for e, n, y, h, l, _ in t[(t[:, 0] > x0) & (t[:, 0] < x1) & (t[:, 1] > n0) & (t[:, 1] < n1)]:
    a, b = P(e, n); q = h * .13 * S; d.ellipse((a - q, b - q, a + q, b + q), outline=(255, 255, 0) if l else (255, 255, 255))
d.line([P(a, b) for a, b in zip(r['x'], r['n'])], fill=(255, 60, 60), width=3)
for i in range(0, len(r['x']), 50): d.text(P(r['x'][i], r['n'][i]), str(round(i * r['ds'])), fill=(255, 255, 255))
c.save(out)
