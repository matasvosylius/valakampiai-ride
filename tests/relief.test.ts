import { describe, expect, it } from 'vitest';
import { Relief } from '../src/world/relief';

const far = { gap: () => 4, dirtGap: () => 4 };
const make = (data: Partial<ConstructorParameters<typeof Relief>[0]>, paving = far) => new Relief({ banks: [], ditches: [], mounds: [], ...data }, 1000, paving);
const at = (r: Relief, s: number, side: number, d: number) => r.at(s, side, d, 50, 50, 0, 0);

describe('ditches, banks and mounds beside the road', () => {
  it('leaves the land alone where nothing was seen', () => {
    const r = make({ ditches: [[100, 200, 1, 3, 1.2, 0.6]] });
    expect(r.reach(400, 1)).toBe(0); expect(r.reach(150, -1)).toBe(0);
    expect(at(r, 400, 1, 3)).toBe(50); expect(at(r, 150, -1, 3)).toBe(50);
  });
  it('digs a ditch as deep as it was, with sloping sides', () => {
    const r = make({ ditches: [[100, 200, 1, 3, 1.2, 0.6]] });
    expect(at(r, 150, 1, 3)).toBeCloseTo(49.4); expect(at(r, 150, 1, 2.2)).toBeGreaterThan(49.45); expect(at(r, 150, 1, 1.7)).toBe(50); expect(r.reach(150, 1)).toBeCloseTo(4.2);
  });
  it('raises a bank to its height above the road, and across the start of the lap', () => {
    const r = make({ banks: [[960, 1000, -1, 3, 9, 1.5], [0, 40, -1, 3, 9, 1.5]] });
    for (const s of [980, 999, 2, 30]) expect(at(r, s, -1, 6)).toBeGreaterThan(51.3);
    expect(at(r, 980, -1, 1)).toBe(50);
  });
  it('takes a stretch that runs on past the start of the lap', () => {
    const r = make({ banks: [[960, 1040, -1, 3, 9, 1.5]] });
    for (const s of [980, 999, 0, 2, 30]) expect(at(r, s, -1, 6)).toBeGreaterThan(51.3);
    expect(at(r, 100, -1, 6)).toBe(50);
  });
  it('keeps drives and side roads level', () => {
    const r = make({ ditches: [[100, 200, 1, 3, 1.2, 0.6]] }, { gap: () => 0, dirtGap: () => 4 });
    expect(at(r, 150, 1, 3)).toBe(50);
  });
  it('keeps the platform of a bus stop level where a ditch comes along right beside the road', () => {
    const ditches: [number, number, number, number, number, number][] = [[100, 200, 1, 2.4, 1.9, 1]];
    // On the platform, 2 m wide, and far from any: what lies nearest there is the edge of the road itself.
    const on = make({ ditches }, { gap: () => -0.6, dirtGap: () => 4 }), beside = make({ ditches }, { gap: () => 1.2, dirtGap: () => 4 });
    expect(at(on, 150, 1, 1.2)).toBe(50); expect(at(beside, 150, 1, 1.2)).toBeLessThan(49.8);
  });
  it('makes a mound highest in its middle', () => {
    const r = make({ mounds: [[300, 1, 6, 8, 6, 1]] });
    expect(at(r, 300, 1, 6)).toBeCloseTo(51); expect(at(r, 303, 1, 6)).toBeLessThan(50.6); expect(at(r, 305, 1, 6)).toBe(50);
  });
  it('lets a whole stretch rise and fall as it was seen, starting level with the road', () => {
    const r = make({ lays: [[1, [[100, [[2, 0.5], [5, 0.5], [20, 1]]], [140, [[2, 1], [5, 1], [20, 1]]]]]] });
    expect(at(r, 100, 1, 3)).toBeCloseTo(50.5); expect(at(r, 120, 1, 3)).toBeCloseTo(50.75); expect(at(r, 140, 1, 3)).toBeCloseTo(51);
    expect(at(r, 120, 1, 0)).toBeCloseTo(50); expect(at(r, 120, 1, 1)).toBeGreaterThan(50.2);
    // Beyond its reach the heights of the map take over, and it ends softly.
    expect(r.reach(120, 1)).toBeGreaterThan(9); expect(at(r, 120, 1, 20)).toBe(50);
    expect(at(r, 146, 1, 3)).toBeGreaterThan(50.2); expect(at(r, 146, 1, 3)).toBeLessThan(50.9);
    expect(at(r, 160, 1, 3)).toBe(50); expect(at(r, 120, -1, 3)).toBe(50);
  });
  it('digs its ditches into that lie of the land', () => {
    const lays: [number, [number, [number, number][]][]][] = [[1, [[100, [[2, 0.5], [20, 0.5]]], [200, [[2, 0.5], [20, 0.5]]]]]], r = make({ lays, ditches: [[100, 200, 1, 5, 1.2, 0.6]] });
    expect(at(r, 150, 1, 8)).toBeCloseTo(50.5); expect(at(r, 150, 1, 5)).toBeLessThan(50.1);
  });
});
