"""Make the textures the downloads don't provide: crack-free asphalt, branches of nine kinds of plant, meadow strips.

`python tools/textures.py plants [preview.jpg]` leaves the asphalt alone.
"""
import math
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import binary_erosion, distance_transform_edt, gaussian_filter
rng = np.random.default_rng(3)
A = 'public/assets/'

# ---- asphalt: quilt soft-edged patches taken from the crack-free part of the photo
if 'plants' not in sys.argv:
    S, P = 1024, 300
    src = {k: np.asarray(Image.open(f'{A}tex/asphalt_02_{k}.jpg').convert('RGB')).astype('f4') for k in ('diffuse', 'nor_gl', 'arm')}
    yy, xx = np.mgrid[0:P, 0:P]; e = np.minimum.reduce([xx, yy, P - 1 - xx, P - 1 - yy]) / 60
    w = np.clip(e, 0, 1) ** 2 * (3 - 2 * np.clip(e, 0, 1)) + 1e-4
    acc = {k: np.zeros((S, S, 3), 'f4') for k in src}; ws = np.zeros((S, S, 1), 'f4'); w2 = np.zeros((S, S, 1), 'f4')
    flat = src['diffuse'].mean(); lum = src['diffuse'].mean(2)
    bad = gaussian_filter((gaussian_filter(lum, 1.5) < flat * .62).astype('f4'), 6) > .02  # crack pixels
    spots = [(y, x) for y in range(0, S - P, 12) for x in range(0, S - P, 12) if not bad[y:y + P, x:x + P].any()]
    print('clean patches', len(spots))
    for gy in range(-1, 7):
        for gx in range(-1, 7):
            y, x = spots[rng.integers(len(spots))]; oy, ox = gy * 170 + rng.integers(-20, 20), gx * 170 + rng.integers(-20, 20)
            iy, ix = np.ix_((np.arange(P) + oy) % S, (np.arange(P) + ox) % S)
            for k in src:
                q = src[k][y:y + P, x:x + P]; acc[k][iy, ix] += (q - q.mean((0, 1))) * w[..., None]
            ws[iy, ix] += w[..., None]; w2[iy, ix] += w[..., None] ** 2
    for k in src:  # divide by the RMS weight so blending doesn't wash out the grain
        out = acc[k] / np.sqrt(w2) + src[k].mean((0, 1)); Image.fromarray(out.clip(0, 255).astype('u1')).save(f'{A}tex/asphalt_clean_{k}.jpg', quality=92)
rng = np.random.default_rng(11)

# ---- branches: a 4 x 4 atlas of leafy sprays, one kind of plant per group of cells
from PIL import ImageDraw, ImageFilter
from scipy.ndimage import binary_dilation, label
from scipy.spatial import ConvexHull
def sprite(folder, diff, box_):
    im = Image.open(f'{A}models/{folder}/textures/{diff}').convert('RGB'); a = Image.open(f'{A}models/{folder}/alpha.png').convert('L').resize(im.size)
    rgba = Image.merge('RGBA', (*im.split(), a)); W, H = im.size
    return rgba.crop([int(b * s) for b, s in zip(box_, (W, H, W, H))])
def bleed(im, solid=215):  # spread edge colours into the clear area so distant branches don't get dark rims
    a = np.asarray(im).copy(); idx = distance_transform_edt(a[..., 3] < solid, return_distances=False, return_indices=True); a[..., :3] = a[idx[0], idx[1], :3]; return Image.fromarray(a)
def biggest(im, open_=0):  # drop stray scraps next to the photographed leaf, and with open_ the thin ones that touch it
    a = np.asarray(im).copy(); m = a[..., 3] > 60
    if open_: disc = np.hypot(*np.mgrid[-open_:open_ + 1, -open_:open_ + 1]) <= open_; keep = binary_dilation(binary_erosion(m, disc), disc, iterations=1); a[..., 3][~binary_dilation(keep, iterations=1)] = 0
    l, _ = label(a[..., 3] > 60); k = np.bincount(l.ravel())[1:].argmax() + 1; a[..., 3][l != k] = 0
    ys, xs = np.nonzero(a[..., 3] > 60); return Image.fromarray(a[ys.min():ys.max() + 1, xs.min():xs.max() + 1])
