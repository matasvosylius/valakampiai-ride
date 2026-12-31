import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { MapId } from '../src/maps';
import { FORKS, inSightOfFork, nextFork, roadOn, wayOf } from '../src/ride/forks';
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
        // tools/loop/join.py puts one of them together from the other, metre by metre.
        expect(apart(first.latLon(one.at + dir * d), second.latLon(two.at + dir * d)), `${a} ${Math.round(one.at + dir * d)}`).toBeLessThan(0.1);
        expect(Math.abs(first.elevation(one.at + dir * d) - second.elevation(two.at + dir * d))).toBeLessThan(0.02);
      }
    });
    it(`${k}: beyond it each has its own, in the direction given`, () => {
      expect(apart(first.latLon(one.at - dir * 60), second.latLon(two.at - dir * 60))).toBeGreaterThan(40);
      for (const [r, arm] of [[first, one], [second, two]] as const) {
        const p = r.at(arm.at - dir * 12), q = r.at(arm.at - dir * 60), x = r.at(arm.at + dir * 60), y = r.at(arm.at + dir * 5);
        expect(off((Math.atan2(q.x - p.x, q.n - p.n) * 180) / Math.PI, arm.bearing)).toBeLessThan(15);
        expect(off((Math.atan2(x.x - y.x, x.n - y.n) * 180) / Math.PI, fork.shared)).toBeLessThan(15);
      }
    });
  }

  it('offers the long loop at the end of the road that both have', () => {
    const c = nextFork('ruda', 20_182, false, 31_802.55)!;
    expect(c.metres).toBeCloseTo(1000);
    expect(c).toMatchObject({ stay: { map: 'ruda' }, other: { map: 'ruda-plus', at: 21_182, back: false }, shared: 22_066 });
    expect([wayOf(c.stay), wayOf(c.other)]).toEqual(['Turn left', 'Straight on']);
    expect([roadOn('left', c).map, roadOn('right', c).map]).toEqual(['ruda', 'ruda-plus']);
  });
  it('offers the short loop to those on the long one', () => {
    const c = nextFork('ruda-plus', 21_082, false, 49_358.85)!;
    expect(c).toMatchObject({ metres: 100, stay: { map: 'ruda-plus' }, other: { map: 'ruda', at: 21_182, back: false } });
    expect([roadOn('left', c).map, roadOn('right', c).map]).toEqual(['ruda', 'ruda-plus']);
  });
  it('does the same the other way round', () => {
    const c = nextFork('ruda', 100, true, 31_802.55)!;
    expect(c.metres).toBeCloseTo(983.85);
    expect(c.other).toMatchObject({ map: 'ruda-plus', at: 48_475, back: true });
    expect([wayOf(c.stay), wayOf(c.other)]).toEqual(['Straight on', 'Turn left']);
  });
  it('has nothing for those who come back over a road of only one map, or where there is no fork', () => {
    // Around the corner onto the other road, or back the way they came: not without a stop.
    expect(nextFork('ruda', 25_000, false, 31_802.55)?.metres).toBeCloseTo(31_802.55 - 25_000 + 21_182);
    expect(nextFork('ruda', 25_000, true, 31_802.55)?.other.at).toBe(48_475);
    expect(nextFork('valakampiai', 100, false, 5268.68)).toBeNull();
  });
});

it('knows the stretch of its own road that is seen from the junction', () => {
  expect([21_000, 21_300, 21_700, 25_000, 30_700, 31_000].map((s) => inSightOfFork('ruda', s))).toEqual([false, true, false, false, true, false]);
  expect([21_300, 48_300, 48_600].map((s) => inSightOfFork('ruda-plus', s))).toEqual([true, true, false]);
  expect(inSightOfFork('bezdonys', 5000)).toBe(false);
});
