import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { MapId } from '../src/maps';
import { BEFORE } from '../src/over/crossing';
import { FORKS, nextFork, roadOn, wayOf } from '../src/ride/forks';
import { Route, type RouteData } from '../src/ride/route';

const routes = new Map<MapId, Route>();
const routeOf = (id: MapId) => {
  if (!routes.has(id)) routes.set(id, new Route(JSON.parse(readFileSync(new URL(`../public/data/${id === 'valakampiai' ? '' : `${id}/`}route.json`, import.meta.url), 'utf8')) as RouteData));
  return routes.get(id)!;
};
/** Metres between two places, given as latitude and longitude. */
const apart = ([a, b]: [number, number], [c, d]: [number, number]) => Math.hypot((a - c) * 111_132, (b - d) * 111_320 * Math.cos((a * Math.PI) / 180));
const off = (a: number, b: number) => Math.abs(((((a - b + 180) % 360) + 360) % 360) - 180);

describe('forks', () => {
  for (const [k, fork] of FORKS.entries()) {
    const [[a, one], [b, two]] = Object.entries(fork.roads) as [[MapId, { at: number; bearing: number }], [MapId, { at: number; bearing: number }]];
    const dir = fork.after ? 1 : -1, first = routeOf(a), second = routeOf(b);
    it(`${k}: both maps have the same road all the way to it`, () => {
      for (let d = 2; d < fork.long - 5; d += 20) {
        // The two were measured one by one, so the metres drift apart by a few on the way.
        const here = first.latLon(one.at + dir * d), near = Math.min(...Array.from({ length: 17 }, (_, i) => apart(here, second.latLon(two.at + dir * d + i - 8))));
        expect(near, `${a} ${Math.round(one.at + dir * d)}`).toBeLessThan(3);
      }
    });
    it(`${k}: beyond it each has its own, in the direction given`, () => {
      if (fork.ends) {
        // Here only one of the two has, and the other way goes no farther. The game ends the ride a little behind the fork.
        const end = routeOf(fork.ends), at = fork.roads[fork.ends]!.at;
        expect(end.to - at).toBeGreaterThan(BEFORE);
        expect(end.to - at).toBeLessThan(100);
        expect(at - end.open![1]).toBeGreaterThan(100);
      } else expect(apart(first.latLon(one.at - dir * 60), second.latLon(two.at - dir * 60))).toBeGreaterThan(40);
      for (const [r, arm] of [[first, one], [second, two]] as const) {
        const p = r.at(arm.at - dir * 12), q = r.at(arm.at - dir * 60), x = r.at(arm.at + dir * 60), y = r.at(arm.at + dir * 5);
        expect(off((Math.atan2(q.x - p.x, q.n - p.n) * 180) / Math.PI, arm.bearing)).toBeLessThan(15);
        expect(off((Math.atan2(x.x - y.x, x.n - y.n) * 180) / Math.PI, fork.shared)).toBeLessThan(15);
      }
    });
  }

  const BEZ = 20_316.17, TREN = 43_956.29;
  it('offers the way to Verkiai to those on the loop, where that turns off', () => {
    const c = nextFork('bezdonys', 8_352, false, BEZ)!;
    expect(c).toMatchObject({ metres: 1000, stay: { map: 'bezdonys' }, other: { map: 'treniruociu', at: 32_064, back: true }, shared: 0 });
    expect([wayOf(c.stay), wayOf(c.other)]).toEqual(['Turn right', 'Straight on']);
    expect([roadOn('left', c).map, roadOn('right', c).map]).toEqual(['treniruociu', 'bezdonys']);
  });
  it('and to those who ride it the other way round', () => {
    const c = nextFork('bezdonys', 9_452, true, BEZ)!;
    expect(c).toMatchObject({ metres: 100, other: { map: 'treniruociu', at: 32_064, back: true }, shared: 11_880 });
    expect([wayOf(c.stay), wayOf(c.other)]).toEqual(['Turn left', 'Turn right']);
  });
  it('offers the loop to those who come from Verkiai: straight on, the other way round', () => {
    const c = nextFork('treniruociu', 31_064, false, TREN)!;
    expect(c).toMatchObject({ metres: 1000, other: { map: 'bezdonys', at: 9_352, back: true }, shared: 0 });
    expect([wayOf(c.stay), wayOf(c.other)]).toEqual(['Turn left', 'Straight on']);
  });
  it('and to those who come back from Bezdonys', () => {
    const c = nextFork('treniruociu', 33_064, true, TREN)!;
    expect(c).toMatchObject({ metres: 1000, other: { map: 'bezdonys', at: 9_352, back: true }, shared: 11_880 });
    expect([wayOf(c.stay), wayOf(c.other)]).toEqual(['Turn right', 'Turn left']);
  });
  it('offers the loop where the way from Verkiai ends, and only there', () => {
    const c = nextFork('treniruociu', 42_241, false, TREN)!;
    expect(c).toMatchObject({ metres: 1000, stay: { map: 'treniruociu', ends: true }, other: { map: 'bezdonys', at: 214, back: false } });
    expect([wayOf(roadOn('left', c)), wayOf(roadOn('right', c))]).toEqual(['Finish here', 'Straight on']);
    // Those on the loop have nothing to choose there, and nobody on the way back from its end.
    expect(nextFork('bezdonys', 20_000, false, BEZ)?.other.at).toBe(32_064);
    expect(nextFork('bezdonys', 1_000, true, BEZ)?.metres).toBeCloseTo(BEZ + 1_000 - 9_352, 0);
    expect(nextFork('treniruociu', 43_290, true, TREN)?.other.at).toBe(9_352);
  });
  it('has nothing behind the last fork of a way that is no loop, or where there is none', () => {
    expect(nextFork('treniruociu', 30_000, true, TREN)).toBeNull();
    expect(nextFork('treniruociu', 43_280, false, TREN)).toBeNull();
    expect(nextFork('valakampiai', 100, false, 5268.68)).toBeNull();
    expect(nextFork('ruda', 100, false, 31_788.5)).toBeNull();
  });
});
