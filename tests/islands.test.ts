/** Islands of stone in the ridden road: whoever comes along, either way, keeps beside them. */
import { describe, expect, it } from 'vitest';
import { sizeOf, Traffic, type RoadFacts } from '../src/ride/traffic';
import { mirrored, mirroredFacts } from '../src/ride/turning';
import { dice, facts, goTo, join, route } from './traffic-ride';

goTo('treniruociu/');
const FROM = 24_250, TO = 24_950;

describe.each([['the usual way', route, facts, FROM], ['the other way', mirrored(route), mirroredFacts(facts, route.length), route.length - TO]] as const)('the islands of Nemenčinė, %s', (_, road, known: RoadFacts, from) => {
  it('are there', () => expect(known.islands).toHaveLength(4));
  it.each([1, 2, 3, 5, 6, 7, 9, 10])('nobody drives or rides over them, ride %i', (seed) => {
    const t = new Traffic(road, known, dice(seed)), over: string[] = [];
    let s: number = from, met = 0;
    for (let k = 0; s < from + TO - FROM; k++) {
      s += 8.5 / 30; t.update(1 / 30, s, 8.5, [{ s, v: 8.5, x: t.rider.x }]); if (seed % 2) join(t, seed);
      const all = [{ who: 'rider', s, x: t.rider.x, long: 0.9, wide: 0.25 }, ...t.cars.map((c) => ({ who: `${c.kind} ${c.dir}`, s: c.s, x: c.x, long: sizeOf(c).len / 2, wide: sizeOf(c).wide / 2 })), ...t.cyclists.map((c) => ({ who: `bike ${c.dir}`, s: c.s, x: c.x, long: 0.9, wide: 0.25 }))];
      for (const [a, b, left, right] of known.islands!) for (const o of all) if (o.s + o.long > a && o.s - o.long < b) { met++; if (o.x + o.wide > left && o.x - o.wide < right) over.push(`${o.who} at ${o.s.toFixed(0)}, ${o.x.toFixed(2)} m right`); }
    }
    expect([...new Set(over.map((q) => q.split(',')[0]))]).toEqual([]); expect(met).toBeGreaterThan(100);
  });
});
