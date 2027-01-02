/** A ride goes over from one map to the other in the middle of the road that both have. What stands and lies there has to be the very same in both (tools/loop/join.py). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FORKS } from '../src/ride/forks';
import type { StreetData } from '../src/world/paving';

type Place = [e: number, n: number];
const read = (map: string, name: string) => readFileSync(new URL(`../public/data/${map}/${name}`, import.meta.url)), json = <T>(map: string, name: string) => JSON.parse(String(read(map, name))) as T;
const maps = (['ruda', 'ruda-plus'] as const).map((map) => {
  const { x, n, ds } = json<{ x: number[]; n: number[]; ds: number }>(map, 'route.json'), [out, home] = FORKS.map((f) => f.roads[map]!.at) as [number, number];
  return { map, x, n, own: (i: number) => i * ds > out && i * ds < home, streets: json<StreetData>(map, 'streets.json') };
});

/** Squares of 100 m near the road that both have, and far enough from the roads that only one of them has. */
const near = new Set<string>(), key = (e: number, n: number) => `${Math.floor(e / 100)} ${Math.floor(n / 100)}`;
const round = (e: number, n: number, reach: number, each: (k: string) => void) => { for (let a = -reach; a <= reach; a++) for (let b = -reach; b <= reach; b++) each(key(e + a * 100, n + b * 100)); };
maps[1]!.x.forEach((e, i) => { if (i % 20 === 0 && !maps[1]!.own(i)) round(e, maps[1]!.n[i]!, 1, (k) => near.add(k)); });
for (const { x, n, own } of maps) x.forEach((e, i) => { if (i % 20 === 0 && own(i)) round(e, n[i]!, 4, (k) => near.delete(k)); });

const middle = (flat: number[]): Place => { let e = 0, n = 0; for (let i = 0; i < flat.length; i += 2) { e += flat[i]!; n += flat[i + 1]!; } return [(2 * e) / flat.length, (2 * n) / flat.length]; };
const KINDS: Record<string, (s: StreetData) => [Place, unknown][]> = {
  'the paving, piece by piece': (s) => (s.paved ?? []).flatMap(({ k, a, o, p }) => p.map((flat): [Place, unknown] => { const [e, n] = middle(flat); return [[o[0] + e / 100, o[1] + n / 100], [k, a, flat.length]]; })),
  'painted lines': (s) => s.lines.map((l) => [[l[0], l[1]], l]), kerbs: (s) => s.kerbs.flatMap((l) => l.map((q): [Place, unknown] => [[q[0], q[1]], null])),
  signs: (s) => s.signs.map((q) => [[q[0], q[1]], q]), 'what stands beside it': (s) => s.things.map((q) => [[q[0], q[1]], q]), writing: (s) => (s.names ?? []).map((q) => [[q[0], q[1]], q]),
  graves: (s) => (s.graves ?? []).map((q) => [[q[0], q[1]], q]), 'hedges and small trees': (s) => [...s.front!.hedges.map((q): [Place, unknown] => [[q[3][0]![0], q[3][0]![1]], q]), ...s.front!.plants.map((q): [Place, unknown] => [[q[0], q[1]], q])],
};
const there = (list: [Place, unknown][]) => list.filter(([[e, n]]) => near.has(key(e, n))).map(([[e, n], what]) => `${e.toFixed(2)}, ${n.toFixed(2)}: ${JSON.stringify(what)}`).sort();

describe('the road that Kazlųrūdietiškas and Kazlųrūdietiškas+ share', () => {
  it('is a long one', () => { expect(near.size).toBeGreaterThan(400); });
  it.each(Object.keys(KINDS))('has the same on both maps: %s', (kind) => {
    const [a, b] = maps.map(({ streets }) => there(KINDS[kind]!(streets))) as [string[], string[]], inA = new Set(a), inB = new Set(b);
    expect(a.filter((q) => !inB.has(q)).slice(0, 5), 'only on the short one').toEqual([]); expect(b.filter((q) => !inA.has(q)).slice(0, 5), 'only on the long one').toEqual([]); expect(a).toHaveLength(b.length);
  });
  it('has the same trees', () => {
    const [a, b] = maps.map(({ map }) => {
      const t = read(map, 'trees.bin'), per = json<{ per?: number }>(map, 'world.json').per ?? 5, out = new Set<string>();
      for (let o = 0; o < t.length; o += 10) { const e = t.readInt16LE(o) / per, n = t.readInt16LE(o + 2) / per; if (near.has(key(e, n))) out.add(`${e} ${n} ${t[o + 6]} ${t[o + 7]} ${t[o + 8]} ${t[o + 9]}`); }
      return out;
    }) as [Set<string>, Set<string>];
    expect(a.size).toBeGreaterThan(20_000); expect(a.size).toBe(b.size); expect([...a].filter((q) => !b.has(q)).slice(0, 5)).toEqual([]);
  });
});
