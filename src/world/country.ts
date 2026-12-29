/**
 * What stands along a country road: guard rails, power lines, a water tower and a mast. Loaded only for the map that has them.
 * Where each of them stands is worked out by tools/loop/roadside.py.
 */
import { Frame, box, hex, seeded, tube, type Buf, type RGB } from './buildings';
import { onPhone } from './device';
import type { WorldContext } from './types';

type P2 = [number, number]; // east, north
type V3 = [number, number, number];

const STEEL = hex('#8b8f90'), GALV = hex('#a3a7a8'), CONCRETE = hex('#a29d92'), WIRE = hex('#2b2d2e'), GLASS = hex('#5a3420'), PINE = hex('#4b4038'), WHITE = hex('#e6e6e2');

// ---------------------------------------------------------------- power lines

/** The poles of one line and the wires between them. `kv`: thousands of volts, `cables`: how many wires it has. */
export function powerLine(ctx: WorldContext, metal: Buf, solid: Buf, cable: Buf, [kv, cables, row]: [number, number, P2[]]): void {
  const TOP = kv >= 100 ? 27 : kv >= 30 ? 16.5 : 10, double = cables > 3;
  const hang = row.map((p, i) => {
    const a = row[Math.max(0, i - 1)]!, b = row[Math.min(row.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, t: P2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    const y = ctx.heightAt(p[0], p[1]), f = Frame.facing(p[0], p[1], y, t[0], t[1]);
    /** Where the wires hang: [height, metres to the side]. */
    const at: P2[] = kv >= 100 ? (double ? [17.5, 21, 24.5].flatMap((v, k): P2[] => [-1, 1].map((s): P2 => [v, s * [3.6, 4.6, 3.2][k]!])) : [[17.5, -4], [17.5, 4], [21.5, 3]])
      : kv >= 30 ? [[12.2, -2.1], [12.2, 2.1], [14.8, 1.6]] : [[9.6, -0.7], [9.6, 0.7], [10.15, 0]];
    if (kv >= 100) {
      const half = (v: number) => (v < 16 ? 2.1 - (v / 16) * 1.45 : 0.65 - ((v - 16) / (TOP - 16)) * 0.5), bar = (u0: number, v0: number, w0: number, u1: number, v1: number, w1: number, r: number) => tube(metal, [f.p(u0, v0, w0), f.p(u1, v1, w1)], r, 4, STEEL);
      const levels = [-0.4, 3.6, 7, 10, 12.7, 15, 17.5, 19.2, 21, 22.8, 24.5, TOP];
      for (let k = 0; k + 1 < levels.length; k++) {
        const v0 = levels[k]!, v1 = levels[k + 1]!, h0 = half(v0), h1 = half(v1);
        for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
          const x2 = -z, z2 = x; // the next corner round
          bar(x * h0, v0, z * h0, x * h1, v1, z * h1, 0.07);
          bar(x * h0, v0, z * h0, x2 * h1, v1, z2 * h1, 0.035);
          if (onPhone()) continue; // from the road nobody misses the other half of the braces
          bar(x2 * h0, v0, z2 * h0, x * h1, v1, z * h1, 0.035);
          bar(x * h1, v1, z * h1, x2 * h1, v1, z2 * h1, 0.03);
        }
      }
      for (const [v, u] of at) { const k = Math.sign(u), h = half(v); for (const z of [-1, 1]) { bar(k * h, v, z * h, u, v + 0.05, 0, 0.045); bar(k * h, v + 1.5, z * h * 0.9, u, v + 0.05, 0, 0.035); } bar(u, v, 0, u, v - 1.5, 0, 0.055); }
      return [f.p(0, TOP, 0), ...at.map(([v, u]) => f.p(u, v - 1.5, 0))];
    }
    if (kv >= 30) {
      // A round pole of spun concrete with three steel arms.
      tube(solid, [f.p(0, -0.4, 0), f.p(0, TOP * 0.55, 0), f.p(0, TOP, 0)], [0.27, 0.22, 0.16], 9, CONCRETE, true);
      for (const [v, u] of at) { tube(solid, [f.p(0, v + 0.35, 0), f.p(u, v, 0)], 0.05, 5, STEEL); tube(solid, [f.p(u, v, 0), f.p(u, v - 0.75, 0)], 0.05, 6, GLASS); }
      return [f.p(0, TOP, 0), ...at.map(([v, u]) => f.p(u, v - 0.75, 0))];
    }
    tube(solid, [f.p(0, -0.4, 0), f.p(0, TOP, 0)], [0.16, 0.1], 8, CONCRETE, true);
    box(solid, f, -0.8, 0.8, 9.3, 9.38, -0.05, 0.05, STEEL);
    for (const [v, u] of at) tube(solid, [f.p(u, v - 0.2, 0), f.p(u, v, 0)], [0.05, 0.03], 6, GLASS, true);
    return at.map(([v, u]) => f.p(u, v, 0));
  });
  for (let i = 0; i + 1 < hang.length; i++) hang[i]!.forEach((p, k) => {
    const q = hang[i + 1]![k]!, l = Math.hypot(q[0] - p[0], q[2] - p[2]), guard = kv >= 30 && !k, sag = Math.min(guard ? 3.5 : 5.5, l * l * (guard ? 4e-5 : 6e-5)), n = 16;
    tube(cable, Array.from({ length: n + 1 }, (_, j): V3 => { const u = j / n; return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u - 4 * sag * u * (1 - u), p[2] + (q[2] - p[2]) * u]; }), guard ? 0.014 : 0.02, 3, WIRE);
  });
}

