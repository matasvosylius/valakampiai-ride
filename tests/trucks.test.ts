import { describe, expect, it } from 'vitest';
import { MAPS } from '../src/maps';
import { sizeOf, Traffic } from '../src/ride/traffic';
import { mirroredFacts } from '../src/ride/turning';
import { HORN, motor } from '../src/sound/levels';
import { buildTrailer, buildTruck, heap, hull, TRUCK } from '../src/world/trucks';
import { dice, facts, goTo, ride, route, safe } from './traffic-ride';

goTo('ruda/');
const [from, to] = MAPS.ruda.trucks!;
Object.assign(facts, { trucks: [from, to] });

/** Rides along that road and notes every truck: how long it was behind, how often it hooted, and where it was seen first. */
function along(seed: number, pace: (t: number) => number, minutes = 14) {
  const seen = new Map<object, { at: number; horns: number; past: boolean; near: number }>();
  const r = ride(seed, minutes, pace, null, from - 400, undefined, (what, _gap, _t, tr) => {
    if (what === 'edge') for (const c of tr.cars) if (c.kind === 'truck') {
      const q = seen.get(c) ?? { at: route.wrap(tr.at), horns: 0, past: false, near: Infinity }, off = c.s - tr.at;
      q.horns = c.horns; q.past ||= off > 12;
      if (Math.abs(off) < sizeOf(c).len / 2 + 0.9) q.near = Math.min(q.near, tr.rider.x - c.x - sizeOf(c).wide / 2);
      seen.set(c, q);
    }
  });
  return { r, trucks: [...seen.values()] };
}

describe('trucks with logs on road 2602', () => {
  const paces = { steady: () => 8.4, quick: () => 11, slow: () => 6.5, uneven: (t: number) => 9 + 5 * Math.sin(t / 25), stopping: (t: number) => (t % 90 < 20 ? 0 : 9) };
  for (const [name, pace] of Object.entries(paces)) it(`come past a ${name} rider, hoot, and leave room`, () => {
    for (const seed of [1, 2, 3]) {
      const { r, trucks } = along(seed, pace);
      safe(r, 101);
      expect(r.gap.pop, 'seen to appear or vanish').toBeGreaterThan(780);
      // Once in a ride, and that is enough.
      expect(trucks.length).toBe(1);
      expect(trucks[0]!.past).toBe(true);
      for (const q of trucks) { expect(q.at).toBeGreaterThanOrEqual(from); expect(q.at).toBeLessThan(to); expect(q.horns).toBeLessThan(26); expect(q.near).toBeGreaterThan(1.1); }
      // It has no reason to hoot at somebody who stands still.
      if (name !== 'stopping') expect(trucks[0]!.horns).toBeGreaterThanOrEqual(2);
    }
  }, 60_000);

  it('are nowhere else, and not in Valakampiai', () => {
    const kinds = new Set<string>();
    ride(4, 20, () => 9, null, 12_000, undefined, (what, _g, _t, tr) => { if (what === 'edge') for (const c of tr.cars) kinds.add(c.kind); });
    expect(kinds.has('car')).toBe(true);
    expect(kinds.has('truck')).toBe(false);
    expect(MAPS.valakampiai.trucks).toBeUndefined();
  });
  it('overtake nobody while nobody rides', () => {
    const t = new Traffic(route, facts, dice(3));
    for (let k = 0; k < 12_000; k++) { const s = from + 500 + k * 0.28; t.update(1 / 30, s, 8.4, [], true); expect(t.cars.some((c) => c.kind === 'truck')).toBe(false); }
  });
  it('come past once, however many laps are ridden, and once more in the next ride', () => {
    for (const seed of [1, 2]) {
      const t = new Traffic(route, facts, dice(seed)), seen = new Set<object>(), lap = (n: number) => { for (let k = 0, m = (n * route.length) / 1.1; k < m; k++) { t.update(1 / 10, route.wrap(k * 1.1), 11, []); for (const c of t.cars) if (c.kind === 'truck') seen.add(c); } };
      lap(2);
      expect(seen.size).toBe(1);
      t.clear();
      lap(1);
      expect(seen.size).toBe(2);
    }
  }, 60_000);
  it('drive the same road for those who go the other way round', () => expect(mirroredFacts(facts, route.length).trucks).toEqual([route.length - to, route.length - from]));
});

describe('the load', () => {
  it('lies on the bunks between the stakes, and no log inside another one', () => {
    for (const seed of [5, 23, 99]) {
      const logs = heap(dice(seed), 2.26, 2.12, [0.17, 0.4]);
      expect(logs.length).toBeGreaterThan(30);
      for (const [i, a] of logs.entries()) {
        expect(a.y - a.r).toBeGreaterThan(-1e-5); expect(a.y + a.r).toBeLessThan(2.13); expect(Math.abs(a.z) + a.r).toBeLessThan(1.131);
        for (const b of logs.slice(0, i)) expect(Math.hypot(a.y - b.y, a.z - b.z)).toBeGreaterThan(a.r + b.r - 1e-3);
      }
      const over = hull(logs);
      for (const l of logs) for (let k = 1; k < over.length; k++) { const [z0, y0] = over[k - 1]!, [z1, y1] = over[k]!; if (l.z > z0 && l.z < z1) expect(l.y + l.r * 0.95).toBeLessThan(y0 + ((y1 - y0) * (l.z - z0)) / (z1 - z0) + 0.02); }
    }
  });
  it('makes a truck of the size the drivers reckon with, and not too many triangles', () => {
    const size = sizeOf({ kind: 'truck' } as never), all = [true, false].map((fine) => [buildTruck(fine), buildTrailer(fine)]);
    expect(size).toEqual({ len: TRUCK.length, wide: TRUCK.width });
    for (const parts of all) {
      const x = parts.flatMap((o) => o.pos.filter((_, i) => i % 3 === 0)), y = parts.flatMap((o) => o.pos.filter((_, i) => i % 3 === 1)), least = (v: number[]) => v.reduce((a, b) => Math.min(a, b)), most = (v: number[]) => v.reduce((a, b) => Math.max(a, b));
      expect(most(x)).toBeLessThan(size.len / 2 + 0.15); expect(least(x)).toBeGreaterThan(-size.len / 2 - 0.15); expect(least(y)).toBeGreaterThan(-0.01); expect(most(y)).toBeLessThan(4.05);
      expect(parts.every((o) => [...o.pos, ...o.nor].every(Number.isFinite))).toBe(true);
    }
    const [near, plain] = all.map((parts) => parts.reduce((n, o) => n + o.triangles, 0));
    expect(near).toBeLessThan(50_000); expect(plain).toBeLessThan(near! * 0.7);
  });
});

it('the horn plays short calls, and the engine turns like a big diesel', () => {
  for (const call of HORN.calls) { let end = 0; for (const [start, long] of call) { expect(start).toBeGreaterThanOrEqual(end); end = start + long; } expect(end).toBeLessThan(2.8); }
  for (let v = 0; v < 24; v += 0.5) { const { engine, road } = motor('truck', v, 0.5), rpm = (engine.hz / 3) * 60; expect(rpm).toBeGreaterThan(550); expect(rpm).toBeLessThan(1900); expect(engine.gain).toBeLessThan(0.12); expect(road.gain).toBeLessThan(0.7); }
});
