import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Meter, ridden } from '../src/board/ridden';
import { counts, keepRide, MOST, rides, type Ride } from '../src/board/rides';
import { DEFAULT_RIDER } from '../src/ride/physics';
import { Route, type RouteData } from '../src/ride/route';
import { Session } from '../src/ride/session';

const route = new Route(JSON.parse(readFileSync('public/data/route.json', 'utf8')) as RouteData);
const kept = new Map<string, string>();
const ride = (at: number, more: Partial<Ride> = {}): Ride => ({ at, map: 'valakampiai', metres: 5000, seconds: 600, watts: 200, keyed: 0, done: true, ...more });

describe('the rider’s own rides', () => {
  beforeEach(() => { kept.clear(); vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) }); });
  afterEach(() => vi.unstubAllGlobals());

  it('are all there, the newest first', () => {
    expect(rides()).toEqual([]);
    for (const at of [2000, 1000, 3000]) expect(keepRide(ride(at))).toBe(true);
    expect(rides().map((r) => r.at)).toEqual([3000, 2000, 1000]);
  });
  it('grow while they go on, finished or not, and stay one ride', () => {
    keepRide(ride(1000));
    for (const metres of [120, 900, 2400]) keepRide(ride(2000, { metres, done: false }));
    expect(rides()).toMatchObject([{ at: 2000, metres: 2400, done: false }, { at: 1000 }]);
    // Continued later, and then finished.
    keepRide(ride(2000, { metres: 7000 }));
    expect(rides().map((r) => [r.metres, r.done])).toEqual([[7000, true], [5000, true]]);
  });
  it('leave out whoever only sat down for a moment', () => {
    expect(keepRide(ride(1000, { metres: 99 }))).toBe(false);
    expect(rides()).toEqual([]);
  });
  it('drop the oldest when there are very many', () => {
    kept.set('valakampiai-rides', JSON.stringify(Array.from({ length: MOST }, (_, i) => ride(i + 1))));
    keepRide(ride(9999));
    expect([rides().length, rides()[0]!.at, rides().at(-1)!.at]).toEqual([MOST, 9999, 2]);
  });
  it('do without what the browser has spoilt, and without a browser that keeps nothing', () => {
    kept.set('valakampiai-rides', JSON.stringify([ride(1000), null, { at: 'x' }, ride(2000)]));
    expect(rides().length).toBe(2);
    kept.set('valakampiai-rides', '{');
    expect(rides()).toEqual([]);
    expect(keepRide(ride(3000))).toBe(true);
    vi.stubGlobal('localStorage', { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } });
    expect([rides(), keepRide(ride(4000))]).toEqual([[], false]);
  });
  it('say how much was ridden with the keyboard, which counts for nothing', () => {
    const go = (meter: Meter, legs: (t: number) => boolean, at: number) => {
      const s = new Session(route, DEFAULT_RIDER, null, null, at);
      meter.start();
      for (let t = 0; t < 300; t++) { const real = legs(t); s.reading({ power: 200, cadence: 85 }, real); s.advance(1, t); meter.move(s.distance, s.elapsed, real); }
      meter.keep();
      const { metres, seconds, avgPower } = s.summary();
      keepRide({ at: s.samples[0]!.time * 1000, map: 'valakampiai', metres, seconds, watts: avgPower, keyed: meter.keyed, done: true });
      return s;
    };
    const meter = new Meter();
    go(meter, () => false, 1000);
    expect(ridden()).toBeNull();
    expect(counts(rides()[0]!)).toBe(false);
    const legs = go(meter, () => true, 2000);
    expect(rides()[0]).toMatchObject({ keyed: 0, metres: Math.round(legs.distance) });
    const both = go(meter, (t) => t < 150, 3000);
    expect(rides()[0]!.keyed).toBeGreaterThan(both.distance * 0.4);
    expect(rides().map(counts)).toEqual([true, true, false]);
    expect(ridden()!.rides).toBe(2);
  });
});
