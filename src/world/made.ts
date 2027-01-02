/**
 * One-off things beside the road, put together from simple parts as they are noted: a canopy over petrol pumps, a village stage, a caravan, a gate between brick
 * pillars. In every part x goes to the right, y up and z towards whoever stands in front, in metres from the middle of the thing on the ground.
 */
import { Frame, box, hex, mul, tube, type Buf, type P2, type RGB } from './buildings';
import { FIELD, priceRow } from './prices';

type V3 = [number, number, number];
export type Skin = 'paint' | 'metal' | 'wood' | 'plain' | 'brick' | 'glass' | 'mesh';
export type Part =
  /** Middle of its foot, then width, height and depth, turned by degrees seen from above. */
  | ['box', Skin, string, number, number, number, number, number, number, number?]
  /** Foot, radius, height, radius at the top, and how far its top stands off to the right and to the front. */
  | ['post', Skin, string, number, number, number, number, number, number?, number?, number?]
  /** Radius, then from one point to another. */
  | ['bar', Skin, string, number, number, number, number, number, number, number]
  /** Two slopes: middle of the ridge line's foot, length along x, rise, depth. */
  | ['roof', Skin, string, number, number, number, number, number, number]
  /** Four slopes that meet in a short ridge, or in a point where it is square: as the roof. */
  | ['hip', Skin, string, number, number, number, number, number, number]
  /** One slope, highest at the back: middle at the height of its front edge, width, rise, depth, thickness. */
  | ['slope', Skin, string, number, number, number, number, number, number, number?]
  /** A field of boards from one foot to another: x, z, x, z, lower edge, height, width of a board, gap, upright (0) or level (1). */
  | ['boards', Skin, string, number, number, number, number, number, number, number, number, (0 | 1)?]
  /** An egg-shaped thing: middle, half its width, height and depth. */
  | ['ball', Skin, string, number, number, number, number, number, number]
  /** A ring that stands upright, as of a concrete well: its foot, radius outside, thickness of its wall, depth, turned by degrees seen from above. */
  | ['ring', Skin, string, number, number, number, number, number, number, number?];
/** [east, north, compass heading its front looks to, parts] */
export type Made = [number, number, number, Part[]];

/** A frame at a place inside another one, turned by `turn` degrees seen from above. */
const at = (f: Frame, x: number, y: number, z: number, turn = 0): Frame => {
  const a = (turn * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), u: V3 = [f.u[0] * c + f.w[0] * s, f.u[1] * c + f.w[1] * s, f.u[2] * c + f.w[2] * s];
  return new Frame(f.p(x, y, z), u, f.v);
};

function ball(b: Buf, f: Frame, [rx, ry, rz]: V3, c: RGB, rough: number): void {
  const n = Math.max(6, Math.round(14 / rough)), m = Math.max(4, Math.round(8 / rough)), first: number[] = [];
  for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2, e = (j / m - 0.5) * Math.PI, d: V3 = [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)], q: V3 = [d[0] / rx, d[1] / ry, d[2] / rz], l = Math.hypot(...q);
    const nor = [0, 1, 2].map((k) => (f.u[k]! * q[0] + f.v[k]! * q[1] + f.w[k]! * q[2]) / l) as V3;
    first.push(b.vert(f.p(d[0] * rx, d[1] * ry, d[2] * rz), nor, (i / n) * rx * 6, (j / m) * ry * 3, mul(c, 0.8 + 0.2 * (j / m))));
  }
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const k = j * (n + 1) + i, [p, q, r, s] = [first[k]!, first[k + 1]!, first[k + n + 2]!, first[k + n + 1]!]; b.idx.push(p, r, q, p, s, r); }
}

function ring(b: Buf, f: Frame, r: number, wall: number, deep: number, c: RGB, rough: number): void {
  const n = Math.max(12, Math.round(32 / rough)), d = deep / 2, at_ = (a: number, q: number, z: number) => f.p(Math.cos(a) * q, r + Math.sin(a) * q, z), way = (a: number, k: number): V3 => [0, 1, 2].map((i) => (f.u[i]! * Math.cos(a) + f.v[i]! * Math.sin(a)) * k) as V3;
  const strip = (p: [number, number], q: [number, number], normal: (a: number) => V3, tone: RGB) => {
    for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2, k = a * r; b.vert(at_(a, ...p), normal(a), k, 0, tone); b.vert(at_(a, ...q), normal(a), k, Math.hypot(p[0] - q[0], p[1] - q[1]), tone); }
    const first = b.pos.length / 3 - 2 * (n + 1); for (let i = 0; i < n; i++) { const k = first + 2 * i; b.idx.push(k, k + 2, k + 3, k, k + 3, k + 1); }
  };
  const back: V3 = [-f.w[0], -f.w[1], -f.w[2]];
  strip([r, d], [r, -d], (a) => way(a, 1), c); strip([r - wall, -d], [r - wall, d], (a) => way(a, -1), mul(c, 0.72)); strip([r - wall, d], [r, d], () => f.w, c); strip([r, -d], [r - wall, -d], () => back, mul(c, 0.85));
}

