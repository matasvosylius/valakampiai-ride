import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Route } from '../src/ride/route';
import { Brooks } from '../src/world/brook';
import type { WorldData } from '../src/world/data';
import { RoadIndex, Surface } from '../src/world/ground';
import type { WorldMeta } from '../src/world/types';

const read = (file: string) => JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'));

describe('rivers and brooks', () => {
  const straight = new Brooks([{ wide: 5, line: Array.from({ length: 41 }, (_, i): [number, number, number] => [i * 5 - 100, 0, 40]), decks: [[10, 30, 1, 0.45, 'concrete']], walls: [] }]);

  it('has water lower than the land, and banks that rise from it', () => {
    expect(straight.bed(0, 0, 43)).toBeLessThan(39.6);
    const up = [2, 3, 4, 5, 6, 7].map((n) => straight.bed(0, n, 43));
    up.slice(1).forEach((y, i) => expect(y).toBeGreaterThan(up[i]!));
    expect(straight.bed(0, 12, 43)).toBe(43);
  });

  it('runs out at both ends without a step, and stays away from streets', () => {
    expect(straight.bed(-100, 0, 43)).toBeCloseTo(43, 3);
    expect(straight.bed(-96, 0, 43)).toBeGreaterThan(42.2);
    expect(straight.bed(0, 0, 43, () => 0)).toBe(43);
  });

  it('knows where the bridge is, and where nothing grows', () => {
    expect(straight.edge(20, 1)).toBe(0.45);
    expect(straight.edge(20, -1)).toBeNull();
    expect(straight.edge(31, 1)).toBeNull();
    expect(straight.wet(0, 1)).toBe(true);
    expect(straight.wet(0, 4)).toBe(false);
  });

  const world = read('public/data/ruda-plus/world.json') as WorldMeta, route = read('public/data/ruda-plus/route.json') as { x: number[]; n: number[]; z: number[]; length: number };
  const notes = read('tools/ruda-plus/notes.json') as { signs: unknown[][]; names: unknown[][]; brooks: [number, ...unknown[]][] };
  const ds = route.length / route.x.length;

  it('runs under every bridge of Kazlųrūdietiškas+ that has a sign with the name of a river', () => {
    const rivers = [...notes.signs, ...notes.names].filter((q) => /PILVĖ|SKRIAUDUPIS/.test(JSON.stringify(q)) && (q[0] as number) > 21150);
    expect(rivers.length).toBeGreaterThanOrEqual(4);
    for (const q of rivers) expect(Math.min(...notes.brooks.map((b) => Math.abs(b[0] - (q[0] as number)))), JSON.stringify(q)).toBeLessThan(20);
  });

  it('lies well below the road, and the bridge reaches across', () => {
    const brooks = new Brooks(world.brooks!);
    expect(world.brooks).toHaveLength(notes.brooks.length);
    notes.brooks.forEach(([s], k) => {
      const i = Math.round(s / ds), q = brooks.find(route.x[i]!, route.n[i]!)!;
      expect(q.d, `${s}`).toBeLessThan(4);
      expect(route.z[i]! - q.level, `${s}`).toBeGreaterThan(1.1);
      expect(route.z[i]! - q.level, `${s}`).toBeLessThan(5.2);
      for (const [a, b] of world.brooks![k]!.decks) for (const end of [a, b]) {
        const j = Math.round(end / ds), w = brooks.find(route.x[j]!, route.n[j]!)!;
        expect(w.d - w.half, `the bridge at ${s} ends at ${end}`).toBeGreaterThan(1);
      }
    });
  });

  it('leaves no strip beside the road with a point missing, and none lower than the road where there is a bridge', () => {
    const way = new Route(route as never), half = (s: number, side = 0) => { const list = side > 0 ? world.roadLeft : side < 0 ? world.roadRight : world.roadHalf; return list[way.wrapIndex(Math.round(s / way.ds))]!; };
    const flat = { at: () => 0, over: (e: number, n: number) => { const p = near(e, n); return way.data.z[p]! - 0.4; } }, near = (e: number, n: number) => { let best = 0, least = Infinity; way.data.x.forEach((x, i) => { const d = (x - e) ** 2 + (way.data.n[i]! - n) ** 2; if (d < least) { least = d; best = i; } }); return best; };
    const data = { route: way, meta: { ...world, half: 0, grid: 1, relief: undefined }, heights: flat, heightAt: flat.over, roadHalfAt: half, paving: { gap: () => 4, dirtGap: () => 4 } } as unknown as WorldData;
    const surface = new Surface(data, new RoadIndex(data));
    for (const [s] of notes.brooks) {
      const start = Math.floor(s / ds / 100) * 100, beyond = surface.beyond(start, 1);
      for (const side of [1, -1]) {
        const long = new Set([0, 1, 50, 99, 100].map((r) => surface.row(way.wrapIndex(start + r), side, surface.fine(start, side), beyond).y.filter(Number.isFinite).length));
        expect(long.size, `${s}`).toBe(1); expect([...long][0]).toBe(22);
      }
    }
    for (const { decks } of world.brooks!) for (const [a, b, side, off] of decks) for (let s = a + 1; s < b; s += 2) {
      const i = Math.round(s / ds), { d, y } = surface.row(i, side), hw = half(i * ds, side);
      d.forEach((o, c) => { if (o - hw <= off && o >= hw) expect(way.at(i * ds).z - y[c]!, `${s}`).toBeLessThan(0.12); });
    }
  });
});
