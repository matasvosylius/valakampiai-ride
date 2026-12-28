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
  it('makes a mound highest in its middle', () => {
    const r = make({ mounds: [[300, 1, 6, 8, 6, 1]] });
    expect(at(r, 300, 1, 6)).toBeCloseTo(51); expect(at(r, 303, 1, 6)).toBeLessThan(50.6); expect(at(r, 305, 1, 6)).toBe(50);
  });
});
