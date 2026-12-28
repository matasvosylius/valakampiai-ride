import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { YARD } from '../src/ride/packs';
import { Route, type RouteData } from '../src/ride/route';
import { mirrored } from '../src/ride/turning';
import type { StreetData } from '../src/world/paving';
import { runnerAt } from '../src/world/runner';
import type { WorldContext } from '../src/world/types';

const read = <T>(name: string) => JSON.parse(readFileSync(new URL(`../public/data/${name}.json`, import.meta.url), 'utf8')) as T;
const route = new Route(read<RouteData>('route')), streets = read<StreetData>('streets');
const { roadLeft, roadRight } = read<{ roadLeft: number[]; roadRight: number[] }>('world');
const ctx = {
  route, way: route, heightAt: () => 0,
  roadHalfAt: (s: number, side: number) => (side === -1 ? roadRight : roadLeft)[route.wrapIndex(Math.round(s / route.ds))]!,
  paving: { info: streets },
} as unknown as WorldContext;

it('runs toward clockwise riders on their right, even across the start line', () => {
  for (const elapsed of [0, 37, 768.4, 769, 1100]) {
    const now = runnerAt(ctx, elapsed), next = runnerAt(ctx, elapsed + 0.1);
    const s = route.wrap(2920 - 3.8 * elapsed), p = route.at(s);
    const right = (now.east - p.x) * p.dn - (now.north - p.n) * p.dx;
    expect(right).toBeCloseTo(ctx.roadHalfAt(s, -1) + 0.45);
    expect((next.east - now.east) * p.dx + (next.north - now.north) * p.dn).toBeLessThan(0);
    expect(Math.sin(now.yaw)).toBeCloseTo(p.dx);
    expect(Math.cos(now.yaw)).toBeCloseTo(-p.dn);
  }
});

it('clears the roadside bollards by the first beach', () => {
  let gap = Infinity;
  for (let s = 3845; s <= 3865; s += 0.1) {
    const q = runnerAt(ctx, route.wrap(2920 - s) / 3.8);
    for (const [e, n] of streets.bollards) gap = Math.min(gap, Math.hypot(q.east - e, q.north - n));
  }
  expect(gap).toBeGreaterThan(0.4);
});

it('stays on the same pavement when the rider turns around and clears the bikes at the stop', () => {
  const back = { ...ctx, way: mirrored(route) };
  for (const [s, x] of [YARD.stand, ...YARD.teams.flat()]) {
    const elapsed = (2920 - s) / 3.8, p = route.at(s), q = runnerAt(ctx, elapsed);
    const reversed = runnerAt(back, elapsed);
    expect(reversed.y).toBeCloseTo(q.y);
    expect(q.y).toBeGreaterThan(0);
    expect(reversed.east).toBe(q.east);
    expect(reversed.north).toBe(q.north);
    expect(reversed.yaw).toBe(q.yaw);
    expect(Math.hypot(q.east - p.x - p.dn * x, q.north - p.n + p.dx * x)).toBeGreaterThan(0.7);
  }
});
