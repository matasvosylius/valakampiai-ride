/** Traffic on the long loop, where cars drive up to 90 km/h past riders, villages and bends. */
import { describe, expect, it } from 'vitest';
import { mirrored, mirroredFacts } from '../src/ride/turning';
import { facts, goTo, ride, route, safe } from './traffic-ride';

goTo('ruda/');
const even = (v: number) => () => v, waves = (every: number) => (t: number) => 8 + 6 * Math.sin(t / every);

describe('traffic on country roads', () => {
  it.each([[1, 40, 9], [2, 7000, 8], [3, 15_500, 10], [4, 24_000, 7]] as const)('leaves everybody room, ride %i', (seed, from, pace) => {
    const r = ride(seed, 45, even(pace), null, from);
    safe(r, 101);
    expect(r.met).toBeGreaterThan(5);
    expect(r.overtaken).toBeGreaterThan(5);
    expect(r.buses).toBe(0);
  });
  it('drives faster there than in town', () => expect(ride(6, 30, even(9), null, 11_500).fastest * 3.6).toBeGreaterThan(75));
  it.each([[7, 5], [8, 31]] as const)('copes with riders who change their pace, ride %i', (seed, every) => safe(ride(seed, 45, waves(every), null, 28_000), 101));
  it('stops and starts', () => safe(ride(9, 45, (t) => (t % 90 < 20 ? 0 : 9), null, 16_500), 101));
  it('has the same limits for those who ride the other way', () => {
    const back = mirroredFacts(facts, route.length), at = (list: [number, number][], s: number) => list.filter(([a]) => a <= s).at(-1)![1];
    for (let s = 50; s < route.length; s += 500) expect(at(back.limits!, route.length - s)).toBe(at(facts.limits!, s));
    expect(back.buses).toBe(false);
    expect(mirrored(route).length).toBeCloseTo(route.length, 3);
  });
});
