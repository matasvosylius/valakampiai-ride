import { describe, expect, it } from 'vitest';
import { fronts, gates } from '../src/world/halls';
import type { Made, Part } from '../src/world/made';

const wall = (a: [number, number], b: [number, number]) => ({ a, b, L: Math.hypot(b[0] - a[0], b[1] - a[1]) });
/** A house of 24 x 18 m, counter-clockwise; its first wall looks south. */
const house = [wall([0, 0], [24, 0]), wall([24, 0], [24, 18]), wall([24, 18], [0, 18]), wall([0, 18], [0, 0])];
const box = (x: number, wide: number): Part => ['box', 'glass', '#25323a', x, 0.1, 0.05, wide, 3, 0.05];

describe('doors for lorries', () => {
  it('stand in every long wall of a hall', () => expect(gates(house, []).map((g) => g.length)).toEqual([2, 2, 2, 2]));

  it('are not behind the glass of a shop: it has one, where its front is free', () => {
    const shop: Made[] = [[8, -0.1, 180, [box(0, 14)]]];
    expect(fronts(shop, [0, 0], [24, 0])).toEqual([[1, 15].map((v) => expect.closeTo(v, 5))]);
    expect(gates(house, shop)).toEqual([[expect.closeTo(19.5, 5)], [], [], []]);
  });

  it('are round the corner where the front has no room', () => {
    expect(gates(house, [[11, -0.1, 180, [box(0, 20)]]])).toEqual([[], [4], [], []]);
    expect(gates(house, [[13, -0.1, 180, [box(0, 20)]]])).toEqual([[], [], [], [14]]);
  });

  it('do not mind what stands before the wall or looks another way', () => {
    expect(fronts([[12, -9, 180, [box(0, 4)]], [12, -0.1, 90, [box(0, 4)]]], [0, 0], [24, 0])).toEqual([]);
  });
});
