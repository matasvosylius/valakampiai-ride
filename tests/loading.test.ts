import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Laying, SPOT, VIEW, trace } from '../src/loading/lap';
import { MAPS } from '../src/maps';

const page = readFileSync('index.html', 'utf8');

describe('the loading screen', () => {
  it('follows the loop drawn in index.html all the way round', () => {
    const path = /<path[^>]* d="(M[^"]+)"/.exec(page)![1]!, { x, y, at } = trace(path);
    expect(at[0]).toBe(0); expect(at.at(-1)).toBeCloseTo(1);
    for (let i = 1; i < at.length; i++) expect(at[i]!).toBeGreaterThanOrEqual(at[i - 1]!);
    expect(Math.hypot(x.at(-1)! - x[0]!, y.at(-1)! - y[0]!)).toBeLessThan(2);
  });
  it('counts the kilometres where the road does not run through them', () => {
    const first = /<path[^>]* d="(M[^"]+)"/.exec(page)![1]!;
    for (const map of Object.values(MAPS)) {
      const { x, y } = trace(map.outline ?? first), [mid, foot] = map.count ?? SPOT, wide = map.km.replace('.', '').slice(0, 3).length * 41 + 20;
      const near = Math.min(...x.map((px, i) => Math.hypot(Math.max(0, Math.abs(px - mid) - wide / 2), Math.max(0, foot - 53 - y[i]!, y[i]! - foot - 35))));
      expect(near, map.name).toBeGreaterThan(8); // half the width of the road
      expect(mid - wide / 2).toBeGreaterThan(VIEW.x); expect(mid + wide / 2).toBeLessThan(VIEW.x + VIEW.w); expect(foot + 36).toBeLessThan(VIEW.y + VIEW.h);
    }
  });
  it('never goes back and never stands still while it waits', () => {
    const l = new Laying();
    for (let i = 0, was = 0; i < 60 * 25; i++) {
      // News in rough steps, once even backwards, and then none for a long time.
      if (i === 30) l.to(0.2); if (i === 90) l.to(0.12); if (i === 200) l.to(0.55);
      l.step(1 / 60);
      expect(l.at).toBeGreaterThanOrEqual(was); if (i > 60) expect(l.at).toBeGreaterThan(was);
      expect(l.at - was).toBeLessThan(0.01);
      was = l.at;
    }
    expect(l.at).toBeLessThan(0.99); expect(l.there).toBe(false);
  });
  it('closes the lap soon after everything is ready', () => {
    const l = new Laying();
    l.to(0.8); for (let i = 0; i < 60 * 6; i++) l.step(1 / 60);
    l.to(1, true); let n = 0;
    while (!l.there && n < 600) { l.step(1 / 60); n++; }
    expect(n / 60).toBeLessThan(2.4);
  });
  it('jumps instead of moving for those who asked for less motion', () => {
    const l = new Laying(true);
    l.to(0.4); l.step(1 / 60); expect(l.at).toBe(0.4);
    l.to(1, true); l.step(1 / 60); expect(l.there).toBe(true);
  });
});
