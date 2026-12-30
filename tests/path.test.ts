/** Kazlųrūdietiškas+: country roads, and four kilometres on a path for bikes while the cars drive on the road beside it. Each way round, because against the usual way the path begins across the road. */
import { beforeAll, describe, expect, it } from 'vitest';
import { mirrored, mirroredFacts } from '../src/ride/turning';
import { facts, goTo, ride, route, safe, turnBack } from './traffic-ride';

goTo('ruda-plus/');
const even = (v: number) => () => v, waves = (every: number) => (t: number) => 8 + 6 * Math.sin(t / every), path = facts.paths![0]!;

it('has the path on the same side of the road for those who come the other way', () => {
  const back = mirroredFacts(facts, route.length); expect(mirrored(route).length).toBeCloseTo(route.length, 3);
  for (const s of [100, 1000, path.to - path.from - 100]) {
    const a = facts.road!.at(path.from + s), b = back.road!.at(route.length - path.from - s); expect(Math.hypot(a.x - b.x, a.n - b.n)).toBeLessThan(1.5);
    const p = route.at(path.from + s); expect(Math.hypot(a.x - p.x, a.n - p.n)).toBeGreaterThan(8);
  }
});

/** Metres above an even line from 12 m before a place to 12 m behind it. */
const lift = (s: number) => { const a = route.at(s - 12).z, b = route.at(s + 12).z; return (at: number) => route.at(at).z - (a + ((b - a) * (at - s + 12)) / 24); };

describe('humps that can be felt', () => {
  it.each([[25090, 0.1, 4], [32702, 0.1, 3.5], [26196.5, 0.055, 0]] as const)('lifts the road at %i', (s, high, half) => {
    const up = lift(s); for (const d of [-half, 0, half]) { expect(up(s + d)).toBeGreaterThan(high * 0.7); expect(up(s + d)).toBeLessThan(high * 1.6); }
    for (const d of [-9, 9]) expect(Math.abs(up(s + d))).toBeLessThan(0.035);
    expect(facts.humps.some((h) => Math.abs(h - s) < 1)).toBe(true);
  });
});

describe.each([['the usual way', false], ['the other way', true]] as const)('traffic on Kazlųrūdietiškas+, %s', (_, back) => {
  const from = (s: number) => (back ? route.length - s : s), start = (s: number, m: number) => from(s) - m + (back ? route.length : 0);
  // Only when its turn comes: the rides before it go the usual way.
  if (back) beforeAll(turnBack);
  it.each([[21, 21_000, 9], [22, 25_500, 8], [23, 31_000, 10], [24, 36_500, 7]] as const)('leaves everybody room on the new roads, ride %i', (seed, s, pace) => {
    const r = ride(seed, 30, even(pace), null, start(s, 0) % route.length);
    safe(r, 101); expect(r.met).toBeGreaterThan(3); expect(r.buses).toBe(0);
  });
  it.each([[31, 9], [32, 7], [33, 11], [34, 8]] as const)('leaves everybody room where the path begins and ends, ride %i', (seed, pace) => {
    for (const joint of [path.from, path.to]) for (let k = 0; k < 5; k++) safe(ride(seed * 100 + k, 2.5, even(pace), null, (start(joint, 700) + route.length) % route.length), 101);
  });
  it.each([[41, 5], [42, 31]] as const)('copes with riders who change their pace there, ride %i', (seed, every) => { for (const joint of [path.from, path.to]) safe(ride(seed, 8, waves(every), null, (start(joint, 900) + route.length) % route.length), 101); });
});