def recolour(im, rgb, keep=.25, contrast=1.15, floor=0.):  # the photo's light and veins, in the colour of another species
    a = np.asarray(im).astype('f4'); lum = a[..., :3] @ np.array([.3, .59, .11], 'f4'); m = lum[a[..., 3] > 128].mean(); lum = np.maximum(lum, m * floor); own = a[..., :3] / np.maximum(1, lum[..., None])
    own /= own[a[..., 3] > 128].mean(0); a[..., :3] = np.array(rgb) * (lum / m)[..., None] ** contrast * own ** keep; return Image.fromarray(a.clip(0, 255).astype('u1'))
def cut(im, outline, veins):  # give a photographed leaf the outline of a maple or an oak leaf
    N = 256; k = 4; m = Image.new('L', (N * k, N * k)); ImageDraw.Draw(m).polygon([(x * N * k, y * N * k) for x, y in outline], fill=255); m = m.resize((N, N), Image.LANCZOS)
    a = np.asarray(im); h, w = a.shape[:2]; body = Image.fromarray(a[int(h * .30):int(h * .72), int(w * .16):int(w * .84), :3]).resize((N, N), Image.LANCZOS); d = ImageDraw.Draw(body, 'RGBA')
    for x0, y0, x1, y1 in veins: d.line([(x0 * N, y0 * N), (x1 * N, y1 * N)], fill=(215, 225, 130, 120), width=3)
    body.putalpha(m); d = ImageDraw.Draw(body); d.line([(N / 2, N * .80), (N / 2, N)], fill=(120, 130, 60, 255), width=5); return body
big = biggest(sprite('shrub_03', 'shrub_03_diff_1k.jpg', (.49, .61, .75, .93)))
round_ = [biggest(sprite('shrub_03', 'shrub_03_diff_1k.jpg', b)) for b in ((.03, .30, .31, .60), (.32, .12, .50, .33), (.47, .37, .60, .57), (.49, .61, .75, .93))]
slim = [bleed(biggest(sprite('shrub_02', 'shrub_02_diff_1k.jpg', b), 9)) for b in ((.52, .31, .63, .83), (.68, .40, .79, .83), (.82, .35, .945, .83))]
def lobes(tips, dips, base):  # points round a leaf, tip and dip in turn, mirrored
    half = [p for t, d in zip(tips, dips) for p in (d, t)] + [base]; return [(x, y) for x, y in half] + [(1 - x, y) for x, y in reversed(half) if x != .5]
maple = cut(big, [(.5, .0), (.565, .13), (.62, .12), (.61, .25), (.66, .33), (.74, .24), (.80, .17), (.83, .24), (.97, .22), (.93, .34), (.99, .41), (.86, .47), (.76, .56), (.83, .62), (.90, .70), (.74, .72), (.64, .74), (.54, .80), (.5, .84),
    (.46, .80), (.36, .74), (.26, .72), (.10, .70), (.17, .62), (.24, .56), (.14, .47), (.01, .41), (.07, .34), (.03, .22), (.17, .24), (.20, .17), (.26, .24), (.34, .33), (.39, .25), (.38, .12), (.435, .13)],
    [(.5, .8, .5, .08), (.5, .8, .9, .28), (.5, .8, .1, .28), (.5, .8, .82, .69), (.5, .8, .18, .69)])
