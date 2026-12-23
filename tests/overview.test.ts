import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Route, type RouteData } from '../src/ride/route';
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
  const meta = read('assets/overview/overview.json'), route = new Route(read('data/route.json') as RouteData);
  it('has whole trees and the places by the loop', () => {
    expect(statSync(new URL('../public/assets/overview/trees.bin', import.meta.url)).size % 8).toBe(0);
    expect(meta.places.map((p: { name: string }) => p.name)).toEqual(['2-asis paplūdimys', '1-asis paplūdimys', 'Antakalnio g. bridge']);
  });
  it('puts the bridge beside the loop at 2.67 km', () => {
    const [e, n] = meta.places[2].at, p = route.at(2670);
    expect(Math.hypot(p.x - e, p.n - n)).toBeLessThan(60);
  });
});
