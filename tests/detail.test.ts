/** The small things along the long loop: worn asphalt, flowers, and what stands in the fields. */
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { Route } from '../src/ride/route';
import { kerbed } from '../src/world/asphalt';
import type { Living } from '../src/world/life';
import { flowerAt } from '../src/world/scatter';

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
test.each(['ruda', 'bezdonys'])('animals and bales stand in the fields, never on the road: %s', (map) => {
  const life: Living[] = read(map, 'streets').life, route = read(map, 'route'), { roadHalf } = read(map, 'world'), kinds = new Set(life.map((q) => q[3]));
  expect([...kinds].filter((k) => !ALL.includes(k))).toEqual([]); expect(kinds.size).toBeGreaterThan(8);
  if (map === 'ruda') expect(kinds).toEqual(new Set(ALL));
  for (const [e, n, way, what] of life) {
    let gap = Infinity;
    for (let i = 0; i < route.x.length; i++) gap = Math.min(gap, Math.hypot(route.x[i] - e, route.n[i] - n) - roadHalf[i]);
    expect(gap, `${what} at ${e}, ${n}`).toBeGreaterThan(4);
    expect(gap).toBeLessThan(140);
    expect(way >= 0 && way <= 360).toBe(true);
  }
});
