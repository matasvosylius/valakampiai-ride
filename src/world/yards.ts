/**
 * The plots around the houses beside the loop: fences and gates, mown grass, paths, hedges, garden conifers and the
 * things people keep outside. No plot boundaries are mapped, so they are laid out here: each house gets the land
 * halfway to its neighbours, back from the road and from every mapped street.
 */
import * as THREE from 'three';
import { Buf, Frame, box, canvas, canvasTexture, hex, inside, planHouses, procedural, rect, seeded, tube, type HousePlan, type P2, type RGB } from './buildings';
import type { FenceKind } from './house-facts';
import { mappedTrees } from './data';
import { counts, decimals, pause } from './thrift';
import type { WorldContext, WorldPart } from './types';

type V3 = [number, number, number];
/** A paved strip from the wall outward. `gate`: where it meets the fence. */
interface Way { e: number; n: number; de: number; dn: number; from: number; len: number; half: number; kind: 'path' | 'drive' }
interface Edge { a: P2; b: P2; tag: 'road' | 'side' | 'street'; other?: number }

export interface Plot {
  house: HousePlan;
  /** Counter-clockwise, convex. */
  poly: P2[];
  edges: Edge[];
  ways: Way[];
  fence: FenceKind;
  front: 'thuja' | 'hedge' | 'pines' | 'lawn' | 'wood';
  /** A fence right round, or only along the road. */
  round: boolean;
}

const INDOORS = 0.5; // grass ends under the walls, not in front of them
/** On a long loop the gardens of one square of so many metres are made together, from so far ahead, and kept until so far behind. */
const GROUP = 128, AHEAD = 440, BEHIND = 620;
const REACH = 78; // houses farther than this from the road keep a bare plot
const mul = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
const pick = <T>(r: number, l: readonly T[]): T => l[Math.min(l.length - 1, Math.floor(r * l.length))]!;

/** Metres from the line a-b. */
function toSegment(e: number, n: number, a: P2, b: P2): number {
  const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((e - a[0]) * dx + (n - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(e - a[0] - dx * t, n - a[1] - dy * t);
}
/** Metres inside a convex counter-clockwise outline, negative outside. */
const within = (p: P2[], e: number, n: number) => {
  let d = Infinity;
  for (let i = 0; i < p.length; i++) { const a = p[i]!, b = p[(i + 1) % p.length]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; d = Math.min(d, ((b[0] - a[0]) * (n - a[1]) - (b[1] - a[1]) * (e - a[0])) / l); }
  return d;
};

/** Quick answers about what already stands or runs somewhere. */
class Site {
  private boxes: { p: P2[]; x0: number; x1: number; y0: number; y1: number }[];
  private trunks = new Map<string, P2[]>();
  constructor(readonly ctx: WorldContext, trees: Float32Array | undefined) {
    this.boxes = ctx.meta.buildings.filter((b) => b.d < REACH + 60).map(({ p }) => ({ p, x0: Math.min(...p.map((q) => q[0])), x1: Math.max(...p.map((q) => q[0])), y0: Math.min(...p.map((q) => q[1])), y1: Math.max(...p.map((q) => q[1])) }));
    const stand = (e: number, n: number) => { const k = `${Math.floor(e / 8)},${Math.floor(n / 8)}`, l = this.trunks.get(k); if (l) l.push([e, n]); else this.trunks.set(k, [[e, n]]); };
    const { poles, posts, twins, bollards } = ctx.paving.info;
    for (const [e, n] of [...posts, ...twins, ...bollards, ...poles.flatMap((p) => (p.strut ? [p.p, p.strut] : [p.p]))]) stand(e, n);
    // Only trees that could stand in a plot matter; the map has eighty thousand.
    const settled = new Set<number>(), cell = (e: number, n: number) => Math.floor(e / 45) * 4096 + Math.floor(n / 45);
    for (const b of this.boxes) for (let e = b.x0 - 45; e < b.x1 + 90; e += 45) for (let n = b.y0 - 45; n < b.y1 + 90; n += 45) settled.add(cell(e, n));
    if (trees) for (let i = 0; i < trees.length; i += 6) if (settled.has(cell(trees[i]!, trees[i + 1]!))) stand(trees[i]!, trees[i + 1]!);
  }
  /** Metres to the nearest wall, at most 6; negative indoors. */
  wall(e: number, n: number): number {
    let d = 6;
    for (const b of this.boxes) {
      if (e < b.x0 - d || e > b.x1 + d || n < b.y0 - d || n > b.y1 + d) continue;
      if (inside(b.p, e, n)) return -1;
      b.p.forEach((a, i) => { d = Math.min(d, toSegment(e, n, a, b.p[(i + 1) % b.p.length]!)); });
    }
    return d;
  }
  /** Metres to the nearest tree or pole, at most 4. */
  trunk(e: number, n: number): number {
    let d = 4;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const t of this.trunks.get(`${Math.floor(e / 8) + i},${Math.floor(n / 8) + j}`) ?? []) d = Math.min(d, Math.hypot(t[0] - e, t[1] - n));
    return d;
  }
  /** Metres to anything people walk or drive on. */
  paved(e: number, n: number): number { return Math.min(this.ctx.paving.gap(e, n), this.ctx.paving.dirtGap(e, n) + 0.15); }
}

/** Metres of open ground between two outlines along direction d, seen from the first. */
function parting(a: P2[], b: P2[], d: P2): { gap: number; mid: number } {
  const hi = Math.max(...a.map((q) => q[0] * d[0] + q[1] * d[1])), lo = Math.min(...b.map((q) => q[0] * d[0] + q[1] * d[1]));
  return { gap: lo - hi, mid: (lo + hi) / 2 };
}

const laid = new WeakMap<object, Plot[]>();

/** One plot per house near the loop, the same on every load. */
export function layPlots(ctx: WorldContext): Plot[] {
  const known = laid.get(ctx.meta);
  if (known) return known;
  const site = new Site(ctx, undefined), { route, paving } = ctx, plots: Plot[] = [];
  const mains = planHouses(ctx).filter((h) => h.d <= REACH && h.look !== 'shed' && h.look !== 'block' && h.area >= 45);
  for (const h of mains) {
    const { R } = h, rnd = seeded(h.index + 40011), big = h.look === 'institution';
    let s0 = 0, best = Infinity;
    for (let s = 0; s < route.length; s += 4) { const q = route.at(s), d = Math.hypot(q.x - R.cx, q.n - R.cy); if (d < best) { best = d; s0 = s; } }
    const q0 = route.at(s0), tx = (q0.x - R.cx) / best, tn = (q0.n - R.cy) / best;

    // ---- start from a rectangle square to the house; stop each side at the first street that runs along it
    let edges: Edge[] = [];
    const sides: [P2, number, number][] = [[[R.ax, R.ay], R.la, R.lb], [[-R.ay, R.ax], R.lb, R.la], [[-R.ax, -R.ay], R.la, R.lb], [[R.ay, -R.ax], R.lb, R.la]];
    const reach = sides.map(([d, half, wide]): { m: number; tag: Edge['tag'] } => {
      const toRoad = d[0] * tx + d[1] * tn > 0.55, want = toRoad ? Math.min(30, best) : (big ? 9 : 6) + rnd() * 6;
      for (let x = 0.8; x < want; x += 0.4) {
        let hit = 0, all = 0;
        for (let u = -wide - 2; u <= wide + 2; u += 1) { const e = R.cx + d[0] * (half + x) - d[1] * u, n = R.cy + d[1] * (half + x) + d[0] * u; all++; if (paving.gap(e, n) < 0.2) hit++; }
        if (hit > all * 0.42) return { m: x - (h.fact?.fence === 'none' ? 0 : 1.2), tag: toRoad ? 'road' : 'street' };
      }
      return { m: want, tag: toRoad ? 'road' : 'side' };
    });
    const corner = (i: number): P2 => { // between side i and the next
      const [d, half] = sides[i]!, [f, h2] = sides[(i + 1) % 4]!, a = half + reach[i]!.m, b = h2 + reach[(i + 1) % 4]!.m;
      return [R.cx + d[0] * a + f[0] * b, R.cy + d[1] * a + f[1] * b];
    };
    for (let i = 0; i < 4; i++) edges.push({ a: corner((i + 3) % 4), b: corner(i), tag: reach[i]!.tag });

    /** Keeps the part with d . x <= m. */
    const cut = (d: P2, m: number, tag: Edge['tag'], other?: number) => {
      const out: Edge[] = [], v = (q: P2) => q[0] * d[0] + q[1] * d[1] - m;
      let from: P2 | undefined, to: P2 | undefined;
      for (const e of edges) {
        const va = v(e.a), vb = v(e.b), x = (): P2 => { const t = va / (va - vb); return [e.a[0] + (e.b[0] - e.a[0]) * t, e.a[1] + (e.b[1] - e.a[1]) * t]; };
        if (va <= 0 && vb <= 0) out.push(e);
        else if (va <= 0) { from = x(); out.push({ ...e, b: from }); }
        else if (vb <= 0) { to = x(); out.push({ ...e, a: to }); }
      }
      if (from && to) { const i = out.findIndex((e) => e.a === to); out.splice(i < 0 ? out.length : i, 0, { a: from, b: to, tag, ...(other === undefined ? {} : { other }) }); }
      if (out.length > 2) edges = out;
    };
    // ---- halfway to the neighbours
    for (const o of mains) {
      if (o === h || Math.hypot(o.R.cx - R.cx, o.R.cy - R.cy) > 90) continue;
      const c = Math.hypot(o.R.cx - R.cx, o.R.cy - R.cy), dirs: P2[] = [[(o.R.cx - R.cx) / c, (o.R.cy - R.cy) / c]];
      for (const r of [R, o.R]) for (const s of [1, -1]) dirs.push([r.ax * s, r.ay * s], [-r.ay * s, r.ax * s]);
      let top = { gap: 0.6, mid: 0 }, dir: P2 | undefined;
      dirs.forEach((d, i) => { const g = parting(h.p, o.p, d); if (g.gap - (i ? 0 : 1.5) > top.gap) { top = g; dir = d; } });
      if (dir) cut(dir, top.mid, 'side', o.index);
    }
    // ---- back from the loop and whatever pavement runs beside it
    for (let s = s0 - 24; s <= s0 + 24; s += 6) {
      const q = route.at(s), side = (R.cx - q.x) * -q.dn + (R.cy - q.n) * q.dx > 0 ? 1 : -1, d: P2 = [q.dn * side, -q.dx * side]; // towards the road
      const open = (h.fact?.fence ?? '') === 'none', clear = open ? 0.1 : 1;
      let b = ctx.roadHalfAt(s, side) + (open ? 0.7 : 3.4);
      for (let x = b; x < b + 5; x += 0.3) if (paving.gap(q.x - d[0] * x, q.n - d[1] * x) < clear) { if (x > b + 4.6) break; } else { b = x; break; }
      const m = q.x * d[0] + q.n * d[1] - b, own = Math.max(...h.p.map((c) => c[0] * d[0] + c[1] * d[1]));
      if (m > own + 1.2) cut(d, m, 'road');
    }
    edges = edges.filter((e) => Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]) > 0.05);
    const poly = edges.map((e) => e.a);
    if (poly.length < 3) continue;

    // ---- the way in, from the door and from the garage
    const ways: Way[] = [];
    const lead = (at: { e: number; n: number; outE: number; outN: number }, half: number, from: number, kind: Way['kind']) => {
      for (let t = from; t < 34; t += 0.25) {
        const e = at.e + at.outE * t, n = at.n + at.outN * t;
        if (site.wall(e, n) < half + 0.2 && t > half + 0.6) return kind === 'path' ? 2.6 : 0;
        const g = Math.min(paving.gap(e, n), paving.gap(e - at.outN * half, n + at.outE * half), paving.gap(e + at.outN * half, n - at.outE * half));
        if (g < 0.04) return t;
      }
      return kind === 'path' ? 2.6 : 0;
    };
    if (h.garage) { const half = h.garage.w / 2 + 0.25, len = lead(h.garage, half, 0.45, 'drive'); if (len > 1) ways.push({ e: h.garage.e, n: h.garage.n, de: h.garage.outE, dn: h.garage.outN, from: 0.4, len, half, kind: 'drive' }); }
    if (h.door) { const half = big ? 1.5 : 0.62, len = lead(h.door, half, 1.2, 'path'); if (len > 1.4) ways.push({ e: h.door.e, n: h.door.n, de: h.door.outE, dn: h.door.outN, from: 0.6, len, half, kind: 'path' }); }

    const r = rnd(), g = rnd();
    const fence: FenceKind = h.fact?.fence ?? (big ? (r < 0.4 ? 'iron' : 'none') : h.look === 'modern' ? (r < 0.45 ? 'slats' : r < 0.8 ? 'mesh' : 'pillars') : h.look === 'cottage' ? (r < 0.6 ? 'timber' : 'mesh') : r < 0.42 ? 'mesh' : r < 0.6 ? 'timber' : r < 0.78 ? 'pillars' : r < 0.9 ? 'hedge' : 'slats');
    plots.push({ house: h, poly, edges, ways, fence, front: h.fact?.front ?? (g < 0.32 ? 'thuja' : g < 0.44 ? 'hedge' : g < 0.62 ? 'pines' : 'lawn'), round: !big });
  }
  laid.set(ctx.meta, plots);
  return plots;
}

