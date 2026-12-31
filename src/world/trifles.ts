/** Small things that hang on nearly every home in a small town and that nobody has noted house by house: which house has which is made up. */
import { box, hex, mul, rect, seeded, tube, type Buf, type Frame, type HousePlan, type P2, type RGB } from './buildings';

type V3 = [number, number, number];
type Draw = (m: 'plain' | 'plaster') => Buf;
interface Hole { u0: number; u1: number; y0: number; y1: number; kind: string }

const GREY = hex('#a4a7a8'), DARK = hex('#26282a'), RUST = hex('#5b3a2c'), PALE = hex('#d5d6d3');

/** Does this house have them at all: homes close enough to the road to see it. */
export const homely = (h: HousePlan) => h.d < 62 && h.look !== 'shed' && h.look !== 'institution' && h.look !== 'block' && h.area > 38 && !h.fact?.windows && h.roof !== 'arch';

/** On one wall: air holes in the foundation, beside the front door a lamp and the box with the meter, high up a dish that looks to the south. `free` tells whether anything stands before a place. */
export function wallThings(buf: Draw, f: Frame, L: number, h: HousePlan, edge: number, foot: number, open: readonly Hole[], ground: (u: number) => number, free: (u: number) => boolean): void {
  const r = seeded(h.index * 13 + edge + 4001), plain = buf('plain'), bare = (u: number, w: number, y0: number, y1: number) => u - w > 0.15 && u + w < L - 0.15 && free(u) && !open.some((o) => o.u0 < u + w && o.u1 > u - w && o.y0 < y1 && o.y1 > y0);
  if (L > 4) for (let u = 1.1 + r() * 0.8; u < L - 0.8; u += 2.9) if (foot - ground(u) > 0.34 && bare(u, 0.12, foot - 0.3, foot - 0.1)) {
    rect(plain, f, u - 0.1, u + 0.1, foot - 0.25, foot - 0.12, 0.054, DARK);
    for (let k = 0; k < 3; k++) rect(plain, f, u - 0.1, u + 0.1, foot - 0.235 + k * 0.042, foot - 0.22 + k * 0.042, 0.06, GREY);
  }
  const door = h.door?.edge === edge ? h.door : undefined, top = h.top;
  if (door) {
    const side = r() < 0.5 ? -1 : 1, u = door.u + side * (door.w / 2 + 0.3), y = h.floor + 1.95;
    if (bare(u, 0.1, y - 0.2, y + 0.2)) { box(plain, f, u - 0.05, u + 0.05, y - 0.06, y + 0.1, 0, 0.1, DARK, 'b'); box(plain, f, u - 0.06, u + 0.06, y - 0.2, y - 0.06, 0.02, 0.15, PALE); }
    const at = [door.u - side * (door.w / 2 + 0.75), door.u - side * (door.w / 2 + 1.3), door.u + side * (door.w / 2 + 0.95)].find((v) => bare(v, 0.18, h.floor + 0.9, h.floor + 1.5));
    if (at !== undefined) {
      const y0 = h.floor + 0.95; box(plain, f, at - 0.15, at + 0.15, y0, y0 + 0.42, 0, 0.13, GREY, 'b'); rect(plain, f, at - 0.07, at + 0.07, y0 + 0.24, y0 + 0.35, 0.134, DARK);
      if (bare(at, 0.05, y0 + 0.42, top - 0.1)) tube(plain, [f.p(at, y0 + 0.42, 0.03), f.p(at, top - 0.12, 0.03)], 0.016, 5, GREY);
    }
  }
  // Aerials for the satellites over the equator: a dish works only on a wall that sees the south.
  const south = f.w[2]; // the axis runs to the south
  if (south > 0.35 && r() < 0.24) {
    const u = r() < 0.5 ? 0.75 : L - 0.75, y = top - 0.75 - r() * 0.3;
    if (bare(u, 0.45, y - 0.45, y + 0.45)) dish(plain, f, u, y, 0.36 + r() * 0.08);
  }
}

