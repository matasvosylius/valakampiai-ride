/**
 * Where the loop follows a path for bikes, everybody on a bike rides there, and the cars keep to the road beside it. Both count the same metres: a car
 * at 43000 m drives beside a bike at 43000 m. Where the path leaves the road and where it comes back to it, both are at the same place.
 */
import { Route } from './route';

/**
 * Such a stretch of the loop: `side` is where the path lies as one rides, 1 right of the road. `isles` is what lies along the middle of the cars' road, an
 * island or a lane for turning: half as wide as so many metres at each of these places, and evenly wider or narrower between them.
 */
export interface Path { from: number; to: number; side: 1 | -1; half: number; isles?: [number, number][] }
/** Half as wide as that is at `s`. */
export function isleAt({ isles = [] }: Path, s: number): number {
  const k = isles.findIndex(([at]) => at > s);
  if (k < 1) return 0;
  const [a, from] = isles[k - 1]!, [b, to] = isles[k]!;
  return from + ((to - from) * (s - a)) / (b - a);
}
/** From the middle of the cars' road to the edge of its asphalt: there it is wider by as much. */
export const halfAt = (path: Path, s: number) => path.half + isleAt(path, s);

export function pathsOf(route: Route): Path[] {
  return (route.data.beside ?? []).map(({ from, half, x, n, isles }) => {
    const k = x.length >> 1, p = route.at((from + k) * route.ds);
    return { from: from * route.ds, to: (from + x.length - 1) * route.ds, side: (p.x - x[k]!) * p.dn - (p.n - n[k]!) * p.dx > 0 ? 1 : -1, half, ...(isles && { isles }) };
  });
}

/** The loop as the cars drive it; the same as for the bikes where there is no path. `height` tells how high the ground is there, as the road just lies on it. */
export function roadOf(route: Route, height?: (e: number, n: number) => number): Route {
  const { data } = route;
  if (!data.beside?.length) return route;
  const x = data.x.slice(), n = data.n.slice(), z = data.z.slice(), SOFT = 6;
  for (const b of data.beside) {
    b.x.forEach((e, i) => { x[route.wrapIndex(b.from + i)] = e; n[route.wrapIndex(b.from + i)] = b.n[i]!; });
    if (!height) continue;
    const under = b.x.map((e, i) => height(e, b.n[i]!));
    under.forEach((_, i) => {
      let sum = 0, all = 0;
      for (let k = Math.max(0, i - SOFT); k <= Math.min(under.length - 1, i + SOFT); k++) { const w = SOFT + 1 - Math.abs(i - k); sum += w * under[k]!; all += w; }
      const j = route.wrapIndex(b.from + i), much = Math.min(1, Math.min(i, under.length - 1 - i) / 10);
      z[j] = z[j]! + (sum / all - z[j]!) * much;
    });
  }
  return new Route({ ...data, x, n, z, ghost: [] });
}

export const mirroredPaths = (paths: readonly Path[], L: number): Path[] => paths.map(({ from, to, side, half, isles }): Path => ({ from: L - to, to: L - from, side: side > 0 ? -1 : 1, half, ...(isles && { isles: isles.map(([s, wide]): [number, number] => [L - s, wide]).reverse() }) })).sort((a, b) => a.from - b.from);