/** Tells whether a spot is mown garden, so that wild grass can stay out of it. */
export function yardMask(ctx: WorldContext): (e: number, n: number) => boolean {
  const boxes = layPlots(ctx).map(({ poly }) => ({ poly, x0: Math.min(...poly.map((q) => q[0])), x1: Math.max(...poly.map((q) => q[0])), y0: Math.min(...poly.map((q) => q[1])), y1: Math.max(...poly.map((q) => q[1])) }));
  // Asked hundreds of thousands of times: only the plots of the same square come into question.
  const square = (e: number, n: number) => Math.floor(e / 64) * 4096 + Math.floor(n / 64), by = new Map<number, typeof boxes>();
  for (const b of boxes) for (let e = Math.floor(b.x0 / 64); e * 64 <= b.x1; e++) for (let n = Math.floor(b.y0 / 64); n * 64 <= b.y1; n++) { const k = e * 4096 + n, l = by.get(k); if (l) l.push(b); else by.set(k, [b]); }
  return (e, n) => !!by.get(square(e, n))?.some((b) => e > b.x0 && e < b.x1 && n > b.y0 && n < b.y1 && within(b.poly, e, n) > 0);
}

/** Tells whether short grass may stand here: on a garden's lawn, clear of its fence, paths and walls. */
export function lawnMask(ctx: WorldContext): (e: number, n: number) => boolean {
  const site = new Site(ctx, undefined), plots = layPlots(ctx).map((p) => ({ ...p, x0: Math.min(...p.poly.map((q) => q[0])) - 1, x1: Math.max(...p.poly.map((q) => q[0])) + 1, y0: Math.min(...p.poly.map((q) => q[1])) - 1, y1: Math.max(...p.poly.map((q) => q[1])) + 1 }));
  return (e, n) => plots.some((p) => e > p.x0 && e < p.x1 && n > p.y0 && n < p.y1 && within(p.poly, e, n) > (p.fence === 'none' ? -0.7 : 0.4) && site.paved(e, n) > 0.3 && site.wall(e, n) > 0.5
    && !p.ways.some((q) => { const a = e - q.e, b = n - q.n, t = a * q.de + b * q.dn; return t > -0.6 && t < q.len + 0.6 && Math.abs(b * q.de - a * q.dn) < q.half + 0.5; }));
}

// ---------------------------------------------------------------- building it

type Mat = 'leaf' | 'cards' | 'plain' | 'timber' | 'stone' | 'wire' | 'pavers';
const CONC = hex('#96938c'), GREEN = hex('#24452f'), GRAPHITE = hex('#2c2f32'), GALV = hex('#9da1a3'), RAW = hex('#a08a6c', 1.5), BROWN = hex('#6f4a30', 1.6);
const BOARDS = [GRAPHITE, hex('#5b4030', 1.4), hex('#3c3530'), hex('#6d6257', 1.3)];
interface Look { wire: RGB; wood: RGB; stone: RGB; board: RGB; high: number }

