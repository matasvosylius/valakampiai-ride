/** The road users near the rider go along to the other map, as they are. */
import { expect, it } from 'vitest';
import { MAPS } from '../src/maps';
import { Traffic, type Passed } from '../src/ride/traffic';
import { bmw, dice, facts, goTo, route } from './traffic-ride';

bmw(true);
goTo('ruda/'); const short = { route, facts: { ...facts, trucks: MAPS.ruda.trucks! } };
goTo('ruda-plus/'); const long = { route, facts: { ...facts, trucks: MAPS['ruda-plus'].trucks! } };
/** Rides on the short loop and gives what the long one gets at every place where everybody can come along. */
function* handed(seed: number, metres: number, from = 4000) {
  const t = new Traffic(short.route, short.facts, dice(seed));
  t.clear();
  for (let s = from, k = 0; s < from + metres; s += 0.9, k++) {
    t.update(0.1, s, 9, [{ s, v: 9, x: t.rider.x }]);
    if (k > 300 && k % 100 === 0 && t.allCome) yield { t, s, over: structuredClone(t.handed(9000)) as Passed };
  }
}

it('takes everybody along who can be seen, each at the same place and as fast', () => {
  let cars = 0, bikes = 0;
  for (const seed of [1, 2, 3, 4]) for (const { t, s, over } of handed(seed, 12_000)) {
    const there = new Traffic(long.route, long.facts, dice(99)); there.receive(over, s);
    const users = (q: Traffic) => [...q.cars, ...q.cyclists];
    for (const c of users(t)) {
      if (Math.abs(c.s - t.at) > 500 || t.hidden(t.at, c.s)) continue;
      const d = users(there).find((o) => Math.abs(o.s - there.at - (c.s - t.at)) < 1e-6 && o.x === c.x && o.v === c.v && o.dir === c.dir);
      expect(d, `${'kind' in c ? c.kind : 'cyclist'} at ${Math.round(c.s - t.at)} m, seed ${seed}, ${Math.round(s)} m`).toBeDefined();
      if ('kind' in c) cars++; else bikes++;
    }
    // Nobody jumps in the next moment either.
    const was = users(there).map((c) => ({ c, s: c.s, x: c.x }));
    there.update(0.1, s + 0.9, 9, [{ s: s + 0.9, v: 9, x: there.rider.x }]);
    for (const { c, s: at, x } of was) if (users(there).includes(c)) { expect(Math.abs(c.s - at)).toBeLessThan(4); expect(Math.abs(c.x - x)).toBeLessThan(0.3); }
  }
  expect(cars).toBeGreaterThan(20); expect(bikes).toBeGreaterThan(3);
}, 120_000);

it('goes on counting the log truck and the black BMW of the ride', () => {
  let trucks = 0;
  for (const { t, s, over } of handed(5, 9000, 1500)) {
    const there = new Traffic(long.route, long.facts, dice(7)); there.receive(over, s);
    const back = there.handed(9000);
    expect(back.came).toEqual(over.came); expect([...back.counted].sort()).toEqual([...over.counted].sort()); expect(back.nextTruck).toBe(t.handed(9000).nextTruck);
    trucks = Math.max(trucks, over.came.trucks);
  }
  expect(trucks).toBe(1);
});

it('waits with a group, a bus or the teams at the stop in sight', () => {
  const t = new Traffic(short.route, short.facts, dice(3)); t.clear();
  // The teams stand at the stop by the hospital, 0.5 km after the start.
  t.update(0.1, 380, 9, [{ s: 380, v: 9, x: 0 }]);
  expect(t.meeting?.teams.length).toBeGreaterThan(0); expect(t.allCome).toBe(false);
});
