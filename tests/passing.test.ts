import { describe, expect, it } from 'vitest';
import { LINES, planned } from '../src/ride/bus15';
import { LINE } from '../src/ride/passing';
import { Traffic } from '../src/ride/traffic';
import { dice, facts, ride, route, safe } from './traffic-ride';

/** Sets off behind the bus that leaves at `start`, some seconds into its trip. */
const behind = (seed: number, start: number, after: number, gap: number, pace: (t: number) => number, minutes = 4) => {
  const clock = start * 60 + after, p = planned(LINES[0]!, start, clock, route.length)!;
  return ride(seed, minutes, pace, null, p.s - gap, clock);
};

describe('a rider behind bus 15', () => {
  const start = LINES[0]!.times[2]!;
  it('gets past it at every speed that is worth it, with nobody close', () => {
    for (const [k, v] of [[1, 8.5], [2, 9.5], [3, 10.5], [4, 12], [5, 14]] as const) { const r = behind(k, start, 60, 60, () => v); safe(r); expect(r.passed, `${v} m/s`).toBeGreaterThan(0); }
  });
  it('never keeps the bus from stopping', () => {
    for (let k = 1; k <= 12; k++) { const r = behind(k, start, 30 * k, 20 + 12 * k, (t) => 6 + (k % 6) + 2 * Math.sin(t / 9)); expect(r.halts).toBeGreaterThan(0); expect(r.skipped).toBe(0); safe(r); }
  });
  it('swings out round a bus at its stop and is back on the right soon after', () => {
    // It has just opened its doors at the fourth stop, where the road is no wider than elsewhere.
    const [stop, minute] = LINES[0]!.stops[3]!, clock = (start + minute) * 60 + 1, t = new Traffic(route, facts, dice(3));
    t.clear(clock);
    let s = stop - 85, least = LINE;
    for (let k = 0; k < 30 * 40; k++) { s += 0.3; t.update(1 / 30, route.wrap(s), 9, [{ s: route.wrap(s), v: 9, x: t.rider.x }]); least = Math.min(least, t.rider.x); }
    expect(least).toBeLessThan(0);
    expect(least).toBeGreaterThan(-1.2);
    expect(t.rider.x).toBeGreaterThan(LINE - 0.1);
  });
});
