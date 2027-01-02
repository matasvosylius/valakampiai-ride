import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Route, type RouteData } from '../src/ride/route';
import { MAPS } from '../src/maps';
import type { OverviewMeta } from '../src/overview/relief';
import { freeShift, meet, type Box } from '../src/ui/pins';

const read = (path: string) => JSON.parse(readFileSync(new URL(`../public/${path}`, import.meta.url), 'utf8'));

describe('labels on the map', () => {
  const card: Box = [100, 0, 200, 100];
  it('stay where they are when nothing is in the way', () => {
    expect(freeShift([0, 0, 50, 20], [card], 40)).toBe(0);
    expect(freeShift([120, 110, 170, 130], [card], 40)).toBe(0);
  });
  it('step aside by the shortest way', () => {
    const box: Box = [70, 10, 110, 30], d = freeShift(box, [card], 40)!;
    expect(d).toBe(-11);
    expect(meet([box[0] + d, box[1], box[2] + d, box[3]], card)).toBe(false);
  });
  it('give up when the step would take them off their stem, or onto another card', () => {
    expect(freeShift([130, 10, 170, 30], [card], 20)).toBeNull();
    expect(freeShift([70, 10, 110, 30], [card, [0, 0, 65, 100]], 40)).toBeNull();
  });
});

describe('data for the view from above', () => {
  const maps = Object.values(MAPS).map((m) => ({ id: m.id, folder: m.overview.slice(1), meta: read(`${m.overview.slice(1)}overview.json`) as OverviewMeta, route: new Route(read(`${m.folder.slice(1)}route.json`) as RouteData) }));
  const size = (path: string) => statSync(new URL(`../public/${path}`, import.meta.url)).size;
  for (const { id, folder, meta, route } of maps) {
    it(`has whole trees and a whole far land for ${id}`, () => {
      expect(size(`${folder}trees.bin`) % 8).toBe(0);
      expect(size(`${folder}far.bin`)).toBe(2 * ((2 * meta.far.half) / meta.far.step + 1) ** 2);
    });
    it(`shows the whole loop of ${id} in the finer picture, with land all around it before the haze ends`, () => {
      const [e, n] = meta.at ?? [0, 0], most = Math.max(...route.data.x.map((x) => Math.abs(x - e)), ...route.data.n.map((y) => Math.abs(y - n)));
      expect(most).toBeLessThan(meta.ground - 260); // there it begins to melt into the far picture
      expect(most).toBeLessThan(meta.far.half * 0.3); // and here the haze
    });
    it(`has trees on both sides of ${id}, all along it`, () => {
      const file = readFileSync(new URL(`../public/${folder}trees.bin`, import.meta.url)), u16 = new Uint16Array(file.buffer.slice(file.byteOffset, file.byteOffset + file.length)), cells = new Set<number>(), [e0, n0] = meta.at ?? [0, 0], cell = (e: number, n: number) => Math.floor((e + meta.woods) / 400) * 1000 + Math.floor((n + meta.woods) / 400);
      for (let i = 0; i < u16.length; i += 4) cells.add(cell((u16[i]! / 65535 * 2 - 1) * meta.woods, (u16[i + 1]! / 65535 * 2 - 1) * meta.woods));
      let with_ = 0, all = 0;
      for (let s = 0; s < route.length; s += 200) { const p = route.at(s); all++; if (cells.has(cell(p.x - e0, p.n - n0))) with_++; }
      expect(with_ / all).toBeGreaterThan(0.97);
    });
  }
  it('names the beaches and the bridge of Valakampiai, the bridge beside the loop at 2.67 km', () => {
    const { meta, route } = maps[0]!;
    expect(meta.places.map((p) => p.name)).toEqual(['2-asis paplūdimys', '1-asis paplūdimys', 'Antakalnio g. bridge']);
    const [e, n] = meta.places[2]!.at, p = route.at(2670);
    expect(Math.hypot(p.x - e, p.n - n)).toBeLessThan(60);
  });
  it('has the land beyond the map below the land itself, for it is drawn under that, too', () => {
    for (const { id, folder, meta, route } of maps) {
      const file = readFileSync(new URL(`../public/${folder}far.bin`, import.meta.url)), { half, step, low, scale } = meta.far, [e, n] = meta.at ?? [0, 0], side = (2 * half) / step + 1;
      let above = 0, all = 0;
      for (let s = 0; s < route.length; s += 100) {
        const p = route.at(s), i = Math.round((p.x - e + half) / step), j = Math.round((half - p.n + n) / step);
        all++; if (low + file.readUInt16LE(2 * (j * side + i)) * scale > p.z) above++;
      }
      expect(above / all, id).toBeLessThan(0.02);
    }
  });
  it('names the town and the villages along the loop from Kazlų Rūda, none of them crowding another', () => {
    const { meta, route } = maps[1]!, names = meta.places.map((p) => p.name);
    expect(names).toEqual(expect.arrayContaining(['Kazlų Rūda', 'Jūrė', 'Bagotoji', 'Višakio Rūda']));
    for (const p of meta.places) {
      let near = Infinity;
      for (let s = 0; s < route.length; s += 20) { const q = route.at(s); near = Math.min(near, Math.hypot(q.x - p.at[0], q.n - p.at[1])); }
      expect(near, p.name).toBeLessThan(710);
      for (const q of meta.places) if (q !== p) expect(Math.hypot(p.at[0] - q.at[0], p.at[1] - q.at[1])).toBeGreaterThan(1499);
    }
  });
});
