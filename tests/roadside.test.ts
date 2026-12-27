import { describe, expect, it } from 'vitest';
import { sizeOf, Traffic } from '../src/ride/traffic';
import { dice, facts, route } from './traffic-ride';

/** Rides, brakes to a stand at the edge of the road, wheels the bike off it for a while and comes back when there is room. */
function stops(seed: number) {
  const t = new Traffic(route, facts, dice(seed)), dt = 1 / 30, seen = { touch: 0, wait: 0, passed: 0, blocked: 0, breaks: 0, slow: Infinity };
  let s = 600 + seed * 211, v = 8.5, clock = 0, phase: 'ride' | 'brake' | 'off' | 'back' = 'ride', aside = 0, gone = 0;
  const parked = 2.5, before = new Map<object, number>(), waited = new Set<object>();
  for (let k = 0; k < 30 * 900; k++) {
    clock += dt;
    if (phase === 'ride') { v = Math.min(8.5, v + 0.9 * dt); if (clock > 60) { phase = 'brake'; clock = 0; } }
    else if (phase === 'brake') { v = Math.max(0, v - 2.2 * dt); if (clock > 8) { phase = 'off'; clock = gone = 0; seen.breaks++; } }
    else if (phase === 'off') { aside = Math.min(1.75, aside + 0.7 * dt); if (clock > 22) { phase = 'back'; gone = 0; } }
    else if (aside > 1.4 && !t.roomToJoin()) { gone += dt; seen.wait = Math.max(seen.wait, gone); }
    else { aside = Math.max(0, aside - 1.6 * dt); if (aside === 0 && clock > 28) { phase = 'ride'; clock = 0; } }
    s += v * dt;
    t.rider.aim = phase === 'brake' ? parked : null;
    t.rider.fixed = phase === 'off' || phase === 'back' ? parked + aside : null;
    t.offRoad = aside > 0.5;
    t.update(dt, route.wrap(s), v, [{ s: route.wrap(s), v, x: 1.25 }]);
    for (const c of t.cars) {
      const { len, wide } = sizeOf(c), off = c.s - t.at;
      if (Math.abs(off) < len / 2 + 0.9 && Math.abs(c.x - t.rider.x) < wide / 2 + 0.28) seen.touch++;
      // Whoever stood behind the rider until they were off the road is only just setting off again.
      if (!t.offRoad && c.v < 0.5) waited.add(c);
      if (t.offRoad && c.dir > 0) { const was = before.get(c); if (was !== undefined && was < 0 && off >= 0) { seen.passed++; if (c.kind === 'car' && !waited.has(c) && !t.cyclists.some((b) => b.dir > 0 && Math.abs(b.s - t.at) < 60)) seen.slow = Math.min(seen.slow, c.v); } }
      before.set(c, off);
    }
  }
  return seen;
}

describe('a stop beside the road', () => {
  const all = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(stops), sum = (f: (r: (typeof all)[number]) => number) => all.reduce((a, r) => a + f(r), 0);
  it('nobody touches the rider, whether they stand, wheel the bike off or come back', () => { expect(sum((r) => r.touch)).toBe(0); expect(sum((r) => r.breaks)).toBeGreaterThan(40); });
  it('whoever comes from behind meanwhile drives by without minding them', () => { expect(sum((r) => r.passed)).toBeGreaterThan(5); expect(Math.min(...all.map((r) => r.slow))).toBeGreaterThan(4); });
  it('there is soon room to come back, also when a group waits there', () => { expect(Math.max(...all.map((r) => r.wait))).toBeLessThan(15); });
});
