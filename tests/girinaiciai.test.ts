/** The loop round Bezdonys: the teams wait at the Girinaičių stop, those who ride the other way round find them at the Balžio stop; and where the road goes one way only, nobody comes against the traffic. */
import { describe, expect, it } from 'vitest';
import { apart, dice, facts, goTo, ride, route, safe } from './traffic-ride';
import { MAPS } from '../src/maps';
import { girinaiciai } from '../src/ride/packs';
import { Traffic } from '../src/ride/traffic';
import { mirrored, mirroredFacts } from '../src/ride/turning';
import { fine, visit } from './visit';

goTo('bezdonys/');
const [there, back] = girinaiciai(route.length), L = route.length, [from, to] = MAPS.bezdonys.oneWay!;

describe('the stops where the teams wait', () => {
  it('have room for them behind the kerb', () => {
    for (const [way, own] of [[there, new Traffic(route, facts)], [back, new Traffic(mirrored(route), mirroredFacts(facts, L))]] as const) {
      const { packs } = (own as unknown as { bunch: { packs: { edge: (s: number) => number; yard: unknown } } }).bunch;
      expect(packs.yard).toEqual(way);
      expect(packs.edge(way.bay![0]![0] - 10)).toBeLessThan(3.8); expect(packs.edge(way.end + 30)).toBeLessThan(3.8);
      for (const [s, x] of [way.stand, ...way.teams.flat()]) { const out = x - packs.edge(s); expect(out).toBeGreaterThan(0.25); expect(out).toBeLessThan(2.45); }
      const places = way.teams.flat().map(([s]) => s);
      expect(Math.min(...places) - way.stand[0]).toBeGreaterThan(3.5); expect(Math.max(...places)).toBeLessThan(way.narrows);
    }
  });
  it.each([1, 2, 3, 4, 5, 6])('let the rider stop behind the teams, pick one and roll out with it (%i)', (seed) => {
    const r = visit({ seed, team: seed % 3, watts: 140 + seed * 25, from: L - 260 + seed * 12, fps: seed % 2 ? 30 : 60, seconds: 130 }), { log } = r;
    fine(r);
    expect(log.stood).toMatchObject({ x: there.stand[1], teams: 3 });
    expect(Math.abs(log.stood!.off)).toBeLessThan(0.4);
    expect(log.news[0]).toBe('together');
    expect(log.back).toBeGreaterThan(0);
    expect(log.away).toBeLessThan(25);
  });
  it.each([1, 2, 3, 4])('work on the other end of Balžio g. for those who ride the other way (%i)', (seed) => {
    const r = visit({ seed, team: seed % 3, from: 3700 + seed * 60, turn: 3, seconds: 230 }), { log, ways } = r;
    fine(r);
    expect(ways.back).toBe(true);
    expect(log.stood).toMatchObject({ x: back.stand[1] });
    expect(log.stood!.teams).toBeGreaterThan(1);
    expect(log.news).toContain('together');
    expect(log.away).toBeLessThan(25);
  });
});

describe('traffic on that loop', () => {
  it.each([[1, 40, 9], [2, 6000, 8], [3, 12_500, 10], [4, 18_800, 7]] as const)('leaves everybody room, ride %i', (seed, start, pace) => {
    const r = ride(seed, 40, () => pace, null, start);
    safe(r, 101);
    expect(r.met).toBeGreaterThan(5);
    expect(r.buses).toBe(0);
  });
  it.each([1, 2, 3])('does not come the wrong way where the road goes one way only (%i)', (seed) => {
    for (const other of [false, true]) {
      const road = other ? mirrored(route) : route, t = new Traffic(road, other ? mirroredFacts(facts, L) : facts, dice(seed)), against = other ? 1 : -1, seen: string[] = [];
      // From half a kilometre before that place to well behind it.
      let s = other ? L - to - 500 : from - 500;
      for (let k = 0; k < 150 * 30; k++) {
        s += 9 / 30; t.update(1 / 30, road.wrap(s), 9, [{ s: road.wrap(s), v: 9, x: t.rider.x }]);
        for (const c of t.cars) { const at = other ? L - road.wrap(c.s) : road.wrap(c.s), inside = (at - from + L) % L < (to - from + L) % L; if (c.dir === against && inside && Math.abs(apart(c.s, s)) < 40) seen.push(`${Math.round(at)} at ${k / 30} s`); }
      }
      expect(seen).toEqual([]);
    }
  });
});