// ---------------------------------------------------------------- guard rails

/** A wave of steel on posts, `line` along its middle. It faces the road, wherever that is. */
export function guardRail(ctx: WorldContext, metal: Buf, line: P2[]): void {
  const run = [0]; line.forEach((q, k) => { if (k) run.push(run[k - 1]! + Math.hypot(q[0] - line[k - 1]![0], q[1] - line[k - 1]![1])); });
  const total = run.at(-1)!, n = Math.max(1, Math.round(total / 2)), on = (d: number): P2 => { let k = 1; while (k < run.length - 1 && run[k]! < d) k++; const a = line[k - 1]!, b = line[k]!, t = (d - run[k - 1]!) / (run[k]! - run[k - 1]! || 1); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
  const { data } = ctx.route, mid = on(total / 2);
  let to: P2 = mid, least = Infinity;
  data.x.forEach((x, i) => { const d = Math.hypot(x - mid[0], data.n[i]! - mid[1]); if (d < least) { least = d; to = [x, data.n[i]!]; } });
  // The section, from below: metres towards the road, and up.
  const section: P2[] = [[0.02, 0.44], [0.08, 0.49], [0.08, 0.55], [0.02, 0.6], [0.08, 0.65], [0.08, 0.71], [0.02, 0.76]];
  const rows = Array.from({ length: n + 1 }, (_, k) => {
    const p = on((total * k) / n), a = on(Math.max(0, (total * k) / n - 1)), b = on(Math.min(total, (total * k) / n + 1)), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    let nx = -(b[1] - a[1]) / l, nn = (b[0] - a[0]) / l;
    if (nx * (to[0] - mid[0]) + nn * (to[1] - mid[1]) < 0) { nx = -nx; nn = -nn; }
    const y = ctx.heightAt(p[0], p[1]), f = Frame.facing(p[0], p[1], y, nx, nn), low = k === 0 || k === n ? 0.42 : 0; // its ends go down into the ground
    box(metal, f, -0.05, 0.05, -0.4, 0.72 - low, -0.1, -0.02, GALV, 'd');
    return section.map(([w, v]) => f.p(0, v - low, w));
  });
  for (let k = 0; k < n; k++) for (let i = 0; i + 1 < section.length; i++) {
    const a = rows[k]!, b = rows[k + 1]!, q: V3[] = [a[i]!, b[i]!, b[i + 1]!, a[i + 1]!], e = [q[1]![0] - q[0]![0], q[1]![1] - q[0]![1], q[1]![2] - q[0]![2]], h = [q[3]![0] - q[0]![0], q[3]![1] - q[0]![1], q[3]![2] - q[0]![2]];
    const nor: V3 = [e[1]! * h[2]! - e[2]! * h[1]!, e[2]! * h[0]! - e[0]! * h[2]!, e[0]! * h[1]! - e[1]! * h[0]!], l = Math.hypot(...nor) || 1, unit: V3 = [nor[0] / l, nor[1] / l, nor[2] / l], uv: P2[] = [[0, 0], [2, 0], [2, 0.1], [0, 0.1]];
    metal.poly(q, unit, uv, GALV);
    metal.poly([...q].reverse(), [-unit[0], -unit[1], -unit[2]], uv, GALV);
  }
}

/** The lighter rail between the road and a path: a hollow beam on posts four metres apart, one at every point of `line`. */
export function barrier(ctx: WorldContext, metal: Buf, line: P2[]): void {
  const at = line.map((p, k) => {
    const a = line[Math.max(0, k - 1)]!, b = line[Math.min(line.length - 1, k + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, y = ctx.heightAt(p[0], p[1]);
    return { p, y, u: [(b[0] - a[0]) / l, 0, -(b[1] - a[1]) / l] as V3 };
  });
  at.forEach(({ p, y, u }, k) => {
    const f = new Frame([p[0], y, -p[1]], u, [0, 1, 0]), next = at[k + 1], end = !k || !next;
    box(metal, f, -0.05, 0.05, -0.3, 0.6, -0.04, 0.04, GALV, 'td');
    if (end) box(metal, f, -0.06, 0.06, 0.55, 0.72, -0.05, 0.05, GALV);
    if (!next) return;
    const rise = (w: number, v: number, o: typeof next): V3 => [o.p[0] + -o.u[2] * w, o.y + v, -o.p[1] + o.u[0] * w];
    const ring: P2[] = [[-0.05, 0.58], [0.05, 0.58], [0.05, 0.72], [-0.05, 0.72]], me = { p, y, u };
    ring.forEach((q, i) => {
      const r = ring[(i + 1) % 4]!, n: V3 = i % 2 ? [-u[2] * (i === 1 ? 1 : -1), 0, u[0] * (i === 1 ? 1 : -1)] : [0, i ? 1 : -1, 0];
      metal.poly([rise(q[0], q[1], me), rise(q[0], q[1], next), rise(r[0], r[1], next), rise(r[0], r[1], me)], n, [[0, 0], [4, 0], [4, 0.1], [0, 0.1]], GALV);
    });
  });
}

// ---------------------------------------------------------------- tall and single things

/** The steel water tower of a village: a drum on a narrower stem, both filled with water. With a `colour` it is one of the small old ones, 12 m high and rusty. */
export function waterTower(solid: Buf, f: Frame, colour?: string): void {
  if (colour) {
    const rust: RGB = hex(colour), drum: RGB = hex(colour, 0.8);
    tube(solid, [f.p(0, -0.3, 0), f.p(0, 0.25, 0)], 1.2, 12, CONCRETE, true);
    tube(solid, [f.p(0, 0.25, 0), f.p(0, 8.2, 0)], 0.65, 16, rust);
    tube(solid, [f.p(0, 8.2, 0), f.p(0, 9, 0), f.p(0, 11.8, 0), f.p(0, 12.1, 0)], [0.65, 1.3, 1.3, 0.3], 16, drum, true);
    for (const u of [-0.22, 0.22]) tube(solid, [f.p(u, 0.6, 0.85), f.p(u, 8.2, 0.85), f.p(u, 9, 1.45), f.p(u, 12.2, 1.45)], 0.025, 4, rust);
    for (let v = 1; v < 8.2; v += 0.5) tube(solid, [f.p(-0.22, v, 0.85), f.p(0.22, v, 0.85)], 0.015, 4, rust);
    return tube(solid, [f.p(0.4, 11.95, 0), f.p(2.6, 12.05, 0)], 0.03, 4, rust);
  }
  const grey: RGB = hex('#9aa09e');
  tube(solid, [f.p(0, -0.3, 0), f.p(0, 0.5, 0)], 1.6, 14, CONCRETE, true);
  tube(solid, [f.p(0, 0.5, 0), f.p(0, 13.4, 0), f.p(0, 14.6, 0), f.p(0, 19.2, 0), f.p(0, 20.3, 0), f.p(0, 20.5, 0)], [0.62, 0.62, 1.55, 1.55, 0.35, 0.3], 18, grey, true);
  for (const u of [-0.22, 0.22]) tube(solid, [f.p(u, 1, 0.8), f.p(u, 13.4, 0.8), f.p(u, 14.6, 1.72), f.p(u, 19.4, 1.72)], 0.025, 4, STEEL);
  for (let v = 1.4; v < 13.2; v += 0.7) tube(solid, [f.p(-0.22, v, 0.8), f.p(0.22, v, 0.8)], 0.015, 4, STEEL);
}

/** A lattice mast with a few aerials, `high` metres. */
export function mast(metal: Buf, solid: Buf, f: Frame, high = 48): void {
  const n = Math.round(high / 3), half = (v: number) => 1.5 - (v / high) * 1.15, corners = [[-1, -0.58], [1, -0.58], [0, 1.15]] as const;
  for (let k = 0; k < n; k++) {
    const v0 = (high * k) / n, v1 = (high * (k + 1)) / n, h0 = half(v0), h1 = half(v1);
    corners.forEach(([x, z], i) => { const [x2, z2] = corners[(i + 1) % 3]!; tube(metal, [f.p(x * h0, v0, z * h0), f.p(x * h1, v1, z * h1)], 0.06, 4, STEEL); tube(metal, [f.p(x * h0, v0, z * h0), f.p(x2 * h1, v1, z2 * h1)], 0.03, 3, STEEL); tube(metal, [f.p(x * h1, v1, z * h1), f.p(x2 * h1, v1, z2 * h1)], 0.025, 3, STEEL); });
  }
  for (const [v, a] of [[high - 1.5, 0.4], [high - 1.5, 2.5], [high - 1.5, 4.6], [high - 6, 1.2], [high - 6, 3.6]] as const) { const o = f.p(Math.cos(a) * 0.8, v, Math.sin(a) * 0.8), g = Frame.facing(o[0], -o[2], o[1], Math.cos(a) * f.u[0] + Math.sin(a) * f.w[0], -(Math.cos(a) * f.u[2] + Math.sin(a) * f.w[2])); box(solid, g, -0.14, 0.14, -1, 1, 0, 0.12, WHITE); }
}

/** A carved oak post with a little roof, as they stand by Lithuanian roads. `cross`: with a cross on top. */
export function carving(wood: Buf, f: Frame, cross = false, seed = 1, colour = '#7a5b3c'): void {
  const r = seeded(seed), oak: RGB = hex(colour, 0.9 + r() * 0.3), high = 2.9 + r() * 0.7;
  tube(wood, [f.p(0, -0.3, 0), f.p(0, 0.5, 0), f.p(0, 0.6, 0), f.p(0, 1.5, 0), f.p(0, 1.6, 0), f.p(0, high, 0)], [0.24, 0.24, 0.19, 0.2, 0.25, 0.17], 10, oak, true);
  box(wood, f, -0.21, 0.21, high - 0.85, high - 0.1, 0.02, 0.24, PINE);
  for (const k of [-1, 1]) box(wood, new Frame(f.p(k * 0.17, high + 0.06, 0), [f.u[0] * 0.82, -k * 0.57, f.u[2] * 0.82], [f.u[0] * k * 0.57, 0.82, f.u[2] * k * 0.57]), -0.26, 0.26, 0, 0.05, -0.34, 0.34, oak);
  if (cross) { box(wood, f, -0.035, 0.035, high + 0.1, high + 0.85, -0.03, 0.03, oak); box(wood, f, -0.2, 0.2, high + 0.5, high + 0.57, -0.03, 0.03, oak); }
}