export async function buildYards(ctx: WorldContext): Promise<WorldPart> {
  const plots = layPlots(ctx), trees = await mappedTrees().catch(() => undefined);
  const site = new Site(ctx, trees), { heightAt, route } = ctx;

  const chunks = new Map<string, Buf>(), lawns = new Map<string, Lawn>();
  /** Houses stand in a few groups round the loop; each group is one set of meshes, so that seldom more than one is drawn. On a long loop they stand everywhere, and squares do the same. */
  const long = !!ctx.meta.tiles, region = (e: number, n: number) => (long ? `${Math.floor(e / GROUP)},${Math.floor(n / GROUP)}` : n > 480 ? (e < -580 ? 'corner' : e < 60 ? 'north' : 'lane') : e < -560 ? 'west' : e < 600 ? 'south' : n > -150 ? 'wood' : 'east');
  const bufs = (e: number, n: number) => { const r = region(e, n); return (m: Mat): Buf => { const k = `${m}|${r}`; let b = chunks.get(k); if (!b) chunks.set(k, (b = new Buf())); return b; }; };
  const ground = (e: number, n: number): V3 => [e, heightAt(e, n), -n];
  const loopGap = (e: number, n: number, near: P2[]) => { let d = Infinity; for (let i = 0; i + 1 < near.length; i++) d = Math.min(d, toSegment(e, n, near[i]!, near[i + 1]!)); return d; };

  /** Everything that belongs to one plot. It stops for breath between its parts, as on a long loop this is done while riding. */
  const furnish = function* (plot: Plot): Generator<undefined> {
    const { house: h, poly, edges, ways } = plot, { R } = h, rnd = seeded(h.index + 90001), buf = bufs(R.cx, R.cy), big = h.look === 'institution';
    const near: P2[] = [];
    for (let s = 0; s < route.length; s += 4) { const q = route.at(s); if (Math.hypot(q.x - R.cx, q.n - R.cy) < 110) near.push([q.x, q.n]); }
    const offRoad = (e: number, n: number) => loopGap(e, n, near) - 3.4;
    /** The verge has its own ground mesh whose outer edge, 9.5 m out, stands a little proud: whatever lies flat must clear it. */
    const proud = (e: number, n: number) => { const d = loopGap(e, n, near); return d > 8.2 && d < 10.8; };
    const flat = (e: number, n: number) => {
      const y = heightAt(e, n);
      return !proud(e, n) ? y : Math.max(y, heightAt(e + 0.6, n), heightAt(e - 0.6, n), heightAt(e, n + 0.6), heightAt(e, n - 0.6));
    };
    const wayGap = (e: number, n: number) => Math.min(9, ...ways.map((w) => { const x = e - w.e, y = n - w.n, t = x * w.de + y * w.dn, a = Math.max(w.from - t, t - w.len), b = Math.abs(y * w.de - x * w.dn) - w.half; return a > 0 && b > 0 ? Math.hypot(a, b) : Math.max(a, b); }));

    // ================================================================ mown grass
    const key = region(R.cx, R.cy);
    let lawn = lawns.get(key);
    if (!lawn) lawns.set(key, (lawn = new Lawn()));
    lawn.lay(poly, heightAt, proud, plot.fence === 'none' ? 0.22 : 1, (e, n) => site.wall(e, n) < 0 ? INDOORS : Math.min(site.paved(e, n) - 0.12, site.wall(e, n) + 0.6, wayGap(e, n) + 0.2), plot.front === 'wood' ? 0.92 : 0.95 + rnd() * 0.2, rnd());

    yield;
    // ================================================================ paths and drives
    const paverCol = pick(rnd(), [[1, 1, 1], [0.92, 0.86, 0.8], [1.02, 0.84, 0.74], [0.8, 0.8, 0.82]] as RGB[]);
    for (const w of ways) {
      const n = Math.max(1, Math.ceil((w.len - w.from) / 0.6)), b = buf('pavers'), at = (t: number, u: number, up: number): V3 => { const e = w.e + w.de * t - w.dn * u, q = w.n + w.dn * t + w.de * u; return [e, flat(e, q) + up, -q]; };
      for (let k = 0; k < n; k++) {
        const t0 = w.from + ((w.len - w.from) * k) / n, t1 = w.from + ((w.len - w.from) * (k + 1)) / n, f0 = 0.075, f1 = k === n - 1 && w.len > 3 ? 0.035 : 0.075, c = mul(paverCol, 0.9 + rnd() * 0.14);
        for (const [u0, u1] of w.half > 1 ? [[-w.half, 0], [0, w.half]] as const : [[-w.half, w.half]] as const) b.poly([at(t0, u1, f0), at(t0, u0, f0), at(t1, u0, f1), at(t1, u1, f1)], [0, 1, 0], [[u1, t0], [u0, t0], [u0, t1], [u1, t1]], c);
        if (t1 < w.len - 0.35 || w.len === 2.6) for (const s of [-1, 1]) { // kerb stones
          const p = [at(t0, s * w.half, f0 + 0.01), at(t1, s * w.half, f1 + 0.01), at(t1, s * (w.half + 0.08), f1 + 0.01), at(t0, s * (w.half + 0.08), f0 + 0.01)], q = [p[3]!, p[2]!, at(t1, s * (w.half + 0.08), -0.1), at(t0, s * (w.half + 0.08), -0.1)];
          const uv: P2[] = [[0, 0], [1, 0], [1, 0.08], [0, 0.08]], side: V3 = [-w.dn * s, 0, -w.de * s];
          buf('stone').poly(s > 0 ? [...p].reverse() : p, [0, 1, 0], uv, CONC);
          buf('stone').poly(s > 0 ? [...q].reverse() : q, side, uv, CONC);
        }
      }
    }

    // ================================================================ fences
    const look: Look = { wire: h.look === 'modern' || rnd() < 0.4 ? GRAPHITE : GREEN, wood: h.look === 'modern' ? hex('#5a4a3e', 1.5) : pick(rnd(), [BROWN, hex('#7d5a3a', 1.6), hex('#8f897d', 1.5), hex('#4b3a2c', 1.6)]), stone: h.look === 'villa' ? mul(h.wallCol, 0.95) : hex('#b9b3a6'), high: 1.5 + rnd() * 0.3, board: BOARDS[h.index % BOARDS.length]! };
    const gates: { p: P2; inE: number; inN: number }[] = [];
    if (plot.fence !== 'none') for (const e of edges) {
      yield;
      const L = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]);
      if (L < 0.8 || (!plot.round && e.tag !== 'road')) continue;
      if (e.other !== undefined) { const o = plots.find((q) => q.house.index === e.other); if (o && o.fence !== 'none' && o.round && o.house.index < h.index) continue; } // the neighbour's
      const kind: FenceKind = e.tag === 'road' ? plot.fence : e.tag === 'street' && plot.fence !== 'hedge' ? plot.fence : 'mesh';
      const du = (e.b[0] - e.a[0]) / L, dn = (e.b[1] - e.a[1]) / L, N = Math.max(4, Math.round(L / 0.25)), at = (u: number): P2 => [e.a[0] + du * u, e.a[1] + dn * u];
      // Each quarter metre is free for a fence, or part of a street, a path of ours, or taken by something solid.
      const state = Array.from({ length: N + 1 }, (_, k) => {
        const [x, y] = at((k / N) * L);
        if (offRoad(x, y) < 1.2) return 'taken';
        if (site.paved(x, y) < 0.35) return 'street';
        const w = ways.findIndex((q) => { const a = x - q.e, b = y - q.n, t = a * q.de + b * q.dn; return t > 0 && t < q.len + 0.3 && Math.abs(b * q.de - a * q.dn) < q.half + 0.12; });
        if (w >= 0) return ways[w]!.kind;
        if (site.wall(x, y) < 0.3 || site.trunk(x, y) < 0.35) return 'taken';
        return ctx.meta.fences.some((f) => f.p.some((a, i) => i + 1 < f.p.length && toSegment(x, y, a, f.p[i + 1]!) < 1.2)) ? 'taken' : 'free';
      });
      const runs: { s: string; u0: number; u1: number }[] = [];
      state.forEach((s, k) => { const r = runs[runs.length - 1], u = (k / N) * L; if (r && r.s === s) r.u1 = u; else runs.push({ s, u0: r && s !== 'free' ? r.u1 : u, u1: u }); });
      runs.forEach((r, i) => { if (r.s !== 'free' && runs[i + 1]) r.u1 = runs[i + 1]!.u0; });
      const frame = (u0: number, u1: number): Frame => { const a = at(u0), b = at(u1), y0 = heightAt(a[0], a[1]), y1 = heightAt(b[0], b[1]), l = u1 - u0; return new Frame([a[0], y0, -a[1]], [(b[0] - a[0]) / l, (y1 - y0) / l, -(b[1] - a[1]) / l], [0, 1, 0]); };
      runs.forEach((r, i) => {
        const len = r.u1 - r.u0;
        if (r.s === 'free') {
          if (len < 0.7) return;
          const n = Math.max(1, Math.round(len / (kind === 'pillars' ? 3 : 2.5)));
          for (let k = 0; k < n; k++) panel(buf, frame(r.u0 + (len * k) / n, r.u0 + (len * (k + 1)) / n), len / n, kind, look, rnd, k === 0, k === n - 1);
        } else if (r.s === 'path' || r.s === 'drive') {
          if (len > 0.7 && len < 7) { gate(buf, frame(r.u0, r.u1), len, kind, look, 0); gates.push({ p: at(r.u0 - 0.7), inE: -dn, inN: du }); }
        } else if (r.s === 'street' && len > 2 && len < 9 && (runs[i - 1]?.s === 'free' || runs[i + 1]?.s === 'free')) {
          // A mapped drive: the gate stands open, slid back behind the fence.
          const right = runs[i + 1]?.s === 'free' && runs[i + 1]!.u1 - runs[i + 1]!.u0 > len * 0.7, left = runs[i - 1]?.s === 'free' && runs[i - 1]!.u1 - runs[i - 1]!.u0 > len * 0.7;
          for (const u of [r.u0 - 0.02, r.u1 + 0.02]) { const f = frame(Math.max(0, u - 0.1), Math.max(0, u - 0.1) + 0.2), q = at(u); if (site.paved(q[0], q[1]) > 0.1) box(buf(kind === 'pillars' ? 'stone' : 'plain'), f, 0, 0.16, -0.3, 1.8, -0.08, 0.08, kind === 'pillars' ? look.stone : kind === 'timber' ? hex('#4b3a2c') : look.wire, 'd'); }
          if (right || left) { const u0 = right ? r.u1 + 0.15 : r.u0 - len * 0.7 - 0.15, u1 = u0 + len * 0.7; if ([u0, (u0 + u1) / 2, u1].every((u) => { const q = at(u), e = q[0] - dn * 0.28, n = q[1] + du * 0.28; return site.paved(e, n) > 0.15 && site.wall(e, n) > 0.2; })) gate(buf, frame(u0, u1), len * 0.7, kind, look, -0.28); }
          gates.push({ p: at(right ? r.u1 + 0.9 : r.u0 - 0.9), inE: -dn, inN: du });
        }
      });
    }

    yield;
    // ================================================================ planting and garden things
    const taken: [number, number, number][] = [];
    const room = (e: number, n: number, r: number, wall = 0.4) => within(poly, e, n) > r && offRoad(e, n) > r + 1 && site.paved(e, n) > r + 0.25 && site.wall(e, n) > r + wall && wayGap(e, n) > r + 0.2 && site.trunk(e, n) > r * 0.6 + 0.3 && !taken.some((t) => Math.hypot(t[0] - e, t[1] - n) < t[2] + r);
    const claim = (e: number, n: number, r: number) => { taken.push([e, n, r]); };
    const spot = (tries: number, r: number, want: (e: number, n: number) => number): P2 | undefined => {
      const x0 = Math.min(...poly.map((q) => q[0])), x1 = Math.max(...poly.map((q) => q[0])), y0 = Math.min(...poly.map((q) => q[1])), y1 = Math.max(...poly.map((q) => q[1]));
      let best = -Infinity, at: P2 | undefined;
      for (let k = 0; k < tries; k++) { const e = x0 + rnd() * (x1 - x0), n = y0 + rnd() * (y1 - y0); if (!room(e, n, r)) continue; const v = want(e, n) + rnd() * 2; if (v > best) { best = v; at = [e, n]; } }
      return at;
    };
    const along = (e: Edge, back: number, step: number, r: number, put: (e: number, n: number, k: number) => void) => {
      const L = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]), du = (e.b[0] - e.a[0]) / L, dn = (e.b[1] - e.a[1]) / L;
      for (let u = back + 0.2, k = 0; u < L - back; u += step, k++) { const x = e.a[0] + du * u - dn * back, y = e.a[1] + dn * u + du * back; if (room(x, y, r)) { put(x, y, k); claim(x, y, r * 0.8); } }
    };
    const dark = 0.62 + rnd() * 0.25, lush = h.d < 38 ? 1 : h.d < 56 ? 0.6 : 0.3; // fewer sprigs where nobody comes near
    const thuja = (e: number, n: number, high: number, wide: number) => {
      const o = ground(e, n), c: RGB = [dark * (0.9 + rnd() * 0.2), dark * (0.95 + rnd() * 0.1), dark * 0.85], base = -0.05;
      hull(buf('leaf'), [o[0], o[1] + base, o[2]], (t) => wide * 0.86 * Math.min(1, 0.62 + t * 2.6) * Math.pow(1 - t, 0.62), high * 0.96, h.d < 50 ? 8 : 6, h.d < 50 ? 6 : 4, c, rnd, 0.09, 0.45);
      for (let k = 0, m = Math.round(high * wide * 60 * lush); k < m; k++) {
        const t = Math.pow(rnd(), 1.25) * 0.97, a = rnd() * 6.28, r = wide * Math.min(1, 0.62 + t * 2.6) * Math.pow(1 - t, 0.62) * (0.86 + rnd() * 0.2), s = 0.2 + rnd() * 0.12;
        card(buf('cards'), [o[0] + Math.cos(a) * r, o[1] + base + t * high, o[2] + Math.sin(a) * r], [Math.cos(a), 0.35, Math.sin(a)], 1.3, s, s * 1.25, 0, mul(c, (0.8 + 0.5 * t) * (0.85 + rnd() * 0.3)), rnd);
      }
    };
    /** Rounded bush or crown: a dark core wrapped in sprigs. kind: 1 pine, 2 broad leaves, 3 pale or flowering. */
    const bush = (e: number, n: number, y: number, rx: number, ry: number, kind: 1 | 2 | 3, c: RGB, cards: number, foot = true) => {
      const o = ground(e, n);
      hull(buf('leaf'), [o[0], o[1] + y + (foot ? -0.1 : ry * 0.22), o[2]], (t) => rx * (foot ? 0.82 : 0.5) * Math.sqrt(Math.max(0, 1 - (foot ? t : t * 2 - 1) ** 2)), ry * (foot ? 0.86 : 1.25), 7, 4, mul(c, kind === 1 ? 0.65 : foot ? 1.05 : 1.1), rnd, foot ? 0.14 : 0.24);
      for (let k = 0; k < cards * (foot ? lush : Math.max(0.7, lush)); k++) {
        const v = foot ? rnd() * 0.98 : rnd() * 1.9 - 0.92, a = rnd() * 6.28, q = Math.sqrt(1 - v * v), s = (kind === 1 ? 0.42 : foot ? 0.36 : 0.33) + rnd() * 0.16, d: V3 = [Math.cos(a) * q, Math.max(0.12, v), Math.sin(a) * q], m = foot ? 0.84 + rnd() * 0.2 : 0.55 + rnd() * 0.5;
        card(buf('cards'), [o[0] + Math.cos(a) * q * rx * m, o[1] + y + (foot ? v * ry : ry * 0.85 + v * ry) * m, o[2] + Math.sin(a) * q * rx * m], d, kind === 1 ? 0.7 : 0.25 + rnd() * 0.6, s, s, kind, mul(c, (0.7 + 0.4 * Math.max(0, v)) * (0.8 + rnd() * 0.4)), rnd);
      }
    };
    const roadside = edges.filter((e) => e.tag === 'road' && Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]) > 2.5);
    const small = h.fact?.at[0] === -719; // a new row of low, clipped ones
    if (plot.front === 'thuja') for (const e of roadside) along(e, 0.85, small ? 1.15 : 0.95 + rnd() * 0.1, 0.42, (x, y) => thuja(x, y, small ? 1.5 + rnd() * 0.25 : 2.1 + rnd() * 0.9, small ? 0.38 : 0.52));
    if (plot.front === 'hedge' && plot.fence !== 'hedge') for (const e of roadside) {
      const L = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]), du = (e.b[0] - e.a[0]) / L, dn = (e.b[1] - e.a[1]) / L;
      for (let u = 0.7; u + 1 < L - 0.5; u += 1) { const x = e.a[0] + du * (u + 0.5) - dn * 0.8, y = e.a[1] + dn * (u + 0.5) + du * 0.8; if (!room(x, y, 0.45) || !room(x - du * 0.5, y - dn * 0.5, 0.15)) continue; const a = ground(x - du * 0.5, y - dn * 0.5), b = ground(x + du * 0.5, y + dn * 0.5); hedge(buf, new Frame(a, [b[0] - a[0], b[1] - a[1], b[2] - a[2]], [0, 1, 0]), 1, 1.65, 0.36, dark + 0.2, rnd, 'lr'); taken.push([x, y, 0.3]); }
    }
    if (!big && plot.front !== 'wood' && !(plot.front === 'lawn' && plot.fence === 'none')) for (const e of edges) if (e.tag === 'side' && rnd() < 0.3) { const high = 1.9 + rnd() * 1.4; along(e, 0.9, 1.02, 0.45, (x, y) => thuja(x, y, high * (0.92 + rnd() * 0.16), 0.55)); }
    yield;
    // mountain pines on the front lawn
    for (let k = 0, m = plot.front === 'pines' ? 4 + Math.floor(rnd() * 4) : rnd() < 0.4 ? 2 : 0; k < m; k++) { const r = 0.6 + rnd() * 0.55, at = spot(14, r, (e, n) => -offRoad(e, n) * 0.25); if (at) { bush(at[0], at[1], 0, r, r * (0.8 + rnd() * 0.35), 1, [0.62, 0.74, 0.55], Math.round(r * r * 90)); claim(at[0], at[1], r); } }
    // low shrubs against the walls
    for (let k = 0, m = big ? 12 : 5 + Math.floor(rnd() * 5); k < m; k++) { const r = 0.4 + rnd() * 0.4, at = spot(16, r, (e, n) => -site.wall(e, n) * 1.6 - offRoad(e, n) * 0.08); if (at) { const kind = rnd() < 0.3 ? 3 : 2; bush(at[0], at[1], 0, r, r * (0.85 + rnd() * 0.5), kind, pick(rnd(), [[0.8, 0.95, 0.6], [0.95, 1, 0.7], [0.7, 0.85, 0.62], [1.1, 0.8, 0.6]] as RGB[]), Math.round(r * r * 110)); claim(at[0], at[1], r); } }
    // apple trees, and a spruce now and then
    if (plot.front !== 'wood') for (let k = 0, m = big ? 3 : 1 + Math.floor(rnd() * 3); k < m; k++) {
      yield;
      const at = spot(20, 1.7, (e, n) => site.wall(e, n) * 0.4);
      if (!at) continue;
      claim(at[0], at[1], 1.8);
      const o = ground(at[0], at[1]);
      if (rnd() < 0.25) { const high = 3.5 + rnd() * 3; thuja(at[0], at[1], high, high * 0.24); continue; }
      const y = 1.5 + rnd() * 0.3, r = 1.25 + rnd() * 0.5, bark = hex('#5d5148');
      tube(buf('plain'), [[o[0], o[1] - 0.2, o[2]], [o[0] + 0.05, o[1] + 0.7, o[2]], [o[0], o[1] + y, o[2] + 0.06]], [0.13, 0.1, 0.09], 7, bark);
      for (let j = 0; j < 5; j++) {
        const a = (j / 5) * 6.28 + rnd(), d = r * (0.45 + rnd() * 0.25), e = at[0] + Math.cos(a) * d, n = at[1] - Math.sin(a) * d, up = y + 0.35 + rnd() * 0.7;
        tube(buf('plain'), [[o[0], o[1] + y - 0.05, o[2]], [o[0] + Math.cos(a) * d * 0.5, o[1] + y + 0.25, o[2] + Math.sin(a) * d * 0.5], [e, o[1] + up + 0.3, -n]], [0.07, 0.05, 0.02], 5, bark);
        bush(e, n, up - 0.35 + (o[1] - heightAt(e, n)), r * 0.58, r * 0.45, 2, [0.85, 0.95, 0.62], 90, false);
      }
    }

    yield;
    // shed, woodpile, bins
    const back = (e: number, n: number) => offRoad(e, n) * 0.3;
    if (!big && h.area < 330 && rnd() < 0.45) {
      const at = spot(24, 1.9, (e, n) => back(e, n) - within(poly, e, n) * 1.5);
      if (at) { claim(at[0], at[1], 1.9); shed(buf, at, h, heightAt, rnd); }
    }
    if (!big && (h.look === 'eighties' || h.look === 'cottage' || rnd() < 0.3)) woodpile();
    function woodpile() {
      const sides = h.p.map((a, i) => { const b = h.p[(i + 1) % h.p.length]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]); return { i, a, L, du: (b[0] - a[0]) / L, dn: (b[1] - a[1]) / L }; }).filter((s) => s.L > 4 && s.i !== h.door?.edge && s.i !== h.garage?.edge);
      for (const s of sides) {
        const w = Math.min(3.4, s.L * 0.5), u = s.L * (0.15 + rnd() * 0.3) + w / 2, e = s.a[0] + s.du * u + s.dn * 0.5, n = s.a[1] + s.dn * u - s.du * 0.5;
        if ([-1, 0, 1].some((k) => site.wall(e + s.du * k * w * 0.55, n + s.dn * k * w * 0.55) < 0.35) || h.floor - heightAt(e, n) > 1.1 || site.paved(e, n) < w / 2 + 0.4 || wayGap(e, n) < w / 2 + 0.3 || within(poly, e, n) < 0.6 || taken.some((t) => Math.hypot(t[0] - e, t[1] - n) < t[2] + w / 2)) continue;
        const f = Frame.facing(e, n, heightAt(e, n), s.dn, -s.du), R0 = 0.075;
        claim(e, n, w / 2);
        for (const x of [-w / 2 - 0.05, w / 2]) box(buf('plain'), f, x, x + 0.05, -0.1, 1.15, -0.2, -0.14, hex('#4b3a2c'), 'bd');
        for (let r = 0; r < 7; r++) for (let x = -w / 2 + R0 + (r % 2 ? R0 : 0); x < w / 2 - R0; x += R0 * 2) {
          const y = 0.1 + R0 + r * R0 * 1.74, rr = R0 * (0.82 + rnd() * 0.18), c = pick(rnd(), [hex('#b08a5a'), hex('#9b7446'), hex('#8c7358'), hex('#c09a68')]), z = -rnd() * 0.05, ring = Array.from({ length: 6 }, (_, k): V3 => f.p(x + Math.cos((k / 6) * 6.283) * rr, y + Math.sin((k / 6) * 6.283) * rr, z));
          buf('plain').poly(ring, f.w, ring.map((): P2 => [0, 0]), mul(c, 0.75 + rnd() * 0.35));
        }
        rect(buf('plain'), f, -w / 2, w / 2, 0.02, 1.0, -0.07, hex('#2a2119'));
        box(buf('plain'), f, -w / 2 - 0.12, w / 2 + 0.12, 1.17, 1.2, -0.42, 0.14, hex('#5f6466'), 'b');
        break;
      }
    }
    const g0 = gates.find((g) => room(g.p[0] + g.inE * 0.7, g.p[1] + g.inN * 0.7, 0.35, 0.1));
    const binAt: { p: P2; e: number; n: number } | undefined = g0 ? { p: [g0.p[0] + g0.inE * 0.75, g0.p[1] + g0.inN * 0.75], e: -g0.inE, n: -g0.inN } : h.door ? { p: [h.door.e - h.door.outN * 2.2 + h.door.outE * 0.55, h.door.n + h.door.outE * 2.2 + h.door.outN * 0.55], e: h.door.outE, n: h.door.outN } : undefined;
    if (binAt && rnd() < 0.85) for (let k = 0, m = big ? 3 : 1 + Math.floor(rnd() * 2.3); k < m; k++) {
      const e = binAt.p[0] - binAt.n * k * 0.72, n = binAt.p[1] + binAt.e * k * 0.72;
      if (site.paved(e, n) < 0.5 || offRoad(e, n) < 1.5 || site.wall(e, n) < 0.25 || wayGap(e, n) < 0.35) continue;
      wheelie(buf, Frame.facing(e, n, heightAt(e, n), binAt.e + (rnd() - 0.5) * 0.3, binAt.n + (rnd() - 0.5) * 0.3), pick(k ? rnd() : 0, [hex('#24282a'), hex('#1f4a2e'), hex('#6b5a1c'), hex('#1d3557')]));
    }
  };
  if (!long) for (const [k, plot] of plots.entries()) { if (k % 6 === 5) await pause(); const work = furnish(plot); while (!work.next().done); }

  // ================================================================ along the verge
  /** First clear spot beside the loop near distance s. */
  const verge = (s: number, side: 1 | -1, r: number, out = 1.4): P2 | undefined => {
    for (let k = 0; k < 40; k++) {
      const q = route.at(s + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 1.2), o = ctx.roadHalfAt(s, side) + out + r + (k % 3) * 0.7, e = q.x - q.dn * o * side, n = q.n + q.dx * o * side;
      if (site.paved(e, n) > r + 0.35 && site.wall(e, n) > r + 0.4 && site.trunk(e, n) > r + 0.2) return [e, n];
    }
    return undefined;
  };
  if (!long) for (const [s, side] of [[2190, -1], [2342, 1]] as const) for (const k of [0, 1]) {
    const at = verge(s + k * 1.7, side, 0.85), q = route.at(s);
    if (at) container(bufs(at[0], at[1]), Frame.facing(at[0], at[1], heightAt(at[0], at[1]), q.dn * side, -q.dx * side), k ? hex('#23282b') : hex('#1f4a30'));
  }
  const stones = seeded(77);
  if (!long) for (let s = 4246; s < 4300; s += 2.6 + stones() * 2.2) { // boulders that keep cars off the grass
    const r = 0.2 + stones() * 0.24, at = verge(s, 1, r, 1.1);
    if (!at) continue;
    const o = ground(at[0], at[1]);
    hull(bufs(at[0], at[1])('stone'), [o[0], o[1] - r * 0.45, o[2]], (t) => r * Math.sqrt(Math.max(0, 1 - (t * 2 - 1) ** 2)) * 1.15, r * 1.7, 7, 5, pick(stones(), [hex('#8f8a83', 1.6), hex('#a39c92', 1.6), hex('#8a827c', 1.6), hex('#a08c82', 1.6)]), stones, 0.2);
  }

  // ================================================================ materials and meshes
  const std = (o: THREE.MeshStandardMaterialParameters, name: string) => { const m = new THREE.MeshStandardMaterial({ vertexColors: true, ...o }); m.name = `yard-${name}`; return ctx.patch(m); };
  const leafy = { roughness: 0.92, side: THREE.DoubleSide } as const, plaster = ctx.texture('/assets/tex/white_plaster_02_diffuse.jpg', 'color');
  plaster.repeat.set(1 / 3, 1 / 3);
  const materials: Record<Mat, THREE.MeshStandardMaterial> = {
    leaf: std({ map: leafTexture(), roughness: 0.95 }, 'leaf'),
    cards: std({ map: sprigs(), alphaTest: 0.42, alphaToCoverage: true, ...leafy }, 'cards'),
    plain: std({ roughness: 0.6 }, 'plain'),
    timber: std({ ...procedural('timber'), roughness: 0.82 }, 'timber'),
    stone: std({ map: plaster, color: new THREE.Color(1.75, 1.75, 1.75), roughness: 0.95 }, 'stone'), // the photo is darker than real render
    wire: std({ map: wireTexture(), transparent: true, roughness: 0.6, side: THREE.DoubleSide, depthWrite: false }, 'wire'),
    pavers: std({ map: paverTexture(), roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -45 }, 'pavers'),
  };
  // A sprig is lit as part of the bush it sits on, whichever side of the card we see.
  const matt = '#include <lights_physical_fragment>\nmaterial.specularColor *= 0.3; material.specularF90 = 0.08;';
  extend(materials.cards, 'round', (s) => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', 'normal = normalize(vNormal);').replace('#include <lights_physical_fragment>', matt); });
  extend(materials.leaf, 'matt', (s) => { s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_fragment>', matt); });
  const grass = std({ map: lawnTexture(), roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -30 }, 'lawn');
  extend(grass, 'lawn', (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aEdge; varying float vEdge;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvEdge = aEdge;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vEdge;').replace('#include <map_fragment>', /* glsl */ `
      vec3 blades = texture2D(map, vMapUv).rgb;
      if (vEdge + (blades.g - 0.35) * 0.5 + (texture2D(map, vMapUv * 0.23).g - 0.16) * 0.9 < 0.05) discard;
      diffuseColor.rgb *= blades * mix(1.05, 1.6, smoothstep(0.0, 0.35, vEdge));`)
      .replace('#include <lights_physical_fragment>', matt);
  });

  type Shown = { mesh: THREE.Mesh; far: number };
  const object = new THREE.Group(), meshes: Shown[] = [];
  object.name = 'yards';
  let triangles = 0;
  const FAR: Record<Mat | 'lawn', number> = { leaf: 260, cards: 140, plain: 260, timber: 260, stone: 260, wire: 130, pavers: 260, lawn: 420 };
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, kind: Mat | 'lawn', shadow: boolean) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `yard-${kind}`;
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    if (kind === 'lawn') mesh.renderOrder = -1; // hides the costlier ground under it
    triangles += geometry.index!.count / 3;
    meshes.push({ mesh, far: FAR[kind] });
    object.add(mesh);
  };
  const finish = () => {
    for (const l of lawns.values()) add(l.geometry(), grass, 'lawn', false);
    for (const [k, b] of chunks) if (b.idx.length) { const kind = k.split('|')[0] as Mat; add(b.geometry(), materials[kind], kind, kind === 'leaf' || kind === 'plain' || kind === 'timber' || kind === 'stone'); }
    lawns.clear(); chunks.clear();
  };
  finish();
  const show = (list: Shown[], camera: THREE.Camera) => { for (const { mesh, far } of list) mesh.visible = mesh.geometry.boundingBox!.distanceToPoint(camera.position) < far; };
  object.userData.stats = { triangles, draws: meshes.length, plots: plots.length };
  if (!long) return { object, update(camera) { show(meshes, camera); } };

  // ================================================================ a long loop: gardens are made ahead of the rider and cleared away behind them
  interface Group { plots: Plot[]; box: THREE.Box3; meshes: Shown[] | null }
  const groups = new Map<string, Group>(), corner = new THREE.Vector3();
  for (const p of plots) {
    const key = region(p.house.R.cx, p.house.R.cy), g = groups.get(key) ?? { plots: [], box: new THREE.Box3(), meshes: null };
    groups.set(key, g); g.plots.push(p);
    for (const [e, n] of p.poly) g.box.expandByPoint(corner.set(e, heightAt(e, n), -n));
  }
  let busy: { g: Group; work: Generator<undefined> } | null = null;
  const all = function* (g: Group) { for (const p of g.plots) { yield* furnish(p); yield; } };
  const step = () => {
    if (!busy!.work.next().done) return;
    const from = meshes.length;
    finish();
    busy!.g.meshes = meshes.splice(from);
    busy = null;
  };
  return {
    object,
    update(camera) {
      let next: Group | null = null, least = AHEAD;
      for (const g of groups.values()) {
        const d = g.box.distanceToPoint(camera.position);
        if (g.meshes) {
          if (d > BEHIND) { for (const { mesh } of g.meshes) { object.remove(mesh); mesh.geometry.dispose(); } g.meshes = null; } else show(g.meshes, camera);
        } else if (d < least) { least = d; next = g; }
      }
      // One that is half made is finished first, unless the view has jumped to another place.
      if (busy && (busy.g.box.distanceToPoint(camera.position) > BEHIND)) { busy = null; lawns.clear(); chunks.clear(); }
      if (!busy && next) busy = { g: next, work: all(next) };
      if (!busy) return;
      const till = performance.now() + (least < 30 ? 1e4 : least < 130 ? 12 : 1.5);
      while (busy && performance.now() < till) step();
    },
  };
}

/** Adds to a material's shader after ctx.patch has had its say. */
function extend(m: THREE.Material, name: string, change: (s: THREE.WebGLProgramParametersWithUniforms) => void): void {
  const before = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = (s, r) => { before.call(m, s, r); change(s); };
  m.customProgramCacheKey = () => `${key.call(m)}|yard ${name}`;
}

/** Mown grass, a metre grid lying on the terrain. Each corner knows how far it is from paving, walls and the fence. */
class Lawn {
  private pos = decimals(); private nor = decimals(); private uv = decimals(); private col = decimals(); private edge = decimals(); private idx = counts();
  /** `fade` below 1 lets the edge thin out where no fence marks it. */
  lay(poly: P2[], heightAt: WorldContext['heightAt'], proud: (e: number, n: number) => boolean, fade: number, room: (e: number, n: number) => number, lush: number, hue: number): void {
    const x0 = Math.floor(Math.min(...poly.map((q) => q[0]))) - 1, x1 = Math.ceil(Math.max(...poly.map((q) => q[0]))) + 1, y0 = Math.floor(Math.min(...poly.map((q) => q[1]))) - 1, y1 = Math.ceil(Math.max(...poly.map((q) => q[1]))) + 1, W = x1 - x0 + 1, H = y1 - y0 + 1;
    const d = new Float64Array(W * H), id = new Int32Array(W * H).fill(-1);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const e = x0 + i, n = y0 + j, f = within(poly, e, n); d[j * W + i] = f < -1.5 ? -2 : Math.min(f * (f > 0 ? fade : 1) + 0.1, room(e, n)); }
    const indoors = (k: number) => d[k] === INDOORS;
    const tops = new Float32Array(W * H).fill(NaN), top = (i: number, j: number): number => { const k = j * W + i; return Number.isNaN(tops[k]!) ? (tops[k] = heightAt(x0 + i, y0 + j)) : tops[k]!; };
    const vert = (i: number, j: number): number => {
      const k = j * W + i;
      if (id[k]! >= 0) return id[k]!;
      const e = x0 + i, n = y0 + j, h = top(i, j), x = Math.min(W - 1, i + 1), z = Math.min(H - 1, j + 1), a = top(x, j) - h, b = top(i, z) - h, y = proud(e, n) ? Math.max(h, top(x, j), top(Math.max(0, i - 1), j), top(i, z), top(i, Math.max(0, j - 1))) : h, l = Math.hypot(a, b, 1), t = lush * (0.92 + 0.08 * Math.sin(e * 0.37 + n * 0.21) + 0.06 * Math.sin(e * 0.11 - n * 0.29));
      this.pos.push(e, y + 0.055, -n);
      this.nor.push(-a / l, 1 / l, b / l);
      this.uv.push(e, n);
      this.col.push(t * (0.9 + hue * 0.35), t, t * (0.95 - hue * 0.2));
      this.edge.push(d[k]!);
      return (id[k] = this.edge.length - 1);
    };
    for (let j = 0; j + 1 < H; j++) for (let i = 0; i + 1 < W; i++) {
      const k = j * W + i;
      if (Math.max(d[k]!, d[k + 1]!, d[k + W]!, d[k + W + 1]!) <= 0 || (indoors(k) && indoors(k + 1) && indoors(k + W) && indoors(k + W + 1))) continue;
      const a = vert(i, j), b = vert(i + 1, j), c = vert(i, j + 1), e = vert(i + 1, j + 1);
      this.idx.push(a, b, e, a, e, c); // split the way the terrain is
    }
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.all, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor.all, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv.all, 2));
    g.setAttribute('color', new THREE.BufferAttribute(this.col.all, 3));
    g.setAttribute('aEdge', new THREE.BufferAttribute(this.edge.all, 1));
    g.setIndex(new THREE.BufferAttribute(this.pos.length / 3 > 65535 ? this.idx.all : Uint16Array.from(this.idx.all), 1));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    this.pos = decimals(); this.nor = decimals(); this.uv = decimals(); this.col = decimals(); this.edge = decimals(); this.idx = counts(); // done with
    return g;
  }
}

// ---------------------------------------------------------------- pieces

/** Lumpy closed skin around an upright axis; `radius` by height 0..1. */
function hull(b: Buf, o: V3, radius: (t: number) => number, high: number, sides: number, rows: number, c: RGB, rnd: () => number, rough = 0.14, stretch = 1): void {
  const i0 = b.pos.length / 3, P: V3[] = [];
  const wob = Array.from({ length: (rows + 1) * sides }, () => 1 + (rnd() - 0.5) * 2 * rough);
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= sides; i++) { const t = j / rows, a = (i / sides) * Math.PI * 2, r = Math.max(0.01, radius(t)) * wob[j * sides + (i % sides)]!; P.push([o[0] + Math.cos(a) * r, o[1] + t * high, o[2] + Math.sin(a) * r]); }
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= sides; i++) {
    const t = j / rows, a = (i / sides) * Math.PI * 2, r0 = radius(Math.max(0, t - 0.08)), r1 = radius(Math.min(1, t + 0.08)), s = (r0 - r1) / (0.16 * high), l = Math.hypot(1, s);
    b.vert(P[j * (sides + 1) + i]!, [Math.cos(a) / l, s / l, Math.sin(a) / l], (i / sides) * radius(0.4) * 6, t * high * stretch, mul(c, 0.6 + 0.4 * Math.min(1, t * 2.2)));
    if (j && i) { const k = i0 + j * (sides + 1) + i, m = k - sides - 1; b.idx.push(m - 1, k, m, m - 1, k - 1, k); }
  }
}

/** One sprig standing out from a bush. `lift` tips it upward; `cell` is the picture. */
function card(b: Buf, p: V3, out: V3, lift: number, w: number, h: number, cell: number, c: RGB, rnd: () => number): void {
  const l = Math.hypot(...out) || 1, n: V3 = [out[0] / l, out[1] / l, out[2] / l], a = Math.atan2(n[2], n[0]) + (rnd() - 0.5) * 1.5, tilt = lift + (rnd() - 0.5) * 0.5;
  const up: V3 = [Math.cos(a) * Math.cos(tilt), Math.sin(tilt), Math.sin(a) * Math.cos(tilt)], side: V3 = [-Math.sin(a), (rnd() - 0.5) * 0.5, Math.cos(a)], u0 = (cell + 0.02) / 4, u1 = (cell + 0.98) / 4, flip = rnd() < 0.5;
  const at = (s: number, t: number): V3 => [p[0] + side[0] * w * s + up[0] * h * t, p[1] + side[1] * w * s + up[1] * h * t, p[2] + side[2] * w * s + up[2] * h * t];
  b.poly([at(-0.5, -0.45), at(0.5, -0.45), at(0.5, 0.55), at(-0.5, 0.55)], n, flip ? [[u1, 0], [u0, 0], [u0, 1], [u1, 1]] : [[u0, 0], [u1, 0], [u1, 1], [u0, 1]], [mul(c, 0.8), mul(c, 0.8), mul(c, 1.1), mul(c, 1.1)]);
}

function hedge(buf: (m: Mat) => Buf, f: Frame, len: number, high: number, half: number, tone: number, rnd: () => number, ends = ''): void {
  const N = Math.max(1, Math.round(len / 0.33)), V = 5, b = buf('leaf');
  const ring = (c: number) => { const o = f.p((c / N) * len, 0, 0); return Array.from({ length: V * 2 + 3 }, (_, m): P2 => { const j = seeded(Math.floor(o[0] * 9 + 0.0137) * 7 + Math.floor(o[2] * 9 + 0.0137) * 3 + m * 31)() * 0.09, up = m <= V ? m / V : m === V + 1 ? 1 : (2 * V + 2 - m) / V; return m <= V ? [half + j - up * 0.05, up * high] : m === V + 1 ? [0, high + j] : [-half - j + up * 0.05, up * high]; }); };
  let A = ring(0);
  for (let c = 0; c < N; c++) {
    const u0 = (c / N) * len, u1 = ((c + 1) / N) * len, B = ring(c + 1);
    for (let m = 0; m + 1 < A.length; m++) {
      const [w0, v0] = A[m]!, [w1, v1] = A[m + 1]!, [w2, v2] = B[m + 1]!, [w3, v3] = B[m]!, l = Math.hypot(v1 - v0, w0 - w1) || 1, t = tone * 1.15 * (0.62 + 0.38 * Math.min(1, v0 / 0.8));
      b.poly([f.p(u0, v0 - 0.05, w0), f.p(u1, v3 - 0.05, w3), f.p(u1, v2 - 0.05, w2), f.p(u0, v1 - 0.05, w1)], [(f.w[0] * (v1 - v0)) / l, (w0 - w1) / l, (f.w[2] * (v1 - v0)) / l], [[u0, v0 - w0], [u1, v3 - w3], [u1, v2 - w2], [u0, v1 - w1]], [t, t, t * 0.9]);
    }
    for (let k = 0; k < 7; k++) { const s = rnd() < 0.5 ? 1 : -1, v = Math.pow(rnd(), 0.6) * high, w = k < 4 ? (rnd() * 2 - 1) * half : s * half, y = k < 4 ? high : v, q = tone * (0.75 + rnd() * 0.45); card(buf('cards'), f.p(u0 + rnd() * (u1 - u0), y - 0.03, w), [f.w[0] * s * (k < 4 ? 0.2 : 1), k < 4 ? 1 : 0.3, f.w[2] * s * (k < 4 ? 0.2 : 1)], 0.9, 0.2, 0.2, 2, [q, q, q * 0.85], rnd); }
    if ((c === 0 && ends.includes('l')) || (c === N - 1 && ends.includes('r'))) { const r = !(c === 0 && ends.includes('l')), E = r ? B : A, u = r ? u1 : 0, pts = E.map(([w, v]) => f.p(u, v - 0.05, w)), n: V3 = r ? f.u : [-f.u[0], 0, -f.u[2]]; b.poly(r ? pts : pts.reverse(), n, (E === B ? E : [...E].reverse()).map(([w, v]): P2 => [w, v]), [tone, tone, tone * 0.9]); }
    A = B;
  }
}

/** One length of fence, its post at the left end and, when it is the last, at the right one too. Frame: along, up, outward. */
function panel(buf: (m: Mat) => Buf, f: Frame, len: number, kind: FenceKind, look: Look, rnd: () => number, first: boolean, last: boolean): void {
  const ends = last ? [0, len] : [0], plain = buf('plain'), timber = buf('timber');
  if (kind === 'hedge') return hedge(buf, f, len, look.high + 0.15, 0.4, 0.95, rnd, (first ? 'l' : '') + (last ? 'r' : ''));
  if (kind === 'mesh' || kind === 'pillars') {
    const wall = kind === 'pillars', y0 = wall ? 0.42 : 0.2, y1 = wall ? 1.72 : look.high, t = wall ? 0.1 : 0.06;
    box(buf('stone'), f, 0, len, -0.45, y0, -t, t, wall ? mul(look.stone, 0.92) : mul(CONC, 0.9 + rnd() * 0.15), 'dlr');
    if (wall) for (let k = 0, h = (y1 - y0 - 0.06) / 7; k < 7; k++) for (const [w, d] of [[0.018, 1], [-0.004, -1]] as const) lath(plain, f, 0.05, len - 0.05, y0 + 0.06 + k * h, y0 + 0.06 + (k + 1) * h - 0.05, w, mul(look.board, 0.92 + rnd() * 0.16), d, 0);
    else buf('wire').poly([f.p(0, y0 + 0.04, 0), f.p(len, y0 + 0.04, 0), f.p(len, y1, 0), f.p(0, y1, 0)], f.w, [[0, 0], [len, 0], [len, y1 - y0], [0, y1 - y0]], look.wire);
    for (const u of ends) {
      if (wall) { box(buf('stone'), f, u - 0.19, u + 0.19, -0.45, 1.86, -0.19, 0.19, look.stone, 'd'); box(plain, f, u - 0.23, u + 0.23, 1.86, 1.93, -0.23, 0.23, mul(CONC, 0.8), ''); }
      else box(plain, f, u - 0.025, u + 0.025, 0, y1 + 0.05, -0.03, 0.03, look.wire, 'd');
    }
    return;
  }
  for (const u of ends) box(plain, f, u - 0.035, u + 0.035, -0.4, (kind === 'screen' ? 1.95 : look.high) + 0.02, -0.09, -0.02, kind === 'timber' ? hex('#4b3a2c') : GRAPHITE, 'd');
  if (kind === 'timber') {
    for (const v of [0.35, look.high - 0.25]) box(timber, f, 0, len, v, v + 0.07, -0.02, 0.015, mul(look.wood, 0.8), 'lr');
    const n = Math.round(len / 0.135);
    for (let k = 0; k < n; k++) { const u = ((k + 0.5) / n) * len, c = mul(look.wood, 0.85 + rnd() * 0.3), top = look.high + (rnd() - 0.5) * 0.02; for (const [w, d] of [[0.04, 1], [0.014, -1]] as const) lath(timber, f, u - 0.045, u + 0.045, 0.1, top, w, c, d, k * 0.31); }
  } else if (kind === 'slats') {
    const n = 11, h = (look.high - 0.08) / n;
    for (let k = 0; k < n; k++) for (const [w, d] of [[0.02, 1], [-0.005, -1]] as const) lath(plain, f, 0.02, len - 0.02, 0.08 + k * h, 0.08 + (k + 1) * h - 0.022, w, mul(GRAPHITE, 0.95 + rnd() * 0.2), d, 0);
  } else if (kind === 'screen') {
    for (const v of [0.3, 1.6]) box(plain, f, 0, len, v, v + 0.05, -0.03, 0.0, GRAPHITE, 'lr');
    const n = Math.round(len / 0.085);
    for (let k = 0; k < n; k++) { const u = ((k + 0.5) / n) * len, c = mul(RAW, 0.8 + rnd() * 0.35); for (const [w, d] of [[0.03, 1], [0.002, -1]] as const) lath(timber, f, u - 0.028, u + 0.028, 0.05, 1.95, w, c, d, k * 0.17); }
  } else {
    for (const v of [0.18, look.high - 0.14]) box(plain, f, 0, len, v, v + 0.035, -0.02, 0.02, GRAPHITE, 'lr');
    const n = Math.round(len / 0.125);
    for (let k = 0; k < n; k++) { const u = ((k + 0.5) / n) * len; for (const [w, d] of [[0.009, 1], [-0.009, -1]] as const) lath(plain, f, u - 0.009, u + 0.009, 0.08, look.high, w, GRAPHITE, d, 0); }
  }
}

/** Flat board seen from one side: `d` is +1 for the outward face, -1 for the inward one. */
function lath(b: Buf, f: Frame, u0: number, u1: number, v0: number, v1: number, w: number, c: RGB, d: 1 | -1, grain: number): void {
  const p = [f.p(u0, v0, w), f.p(u1, v0, w), f.p(u1, v1, w), f.p(u0, v1, w)], uv: P2[] = [[grain, v0], [grain + u1 - u0, v0], [grain + u1 - u0, v1], [grain, v1]], cols = [mul(c, 0.7), mul(c, 0.7), c, c];
  if (d > 0) b.poly(p, f.w, uv, cols); else b.poly(p.reverse(), [-f.w[0], -f.w[1], -f.w[2]], uv.reverse(), cols.reverse());
}

/** Gate leaf across `len`, in the manner of the fence beside it, `w` metres in front of the fence line. */
function gate(buf: (m: Mat) => Buf, f: Frame, len: number, kind: FenceKind, look: Look, w: number): void {
  const plain = buf('plain'), g = f.at(0, 0, w), high = kind === 'pillars' ? 1.7 : look.high, c = kind === 'timber' ? hex('#4b3a2c') : kind === 'mesh' || kind === 'hedge' ? look.wire : GRAPHITE;
  const bar = (u0: number, u1: number, v0: number, v1: number) => box(plain, g, u0, u1, v0, v1, -0.025, 0.025, c, '');
  bar(0.06, len - 0.06, 0.08, 0.14); bar(0.06, len - 0.06, high - 0.06, high); bar(0.06, 0.12, 0.14, high - 0.06); bar(len - 0.12, len - 0.06, 0.14, high - 0.06);
  if (w === 0) for (const u of [0, len]) box(plain, f, u - 0.05, u + 0.05, -0.3, high + 0.08, -0.05, 0.05, c, 'd');
  if (kind === 'timber' || kind === 'screen') { const n = Math.max(3, Math.round((len - 0.24) / 0.135)); for (let k = 0; k < n; k++) { const u = 0.12 + ((k + 0.5) / n) * (len - 0.24); for (const d of [1, -1] as const) lath(buf('timber'), g, u - 0.045, u + 0.045, 0.14, high - 0.06, d * 0.01, kind === 'screen' ? RAW : look.wood, d, k * 0.3); } }
  else if (kind === 'slats') { const n = 9, h = (high - 0.2) / n; for (let k = 0; k < n; k++) for (const d of [1, -1] as const) lath(plain, g, 0.12, len - 0.12, 0.14 + k * h, 0.14 + (k + 1) * h - 0.025, d * 0.01, GRAPHITE, d, 0); }
  else { const n = Math.round(len / 0.125); for (let k = 1; k < n; k++) for (const d of [1, -1] as const) lath(plain, g, (k / n) * len - 0.009, (k / n) * len + 0.009, 0.14, high - 0.06, d * 0.009, c, d, 0); }
}

function shed(buf: (m: Mat) => Buf, at: P2, h: HousePlan, heightAt: WorldContext['heightAt'], rnd: () => number): void {
  const low = Math.min(...[[-1.2, -1.2], [1.2, -1.2], [1.2, 1.2], [-1.2, 1.2]].map(([a, b]) => heightAt(at[0] + a!, at[1] + b!))), hi = Math.max(heightAt(at[0] - 1, at[1] - 1), heightAt(at[0] + 1, at[1] + 1), heightAt(at[0], at[1])), s = rnd() < 0.5 ? 1 : -1;
  const f = Frame.facing(at[0], at[1], hi + 0.05, h.R.ax * s, h.R.ay * s), c = pick(rnd(), [hex('#8f897d', 1.6), hex('#7d5a3a', 1.6), hex('#6b7a68', 1.5), hex('#54504a', 1.6)]), w = 1.35, d = 1.05, t = buf('timber'), roof = pick(rnd(), [hex('#5a5e60'), hex('#4b3a34'), hex('#3c3f42')]);
  box(t, f, -w, w, low - hi - 0.3, 2.0, -d, d, c, 'td');
  for (const q of [-1, 1]) { const p = [f.p(q * w, 2, -d), f.p(q * w, 2, d), f.p(q * w, 2.45, 0)]; t.poly(q > 0 ? [p[1]!, p[0]!, p[2]!] : p, [f.u[0] * q, 0, f.u[2] * q], [[0, 2], [2 * d, 2], [d, 2.45]], c); }
  rect(t, f, -0.42, 0.42, 0.02, 1.8, d + 0.02, mul(c, 0.72));
  box(buf('plain'), f, 0.28, 0.33, 0.95, 1.05, d + 0.02, d + 0.06, GALV, 'b');
  const e = d + 0.22, y = 2.45 - (0.45 * e) / d;
  for (const q of [-1, 1]) for (const under of [0, 1]) { const p = [f.p(-w - 0.15, y + 0.05 - under * 0.05, q * e), f.p(w + 0.15, y + 0.05 - under * 0.05, q * e), f.p(w + 0.15, 2.5 - under * 0.05, 0), f.p(-w - 0.15, 2.5 - under * 0.05, 0)], up = (q > 0) !== (under > 0); buf('plain').poly(up ? p : p.reverse(), [f.w[0] * q * 0.4, under ? -0.9 : 0.9, f.w[2] * q * 0.4], [[0, 0], [1, 0], [1, 1], [0, 1]], mul(roof, under ? 0.6 : 1)); }
}

/** 240 litre wheeled bin. */
function wheelie(buf: (m: Mat) => Buf, f: Frame, c: RGB): void {
  const b = buf('plain'), lo = [0.21, 0.24], hi = [0.29, 0.34], ring = (r: number[], y: number): V3[] => [f.p(-r[0]!, y, r[1]!), f.p(r[0]!, y, r[1]!), f.p(r[0]!, y, -r[1]!), f.p(-r[0]!, y, -r[1]!)], A = ring(lo, 0.06), B = ring(hi, 0.97), n: V3[] = [f.w, f.u, [-f.w[0], 0, -f.w[2]], [-f.u[0], 0, -f.u[2]]];
  for (let k = 0; k < 4; k++) { const j = (k + 1) % 4; b.poly([A[k]!, A[j]!, B[j]!, B[k]!], n[k]!, [[0, 0], [1, 0], [1, 1], [0, 1]], [mul(c, 0.7), mul(c, 0.7), c, c]); }
  box(b, f, -0.31, 0.31, 0.95, 1.0, -0.36, 0.36, mul(c, 1.15), '');
  box(b, f, -0.29, 0.29, 1.0, 1.05, -0.33, 0.3, mul(c, 1.1), 'd');
  box(b, f, -0.26, 0.26, 0.98, 1.02, -0.42, -0.38, mul(c, 0.9), '');
  for (const s of [-1, 1]) { const p = f.p(s * 0.24, 0.1, -0.26), q = f.p(s * 0.3, 0.1, -0.26); tube(b, [p, q], 0.1, 10, hex('#141414'), true); }
}

/** 1100 litre street container on four castors. */
function container(buf: (m: Mat) => Buf, f: Frame, c: RGB): void {
  const b = buf('plain');
  // front and back lean outward toward the lid
  b.poly([f.p(-0.64, 0.24, 0.4), f.p(0.64, 0.24, 0.4), f.p(0.68, 1.12, 0.52), f.p(-0.68, 1.12, 0.52)], f.w, [[0, 0], [1, 0], [1, 1], [0, 1]], [mul(c, 0.7), mul(c, 0.7), c, c]);
  b.poly([f.p(0.64, 0.24, -0.42), f.p(-0.64, 0.24, -0.42), f.p(-0.68, 1.12, -0.52), f.p(0.68, 1.12, -0.52)], [-f.w[0], 0, -f.w[2]], [[0, 0], [1, 0], [1, 1], [0, 1]], c);
  for (const s of [-1, 1]) {
    const p = [f.p(s * 0.64, 0.24, 0.4), f.p(s * 0.64, 0.24, -0.42), f.p(s * 0.68, 1.12, -0.52), f.p(s * 0.68, 1.12, 0.52)];
    b.poly(s > 0 ? p : p.reverse(), [f.u[0] * s, 0, f.u[2] * s], [[0, 0], [1, 0], [1, 1], [0, 1]], mul(c, 0.85));
    box(b, f, s * 0.7 - 0.02, s * 0.7 + 0.02, 0.96, 1.01, -0.3, 0.3, GALV, '');
    for (const w of [-0.32, 0.32]) tube(b, [f.p(s * 0.5 - 0.03, 0.1, w), f.p(s * 0.5 + 0.03, 0.1, w)], 0.1, 10, hex('#161616'), true);
  }
  for (const u of [-0.45, 0, 0.45]) box(b, f, u - 0.03, u + 0.03, 0.4, 1.05, 0.4, 0.51, mul(c, 0.9), 'bd');
  const arc = 5; // rounded lid
  for (let k = 0; k < arc; k++) {
    const a0 = (k / arc) * Math.PI, a1 = ((k + 1) / arc) * Math.PI, q = (a: number, u: number) => f.p(u, 1.12 + Math.sin(a) * 0.24, Math.cos(a) * 0.55), m = (a0 + a1) / 2;
    b.poly([q(a0, -0.7), q(a0, 0.7), q(a1, 0.7), q(a1, -0.7)], [f.w[0] * Math.cos(m), Math.sin(m), f.w[2] * Math.cos(m)], [[0, 0], [1, 0], [1, 1], [0, 1]], mul(c, 1.12));
  }
  for (const s of [-1, 1]) { const pts = Array.from({ length: arc + 1 }, (_, k) => f.p(s * 0.7, 1.12 + Math.sin((k / arc) * Math.PI) * 0.24, Math.cos((k / arc) * Math.PI) * 0.55)); b.poly(s > 0 ? pts : pts.reverse(), [f.u[0] * s, 0, f.u[2] * s], pts.map((): P2 => [0, 0]), c); }
}

// ---------------------------------------------------------------- textures

function leafTexture(): THREE.Texture {
  const [c, g] = canvas(512, 512), rnd = seeded(12); // 0.8 m of clipped green
  g.fillStyle = '#141d0b';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 5200; i++) {
    const k = i / 5200, x = rnd() * 512, y = rnd() * 512, a = rnd() * 3.2;
    g.fillStyle = `rgb(${34 + k * 46 + rnd() * 18},${52 + k * 58 + rnd() * 18},${18 + k * 20})`;
    for (const dx of [-512, 0, 512]) for (const dy of [-512, 0, 512]) if (Math.abs(x + dx - 256) < 275 && Math.abs(y + dy - 256) < 275) { g.beginPath(); g.ellipse(x + dx, y + dy, 10, 5, a, 0, 7); g.fill(); }
  }
  return canvasTexture(c, true, 0.8);
}

/** Four pictures side by side: thuja spray, pine shoot, leafy twig, pale leafy twig with a few blossoms. */
function sprigs(): THREE.Texture {
  const S = 512, [c, g] = canvas(S * 4, S), rnd = seeded(23), rgb = (r: number, gg: number, b: number) => `rgb(${r | 0},${gg | 0},${b | 0})`;
  g.fillStyle = 'rgba(70,92,44,0.004)';
  g.fillRect(0, 0, S * 4, S);
  g.lineCap = 'round';
  const cell = (k: number, draw: () => void) => { g.save(); g.beginPath(); g.rect(k * S + 4, 4, S - 8, S - 8); g.clip(); g.translate(k * S + S / 2, S - 8); draw(); g.restore(); };
  // thuja: flat fans of scaly twigs
  cell(0, () => {
    const spray = (x: number, y: number, a: number, len: number) => {
      for (let i = 0; i < 15; i++) for (const side of [-1, 1]) {
        const t = 0.08 + (i / 15) * 0.92, px = x + Math.sin(a) * len * t, py = y - Math.cos(a) * len * t, d = a + side * (0.5 + rnd() * 0.25), l = (1 - t * 0.72) * len * 0.3 * (0.8 + rnd() * 0.4), v = 62 + t * 34 + rnd() * 20;
        g.strokeStyle = rgb(v * 0.74, v * 1.1, v * 0.42);
        g.lineWidth = 11 - t * 4;
        g.beginPath(); g.moveTo(px, py); g.quadraticCurveTo(px + Math.sin(d) * l * 0.6, py - Math.cos(d) * l * 0.6, px + Math.sin((d + a) / 2) * l, py - Math.cos((d + a) / 2) * l); g.stroke();
      }
    };
    for (let i = 0; i < 6; i++) spray((i - 2.5) * 26, -rnd() * 40, (i / 5 - 0.5) * 1.15 + (rnd() - 0.5) * 0.12, 330 + rnd() * 120);
  });
  // mountain pine: bottle brush of needles
  cell(1, () => {
    for (let b = 0; b < 5; b++) {
      const a = (b / 4 - 0.5) * 1.5, L = 300 + rnd() * 110;
      for (let i = 0; i < 230; i++) {
        const t = Math.pow(rnd(), 0.8), px = Math.sin(a) * L * t, py = -20 - Math.cos(a) * L * t, d = a + (rnd() - 0.5) * 2.2 * (1.15 - t * 0.5), l = 62 + rnd() * 50, v = 58 + rnd() * 62;
        g.strokeStyle = rgb(v * 0.78, v * 1.05, v * 0.55);
        g.lineWidth = 4.2;
        g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.sin(d) * l, py - Math.cos(d) * l); g.stroke();
      }
    }
  });
  const leaves = (n: number, size: number, tone: (v: number) => string) => {
    for (let b = 0; b < 6; b++) {
      const a = (b / 5 - 0.5) * 1.7, L = 260 + rnd() * 170;
      g.strokeStyle = '#4a4030'; g.lineWidth = 5;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.sin(a) * L, -Math.cos(a) * L); g.stroke();
      for (let i = 0; i < n; i++) {
        const t = 0.18 + (i / n) * 0.85, s = i % 2 ? 1 : -1, d = a + s * (0.5 + rnd() * 0.7), l = size * (0.8 + rnd() * 0.45), x = Math.sin(a) * L * t, y = -Math.cos(a) * L * t, cx = x + Math.sin(d) * l * 0.55, cy = y - Math.cos(d) * l * 0.55;
        g.fillStyle = tone(rnd());
        g.beginPath(); g.ellipse(cx, cy, l * 0.27, l * 0.52, d, 0, 7); g.fill();
        g.strokeStyle = 'rgba(200,215,150,.35)'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.sin(d) * l, y - Math.cos(d) * l); g.stroke();
      }
    }
  };
  cell(2, () => leaves(15, 78, (v) => rgb(58 + v * 46, 88 + v * 52, 34 + v * 22)));
  cell(3, () => {
    leaves(15, 66, (v) => rgb(92 + v * 50, 112 + v * 48, 52 + v * 24));
    for (let i = 0; i < 7; i++) { const x = (rnd() - 0.5) * 380, y = -130 - rnd() * 330; g.fillStyle = 'rgb(214,205,190)'; for (let k = 0; k < 16; k++) { g.beginPath(); g.arc(x + (rnd() - 0.5) * 52, y + (rnd() - 0.5) * 44, 8, 0, 7); g.fill(); } }
  });
  return canvasTexture(c, true);
}

function lawnTexture(): THREE.Texture {
  const S = 768, [c, g] = canvas(S, S), rnd = seeded(31); // 1.8 m of short grass seen from above
  g.fillStyle = '#3e5426';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 28000; i++) {
    const x = rnd() * S, y = rnd() * S, a = rnd() * 6.28, l = 7 + rnd() * 15, k = i / 28000, v = 0.55 + k * 0.45 + (rnd() - 0.5) * 0.35, dry = rnd() < 0.08;
    g.strokeStyle = dry ? `rgb(${150 * v},${138 * v},${82 * v})` : `rgb(${(78 + rnd() * 26) * v},${(118 + rnd() * 18) * v},${(48 + rnd() * 14) * v})`;
    g.lineWidth = 1.6;
    const dx = Math.cos(a) * l, dy = Math.sin(a) * l;
    for (const ox of x + dx > S || x + dx < 0 ? [0, x + dx > S ? -S : S] : [0]) for (const oy of y + dy > S || y + dy < 0 ? [0, y + dy > S ? -S : S] : [0]) { g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + dx, y + oy + dy); g.stroke(); }
  }
  return canvasTexture(c, true, 1.8);
}

function wireTexture(): THREE.Texture {
  const [c, g] = canvas(256, 256); // 0.4 m of 50 x 200 mm welded mesh, coloured by the vertices
  g.fillStyle = 'rgba(255,255,255,.01)';
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#ffffff';
  for (let x = 0; x < 256; x += 32) g.fillRect(x, 0, 4, 256);
  for (let y = 0; y < 256; y += 128) g.fillRect(0, y, 256, 6);
  return canvasTexture(c, true, 0.4);
}

function paverTexture(): THREE.Texture {
  const [c, g] = canvas(512, 512), rnd = seeded(3); // 1.6 m, 0.2 x 0.1 m concrete pavers
  g.fillStyle = '#5b5852';
  g.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 16; y++) for (let x = -1; x < 8; x++) {
    const t = 128 + rnd() * 26;
    g.fillStyle = `rgb(${t + 4},${t},${t - 6})`;
    g.fillRect(x * 64 + (y % 2) * 32 + 1.5, y * 32 + 1.5, 61, 29);
    if (x === -1 && y % 2) g.fillRect(7 * 64 + 32 + 1.5, y * 32 + 1.5, 61, 29);
  }
  for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${rnd() > 0.5 ? '255,250,240' : '30,28,24'},${rnd() * 0.12})`; g.fillRect(rnd() * 512, rnd() * 512, 2, 2); }
  return canvasTexture(c, true, 1.6);
}
