import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { MapId } from '../src/maps';
import { countsFrom, FORKS, inSightOfFork, neighbour, nextFork, OWN, roadOn, seamOf, wayOf } from '../src/ride/forks';
import { BEFORE } from '../src/over/crossing';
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
      if (fork.ends) {
        // Here the other way goes no farther. The game ends the ride a little behind the fork, some time after the finish line.
        const end = routeOf(fork.ends), at = fork.roads[fork.ends]!.at;
        expect(end.to - at).toBeGreaterThan(15);
        expect(at - BEFORE - end.open![1]).toBeGreaterThan(100);
        expect(at - BEFORE - end.open![1]).toBeLessThan(150);
      } else expect(apart(first.latLon(one.at - dir * 60), second.latLon(two.at - dir * 60))).toBeGreaterThan(40);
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
  it('offers the road of the other one round the corner to those who come over a road that only one has', () => {
    const PLUS = 49_358.85, RUDA = 31_802.55;
    // From Bartininkai into Kazlų Rūda on the short loop: right, and over the long one the other way round. And from Antanavas on the long one: left.
    const a = nextFork('ruda', 29_918.7, false, RUDA)!, b = nextFork('ruda-plus', 47_475, false, PLUS)!;
    expect(a).toMatchObject({ stay: { map: 'ruda' }, other: { map: 'ruda-plus', at: 48_475, back: true }, shared: 0 });
    expect(a.metres).toBeCloseTo(1000);
    expect([wayOf(a.stay), wayOf(a.other)]).toEqual(['Straight on', 'Turn right']);
    expect(b).toMatchObject({ metres: 1000, stay: { map: 'ruda-plus' }, other: { map: 'ruda', at: 30_918.7, back: true }, shared: 0 });
    expect([wayOf(b.stay), wayOf(b.other)]).toEqual(['Turn right', 'Turn left']);
    // The same in Bartininkai for those who ride the other way round.
    const c = nextFork('ruda', 22_182, true, RUDA)!, d = nextFork('ruda-plus', 22_182, true, PLUS)!;
    expect(c.metres).toBeCloseTo(1000); expect(c).toMatchObject({ other: { map: 'ruda-plus', at: 21_182, back: false }, shared: 0 });
    expect([wayOf(c.stay), wayOf(c.other)]).toEqual(['Turn right', 'Turn left']);
    expect(d.metres).toBeCloseTo(1000); expect(d).toMatchObject({ other: { map: 'ruda', at: 21_182, back: false }, shared: 0 });
    expect([wayOf(d.stay), wayOf(d.other)]).toEqual(['Straight on', 'Turn right']);
  });
  it('has something to choose wherever two of them meet, from every side', () => {
    // Where the one road of both begins or ends, both of its arms are there to come from.
    for (const { roads, ends, after } of FORKS) for (const [map, arm] of Object.entries(roads) as [MapId, { at: number }][]) for (const back of [false, true]) {
      if (ends && (ends !== map || back)) continue;
      const before = arm.at + (back ? 300 : -300), c = nextFork(map, before, back, routeOf(map).length);
      expect(c?.metres, `${map} ${arm.at} ${back} ${after}`).toBeCloseTo(300, 0);
    }
    expect(nextFork('valakampiai', 100, false, 5268.68)).toBeNull();
  });
});

