import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Route, type RouteData } from '../src/ride/route';
import type { StreetData } from '../src/world/paving';
import { footing, KERB_H, slabs } from '../src/world/footing';
import type { WorldContext } from '../src/world/types';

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

describe('what is under somebody beside the loop', () => {
  // Straight on to the north on level ground that rises beside the road, with a pavement 2.6 m wide on the right.
  const rise = (e: number) => 0.09 * Math.max(0, e - 4) ** 2, half = 4;
  const road = { length: 1000, wrap: (s: number) => s, at: (s: number) => ({ x: 0, n: s, z: 0, dx: 0, dn: 1 }) };
  const ctx = { route: road, way: road, roadHalfAt: () => half, heightAt: rise, paving: { info: { pavements: [[100, 200, -1, 2.6]] } } } as unknown as WorldContext;
  const slab = (o: number) => Math.max(KERB_H - 0.008 - half * 0.018, rise(half + o) + 0.03);
  it('is the slab they stand on, which is flat between its edges', () => {
    const [, , a, b] = slabs(2.6) as [number, number, number, number];
    for (const t of [0, 0.25, 0.5, 0.75]) expect(footing(ctx, 150, half + a + (b - a) * t)).toBeCloseTo(slab(a) + (slab(b) - slab(a)) * t, 6);
  });
  it('is the asphalt on the road, and the ground behind the pavement and where there is none', () => {
    expect(footing(ctx, 150, 1)).toBeCloseTo(-0.018, 6);
    expect(footing(ctx, 150, half + 3)).toBeCloseTo(rise(half + 3), 6);
    expect(footing(ctx, 50, half + 1.5)).toBeCloseTo(rise(half + 1.5), 6);
  });
});
