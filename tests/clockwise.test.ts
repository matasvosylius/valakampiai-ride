/** A group goes round clockwise, seen from above: forwards on the left, back on the right. In the plan of the places, and on the road. */
import { describe, expect, it } from 'vitest';
import { Formation, LEFT, RIGHT, ROW } from '../src/ride/formation';
import type { Cyclist } from '../src/ride/road-users';
import type { Traffic } from '../src/ride/traffic';
import { pedal } from './traffic-ride';

type P = { name: string };
const people = (n: number): (P | null)[] => [...Array.from({ length: n - 1 }, (_, i) => ({ name: 'abc'[i]! })), null];

describe('the places', () => {
  for (const n of [3, 4]) it(`two abreast with ${n}: over to the right at the front, back to the left at the end`, () => {
    const all = people(n), f = new Formation<P>([...all], 'pairs');
    let over = 0, back = 0;
    for (let i = 0; i < 60; i++) {
      const was = all.map((p) => f.seat(p)), rows = was.map((s) => s[0]), front = Math.min(...rows), last = Math.max(...rows);
      f.next();
      all.forEach((p, k) => {
        const [, x] = f.seat(p), [row, before] = was[k]!;
        if (before === LEFT && x === RIGHT) { over++; expect(row).toBe(front); }
        if (before === RIGHT && x === LEFT) { back++; expect(row).toBeGreaterThan(front); expect(last - row).toBeLessThan(ROW + 0.01); }
      });
    }
    expect(over).toBeGreaterThan(5); expect(back).toBeGreaterThan(5);
  });
  for (const n of [3, 4]) it(`from one line to two abreast with ${n}: the first moves to the right, the second comes up on the left`, () => {
    const all = people(n), f = new Formation<P>([...all]);
    f.become('pairs');
    expect(f.seat(all[0]!)).toEqual([0, RIGHT]); expect(f.seat(all[1]!)).toEqual([0, LEFT]);
    // And back: the left one goes first.
    f.become('line');
    expect(f.order[0]).toBe(all[1]); expect(f.order[1]).toBe(all[0]); expect(new Set(f.order)).toEqual(new Set(all));
  });
});

/** Who comes past whom among the group, the rider included, and on which side. Only whole passes count, from well behind to well ahead. */
function passes(seed: number) {
  const side = new Map<string, number>(), across = new Map<string, number>(), out = { left: 0, right: [] as string[], changes: 0 };
  let places = '';
  pedal(seed, 330, (t) => t.training?.need ?? 160, (t: Traffic, off, time) => {
    const p = (t as unknown as { bunch: { packs: { packs: { mode: string; mates: Cyclist[]; form: { shape: string; order: (Cyclist | null)[] } }[] } } }).bunch.packs.packs.find((q) => q.mode === 'with');
    if (!p) { side.clear(); return; }
    const now = p.form.shape + p.form.order.map((q) => q?.slot ?? 'me').join();
    if (now !== places) { places = now; out.changes++; }
    const all = [{ id: 'rider', s: 0, x: t.rider.x }, ...p.mates.map((m) => ({ id: `mate${m.slot}`, s: off(m), x: m.x }))];
    all.forEach((a, i) => all.slice(i + 1).forEach((b) => {
      const key = `${a.id} ${b.id}`, d = a.s - b.s;
      if (Math.abs(d) < 0.25) across.set(key, a.x - b.x);
      if (Math.abs(d) < 1.5) return;
      const was = side.get(key) ?? 0;
      side.set(key, Math.sign(d));
      if (!was || was === Math.sign(d) || !across.has(key)) return;
      if ((d > 0) === (across.get(key)! < 0)) out.left++; else out.right.push(`${time.toFixed(0)} s: ${key}`);
    }));
  });
  return out;
}

describe('on the road', () => {
  for (const seed of [1, 2, 3, 5, 6, 24]) it.concurrent(`everybody comes past on the left and falls back on the right (${seed})`, async () => {
    const { left, right, changes } = passes(seed);
    expect(right).toEqual([]);
    expect(left).toBeGreaterThan(1);
    // And nobody dithers.
    expect(changes).toBeLessThan(25);
  });
});