export function build(bufs: Record<Skin, Buf>, f: Frame, parts: Part[], rough = 1): void {
  // Three or more dark fields one above the other are those of a price pylon: fuel and price light up in them.
  const fields = parts.filter((p) => p[0] === 'box' && p[2] === FIELD && p[6] > 0.7 && (p[8] ?? 1) <= 0.03), rows = [...new Set(fields.map((p) => p[4] as number))].sort((a, b) => b - a);
  if (rows.length > 2) for (const p of fields) { const [, , , x, y, z, w, h, d] = p as [string, string, string, number, number, number, number, number, number]; priceRow(bufs.paint, at(f, x, y, z, z < 0 ? 180 : 0), rows.indexOf(y), -w / 2, 0, w, h, d / 2 + 0.002); }
  for (const p of parts) {
    const b = bufs[p[1]], c = hex(p[2], p[1] === 'wood' ? 1.7 : p[1] === 'brick' ? 1.35 : 1);
    switch (p[0]) {
      case 'box': { const [, , , x, y, z, w, h, d, turn] = p; box(b, at(f, x, y, z, turn), -w / 2, w / 2, 0, h, -d / 2, d / 2, c); break; }
      case 'post': { const [, , , x, y, z, r, h, top = r, dx = 0, dz = 0] = p; tube(b, [f.p(x, y, z), f.p(x + dx, y + h, z + dz)], [r, top], Math.max(6, Math.round((r > 2 ? 32 : r > 0.3 ? 16 : 10) / rough)), c, true); break; }
      case 'bar': { const [, , , r, x0, y0, z0, x1, y1, z1] = p; tube(b, [f.p(x0, y0, z0), f.p(x1, y1, z1)], r, r > 0.05 ? 8 : 5, c, true); break; }
      case 'roof': {
        const [, , , x, y, z, w, rise, d] = p, g = at(f, x, y, z), long = Math.hypot(d / 2, rise), th = 0.06;
        for (const k of [-1, 1]) {
          const q = at(g, 0, 0, 0, k > 0 ? 0 : 180), up = new Frame(q.p(0, rise, 0), q.u, [(-q.w[0] * d) / 2 / long, rise / long, (-q.w[2] * d) / 2 / long]);
          box(b, up, -w / 2, w / 2, -long, 0, 0, th, c);
          const e = at(g, (k * w) / 2, 0, 0, -k * 90), side: P2[] = [[-d / 2, 0], [d / 2, 0], [0, rise]];
          b.poly(side.map(([u, v]) => e.p(u, v, -0.03)), e.w, side, mul(c, 0.85));
        }
        break;
      }
      case 'hip': {
        const [, , , x, y, z, w, rise, d] = p, g = at(f, x, y, z), W = w / 2, D = d / 2, r = Math.max(0, W - D), q = Math.max(0, D - W), top: V3[] = [[-r, rise, q], [r, rise, q], [r, rise, -q], [-r, rise, -q]], foot: V3[] = [[-W, 0, D], [W, 0, D], [W, 0, -D], [-W, 0, -D]];
        for (let k = 0; k < 4; k++) {
          const m = (k + 1) % 4, long = k % 2 ? d : w, run = k % 2 ? W - r : D - q, l = Math.hypot(rise, run), out: V3 = k === 0 ? g.w : k === 1 ? g.u : k === 2 ? [-g.w[0], -g.w[1], -g.w[2]] : [-g.u[0], -g.u[1], -g.u[2]];
          const pts = [foot[k]!, foot[m]!, top[m]!, top[k]!], flat = Math.hypot(top[m]![0] - top[k]![0], top[m]![2] - top[k]![2]);
          b.poly(pts.map((v) => g.p(...v)), [(out[0] * rise) / l, run / l, (out[2] * rise) / l], [[0, 0], [long, 0], [(long + flat) / 2, l], [(long - flat) / 2, l]], mul(c, k % 2 ? 0.94 : 1));
        }
        box(b, g, -W, W, -0.09, 0, -D, D, mul(c, 0.7), 't');
        break;
      }
      case 'slope': {
        const [, , , x, y, z, w, rise, d, th = 0.08] = p, g = at(f, x, y, z), long = Math.hypot(d, rise);
        box(b, new Frame(g.p(0, 0, d / 2), g.u, [(-g.w[0] * d) / long, rise / long, (-g.w[2] * d) / long]), -w / 2, w / 2, 0, long, 0, th, c);
        break;
      }
      case 'boards': {
        const [, , , x0, z0, x1, z1, y, h, wide, gap, level = 0] = p, L = Math.hypot(x1 - x0, z1 - z0), g = at(f, x0, y, z0, (Math.atan2(z1 - z0, x1 - x0) * 180) / Math.PI), n = Math.max(1, Math.round((level ? h : L) / (wide + gap))), step = (level ? h : L) / n;
        for (let k = 0; k < n; k++) {
          const tone = mul(c, 0.88 + 0.24 * ((k * 0.618) % 1)), a = k * step, e = a + step - gap;
          if (level) box(b, g, 0, L, a, e, -0.013, 0.013, tone); else box(b, g, a, e, 0, h * (0.985 + 0.015 * ((k * 0.382) % 1)), -0.013, 0.013, tone);
        }
        break;
      }
      case 'ball': { const [, , , x, y, z, rx, ry, rz] = p; ball(b, at(f, x, y, z), [rx, ry, rz], c, rough); break; }
      case 'ring': { const [, , , x, y, z, r, wall, deep, turn] = p; ring(b, at(f, x, y, z, turn), r, wall, deep, c, rough); break; }
    }
  }
}

/** Lowest and highest point, and how far it reaches sideways: for checking what was noted. */
export function size(parts: Part[], make: () => Buf): { low: number; high: number; wide: number } {
  const all = make(), bufs = { paint: all, metal: all, wood: all, plain: all, brick: all, glass: all, mesh: all };
  build(bufs, new Frame([0, 0, 0], [1, 0, 0], [0, 1, 0]), parts);
  const xyz = all.geometry().getAttribute('position'); let low = Infinity, high = -Infinity, wide = 0;
  for (let i = 0; i < xyz.count; i++) { low = Math.min(low, xyz.getY(i)); high = Math.max(high, xyz.getY(i)); wide = Math.max(wide, Math.abs(xyz.getX(i))); }
  return { low, high, wide };
}
