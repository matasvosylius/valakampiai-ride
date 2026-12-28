/** The teams wait near Kazlų Rūda too: at the Ligoninė stop on Vytauto g., on both sides of the road. */
import { describe, expect, it } from 'vitest';
import { facts, goTo, route } from './traffic-ride';
import { ligonine } from '../src/ride/packs';
import { Traffic } from '../src/ride/traffic';
import { mirrored, mirroredFacts } from '../src/ride/turning';
import { fine, visit } from './visit';

goTo('ruda/');
const [there, back] = ligonine(route.length);

describe('the Ligoninė stop', () => {
  it('has its teams on the pavement behind the kerb of the bay, and nobody in the way of the bus', () => {
    for (const [way, own] of [[there, new Traffic(route, facts)], [back, new Traffic(mirrored(route), mirroredFacts(facts, route.length))]] as const) {
      const { packs } = (own as unknown as { bunch: { packs: { edge: (s: number) => number; yard: unknown } } }).bunch;
      expect(packs.yard).toEqual(way);
      // The kerb runs along the bay, and is the road's own again before and after it.
      expect(packs.edge(way.bay![0]![0] - 20)).toBeLessThan(3.8); expect(packs.edge(way.end + 30)).toBeLessThan(3.8);
      expect(packs.edge(way.narrows - 5)).toBeGreaterThan(6.3);
      for (const [s, x] of [way.stand, ...way.teams.flat()]) { const out = x - packs.edge(s); expect(out).toBeGreaterThan(0.25); expect(out).toBeLessThan(2.45); }
      const places = way.teams.flat().map(([s]) => s);
      expect(Math.min(...places) - way.stand[0]).toBeGreaterThan(4); expect(Math.max(...places)).toBeLessThan(way.narrows);
    }
  });
  it.each([1, 2, 3, 4, 5, 6])('lets the rider stop behind the teams, pick one and roll out with it (%i)', (seed) => {
    const r = visit({ seed, team: seed % 3, watts: 140 + seed * 25, from: 180 + seed * 24, fps: seed % 2 ? 30 : 60 }), { log } = r;
    fine(r);
    expect(log.stood).toMatchObject({ x: there.stand[1], teams: 3 });
    expect(Math.abs(log.stood!.off)).toBeLessThan(0.4);
    expect(log.news[0]).toBe('together');
    expect(log.back).toBeGreaterThan(0);
    expect(log.away).toBeLessThan(25);
  });
  it.each([1, 2, 3, 4])('works across the road for those who ride the other way (%i)', (seed) => {
    const r = visit({ seed, team: seed % 3, from: 700 + seed * 60, turn: 3, seconds: 230 }), { log, ways } = r;
    fine(r);
    expect(ways.back).toBe(true);
    expect(log.stood).toMatchObject({ x: back.stand[1] });
    expect(log.stood!.teams).toBeGreaterThan(1);
    expect(log.news).toContain('together');
    expect(log.away).toBeLessThan(25);
  });
});
