/** The small things along the long loop: worn asphalt, flowers, and what stands in the fields. */
import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { expect, test } from 'vitest';
import type { Route } from '../src/ride/route';
import { kerbed } from '../src/world/asphalt';
import type { Living } from '../src/world/life';
import { flowerAt } from '../src/world/scatter';
import { shadeInSight, type Sight } from '../src/world/understorey';

const read = (map: string, name: string) => JSON.parse(readFileSync(`public/data/${map}/${name}.json`, 'utf8'));

test('the edge of the asphalt crumbles only where no kerb holds it', () => {
  // A straight road eastward, 3 m to either side, with a kerb on its left from 40 to 80 m that has points only at its ends.
  const route = { length: 160, at: (s: number) => ({ x: s, n: 0 }) } as unknown as Route;
  expect([...kerbed(route, [[[40, 3.1], [80, 3.1]]], () => 3, 8)]).toEqual([0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  expect(kerbed(route, [[[40, 9], [80, 9]]], () => 3, 8).some(Boolean)).toBe(false); // that of another street
});

test('poppies and cornflowers stand by the grain, lupins in the shade', () => {
  const all = (shade: number, corn: boolean) => new Set(Array.from({ length: 400 }, (_, i) => flowerAt((i % 20) / 20, Math.floor(i / 20) / 20, shade, corn)));
  expect(all(0, true)).toEqual(new Set([...all(0, true)].filter((k) => k >= 8)));
  expect([9, 10].every((k) => all(0, true).has(k))).toBe(true);
  expect([9, 10].some((k) => all(0, false).has(k) || all(0.8, false).has(k))).toBe(false);
  expect(all(0.8, false)).toEqual(new Set([12, 13]));
});

const ALL = ['bale', 'cow', 'crow', 'fence', 'film', 'lying cow', 'red cow', 'stones', 'stork', 'tower', 'tractor', 'trough'];
test.each(['ruda', 'bezdonys', 'ruda-plus', 'treniruociu'])('animals and bales stand in the fields, never on the road: %s', (map) => {
  const life: Living[] = read(map, 'streets').life, route = read(map, 'route'), { roadHalf } = read(map, 'world'), kinds = new Set(life.map((q) => q[3]));
  expect([...kinds].filter((k) => !ALL.includes(k))).toEqual([]); expect(kinds.size).toBeGreaterThan(map.startsWith('ruda') ? 8 : 4); // beside the other two no bales or tractors were seen
  if (map === 'ruda') expect(kinds).toEqual(new Set(ALL));
  // Where a loop shares a road with another one, whoever rides straight on there comes past those of the other one.
  const other = map === 'treniruociu' ? read('bezdonys', 'route') : route;
  for (const [e, n, way, what] of life) {
    let gap = Infinity;
    for (let i = 0; i < route.x.length; i++) gap = Math.min(gap, Math.hypot(route.x[i] - e, route.n[i] - n) - roadHalf[i]);
    expect(gap, `${what} at ${e}, ${n}`).toBeGreaterThan(4);
    if (gap >= 140) expect(Math.min(...other.x.map((x: number, i: number) => Math.hypot(x - e, other.n[i] - n)))).toBeLessThan(145);
    expect(way >= 0 && way <= 360).toBe(true);
  }
});

test('a tree throws a shadow only where somebody can see it', () => {
  // Looking north, that is towards -z, with a low sun in the west: shadows fall eastward and get some 80 m long.
  const el = 19 * Math.PI / 180, sun = new Vector3(-Math.cos(el), Math.sin(el), 0), focus = new Vector3(0, 0, -30), eye: Sight = { x: 0, z: 0, look: new Vector3(0, 0, -1), half: 1.1 };
  const seen = (x: number, z: number, from = eye) => shadeInSight(from, focus, sun, x, z, 4, 20);
  expect(seen(5, -30)).toBe(true); // stands in the picture
  expect(seen(-50, -30)).toBe(true); // stands beside it, its shadow lies in it
  expect(seen(-100, -30)).toBe(true); // the tip of its shadow still does
  expect(seen(-150, -30)).toBe(false); // too far away for that
  expect(seen(70, -30)).toBe(false); // throws it out of the picture, and too far away as well
  expect(seen(-20, 40)).toBe(false); // behind the viewer
  expect(seen(-20, 40, { ...eye, look: new Vector3(0, 0, 1) })).toBe(false); // who turns round, but it is far from where shadows are drawn
  expect(seen(-20, 14, { ...eye, look: new Vector3(0, 0, 1) })).toBe(true);
  expect(seen(-20, 40, { ...eye, half: Math.PI })).toBe(true); // from high above everything counts
});
