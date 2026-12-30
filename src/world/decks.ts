/** The long bridges of a large map: the one the ride goes over and those of other roads in sight of it. tools/loop/bridges.py says where they are, how wide and how high. */
import type { Route } from '../ride/route';
import { Buf, cross, hex, tube, type RGB } from './buildings';
import type { Deck } from './types';

type V3 = [number, number, number];
type P2 = [number, number];
/** A place along a bridge: its middle on the asphalt and the way to the right, east and south. */
interface Station { at: V3; right: P2; u: number }

/** Depth of the slab, height of a footway, of the beam along the edge and of the railing. */
const SLAB = 0.45, WALK = 0.16, RIM = 0.24, RAIL = 1.1, DEEP = 0.9;

export interface Into {
  deck: Buf;
  posts: Buf;
  strip(a: P2, b: P2, w: number, height: (e: number, n: number) => number): void;
}

/** The bridge the road of the ride runs over at `s`, if there is one. */
export const aloft = (decks: Deck[] | undefined, s: number): Deck | undefined => decks?.find((d) => d.own && s >= d.own[0] && s <= d.own[1]);

function stations(d: Deck, route: Route): Station[] {
  const line: V3[] = [];
  if (d.own) { const [a, b] = d.own, n = Math.ceil((b - a) / 6); for (let k = 0; k <= n; k++) { const p = route.at(a + ((b - a) * k) / n); line.push([p.x, p.z, -p.n]); } }
  else d.p.slice(1).forEach(([e, m, top], i) => {
    const [e0, m0, top0] = d.p[i]!, n = Math.ceil(Math.hypot(e - e0, m - m0) / 6);
    for (let k = i ? 1 : 0; k <= n; k++) line.push([e0 + ((e - e0) * k) / n, top0 + ((top - top0) * k) / n, -(m0 + ((m - m0) * k) / n)]);
  });
  let u = 0;
  return line.map((at, i) => {
    const a = line[Math.max(0, i - 1)]!, b = line[Math.min(line.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (i) u += Math.hypot(at[0] - a[0], at[2] - a[2]);
    const right = cross([(b[0] - a[0]) / l, 0, (b[2] - a[2]) / l], [0, 1, 0]);
    return { at, right: [right[0], right[2]], u };
  });
}

/** Adds the bridges to the given meshes. `half`: metres from the middle of the road to the edge of its asphalt. `ground`: height of the land below. */
export function raiseDecks(decks: Deck[], route: Route, { deck, posts, strip }: Into, half: (s: number, side: number) => number, ground: (e: number, n: number) => number): void {
  const concrete = hex('#9a958a'), dark = hex('#7d7a72'), white: RGB = [1, 1, 1];
  for (const d of decks) {
    const line = stations(d, route), long = line.at(-1)!.u, edge = d.wide / 2, rail = hex(d.rail ?? '#7f8584'), kerb = (st: Station, side: number) => (d.own ? half(d.own[0] + st.u, -side) : edge - 0.7);
    const p = (st: Station, w: number, v: number): V3 => [st.at[0] + st.right[0] * w, st.at[1] + v, st.at[2] + st.right[1] * w];
    /** Draws a line across the bridge along all of its length; seen from outside it goes counter-clockwise. */
    const sweep = (into: Buf, across: (st: Station) => P2[], c: RGB, from = line[0]!, to = line.at(-1)!) => {
      for (let i = line.indexOf(from); i < line.indexOf(to); i++) {
        const s0 = line[i]!, s1 = line[i + 1]!, a = across(s0), b = across(s1);
        for (let k = 0; k + 1 < a.length; k++) {
          const dw = a[k + 1]![0] - a[k]![0], dv = a[k + 1]![1] - a[k]![1], l = Math.hypot(dw, dv) || 1;
          into.poly([p(s0, ...a[k]!), p(s1, ...b[k]!), p(s1, ...b[k + 1]!), p(s0, ...a[k + 1]!)], [(s0.right[0] * dv) / l, -dw / l, (s0.right[1] * dv) / l], [[s0.u / 3, a[k]![0] / 3], [s1.u / 3, b[k]![0] / 3], [s1.u / 3, b[k + 1]![0] / 3], [s0.u / 3, a[k + 1]![0] / 3]], c);
        }
      }
    };
    // The slab with its edges and two beams under it.
    sweep(posts, () => [[-edge, RIM], [-edge, -SLAB], [edge, -SLAB], [edge, RIM]], concrete);
    for (const w of [-edge * 0.52, edge * 0.52]) sweep(posts, () => [[w - 0.45, -SLAB], [w - 0.45, -DEEP], [w + 0.45, -DEEP], [w + 0.45, -SLAB]], dark);
    for (const side of [1, -1]) {
      const across = (q: P2[]): P2[] => (side > 0 ? q : q.map(([w, v]): P2 => [-w, v]).reverse());
      sweep(posts, (st) => across([[edge, RIM], [edge - 0.25, RIM], [edge - 0.25, WALK], [kerb(st, side), WALK], [kerb(st, side), -0.04]]), concrete);
    }
    if (!d.own) {
      sweep(deck, () => [[edge - 0.7, 0], [-edge + 0.7, 0]], white);
      const lift = (e: number, n: number) => { const st = line.reduce((a, b) => (Math.hypot(a.at[0] - e, a.at[2] + n) < Math.hypot(b.at[0] - e, b.at[2] + n) ? a : b)); return st.at[1] + 0.012; };
      line.slice(1).forEach((b, i) => { const a = line[i]!; for (const w of [-edge + 1.1, edge - 1.1]) { const [q, r] = [p(a, w, 0), p(b, w, 0)]; strip([q[0], -q[2]], [r[0], -r[2]], 0.12, lift); } });
    }
    // Railings: posts every two metres and three bars.
    const at = (u: number, w: number, v: number): V3 => { let i = 1; while (i < line.length - 1 && line[i]!.u < u) i++; const a = line[i - 1]!, b = line[i]!, t = (u - a.u) / (b.u - a.u), q = p(a, w, v), r = p(b, w, v); return [q[0] + (r[0] - q[0]) * t, q[1] + (r[1] - q[1]) * t, q[2] + (r[2] - q[2]) * t]; };
    for (const w of [-edge + 0.12, edge - 0.12]) {
      for (const [v, r] of [[RIM + 0.35, 0.02], [RIM + 0.7, 0.02], [RIM + RAIL, 0.035]] as const) tube(posts, line.map((st) => p(st, w, v)), r, 5, rail);
      for (let u = 0.2, n = Math.round((long - 0.4) / 2), k = 0; k <= n; k++) { const v = u + ((long - 0.4) * k) / n; tube(posts, [at(v, w, RIM - 0.05), at(v, w, RIM + RAIL)], 0.035, 5, rail); }
    }
    // Piers in the water, and a wall under each end.
    const piers = d.piers ?? Array.from({ length: Math.max(0, Math.round(long / 32) - 1) }, (_, k, n = Math.round(long / 32)) => ((k + 1) * long) / n);
    const wall = (u: number, thick: number, wide: number) => {
      const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => at(Math.min(long, Math.max(0, u + (a! * thick) / 2)), (b! * wide) / 2, -SLAB)), low = Math.min(...c.map((q) => ground(q[0], -q[2]))) - 0.8;
      c.forEach((a, i) => {
        const b = c[(i + 1) % 4]!, l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, out: V3 = [-(b[2] - a[2]) / l, 0, (b[0] - a[0]) / l], mid = at(u, 0, 0), sign = (a[0] + b[0] - 2 * mid[0]) * out[0] + (a[2] + b[2] - 2 * mid[2]) * out[2] < 0 ? -1 : 1, q: V3[] = [[a[0], low, a[2]], [b[0], low, b[2]], b, a];
        const n: V3 = [out[0] * sign, 0, out[2] * sign], ccw = cross([b[0] - a[0], 0, b[2] - a[2]], [0, 1, 0]), right = ccw[0] * n[0] + ccw[2] * n[2] > 0;
        posts.poly(right ? q : [...q].reverse(), n, [[0, 0], [l, 0], [l, 1], [0, 1]], concrete);
      });
    };
    for (const u of piers) wall(u, 1.3, d.wide * 0.74);
    for (const u of [0.35, long - 0.35]) wall(u, 0.7, d.wide);
  }
}
