/** A roof noted as a gable on a house that is no plain box. */
import { describe, expect, it } from 'vitest';
import { gablesOf, mainGable, onWall, roofOver, type Gable } from '../src/world/gables';
import { inside, type P2, type Rect } from '../src/world/buildings';

const box = (cx: number, cy: number, la: number, lb: number): Rect => ({ cx, cy, ax: 1, ay: 0, la, lb });
/** All walls with a gable over them, by their number. */
const gabled = (all: Gable[], p: P2[]) => p.flatMap((a, i) => (onWall(all, a, p[(i + 1) % p.length]!).some((o) => !o.side) ? [i] : []));
const high = (g: Gable) => g.lift + g.lb * g.pitch;

describe('gables', () => {
  it('give an L-shaped house one on each wing, the one of the wing no higher', () => {
    // 12 by 8 m along the street, and a wing of 5 by 4 m towards it
    const p: P2[] = [[-6, -4], [-5, -4], [-5, -8], [0, -8], [0, -4], [6, -4], [6, 4], [-6, 4]], parts = [box(0, 0, 6, 4), box(-2.5, -6, 2.5, 2)];
    const all = gablesOf(mainGable(parts, parts[0]!, undefined), parts.slice(1), 1, false, (e, n) => inside(p, e, n));
    expect(all).toHaveLength(2);
    const [main, wing] = all as [Gable, Gable];
    expect(Math.abs(main.ax)).toBeCloseTo(1); expect(wing.ay).toBeCloseTo(-1);
    expect(high(wing)).toBeLessThan(high(main)); expect(wing.lb).toBeCloseTo(2.5);
    expect(wing.ends).toEqual([false, true]); // it runs into the main roof
    expect(wing.cy + wing.la).toBeCloseTo(0); // as far as the ridge of that
    expect(gabled(all, p)).toEqual([2, 5, 7]); // the front of the wing and both ends of the house
  });
  it('make a part that stands out on both sides one roof from wall to wall, and a wide dormer where there are rooms under it', () => {
    const p: P2[] = [[-5, -4], [-2, -4], [-2, -6], [2, -6], [2, -4], [5, -4], [5, 4], [2, 4], [2, 6], [-2, 6], [-2, 4], [-5, 4]], parts = [box(0, 0, 5, 4), { ...box(0, 0, 6, 2), ax: 0, ay: 1 }];
    const [main, across] = gablesOf(parts[0]!, parts.slice(1), 1, true, (e, n) => inside(p, e, n)) as [Gable, Gable];
    expect(across.ends).toEqual([true, true]); expect(across.la).toBeCloseTo(6);
    expect(across.lift).toBeGreaterThan(1); expect(high(across)).toBeLessThan(high(main));
    expect(gabled([main, across], p)).toEqual([2, 5, 8, 11]);
    expect(onWall([main, across], p[1]!, p[2]!)[0]?.side).toBe(true); // its sides are as high as its front
  });
  it('do not stand twice over one wall', () => {
    const p: P2[] = [[-8, -4], [-4, -4], [-4, -6], [4, -6], [4, -4], [8, -4], [8, 4], [3, 4], [3, 6], [-3, 6], [-3, 4], [-8, 4]];
    const all = gablesOf(box(0, 0, 8, 4), [{ ...box(0, 0, 6, 3), ax: 0, ay: 1 }, box(0, -5, 4, 1)], 1, false, (e, n) => inside(p, e, n));
    expect(all.map((g) => [Math.round(g.ay), g.lb, g.ends[0]])).toEqual([[0, 4, true], [1, 3, false], [-1, 4, false]]);
    expect(gabled(all, p)).toEqual([2, 5, 8, 11]);
    expect(roofOver(all.slice(1), 0, -5.5)).toBeCloseTo(3.88); expect(roofOver(all.slice(1), 7, 0)).toBe(-1);
  });
  it('run the way that was noted', () => {
    const q = box(0, 0, 6, 4), noted: Rect = { cx: 0, cy: 0, ax: 0, ay: 1, la: 4, lb: 6 };
    expect(Math.abs(mainGable([q], noted, true).ay)).toBeCloseTo(1);
    expect(Math.abs(mainGable([q], noted, undefined).ax)).toBeCloseTo(1);
  });
});
