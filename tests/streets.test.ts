import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Route, type RouteData } from '../src/ride/route';
import type { StreetData } from '../src/world/paving';

const read = <T>(f: string) => JSON.parse(readFileSync(new URL(`../public/data/${f}`, import.meta.url), 'utf8')) as T;
const route = new Route(read<RouteData>('route.json')), streets = read<StreetData>('streets.json');
const { roadLeft, roadRight } = read<{ roadLeft: number[]; roadRight: number[] }>('world.json');

/** Metres outside the asphalt of the loop; negative on it. */
function clear(e: number, n: number): number {
  let best = Infinity;
  const { x, n: y } = route.data;
  for (let i = 0; i < route.count; i++) {
    const p = route.at(i * route.ds), left = (n - y[i]!) * p.dx - (e - x[i]!) * p.dn > 0;
    best = Math.min(best, Math.hypot(x[i]! - e, y[i]! - n) - (left ? roadLeft : roadRight)[i]!);
  }
  return best;
}
const worst = (list: [number, number][]) => Math.min(...list.map(([e, n]) => clear(e, n)));

describe('streets around the loop', () => {
  it('keeps every parked car off the loop', () => {
    const cars = streets.bays.filter((b) => b[4]);
    expect(cars.length).toBeGreaterThan(20);
    // Nose, middle and tail of each car.
    for (const [e, n, x, y] of cars) expect(worst([-2.4, 0, 2.4].map((k) => [e + x * k, n + y * k]))).toBeGreaterThan(0.9);
  });
  it('gives each parked car its own space', () => {
    const cars = streets.bays.filter((b) => b[4]);
    cars.forEach((a, i) => cars.slice(i + 1).forEach((b) => expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(2)));
  });
  it('keeps posts, lamps and poles off the loop', () => {
    expect(worst([...streets.bollards, ...streets.flex, ...streets.posts, ...streets.twins])).toBeGreaterThan(0.25);
    expect(worst(streets.poles.flatMap((p) => (p.strut ? [p.p, p.strut] : [p.p])))).toBeGreaterThan(1.5);
  });
  it('keeps kerbs at or outside the edge', () => {
    expect(worst(streets.kerbs.flat())).toBeGreaterThan(-0.35);
  });
  it('describes the centre line for the whole lap', () => {
    expect(streets.centre[0]![0]).toBe(0);
    streets.centre.forEach(([s, mode], i) => { expect(mode).toBeLessThan(4); if (i) expect(s).toBeGreaterThan(streets.centre[i - 1]![0]); });
    expect(streets.centre.at(-1)![0]).toBeLessThan(route.length);
  });
});
