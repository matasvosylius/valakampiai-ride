import { describe, expect, it } from 'vitest';
import { fine, visit } from './visit';

describe('pulling in at the bus stop', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) it(`stops behind the teams, picks one and rolls out with it (${seed})`, () => {
    const r = visit({ seed, team: seed % 3, watts: 140 + seed * 25, from: 2560 + seed * 24, fps: seed % 2 ? 30 : 60 }), { log } = r;
    fine(r);
    expect(log.stood).toMatchObject({ x: 7.25, teams: 3 });
    expect(Math.abs(log.stood!.off)).toBeLessThan(0.4);
    expect(log.phases).toEqual(expect.arrayContaining(['asked', 'in', 'stands', 'count', 'out', 'off']));
    expect(log.news[0]).toBe('together');
    expect(log.back).toBeGreaterThan(0);
    expect(log.away).toBeLessThan(25);
  });
  for (const seed of [1, 2, 3, 4]) it(`works at the stop across the road for those who ride the other way (${seed})`, () => {
    const r = visit({ seed, team: seed % 3, from: 3000 + seed * 60, turn: 3, seconds: 230 }), { log, ways } = r;
    fine(r);
    expect(ways.back).toBe(true);
    expect(log.stood).toMatchObject({ x: 7.25 });
    expect(log.stood!.teams).toBeGreaterThan(1);
    expect(log.news).toContain('together');
    expect(log.away).toBeLessThan(25);
  });
});
