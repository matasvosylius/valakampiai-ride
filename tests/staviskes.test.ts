/** The way from Verkiai: the teams wait at the two Staviškės stops, and traffic leaves everybody room from one end to the other. */
import { describe, expect, it } from 'vitest';
import { apart, dice, facts, goTo, ride, route, safe } from './traffic-ride';
import { MAPS } from '../src/maps';
import { staviskes } from '../src/ride/packs';
import { Traffic } from '../src/ride/traffic';
import { mirrored, mirroredFacts } from '../src/ride/turning';
import { fine, visit } from './visit';

goTo('treniruociu/');
const [there, back] = staviskes(route.length), L = route.length;

describe('the stops where the teams wait', () => {
  it('have room for them behind the kerb', () => {
    for (const [way, own] of [[there, new Traffic(route, facts)], [back, new Traffic(mirrored(route), mirroredFacts(facts, L))]] as const) {
      const { packs } = (own as unknown as { bunch: { packs: { edge: (s: number) => number; yard: unknown } } }).bunch;
      expect(packs.yard).toEqual(way);
      expect(packs.edge(way.bay![0]![0] - 10)).toBeLessThan(4.6); expect(packs.edge(way.end + 30)).toBeLessThan(4.6); // the road's own width again
      for (const [s, x] of [way.stand, ...way.teams.flat()]) { const out = x - packs.edge(s); expect(out).toBeGreaterThan(0.25); expect(out).toBeLessThan(2.45); }
      const places = way.teams.flat().map(([s]) => s);
      expect(Math.min(...places) - way.stand[0]).toBeGreaterThan(3.5); expect(Math.max(...places)).toBeLessThan(way.narrows);
    }
  });
  it.each([1, 2, 3, 4])('let the rider stop behind the teams, pick one and roll out with it (%i)', (seed) => {
    const r = visit({ seed, team: seed % 3, watts: 140 + seed * 25, from: 4116 - 300 + seed * 12, fps: seed % 2 ? 30 : 60, seconds: 130 }), { log } = r;
    fine(r);
    expect(log.stood).toMatchObject({ x: there.stand[1], teams: 3 });
    expect(Math.abs(log.stood!.off)).toBeLessThan(0.4);
    expect(log.news[0]).toBe('together');
    expect(log.back).toBeGreaterThan(0);
    expect(log.away).toBeLessThan(25);
  });
  it.each([1, 2, 3])('work across the road for those who ride back (%i)', (seed) => {
    const r = visit({ seed, team: 0, from: 4260 + seed * 60, turn: 3, seconds: 230 }), { log, ways } = r;
    fine(r);
    expect(ways.back).toBe(true);
    expect(log.stood).toMatchObject({ x: back.stand[1] });
    // Only so many cyclists are about at a time: the more ride past, the fewer teams wait.
    expect(log.stood!.teams).toBeGreaterThan(0);
    expect(log.news).toContain('together');
  });
});

describe('traffic on that road', () => {
  it.each([[1, 850, 9], [2, 9000, 8], [3, 18_500, 10], [4, 23_000, 7]] as const)('leaves everybody room, ride %i', (seed, start, pace) => {
    const r = ride(seed, 25, () => pace, null, start);
    safe(r, 101);
    expect(r.met).toBeGreaterThan(5);
    expect(r.buses).toBe(0);
  });
  it.each([1, 2, 3, 4])('does not come the wrong way where the road goes one way only, nor round a roundabout (%i)', (seed) => {
    for (const [from, to] of [MAPS.treniruociu.oneWay!, ...MAPS.treniruociu.roundabouts!]) for (const other of [false, true]) {
      const road = other ? mirrored(route) : route, t = new Traffic(road, other ? mirroredFacts(facts, L) : facts, dice(seed)), against = other ? 1 : -1, seen: string[] = [];
      let s = other ? L - to - 500 : from - 500;
      for (let k = 0; k < 90 * 30; k++) {
        s += 9 / 30; t.update(1 / 30, road.wrap(s), 9, [{ s: road.wrap(s), v: 9, x: t.rider.x }]);
        for (const c of t.cars) { const at = other ? L - road.wrap(c.s) : road.wrap(c.s); if (c.dir === against && at > from && at < to && Math.abs(apart(c.s, s)) < 40) seen.push(`${c.kind} at ${at.toFixed(0)}`); }
      }
      expect(seen).toEqual([]);
    }
  });
});
