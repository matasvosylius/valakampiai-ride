import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Route } from '../src/ride/route';
import { corners, nextCorner, Signal } from '../src/ride/signal';

const load = (folder: string) => { const read = (name: string) => JSON.parse(readFileSync(`public/data/${folder}${name}.json`, 'utf8')); const route = new Route(read('route')); return { route, all: corners(route, read('world').streets) }; };
const where = (folder: string) => load(folder).all.map(({ from, to, side }) => [Math.round((from + to) / 20) * 10, side]);

describe('corners', () => {
  it('are where the way goes on along another street, and not where a road bends', () => {
    expect(where('')).toEqual([[1250, 1], [2680, 1]]);
    expect(where('ruda/').map((c) => c[1])).toEqual([-1, -1, -1, 1, -1]);
    // The lap begins in the middle of a corner, and that is one corner all the same.
    expect(load('ruda/').all.at(-1)!.to).toBeGreaterThan(load('ruda/').route.length);
  });
  it.each(['', 'ruda/', 'ruda-plus/', 'bezdonys/', 'treniruociu/'])('begin and end within a few metres of their middle on %s', (folder) => {
    const { route, all } = load(folder);
    expect(all.length).toBeGreaterThan(1);
    for (const { from, to } of all) { expect(to - from).toBeGreaterThan(1); expect(to - from).toBeLessThan(36); expect(from).toBeGreaterThan(route.from); }
    for (let i = 1; i < all.length; i++) expect(all[i]!.from - all[i - 1]!.to).toBeGreaterThan(20);
  });
  it('turn the other way for those who ride the other way round', () => {
    const { route, all: [a, b] } = load(''), at = (s: number, back: boolean) => nextCorner([a!, b!], s, back, route)!;
    expect(at(a!.from - 50, false)).toEqual({ metres: 50, side: 1 });
    expect(at(a!.to + 50, true)).toEqual({ metres: 50, side: -1 });
    // Behind the last one comes the first one of the next lap.
    expect(at(b!.to + 1, false).metres).toBeCloseTo(route.length - b!.to - 1 + a!.from, 6);
  });
});

describe('the signal', () => {
  const ride = (v: number, side: -1 | 1 = -1, free: (metres: number) => boolean = () => true) => {
    const s = new Signal(), seen: { metres: number; arm: number }[] = [];
    for (let m = 120; m > -40; m -= v / 60) { s.step(1 / 60, { metres: m, side }, v, free(m)); seen.push({ metres: m, arm: s.arm }); }
    return seen;
  };
  it.each([4, 8, 12, 16])('is out before the corner, and both hands are back when it comes, at %i m/s', (v) => {
    const seen = ride(v), out = seen.filter((q) => q.arm === -1);
    expect(out.length / 60).toBeGreaterThan(1.7);
    expect(Math.max(...seen.filter((q) => q.arm).map((q) => q.metres))).toBeLessThan(v * 3.6);
    for (const q of seen) if (q.metres < v * 0.3) expect(q.arm).toBeCloseTo(0, 10);
  });
  it('comes once, and with the arm of that side', () => {
    const arms = ride(9, 1).map((q) => q.arm), starts = arms.filter((a, i) => a > 0 && !arms[i - 1]).length;
    expect(starts).toBe(1); expect(Math.min(...arms)).toBe(0); expect(Math.max(...arms)).toBe(1);
  });
  it('is never hurried, and gives way when that hand is needed', () => {
    expect(ride(9, -1, (m) => m < 14).every((q) => !q.arm)).toBe(true);
    const cut = ride(9, -1, (m) => m > 20);
    expect(cut.filter((q) => q.metres < 14).every((q) => Math.abs(q.arm) < 1e-9)).toBe(true);
    const arms = cut.map((q) => q.arm); for (let i = 1; i < arms.length; i++) expect(Math.abs(arms[i]! - arms[i - 1]!)).toBeLessThan(0.04);
  });
  it('is over before the corner, too, when they get faster or the picture stands still for a moment', () => {
    const s = new Signal(); let v = 7, late = 0, out = 0;
    for (let m = 60; m > -20; m -= v / 60) { v += 3 / 60; s.step(1 / 60, { metres: m, side: 1 }, v, true); out = Math.max(out, s.arm); if (m < v * 0.25) late = Math.max(late, s.arm); }
    expect(out).toBe(1); expect(late).toBeLessThan(1e-9);
    const t = new Signal(); for (let m = 40; m > 12; m -= 0.15) t.step(1 / 60, { metres: m, side: 1 }, 9, true);
    expect(t.arm).toBe(1); for (let k = 0; k < 36; k++) t.step(1 / 60, { metres: 180, side: -1 }, 9, true);
    expect(t.arm).toBe(0);
  });
  it('comes for each of two corners close to each other', () => {
    const s = new Signal(), sides: number[] = [];
    for (let m = 90; m > -60; m -= 9 / 60) { s.step(1 / 60, m > 0 ? { metres: m, side: -1 } : { metres: m + 75, side: 1 }, 9, true); if (Math.abs(s.arm) === 1 && sides.at(-1) !== s.side) sides.push(s.side); }
    expect(sides).toEqual([-1, 1]);
  });
  it('is not shown by those who hardly move', () => { expect(ride(1.5).every((q) => !q.arm)).toBe(true); });
});
