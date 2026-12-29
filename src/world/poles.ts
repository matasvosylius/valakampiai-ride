/** The wooden poles of the low lines beside the country loop: weathered trunks, some bolted to a foot of concrete, their insulators on hooks. */
import { Frame, box, hex, seeded, type Buf, type RGB, tube } from './buildings';
import { mul, type V3 } from './fences';
import { MAP } from '../maps';

const CONCRETE = hex('#a8a297'), IRON = hex('#54585a'), CHINA = hex('#e2e2dc'), HEAD = hex('#b9bdbd');
interface Pole { stub: boolean; high: number; count: number; seed: number; strut?: V3; legs?: 2; lamp?: number }

/** A trunk between two points: dark streaks run down its sides, no two of which are alike. */
export function trunk(b: Buf, from: V3, to: V3, r0: number, r1: number, c: RGB, rnd: () => number): void {
  const N = 9, M = 5, d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]], l = Math.hypot(d[0]!, d[1]!, d[2]!), lx = d[0]! / l, lz = d[2]! / l, side = Array.from({ length: N }, () => 0.74 + rnd() * 0.5), warm = 0.96 + rnd() * 0.1, first = b.pos.length / 3;
  for (let j = 0; j <= M; j++) for (let k = 0; k <= N; k++) {
    const t = j / M, a = (k / N) * 6.28318, r = r0 + (r1 - r0) * t, x = Math.cos(a), z = Math.sin(a), tone = side[k % N]! * (j === 0 ? 0.6 : 0.9 + 0.1 * Math.sin(j * 2.3 + k)) * (0.92 + t * 0.14);
    b.vert([from[0] + d[0]! * t + x * r, from[1] + d[1]! * t - (x * lx + z * lz) * r, from[2] + d[2]! * t + z * r], [x, -(x * lx + z * lz), z], (k / N) * 0.5, t * l, [c[0] * tone * warm, c[1] * tone, c[2] * tone * (2 - warm)]);
    if (j && k) { const o = first + j * (N + 1) + k; b.idx.push(o, o - 1, o - N - 2, o, o - N - 2, o - N - 1); }
  }
  const top: V3[] = Array.from({ length: N }, (_, k): V3 => [to[0] + Math.cos((-k / N) * 6.28318) * r1, to[1] + 0.02, to[2] + Math.sin((-k / N) * 6.28318) * r1]); b.poly(top, [0, 1, 0], top.map((): [number, number] => [0, 0]), mul(c, 0.8));
}

/** Draws one, looking along its line in `f`, and answers where its wires hang. */
export function woodenPole(b: Buf, f: Frame, { stub, high, count, seed, strut, legs, lamp }: Pole): V3[] {
  const r = seeded(seed), wood = mul(hex('#80715f'), (0.86 + r() * 0.3) * (MAP.wild ? 0.62 : 1)), foot = stub ? 0.55 : -0.4, lean = (r() - 0.5) * 0.02 * high, top = f.p(lean, high, 0);
  if (legs) { for (const s of [-1, 1]) { if (stub) pin(b, f.at(0, 0, s * 1.03)); trunk(b, f.p(0, foot, s * (1.15 - (stub ? 0.12 : 0))), f.p(lean, high, s * 0.11), 0.15, 0.105, wood, r); } tube(b, [f.p(0, high * 0.45, -0.72), f.p(0, high * 0.45, 0.72)], 0.055, 7, mul(wood, 0.85), true); box(b, f, lean - 0.13, lean + 0.13, high - 0.55, high - 0.47, -0.22, 0.22, IRON); }
  else { if (stub) pin(b, f); trunk(b, f.p(0, foot, 0), top, 0.155, 0.095, wood, r); if (strut) trunk(b, [strut[0], strut[1] - 0.3, strut[2]], f.p(lean * 0.8, high * 0.8, 0), 0.13, 0.095, mul(wood, 0.94), r); }
  if (lamp !== undefined) {
    // An arm that rises out of a clamp and bends over the road.
    const a = (lamp * Math.PI) / 180, g = new Frame(f.o, [-Math.cos(a), 0, -Math.sin(a)], [0, 1, 0]), v = high - 1.15; for (const y of [v, v + 0.55]) box(b, g, -0.12, 0.12, y, y + 0.05, -0.12, 0.14, IRON);
    tube(b, [[0, 0.12], [0.5, 0.16], [0.92, 0.34], [1.18, 0.72], [1.28, 1.2], [1.3, 1.6]].map(([y, w]) => g.p(0, v + y!, w!)), 0.024, 7, HEAD); tube(b, [g.p(0, v + 1.31, 1.5), g.p(0, v + 1.31, 1.62), g.p(0, v + 1.29, 1.95), g.p(0, v + 1.27, 2.16)], [0.05, 0.1, 0.12, 0.05], 8, HEAD, true); box(b, g, -0.085, 0.085, v + 1.17, v + 1.2, 1.64, 2.08, hex('#e6e2cf'));
  }
  if (count < 2) { box(b, f, lean - 0.03, lean + 0.03, high - 0.36, high - 0.3, -0.18, 0.1, IRON); return [f.p(lean, high - 0.34, -0.18)]; }
  const hung = (u: number, v: number): V3 => { tube(b, [f.p(u, v, 0), f.p(u, v + 0.05, 0), f.p(u, v + 0.09, 0), f.p(u, v + 0.15, 0)], [0.05, 0.06, 0.035, 0.045], 8, CHINA, true); return f.p(u, v + 0.1, 0.05); };
  if (count > 2 && seed % 3 === 0) { // on a short cross-arm, held by two braces
    const half = count === 3 ? 0.55 : 0.72; box(b, f, lean - half, lean + half, high - 0.42, high - 0.31, 0.08, 0.17, mul(wood, 0.85)); for (const s of [-1, 1]) tube(b, [f.p(lean + s * half * 0.62, high - 0.4, 0.12), f.p(lean, high - 0.95, 0.12)], 0.014, 4, IRON);
    return Array.from({ length: count }, (_, k) => { const u = lean - half + 0.07 + (k * (2 * half - 0.14)) / (count - 1); tube(b, [f.p(u, high - 0.31, 0.12), f.p(u, high - 0.2, 0.12)], 0.012, 4, IRON); return hung(u, high - 0.2); });
  }
  return Array.from({ length: count }, (_, k) => { // on hooks, by turns left and right
    const s = k % 2 ? 1 : -1, v = high - 0.28 - (k >> 1) * 0.42 - (k % 2) * 0.12, u = lean + s * 0.27; tube(b, [f.p(lean + s * 0.08, v - 0.1, 0), f.p(lean + s * 0.2, v - 0.13, 0), f.p(u, v - 0.09, 0), f.p(u, v, 0)], 0.013, 5, IRON); return hung(u, v);
  });
}
/** The short foot of concrete, square, two iron bands round it and the trunk that stands beside it. */
function pin(b: Buf, f: Frame): void {
  const w = -0.235; box(b, f, -0.1, 0.1, -0.5, 1.75, w - 0.095, w + 0.095, CONCRETE, 'd'); for (const v of [0.72, 1.42]) { box(b, f, -0.17, 0.17, v, v + 0.06, w - 0.12, w - 0.095, IRON); box(b, f, -0.17, 0.17, v, v + 0.06, 0.15, 0.175, IRON); for (const u of [-0.165, 0.165]) box(b, f, u - 0.012, u + 0.012, v, v + 0.06, w - 0.12, 0.175, IRON); }
}