_o = [(.5, .0), (.60, .03), (.63, .10), (.60, .16), (.70, .17), (.74, .25), (.66, .31), (.77, .34), (.80, .43), (.68, .48), (.76, .53), (.75, .61), (.62, .64), (.66, .71), (.59, .77), (.54, .84), (.5, .88)]
oak = cut(big, _o + [(1 - x, y) for x, y in reversed(_o[1:-1])], [(.5, .88, .5, .04)] + [(.5, y + .1, .5 + s * .22, y - .02) for y in (.25, .43, .61) for s in (1, -1)])
def pinnate(leaflet):  # rowan: small leaflets in pairs along a stalk
    N = 420; c = Image.new('RGBA', (N, N)); d = ImageDraw.Draw(c); d.line([(N / 2, N), (N / 2, N * .16)], fill=(110, 105, 60, 255), width=5); s = leaflet.resize((44, 150), Image.LANCZOS)
    for i in range(6):
        for side in (1, -1): stamp(c, s, N / 2, N * (.80 - i * .115), -side * (62 - i * 3), 150 - abs(i - 2) * 9, 1)
    stamp(c, s, N / 2, N * .20, 0, 120, 1); return c
def stamp(c, spr, x, y, ang, size, tone, squash=1.):  # root of the sprite (bottom centre) at x, y
    k = size / spr.height; w, h = max(2, int(spr.width * k * squash)), max(2, int(size)); s = spr.resize((w, h), Image.LANCZOS)
    if tone != 1: a = np.asarray(s).astype('f4'); a[..., :3] *= tone; s = Image.fromarray(a.clip(0, 255).astype('u1'))
    r_ = int(math.hypot(w / 2, h)) + 2; pad = Image.new('RGBA', (2 * r_, 2 * r_)); pad.paste(s, (r_ - w // 2, r_ - h)); r = pad.rotate(ang, Image.BICUBIC, center=(r_, r_)); ox, oy = int(x) - r_, int(y) - r_
    l, t = max(0, -ox), max(0, -oy); R, B = min(r.width, c.width - ox), min(r.height, c.height - oy)
    if R > l and B > t: c.alpha_composite(r.crop((l, t, R, B)), (ox + l, oy + t))
WOOD = (74, 60, 46, 255)
def leaves_on(c, items, sprites, size):  # far leaves first and darker, so a flat picture reads as a deep spray
    items.sort(key=lambda q: q[3])
    for x, y, a, z in items: stamp(c, sprites[rng.integers(len(sprites))], x, y, a + rng.normal(0, 20), size * rng.uniform(.72, 1.18), (.42 + .68 * z) * rng.uniform(.88, 1.12), rng.uniform(.5, 1.))
def spray(sprites, size, twigs, per, reach, hang=0., wide=1.):
    """A branch end seen from above: side twigs left and right, leaves alternating along them."""
    N = 1024; c = Image.new('RGBA', (N, N)); d = ImageDraw.Draw(c); bend = rng.uniform(-1, 1) * 90; at = lambda t: (N / 2 + math.sin(t * 2.4) * bend, N - 30 - t * 740)
    d.line([at(t) for t in np.linspace(0, 1, 40)], fill=WOOD, width=8, joint='curve'); items = []
    for i in range(twigs):
        t = .10 + .86 * (i + rng.uniform(-.3, .3)) / (twigs - 1); x, y = at(min(1, max(.05, t))); side = 1 if i % 2 else -1
        L = reach * wide * (.45 + 1.1 * math.sin(math.pi * min(1, t * .85 + .12))) * rng.uniform(.55, 1.2); a = side * rng.uniform(30, 82) * (1 - .35 * t) + rng.normal(0, 8); z0 = rng.random(); px, py = x, y; curl = rng.normal(0, 9)
        for j in range(per):
            q = (j + 1) / per; a2 = a + side * hang * q * 50 + curl * j; nx, ny = px + math.sin(math.radians(a2)) * L / per, py - math.cos(math.radians(a2)) * L / per
            if not (size < nx < N - size and size * .9 < ny < N): break
            d.line([(px, py), (nx, ny)], fill=WOOD, width=3); px, py = nx, ny
            for s in ((1, -1, rng.uniform(-1, 1)) if j < per - 1 else (1, -1, .4, -.4)): items.append((px, py, -(a2 + s * rng.uniform(38, 80)), min(1, max(0, z0 * .6 + .4 * rng.random()))))
    x, y = at(1); items += [(x, y, rng.uniform(-60, 60), rng.random()) for _ in range(5)]
    leaves_on(c, items, sprites, size); return c
def cluster(sprites, size, n, squash=.86):
    """Branch ends pointing at you: leaves fanning out round several centres, with gaps and a ragged edge."""
    N = 1024; c = Image.new('RGBA', (N, N)); hubs = [(N / 2, N / 2, 1.)] + [(N / 2 + math.cos(k * 1.05 + rng.uniform(-.3, .3)) * rng.uniform(190, 320), N / 2 + math.sin(k * 1.05 + rng.uniform(-.3, .3)) * rng.uniform(190, 320) * squash, rng.uniform(.1, .9)) for k in range(6)]
    d = ImageDraw.Draw(c); [d.line([(N / 2, N / 2), h[:2]], fill=WOOD, width=5) for h in hubs[1:]]; items = []
    for x, y, z in hubs:
        for k in range(n // len(hubs)):
            a = rng.uniform(0, 360); r_ = 150 * math.sqrt(rng.random()); items.append((x + math.sin(math.radians(a)) * r_, y - math.cos(math.radians(a)) * r_, -a, min(1, max(0, .7 * z + .4 * rng.random() - r_ / 900))))
    leaves_on(c, items, sprites, size); return c
twig = [biggest(sprite('pine_tree_01', 'pine_tree_01_twig_diff_1k.jpg', b)) for b in ((.025, .03, .225, .445),)]
_t = np.asarray(sprite('pine_tree_01', 'pine_tree_01_twig_diff_1k.jpg', (.64, .33, .945, .525)).rotate(76, expand=True, resample=Image.BICUBIC)); twig.append(biggest(Image.fromarray(_t)))
twig = [recolour(t, rgb, .4, 1.25) for t in twig for rgb in ((66, 82, 44), (56, 74, 42), (78, 90, 46))]
BARK = (92, 66, 48, 255)
def step(x, y, a, d): return x + math.sin(math.radians(a)) * d, y - math.cos(math.radians(a)) * d
def pine_bough(n=9, reach=330, lean=0.):
    """A bough: bare for its first third, then side twigs that carry their needles at the ends, with air between them."""
    N = 1024; c = Image.new('RGBA', (N, N)); d = ImageDraw.Draw(c); bend = rng.uniform(-1, 1) * 90; at = lambda t: (N / 2 + math.sin(t * 2.2) * bend, N - 34 - t * 690); d.line([at(t) for t in np.linspace(0, 1, 40)], fill=BARK, width=9, joint='curve'); items = []
    for i in range(n):
        t = .30 + .68 * (i + rng.uniform(-.25, .25)) / (n - 1); x, y = at(t); side = 1 if i % 2 else -1; L = reach * (1.30 - .85 * t) * rng.uniform(.75, 1.10); a = side * rng.uniform(46, 74) * (1.1 - .4 * t) + lean; z = rng.random(); w = 5
        for k in range(4):  # the twig bends towards the light and forks
            nx, ny = step(x, y, a, L / 4); d.line([(x, y), (nx, ny)], fill=BARK, width=max(2, w)); x, y = nx, ny; a -= side * rng.uniform(0, 11); w -= 1
            if k == 0: continue
            for s_ in (1, -1):
                f = a + s_ * rng.uniform(36, 68); q = L * rng.uniform(.10, .27); fx, fy = step(x, y, f, q); fy = max(fy, 150); d.line([(x, y), (fx, fy)], fill=BARK, width=3); items += [(fx, fy, -(f + g + rng.uniform(-9, 9)), z * .65 + .35 * rng.random()) for g in (-30, 4, 38)]
        items += [(x, y, -(a + g), z * .65 + .35 * rng.random()) for g in (-40, -4, 34)]
    x, y = at(1); items += [(x, y, g + rng.uniform(-12, 12), .5 + .5 * rng.random()) for g in (-62, -30, 0, 32, 60)]; needles(c, items, 84, 124); return c
def pine_puff():
    """The end of a bough pointing at you: a few rosettes of needles, some near, some deep in the shade."""
    N = 1024; c = Image.new('RGBA', (N, N)); d = ImageDraw.Draw(c); items = []
    for k in range(15):
        a0 = k * 137.5 + rng.uniform(-16, 16); L = 400 * math.sqrt(k / 14) * rng.uniform(.8, 1.05); x, y = N / 2 + math.sin(math.radians(a0)) * L, N / 2 - math.cos(math.radians(a0)) * L * .74; d.line([(N / 2, N / 2 + 60), (x, y)], fill=BARK, width=4); z = rng.random()
        items += [(x, y, j * 60 + rng.uniform(-20, 20), z * .7 + .3 * rng.random()) for j in range(6)]
    needles(c, items, 82, 120); return c
def needles(c, items, lo, hi):
    items.sort(key=lambda q: q[3])
    for x, y, a, z in items: stamp(c, twig[rng.integers(len(twig))], x, y, a, rng.uniform(lo, hi), (.34 + .86 * z) * rng.uniform(.9, 1.1), rng.uniform(.75, 1.))
def bristle(rgb, tip):  # spruce: a shoot set all round with short stiff needles
    w, h = 176, 560; k = 2; im = Image.new('RGBA', (w * k, h * k)); d = ImageDraw.Draw(im)
    for i in range(640):
        t = rng.random(); y = h - 6 - t * (h - 40); s_ = rng.choice((-1, 1)); L = 66 * (1 - .45 * t ** 3) * rng.uniform(.6, 1.1); a = s_ * rng.uniform(14, 66); m = rng.uniform(.55, 1.25); f = t ** 2.2; col = tuple(int(min(255, (p_ * (1 - f) + q_ * f) * m)) for p_, q_ in zip(rgb, tip)); ex, ey = step(w / 2, y, a, L)
        d.line([(w / 2 * k, y * k), (ex * k, ey * k)], fill=col + (255,), width=5)
    return im.resize((w, h), Image.LANCZOS)
sprig = [bristle(c_, t_) for c_, t_ in (((54, 76, 50), (76, 102, 58)), ((46, 70, 50), (66, 94, 56)), ((60, 80, 48), (84, 108, 60)))]
def spruce_frond(n=21, reach=390):
    """A spruce branch from above: flat and pointed, side shoots swept forward like the teeth of a comb."""
    N = 1024; c = Image.new('RGBA', (N, N)); d = ImageDraw.Draw(c); bend = rng.uniform(-1, 1) * 40; at = lambda t: (N / 2 + math.sin(t * 2.4) * bend, N - 34 - t * 850); d.line([at(t) for t in np.linspace(0, 1, 30)], fill=(74, 56, 42, 255), width=9); items = []
    for i in range(n):
        t = .08 + .86 * i / (n - 1); x, y = at(t); side = 1 if i % 2 else -1; L = reach * min(1, .55 + t * 2.2) * (1.12 - .98 * t) * rng.uniform(.72, 1.12); a = side * rng.uniform(44, 60) * (1 - .25 * t); z = rng.random()
        items.append((x, y, -a, L * .8, z * .6 + .4)); ex, ey = step(x, y, a, L * .42); items += [(ex, ey, -(a + s_ * rng.uniform(24, 40)), L * rng.uniform(.38, .55), z * .6 + .3 * rng.random()) for s_ in (1, -1)]; ex, ey = step(x, y, a, L * .72); items.append((ex, ey, -a + rng.uniform(-14, 14), L * .42, z * .6 + .4))
    x, y = at(.86); items.append((x, y, 0, 190, 1)); fronds(c, items); return c
def spruce_curtain(n=20):
    """The same branch from the side: shoots hang from it. Its foot is at the bottom, a third in from the left; down is to the right."""
    N = 1024; c = Image.new('RGBA', (N, N)); d = ImageDraw.Draw(c); at = lambda t: (N * .30 + math.sin(t * 3.1) * 50, N - 34 - t * 860); d.line([at(t) for t in np.linspace(0, 1, 30)], fill=(74, 56, 42, 255), width=9); items = []
    for i in range(n):
        t = .08 + .88 * i / (n - 1); x, y = at(t); L = 480 * math.sin(math.pi * min(1, .20 + .74 * t)) ** .8 * rng.uniform(.6, 1.1); a = rng.uniform(50, 96) * (1 - .30 * t); z = rng.random(); items.append((x, y, -a, L * .62, z * .7 + .3))
        for f_, g in ((.3, 24), (.5, rng.uniform(-6, 16)), (.55, -26)): ex, ey = step(x, y, a, L * f_); items.append((ex, ey, -(a + g), L * .52, z * .6 + .4 * rng.random()))
        if i % 2: items.append((x, y, rng.uniform(24, 46), 200 * (1.1 - .7 * t), .6 + .4 * rng.random()))
    x, y = at(.86); items.append((x, y, -8, 180, 1)); fronds(c, items); return c
def fronds(c, items):
    items.sort(key=lambda q: q[4])
    for x, y, a, L, z in items: s_ = sprig[rng.integers(3)]; stamp(c, s_, x, y, a, max(60, L), (.42 + .80 * z) * rng.uniform(.9, 1.1), min(1.9, 260 / max(60, L)))
def shades(sprites, rgb, k=4, spread=.10):  # no two leaves on a tree have quite the same green
    out = []
    for s in sprites:
        for _ in range(k): v = rng.normal(0, spread, 2); out.append(recolour(s, (rgb[0] * (1 + v[0] + v[1] * .6), rgb[1] * (1 + v[0]), rgb[2] * (1 + v[0] - v[1] * .5))))
    return out
def rounder(im, k): return im.resize((int(im.width * k), im.height), Image.LANCZOS)
mp, ok_, hz = shades([maple], (72, 100, 40), 8), shades([oak], (62, 90, 38), 8), shades(round_, (70, 98, 44)); rw = [pinnate(l) for l in shades(slim[:2], (64, 94, 46), 2, .07)]
br, al, ch = shades(round_[1:], (82, 110, 46)), shades([rounder(l, 1.12) for l in round_], (50, 80, 38)), shades([rounder(l, 1.7) for l in slim], (62, 90, 42))
cells = [pine_bough(7, 400), pine_bough(8, 390, 5), pine_puff(), spruce_frond(),
         spray(mp, 74, 15, 5, 350, .3), spruce_curtain(), cluster(mp, 76, 190), cluster(ok_, 78, 215),
         spray(hz, 58, 17, 6, 350, .2), spray(hz, 54, 18, 6, 360, .4), cluster(hz, 60, 260), spray(rw, 150, 15, 2, 270, .3),
         spray(br, 40, 20, 8, 350, .9), spray(br, 38, 21, 8, 340, 1.1, .9), cluster(al, 58, 270), spray(ch, 70, 18, 6, 340, .5)]
def cover(im, share):  # same share of solid pixels at every size
    a = np.asarray(im)[..., 3]; return (a > 107).mean()
atlas = Image.new('RGBA', (2048, 2048))
for i, c in enumerate(cells): atlas.paste(c.resize((512, 512), Image.LANCZOS), ((i % 4) * 512, (i // 4) * 512)); print('cell', i, 'solid', round(cover(c, 0), 2))
bark = Image.open(A + 'tex/pine_bark_diffuse.jpg').resize((160, 160)).crop((0, 0, 44, 44)); atlas.paste(recolour(bark.convert('RGBA'), (92, 80, 66)), (2004, 0))  # stems of bushes, top right corner
def hull(a, n):  # fewest corners that still hold every visible pixel, in cell units with the root at the bottom
    ys, xs = np.nonzero(a > 70); p = np.c_[xs, ys].astype('f8'); p = p[ConvexHull(p).vertices]
    while len(p) > n:  # drop the edge whose removal adds least area: extend its neighbours until they meet
        best = None
        for i in range(len(p)):
            a_, b, c_, d = p[i - 1], p[i], p[(i + 1) % len(p)], p[(i + 2) % len(p)]; u, v = b - a_, d - c_; den = u[0] * -v[1] + u[1] * v[0]
            if abs(den) < 1e-6: continue
            w = c_ - b; t = (w[0] * -v[1] + w[1] * v[0]) / den; s = (u[0] * w[1] - u[1] * w[0]) / den  # b + t u meets c + s v
            q = b + t * u
            if t <= 0 or s >= 0: continue
            area = abs(np.cross(c_ - b, q - b)) / 2
            if q.min() > -40 and q.max() < 552 and (best is None or area < best[0]): best = (area, i, q)
        if best is None: break
        i = best[1]; j = (i + 1) % len(p); p[i] = best[2]; p = np.delete(p, j, 0)
    return p.clip(1, 511) / 512
at = bleed(atlas); at.save(A + 'tex/branches.png', optimize=True); al_ = np.asarray(atlas)[..., 3].copy(); al_[:48, 2000:] = 0
print('paste into src/world/treegen.ts, HULLS:')
for i in range(16):
    y, x = (i // 4) * 512, (i % 4) * 512; print('  [' + ', '.join('[' + ', '.join(f'[{u:.2f}, {v:.2f}]' for u, v in hull(al_[y:y + 512, x:x + 512], n)) + ']' for n in (6, 4)) + '],')

# ---- grass: 4 rows of 2 loose clumps, 512 x 256 each: lawn, seed heads, flowers and broad leaves, forest floor
# Fixed dice, so changing the branches above never changes the meadow.
rng.bit_generator.state = {'bit_generator': 'PCG64', 'state': {'state': 256703687198892616468116714366279381008, 'inc': 7937318808080196428804369945471644491}, 'has_uint32': 0, 'uinteger': 1902167250}
g = sprite('grass_medium_01', 'grass_medium_01_diff_1k.jpg', (0, .74, .80, 1)); g_ = np.asarray(g).copy(); g_[..., 3][g_[..., :3].max(2) < 34] = 0  # black beads along the photo's thin blades
def upright(im):  # tufts are dark at the foot, light at the tips
    a = np.asarray(im).astype('f4'); a[..., :3] *= (1.10 - .38 * np.linspace(0, 1, a.shape[0]) ** 2.2)[:, None, None]; return Image.fromarray(a.clip(0, 255).astype('u1'))
clumps = []
for x0, y0, x1, y1 in ((.24, .01, .59, .525), (.727, .05, .93, .435), (.03, .5, .235, .915), (.293, .545, .62, .935), (.72, .48, .985, .965)):
    h, w = g_.shape[:2]; clumps.append(upright(recolour(bleed(biggest(Image.fromarray(g_[int(y0 * h):int(y1 * h), int(x0 * w):int(x1 * w)])), 200), (104, 130, 58), .35, .5, .6)))
blade = [upright(recolour(bleed(biggest(sprite('grass_medium_02', 'grass_medium_02_diff_1k.jpg', b)), 250), (108, 134, 62), .3, .5, .6)) for b in ((.0, .0, .16, .97), (.12, .15, .27, .83), (.62, .17, .83, .90), (.33, .22, .41, .73))]
W, H = 1024, 512  # drawn at twice the size
def spot():  # places crowd to the middle and lean outward at the rim, so a clump has no straight side
    q = float(np.clip(rng.normal(0, .42), -.95, .95)); return W / 2 + q * W * .40, q, (1 - abs(q) ** 2.2 * .62)
def tufts(c, height, n):
    for row, tone in enumerate((.70, .86, 1.0)):
        for _ in range(n): x, q, k = spot(); s = clumps[rng.integers(5)]; stamp(c, s if rng.random() < .5 else s.transpose(Image.FLIP_LEFT_RIGHT), x, H + 8, -q * 34 + rng.normal(0, 7), height * k * rng.uniform(.75, 1.15) * (1 - row * .1), tone * rng.uniform(.9, 1.1), 1.1)
def blades(c, n, lo, hi):
    for _ in range(n): z = rng.random(); x, q, k = spot(); stamp(c, blade[rng.integers(4)], x, H + 6, -q * 40 + rng.normal(0, 13), rng.uniform(lo, hi) * k, .72 + .36 * z, rng.uniform(.7, 1.15))
def new(): return Image.new('RGBA', (W, H))
def lawn(): c = new(); blades(c, 34, 210, 420); tufts(c, 330, 5); blades(c, 26, 170, 370); return c
def seeds():
    c = new(); d = ImageDraw.Draw(c)
    for _ in range(11):  # stalks with a loose tuft of seeds
        x, q, k = spot(); h = rng.uniform(340, 490) * (.6 + .4 * k); lean = q * 90 + rng.normal(0, 30); tone = rng.uniform(.8, 1.1); d.line([(x, H), (x + lean * .4, H - h * .55), (x + lean, H - h)], fill=tuple(int(v * tone) for v in (150, 146, 90)) + (255,), width=4)
        for _ in range(24): t = rng.random(); a = rng.uniform(-1, 1); ex = x + lean * (1 - t * .12) + a * 20 * (t + .2); ey = H - h + t * 95 - 8; d.ellipse([ex - 3, ey - 6, ex + 3, ey + 6], fill=tuple(int(v * m) for v, m in zip((166, 154, 108), [rng.uniform(.8, 1.12)] * 3)) + (255,))
    e = new(); blades(e, 34, 220, 430); tufts(e, 320, 5); c.alpha_composite(e); return c
def herbs():
    c = new(); blades(c, 26, 200, 380); tufts(c, 290, 4); broad = shades(round_, (92, 126, 54), 3); items = [(*spot(), rng.random()) for _ in range(75)]; items.sort(key=lambda q: q[3]); d = ImageDraw.Draw(c)
    for x, q, k, z in items: stamp(c, broad[rng.integers(len(broad))], x, H - rng.uniform(0, 220) * k * rng.random(), rng.normal(0, 55), rng.uniform(44, 84), .55 + .5 * z, rng.uniform(.6, 1.))
    for i in range(8):  # clover heads and a dandelion or two
        x, q, k = spot(); y = H - rng.uniform(170, 330) * (.5 + .5 * k); col, r_ = ((222, 216, 206), 10) if i % 4 else ((236, 190, 28), 13); d.line([(x, y), (x + rng.normal(0, 14), H)], fill=(96, 112, 52, 255), width=4)
        for _ in range(16): u, v = rng.normal(0, r_ * .5, 2); t = rng.uniform(.78, 1.05); d.ellipse([x + u - 5, y + v * .8 - 5, x + u + 5, y + v * .8 + 5], fill=tuple(min(255, int(j * t)) for j in col) + (255,))
    return c
def floor_():
    c = new(); d = ImageDraw.Draw(c); tiny = shades(round_, (84, 114, 50), 3); items = []
    for _ in range(46):  # bilberry: thin green stems with small leaves
        x, q, k = spot(); y = H; a = q * 34 + rng.normal(0, 18); z = rng.random()
        for _ in range(max(2, int(rng.integers(5, 10) * k))): nx, ny = x + math.sin(math.radians(a)) * 38, y - math.cos(math.radians(a)) * 38; d.line([(x, y), (nx, ny)], fill=(78, 84, 42, 255), width=4); x, y = nx, ny; a += rng.normal(0, 20); items += [(x, y, a + s * rng.uniform(30, 90), z * .7 + .3 * rng.random()) for s in (1, -1, 1)]
    items.sort(key=lambda q: q[3])
    for x, y, a, z in items: stamp(c, tiny[rng.integers(len(tiny))], x, y, -a, rng.uniform(28, 46), .5 + .55 * z, rng.uniform(.55, 1.))
    return c
gr = Image.new('RGBA', (1024, 1024))
for i, f in enumerate((lawn, seeds, herbs, floor_)):
    for k in range(2): gr.paste(f().resize((512, 256), Image.LANCZOS), (k * 512, i * 256))
bleed(gr).save(A + 'tex/grass_tufts.png', optimize=True)
sheet = Image.new('RGB', (2048, 3072), (120, 150, 190)); sheet.paste(at, (0, 0), at); sheet.paste(bleed(gr), (0, 2048), gr); sheet.save(sys.argv[2] if len(sys.argv) > 2 else 'data/raw/_sheet3.jpg', quality=85)
