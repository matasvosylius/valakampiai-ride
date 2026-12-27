import { describe, expect, it } from 'vitest';
import { CYCLISTS, Traffic } from '../src/ride/traffic';
import { dice, ride, route, safe } from './traffic-ride';

describe('everybody else on the loop', () => {
  // A ghost close by, none at all, and one that starts right beside the rider.
  const laps = 14, usual = ([[1, 8.8, 60], [2, 8.8, null], [3, 8.3, 10]] as const).map(([seed, v, ghost]) => ride(seed, laps * 10, () => v, ghost));
  const each = (what: (r: (typeof usual)[number]) => number) => usual.map((r) => what(r) / laps), all = (what: (r: (typeof usual)[number]) => number) => each(what).reduce((a, b) => a + b) / usual.length;
  it('stay few: some cars come the other way, now and then one overtakes', () => {
    for (const r of usual) expect(r.most).toBeLessThanOrEqual(6);
    for (const met of each((r) => r.met)) { expect(met).toBeGreaterThan(4); expect(met).toBeLessThan(10); }
    expect(all((r) => r.overtaken)).toBeGreaterThan(0.6);
    expect(all((r) => r.overtaken)).toBeLessThan(4);
  });
  it('some cyclists come the other way, and some ride along for a while', () => {
    for (const met of each((r) => r.cyclistsMet)) { expect(met).toBeGreaterThan(3); expect(met).toBeLessThan(9); }
    for (const r of usual) expect(r.mostCyclists).toBeLessThanOrEqual(CYCLISTS);
    expect(all((r) => r.company)).toBeGreaterThan(15);
  });
  it('there is a bus to catch and to overtake on most rides', () => { expect(usual.filter((r) => r.passed > 0).length).toBeGreaterThan(usual.length / 2); });
  it('buses come by and halt at their stops', () => { for (const r of usual) { expect(r.buses).toBeGreaterThan(1); expect(r.halts).toBeGreaterThan(10); } });
  it('leave room to bikes and to each other, and stay on the asphalt', () => { usual.forEach((r) => safe(r)); });
  it('never overtake at a junction when the rider keeps an even pace', () => { for (const r of usual) expect(r.junction).toBe(0); });
  it('come and go out of sight', () => { for (const r of usual) expect(r.gap.pop).toBeGreaterThan(780); });
  it('start anew when the rider jumps to another place, but the buses stay on time', () => {
    const t = new Traffic(route, { humps: [], centre: [], crossings: [] }, dice(9));
    for (let k = 0; k < 6000; k++) t.update(1 / 30, 1000 + k * 0.3, 9, [{ s: 1000 + k * 0.3, v: 9, x: 1.25 }]);
    expect(t.cars.some((c) => c.kind === 'car')).toBe(true);
    t.update(1 / 30, 4500, 9, []);
    expect(t.cars.filter((c) => c.kind === 'car')).toHaveLength(0);
    expect(t.cyclists).toHaveLength(0);
    t.clear();
    expect(t.cars).toHaveLength(0);
  });
  it('see the greeting: whoever is near waves back, and only the one that was picked', () => {
    let near = 0, picked = 0;
    for (let seed = 1; seed < 9; seed++) {
      const t = new Traffic(route, { humps: [], centre: [], crossings: [] }, dice(seed));
      let s = 2680;
      const go = (seconds: number) => { let most = 0; for (let k = 0; k < seconds * 30; k++) { s += 0.28; t.update(1 / 30, route.wrap(s), 8.4, [{ s: route.wrap(s), v: 8.4, x: 1.25 }]); for (const c of t.cyclists) most = Math.max(most, c.wave); } return most; };
      for (let k = 0; k < 400; k++) {
        go(1);
        const close = t.cyclists.filter((c) => { const off = ((((c.s - route.wrap(s)) % route.length) + route.length * 1.5) % route.length) - route.length / 2; return off > 25 && off < 60 && c.wave === 0; });
        if (!close.length) continue;
        if (seed % 2) { if (t.greet().length) near++; expect(go(1.8)).toBeGreaterThan(0.9); } else {
          expect(t.greet(close[0]!.slot).length).toBe(1); picked++;
          go(1.4);
          expect(close[0]!.wave).toBeGreaterThan(0.9);
        }
        break;
      }
    }
    expect(near).toBeGreaterThan(2);
    expect(picked).toBeGreaterThan(2);
  });
});
