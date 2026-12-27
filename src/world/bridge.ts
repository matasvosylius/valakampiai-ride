/** The road bridge at 2.67 km, Antakalnio g. over O. Milašiaus g.: tools/bridge.py digs the cutting, this puts the deck over it. */
import { Buf, Frame, box, hex, tube, type RGB } from './buildings';
import type { StreetData } from './paving';

type P2 = [number, number];
type V3 = [number, number, number];

const ROAD = 6.9, EDGE = 10.3, WALK_H = 0.16, END = 4; // half road, half deck, pavement height, how far the deck runs on over solid ground

interface Into {
  walk: Buf;
  posts: Buf;
  strip(a: P2, b: P2, w: number, height: (e: number, n: number) => number): void;
}

/** Adds pavements, railings, barriers, lamps and paint to the given meshes and returns the asphalt. */
export function raiseBridge(b: NonNullable<StreetData['bridge']>, { walk, posts, strip }: Into, ground: (e: number, n: number) => number): Buf {
  const [de, dn] = b.dir, L = b.len, deck = new Buf();
  const a: P2 = [b.a[0] + dn * b.shift, b.a[1] - de * b.shift];
  // u runs along the bridge, v up, w to the right.
  const f = new Frame([a[0], b.top, -a[1]], [de, 0, -dn], [0, 1, 0]);
  const at = (u: number, w: number): P2 => [a[0] + de * u + dn * w, a[1] + dn * u - de * w];
  const concrete = hex('#97938a'), dark = hex('#77746c'), rail = hex('#74807b'), zinc = hex('#9a9f9f'), white: RGB = [1, 1, 1];
  const top = (into: Buf, u0: number, u1: number, w0: number, w1: number, y: number) =>
    into.poly([f.p(u0, y, w1), f.p(u1, y, w1), f.p(u1, y, w0), f.p(u0, y, w0)], [0, 1, 0], [[u0 / 3, w1 / 3], [u1 / 3, w1 / 3], [u1 / 3, w0 / 3], [u0 / 3, w0 / 3]], white);

  for (let u = -END; u < L + END; u += 6) top(deck, u, Math.min(u + 6, L + END), -ROAD, ROAD, 0);
  box(posts, f, 0, L, -0.75, -0.02, -EDGE, EDGE, concrete, 't');
  for (const w of [-8, -4, 0, 4, 8]) box(posts, f, 0.5, L - 0.5, -1.45, -0.75, w - 0.35, w + 0.35, dark, 't');
  // Piers in the middle and beside each carriageway below, then the end walls.
  for (const u of [L / 2 - 17.2, L / 2, L / 2 + 17.2]) {
    box(posts, f, u - 0.5, u + 0.5, -1.95, -1.45, -9, 9, concrete);
    for (const w of [-7.5, -2.5, 2.5, 7.5]) { const [e, n] = at(u, w); tube(posts, [f.p(u, ground(e, n) - b.top - 0.4, w), f.p(u, -1.95, w)], 0.42, 14, concrete); }
  }
  for (const u of [0, L]) box(posts, f, u - 0.4, u + 0.4, -3.4, -0.02, -EDGE, EDGE, concrete, 't');

  const from = -7, to = L + 9;
  for (const side of [-1, 1]) {
    const w = (d: number): [number, number] => (side > 0 ? [d, d] : [-d, -d]);
    const across = (d0: number, d1: number): [number, number] => (side > 0 ? [d0, d1] : [-d1, -d0]);
    // Pavement and its kerb.
    const [p0, p1] = across(ROAD, EDGE);
    for (let u = -END; u < L + END; u += 6) {
      const u1 = Math.min(u + 6, L + END);
      walk.poly([f.p(u, WALK_H, p1), f.p(u1, WALK_H, p1), f.p(u1, WALK_H, p0), f.p(u, WALK_H, p0)], [0, 1, 0], [[p1, u], [p1, u1], [p0, u1], [p0, u]], white);
    }
    box(posts, f, -END, L + END, -0.05, WALK_H + 0.004, ...across(ROAD - 0.02, ROAD + 0.16), concrete, 'd');
    box(posts, f, -0.4, L + 0.4, -0.75, WALK_H + 0.03, ...across(EDGE - 0.05, EDGE + 0.2), concrete);

    // Outer railing: panels of upright bars.
    const base = (u: number) => (u > -END && u < L + END ? WALK_H : ground(...at(u, side * (EDGE - 0.1))) - b.top);
    const [r] = w(EDGE - 0.1);
    for (let u = from; u < to - 0.1; u += 2.4) {
      const u1 = Math.min(u + 2.4, to), y = Math.max(base(u), base(u1));
      box(posts, f, u - 0.035, u + 0.035, base(u) - 0.3, y + 1.12, r - 0.035, r + 0.035, rail);
      box(posts, f, u, u1, y + 1.06, y + 1.12, r - 0.03, r + 0.03, rail);
      box(posts, f, u, u1, y + 0.1, y + 0.14, r - 0.018, r + 0.018, rail);
      for (let k = u + 0.16; k < u1 - 0.1; k += 0.16) box(posts, f, k - 0.009, k + 0.009, y + 0.14, y + 1.06, r - 0.009, r + 0.009, rail, 'td');
    }

    // Steel crash barrier between road and pavement: a folded strip on short posts.
    const g = ROAD + 0.42, fold: P2[] = [[0.0, 0.46], [-0.07, 0.52], [-0.07, 0.58], [0.0, 0.62], [-0.07, 0.66], [-0.07, 0.72], [0.0, 0.78]];
    const lift = (u: number) => (u > -END && u < L + END ? WALK_H : ground(...at(u, side * g)) - b.top);
    for (let u = from; u < to - 0.1; u += 2) {
      const u1 = Math.min(u + 2, to), y0 = lift(u), y1 = lift(u1);
      for (let k = 0; k + 1 < fold.length; k++) {
        const [o0, h0] = fold[k]!, [o1, h1] = fold[k + 1]!, l = Math.hypot(o1 - o0, h1 - h0);
        const q: V3[] = [f.p(u, y0 + h0, side * (g + o0)), f.p(u1, y1 + h0, side * (g + o0)), f.p(u1, y1 + h1, side * (g + o1)), f.p(u, y0 + h1, side * (g + o1))];
        const out = -side * (h1 - h0) / l, up = (o1 - o0) / l, face: V3 = [f.w[0] * out, up, f.w[2] * out], back: V3 = [-face[0], -face[1], -face[2]];
        const flat: P2[] = [[0, 0], [1, 0], [1, 1], [0, 1]];
        posts.poly(side < 0 ? q : [...q].reverse(), face, flat, zinc);
        posts.poly(side < 0 ? [...q].reverse() : q, back, flat, zinc);
      }
      box(posts, f, u - 0.04, u + 0.04, y0 - 0.3, y0 + 0.72, ...across(g + 0.01, g + 0.1), zinc);
    }

    // Grey steel lamp posts behind the barrier.
    for (const u of side < 0 ? [-3, 30] : [13, 47]) {
      const p = side * (ROAD + 0.95), y = WALK_H;
      tube(posts, [f.p(u, y - 0.2, p), f.p(u, y + 1.4, p), f.p(u, y + 8.8, p)], [0.13, 0.12, 0.07], 10, zinc, true);
      tube(posts, [f.p(u, y + 8.7, p), f.p(u, y + 9.05, p - side * 0.4), f.p(u, y + 9.15, p - side * 1.7)], 0.035, 7, zinc);
      box(posts, f, u - 0.13, u + 0.13, y + 9.08, y + 9.18, ...across(ROAD + 0.95 - 2.4, ROAD + 0.95 - 1.7), dark);
    }
  }

  // Paint: two solid lines in the middle, dashes between the lanes, solid edges.
  const h = () => b.top + 0.012, line = (u0: number, u1: number, w: number, wide: number) => strip(at(u0, w), at(u1, w), wide, h);
  for (const w of [-0.16, 0.16]) line(-END, L + END, w, 0.12);
  for (const w of [-6.55, 6.55]) line(-END, L + END, w, 0.12);
  for (const w of [-3.4, 3.4]) for (let u = -3; u < L + 3; u += 4) line(u, u + 1, w, 0.12);
  return deck;
}