describe('the forks between Bezdonys and Verkiai', () => {
  const BEZ = routeOf('bezdonys').length, TREN = routeOf('treniruociu').length;
  it('offers the way to Verkiai to those on the loop, where that turns off', () => {
    const c = nextFork('bezdonys', 8_349.85, false, BEZ)!;
    expect(c).toMatchObject({ stay: { map: 'bezdonys' }, other: { map: 'treniruociu', at: 32_064, back: true }, shared: 0 });
    expect([wayOf(c.stay), wayOf(c.other)]).toEqual(['Turn right', 'Straight on']);
    expect([roadOn('left', c).map, roadOn('right', c).map]).toEqual(['treniruociu', 'bezdonys']);
  });
  it('and to those who ride it the other way round', () => {
    const c = nextFork('bezdonys', 9_449.85, true, BEZ)!;
    expect(c).toMatchObject({ other: { map: 'treniruociu', at: 32_064, back: true }, shared: 11_880 });
    expect([wayOf(c.stay), wayOf(c.other)]).toEqual(['Turn left', 'Turn right']);
  });
  it('offers the loop to those who come from Verkiai: straight on, the other way round', () => {
    const c = nextFork('treniruociu', 31_064, false, TREN)!;
    expect(c.metres).toBeCloseTo(1000); expect(c).toMatchObject({ other: { map: 'bezdonys', at: 9_349.85, back: true }, shared: 0 });
    expect([wayOf(c.stay), wayOf(c.other)]).toEqual(['Turn left', 'Straight on']);
  });
  it('and to those who come back from Bezdonys', () => {
    const c = nextFork('treniruociu', 33_064, true, TREN)!;
    expect(c.metres).toBeCloseTo(1000); expect(c).toMatchObject({ other: { map: 'bezdonys', at: 9_349.85, back: true }, shared: 11_880 });
    expect([wayOf(c.stay), wayOf(c.other)]).toEqual(['Turn right', 'Turn left']);
  });
  it('offers the loop where the way from Verkiai ends, and only there', () => {
    const c = nextFork('treniruociu', 42_270, false, TREN)!;
    expect(c.metres).toBeCloseTo(1000); expect(c).toMatchObject({ stay: { map: 'treniruociu', ends: true }, other: { map: 'bezdonys', at: 243.7, back: false } });
    expect([wayOf(roadOn('left', c)), wayOf(roadOn('right', c))]).toEqual(['Finish here', 'Straight on']);
    // Those on the loop have nothing to choose there, and nobody on the way back from its end.
    expect(nextFork('bezdonys', 20_000, false, BEZ)?.other.at).toBe(32_064);
    expect(nextFork('bezdonys', 1_000, true, BEZ)?.metres).toBeCloseTo(BEZ + 1_000 - 9_350, 0);
    expect(nextFork('treniruociu', 43_285, true, TREN)?.other.at).toBe(9_349.85);
  });
  it('has nothing behind the last fork of a way that is no loop', () => {
    expect(nextFork('treniruociu', 30_000, true, TREN)).toBeNull();
    expect(nextFork('treniruociu', 43_280, false, TREN)).toBeNull();
  });
});

it('knows which map belongs to which', () => {
  expect((['valakampiai', 'ruda', 'ruda-plus', 'bezdonys', 'treniruociu'] as const).map(neighbour)).toEqual([null, 'ruda-plus', 'ruda', 'treniruociu', 'bezdonys']);
});
describe('the metres from which the asphalt gets its cracks and its seams', () => {
  const counted = (map: MapId, s: number) => { const { length } = routeOf(map); return countsFrom(map) + (s > seamOf(map) ? s - length : s); };
  for (const [a, b] of [['ruda', 'ruda-plus'], ['bezdonys', 'treniruociu']] as const) it(`are the same on both roads: ${a} and ${b}`, () => {
    const one = routeOf(a), two = routeOf(b), [from, to] = OWN[a]!;
    let places = 0;
    for (let s = 10; s < one.length; s += 50) {
      if (s > from! - 5 && s < to + 5) continue;
      // Where is that on the other road? Its metres may be counted backwards from the end of a lap.
      const m = counted(a, s), p = one.latLon(s), q = two.latLon(two.wrap(b === 'ruda-plus' && m < 0 ? m + two.length : m));
      expect(apart(p, q), `${a} ${s}`).toBeLessThan(0.1);
      if (b === 'ruda-plus') expect(counted(b, two.wrap(m))).toBeCloseTo(m, 1);
      places++;
    }
    expect(places).toBeGreaterThan(200);
    expect(seamOf('treniruociu')).toBe(Infinity);
  });
});

it('knows the stretch of its own road that is seen from the junction', () => {
  expect([21_000, 21_300, 21_700, 25_000, 30_700, 31_000].map((s) => inSightOfFork('ruda', s))).toEqual([false, true, false, false, true, false]);
  expect([21_300, 48_300, 48_600].map((s) => inSightOfFork('ruda-plus', s))).toEqual([true, true, false]);
  expect([900, 1_000, 1_400, 5_000, 9_000, 9_400].map((s) => inSightOfFork('bezdonys', s))).toEqual([false, true, false, false, true, false]);
  expect([100, 31_000, 31_900, 32_100, 43_500].map((s) => inSightOfFork('treniruociu', s))).toEqual([false, false, true, false, false]);
  expect(inSightOfFork('valakampiai', 1_000)).toBe(false);
});
