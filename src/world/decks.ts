/** The long bridges of a large map: the one the ride goes over and those of other roads in sight of it. tools/loop/bridges.py says where they are, how wide and how high. */
import type { Route } from '../ride/route';
import { Buf, Frame, box, cross, hex, tube, type RGB } from './buildings';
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
    // Railings: posts every two metres and three bars, or upright bars under a level tube.
    const at = (u: number, w: number, v: number): V3 => { let i = 1; while (i < line.length - 1 && line[i]!.u < u) i++; const a = line[i - 1]!, b = line[i]!, t = (u - a.u) / (b.u - a.u), q = p(a, w, v), r = p(b, w, v); return [q[0] + (r[0] - q[0]) * t, q[1] + (r[1] - q[1]) * t, q[2] + (r[2] - q[2]) * t]; };
    const right: V3 = [line[0]!.right[0], 0, line[0]!.right[1]], ahead: V3 = [right[2], 0, -right[0]];
    /** A bar of steel or a beam from one point to another. */
    const member = (a: V3, b: V3, high: number, wide: number, c: RGB) => {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1, u: V3 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l], w = Math.abs(u[0] * right[0] + u[2] * right[2]) > 0.7 ? ahead : right;
      box(posts, new Frame(a, u, cross(w, u)), 0, l, -high / 2, high / 2, -wide / 2, wide / 2, c);
    };
    for (const w of [-edge + 0.12, edge - 0.12]) {
      for (const [v, r] of d.bars ? ([[RIM + 0.12, 0.018], [RIM + RAIL, 0.032]] as const) : ([[RIM + 0.35, 0.02], [RIM + 0.7, 0.02], [RIM + RAIL, 0.035]] as const)) tube(posts, line.map((st) => p(st, w, v)), r, 5, rail);
      for (let u = 0.2, n = Math.round((long - 0.4) / 2), k = 0; k <= n; k++) { const v = u + ((long - 0.4) * k) / n; tube(posts, [at(v, w, RIM - 0.05), at(v, w, RIM + RAIL)], 0.035, 5, rail); }
      if (d.bars) for (let k = 0, n = Math.round(long / 0.14); k < n; k++) box(posts, new Frame(at(((k + 0.5) / n) * long, w, 0), ahead, [0, 1, 0]), -0.009, 0.009, RIM + 0.12, RIM + RAIL, -0.009, 0.009, rail, 'td');
      if (d.guard) {
        const g = Math.sign(w) * (edge - 0.55), steel = hex('#a3a8a8');
        for (let k = 0, n = Math.round(long / 2); k <= n; k++) { const u = Math.min(long - 0.05, Math.max(0.05, (k * long) / n)); tube(posts, [at(u, g, 0), at(u, g, 0.74)], 0.05, 4, steel); }
        for (let i = 1; i < line.length; i++) member(p(line[i - 1]!, g - Math.sign(w) * 0.07, 0.6), p(line[i]!, g - Math.sign(w) * 0.07, 0.6), 0.3, 0.05, steel);
      }
    }
    // Trusses: chords, uprights and slanting bars that lean towards the middle of the span, with plates where they meet. The upper chord is highest in the middle.
    const flat = Array.isArray(d.truss?.spans), each: [number, number][] = !d.truss ? [] : Array.isArray(d.truss.spans) ? d.truss.spans : Array.from({ length: d.truss.spans }, (_, q, n = d.truss!.spans as number) => [(q * long) / n + 0.35, ((q + 1) * long) / n - 0.35]);
    if (d.truss) for (const [q, [from, to]] of each.entries()) {
      const { off, high, colour } = d.truss, n = flat ? 6 : 2 * Math.round((to - from) / 11), step = (to - from) / n, low = 0.42, steel = hex(colour);
      const tone = (c: number): RGB => [steel[0] * c, steel[1] * c, steel[2] * c];
      // Spans that were measured rise over the first third, run level and fall again; the others are a flat arch.
      const top = (k: number) => (k <= 0 || k >= n ? low : flat ? low + (high - low) * Math.min(1, (3 * k) / n, (3 * (n - k)) / n) : high * (0.6 + 0.4 * Math.sin((k / n) * Math.PI)));
      for (const w of [-off, off]) for (let k = 0; k <= n; k++) {
        const node = (j: number, v: number, more = 0) => at(from + step * j + more, w, v);
        if (k < n) { member(node(k, low), node(k + 1, low), 0.42, 0.34, steel); member(node(k, top(k)), node(k + 1, top(k + 1)), 0.36, 0.36, steel); }
        if (k && k < n) member(node(k, low), node(k, top(k)), 0.2, 0.24, tone(0.94));
        if (k && k < n - 1) { const [a, b] = k < n / 2 ? [k, k + 1] : [k + 1, k]; member(node(a, top(a)), node(b, low), 0.2, 0.14, tone(0.9)); }
        for (const v of k && k < n ? [low, top(k)] : [low]) member(node(k, v, k ? -0.42 : 0), node(k, v, k < n ? 0.42 : 0), 0.7, 0.38, tone(0.97));
      }
      if (q) { const u = (each[q - 1]![1] + from) / 2; member(at(u, 1 - edge, 0.004), at(u, edge - 1, 0.004), 0.02, 0.16, hex('#5f5a55')); } // a joint of steel across the road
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
    if (!d.columns) for (const u of piers) wall(u, 1.3, d.wide * 0.74);
    for (const u of d.columns ?? []) { // rows of four slim round columns under a beam
      member(at(u, -edge * 0.8, -DEEP - 0.25), at(u, edge * 0.8, -DEEP - 0.25), 0.5, 0.7, concrete);
      for (const w of [-0.75, -0.25, 0.25, 0.75].map((k) => k * edge)) { const foot = at(u, w, 0); tube(posts, [[foot[0], ground(foot[0], -foot[2]) - 0.5, foot[2]], at(u, w, -DEEP - 0.1)], 0.32, 14, concrete); }
    }
    for (const u of [0.35, long - 0.35]) wall(u, 0.7, d.wide);
  }
}
