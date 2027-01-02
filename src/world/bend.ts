/**
 * The loop is a line of points about two metres apart. In a sharp corner that is too coarse for what is painted on the road or stands beside it: one
 * would see the points. There the ribbon of asphalt follows a smooth curve through them, with a row at least every half metre.
 */
import type { Route, RoutePoint } from '../ride/route';

/** From how many degrees of turning between two points on, and how many rows then take the place of one. */
const SHARP = 2.2, PARTS = 4;

/** Whether the loop bends sharply between point `i` and the next. */
export function sharp(route: Route, i: number): boolean {
  const { x, n } = route.data, p = [-1, 0, 1, 2].map((k) => route.wrapIndex(i + k)), way = [0, 1, 2].map((k) => Math.atan2(n[p[k + 1]!]! - n[p[k]!]!, x[p[k + 1]!]! - x[p[k]!]!));
  const turn = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))) * (180 / Math.PI);
  return Math.max(turn(way[0]!, way[1]!), turn(way[1]!, way[2]!)) > SHARP;
}

/** Where the rows of a ribbon are from point `start` over `steps` more: numbers of points, with those between two in a corner. */
export function rowsOf(route: Route, start: number, steps: number): number[] {
  const out: number[] = [];
  for (let i = start; i < start + steps; i++) { out.push(i); if (sharp(route, i)) for (let k = 1; k < PARTS; k++) out.push(i + k / PARTS); }
  out.push(start + steps);
  return out;
}

/** The place at row `f` (a number of a point, or between two) on a smooth curve through the points, and which way that curve runs. */
export function curved(route: Route, f: number): RoutePoint {
  const i = Math.floor(f), t = f - i, { x, n, z } = route.data, [a, b, c, d] = [-1, 0, 1, 2].map((k) => route.wrapIndex(i + k)) as [number, number, number, number];
  const on = (v: ArrayLike<number>) => v[b]! + 0.5 * t * (v[c]! - v[a]! + t * (2 * v[a]! - 5 * v[b]! + 4 * v[c]! - v[d]! + t * (3 * (v[b]! - v[c]!) + v[d]! - v[a]!)));
  const way = (v: ArrayLike<number>) => 0.5 * (v[c]! - v[a]!) + t * (2 * v[a]! - 5 * v[b]! + 4 * v[c]! - v[d]!) + 1.5 * t * t * (3 * (v[b]! - v[c]!) + v[d]! - v[a]!);
  const dx = way(x), dn = way(n), l = Math.hypot(dx, dn) || 1;
  return { x: on(x), n: on(n), z: z[b]! + (z[c]! - z[b]!) * t, dx: dx / l, dn: dn / l };
}

/**
 * On the inner side of a corner sharper than the road is wide the rows would cross each other. The edge of the asphalt has a corner there: all rows that
 * run past it end in that corner. `edge`: the ends of the rows, [east, north]; changed in place.
 */
export function mitred(edge: [number, number][], way: RoutePoint[]): void {
  for (let r = 0; r + 1 < edge.length; r++) {
    const back = (k: number) => (edge[k + 1]![0] - edge[k]![0]) * way[k]!.dx + (edge[k + 1]![1] - edge[k]![1]) * way[k]!.dn < 0;
    if (!back(r)) continue;
    let e = r;
    while (e + 2 < edge.length && back(e + 1)) e++;
    // Where the edge before the corner meets the edge behind it.
    let hit: [number, number, number, [number, number]] | null = null;
    for (let i = r - 1; i >= Math.max(0, r - 40) && !hit; i--) for (let j = e + 1; j < Math.min(edge.length - 1, e + 40); j++) {
      const [a, b, c, d] = [edge[i]!, edge[i + 1]!, edge[j]!, edge[j + 1]!], ux = b[0] - a[0], un = b[1] - a[1], vx = d[0] - c[0], vn = d[1] - c[1], det = ux * vn - un * vx;
      if (Math.abs(det) < 1e-9) continue;
      const t = ((c[0] - a[0]) * vn - (c[1] - a[1]) * vx) / det, w = ((c[0] - a[0]) * un - (c[1] - a[1]) * ux) / det;
      if (t >= 0 && t <= 1 && w >= 0 && w <= 1) { hit = [i, j, t, [a[0] + ux * t, a[1] + un * t]]; break; }
    }
    if (hit) for (let k = hit[0] + 1; k <= hit[1]; k++) edge[k] = [...hit[3]];
    r = hit ? hit[1] : e;
  }
}