function dish(b: Buf, f: Frame, u: number, y: number, R: number): void {
  // Tilted up by 25 degrees and turned to the south, which is +z here.
  const c = f.p(u, y, 0.42), d: V3 = [0, 0.38, 0.925], x: V3 = [1, 0, 0], v: V3 = [0, 0.925, -0.38], on = (a: number, r: number, k: number): V3 => [0, 1, 2].map((i) => c[i]! + (x[i]! * Math.cos(a) + v[i]! * Math.sin(a)) * r + d[i]! * k) as V3;
  tube(b, [f.p(u, y - 0.12, 0), f.p(u, y - 0.12, 0.3), on(0, 0, -0.03)], 0.02, 5, GREY);
  const n = 14;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * 6.28318, e = ((k + 1) / n) * 6.28318, uv: P2[] = [[0, 0], [1, 0], [0, 1]];
    b.poly([on(0, 0, -0.02), on(a, R, 0.05), on(e, R, 0.05)], d, uv, PALE); b.poly([on(0, 0, -0.03), on(e, R, 0.04), on(a, R, 0.04)], [-d[0], -d[1], -d[2]], uv, mul(GREY, 0.8));
  }
  tube(b, [on(-1.5708, R * 0.96, 0.03), on(-1.5708, R * 0.35, 0.34)], 0.012, 4, GREY);
  const l = on(-1.5708, R * 0.25, 0.37), m = on(-1.5708, R * 0.45, 0.31); tube(b, [m, l], 0.03, 6, PALE, true);
}

/** On one slope of a roof, `f` lying in it with its origin at the left end of the eave: a ladder up to the chimney, bars that hold back the snow. */
export function roofThings(b: Buf, f: Frame, wide: number, long: number, h: HousePlan, slope: number): void {
  const r = seeded(h.index * 17 + slope + 6007), lift = 0.09, roll = r(), at = wide * (0.32 + 0.36 * r());
  if (roll < 0.4 && long > 2.2) {
    const c: RGB = r() < 0.5 ? RUST : mul(h.roofCol, 0.45);
    for (const s of [-0.19, 0.19]) box(b, f, at + s - 0.018, at + s + 0.018, 0.12, long - 0.12, lift - 0.02, lift + 0.03, c, 'b');
    for (let v = 0.3; v < long - 0.15; v += 0.34) box(b, f, at - 0.19, at + 0.19, v - 0.014, v + 0.014, lift - 0.01, lift + 0.02, c, 'blr');
  }
  if (h.skin === 'tin' && roll > 0.62 && wide > 5) for (const v of [0.55, 0.67]) tube(b, [f.p(0.4, v, 0.1), f.p(wide - 0.4, v, 0.1)], 0.014, 4, mul(h.roofCol, 0.7));
}

/** An aerial for the television on a pole, fixed to the chimney or the ridge at `p`: it looks towards the mast far off, the same way on every house. */
export function aerial(b: Buf, f: Frame, y: number, seed: number): void {
  const r = seeded(seed + 8009), high = 1.5 + r() * 0.9, a = 0.4, x: V3 = [Math.cos(a), 0, Math.sin(a)], z: V3 = [-Math.sin(a), 0, Math.cos(a)], o = f.p(0, y, 0), on = (u: number, v: number, w: number): V3 => [o[0] + x[0] * u + z[0] * w, o[1] + v, o[2] + x[2] * u + z[2] * w];
  tube(b, [on(0, -0.5, 0), on(0, high, 0)], 0.018, 5, GREY); tube(b, [on(-0.45, high - 0.12, 0), on(0.75, high - 0.12, 0)], 0.011, 4, GREY);
  for (let k = 0; k < 7; k++) { const u = -0.4 + k * 0.18, l = 0.24 - k * 0.014; tube(b, [on(u, high - 0.12, -l), on(u, high - 0.12, l)], 0.0055, 3, GREY); }
}

/** The cable that brings the current from the nearest pole, sagging a little, to a bracket under the eave. */
export function service(b: Buf, from: V3, to: V3): void {
  const n = 7, l = Math.hypot(to[0] - from[0], to[2] - from[2]), sag = 0.12 + l * 0.022;
  tube(b, Array.from({ length: n + 1 }, (_, k): V3 => { const t = k / n; return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t - 4 * sag * t * (1 - t), from[2] + (to[2] - from[2]) * t]; }), 0.011, 4, DARK);
}
