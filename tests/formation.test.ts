import { describe, expect, it } from 'vitest';
import { Formation, LEFT, RIGHT, ROW, WHEEL } from '../src/ride/formation';
import { planAt, PLANS } from '../src/ride/plans';

const people = (n: number) => Array.from({ length: n - 1 }, (_, i) => ({ name: 'abc'[i]! }));
type P = { name: string };

describe('places in a small group', () => {
  it('one behind the other: everybody gets a turn at the front, the rider too', () => {
    const [a, b, c] = people(4) as [P, P, P], f = new Formation<P>([a, null, b, c]), first: (P | null)[] = [];
    for (let i = 0; i < 4; i++) { first.push(f.order[0]!); expect(f.leads).toBe(f.order[0] === null); expect(f.seat(f.order[2]!)).toEqual([2 * WHEEL, LEFT]); f.next(); }
    expect(first).toEqual([a, null, b, c]);
    expect(f.order).toEqual([a, null, b, c]);
  });
  for (const n of [3, 4]) it(`two abreast with ${n}: they go round without touching, and everybody gets to the front`, () => {
    const all: (P | null)[] = [...people(n), null], f = new Formation<P>([...all], 'pairs'), front = new Set<P | null>();
    for (let i = 0; i < 40; i++) {
      const before = all.map((p) => f.seat(p)), row = Math.min(...before.map((s) => s[0]));
      all.forEach((p, k) => { if (before[k]![0] === row) front.add(p); });
      f.next();
      const after = all.map((p) => f.seat(p)), shift = (after[0]![0] - before[0]![0]) / ROW;
      expect(new Set(after.map(String)).size).toBe(n);
      // Nobody moves both forwards and sideways in one step, seen from the others.
      const moves = after.map((s, k) => [(s[0] - before[k]![0]) / ROW, s[1] - before[k]![1]] as const);
      if (f.step) for (const [along, across] of moves) expect(along !== 0 && across !== 0).toBe(false);
      expect(Math.abs(shift)).toBeLessThanOrEqual(1);
      for (const [back, x] of after) { expect([LEFT, RIGHT]).toContain(x); expect(Math.abs(back)).toBeLessThanOrEqual(2 * ROW); }
    }
    expect(front.size).toBe(n);
  });
  it('changes between two abreast and one line without losing anybody', () => {
    const all: (P | null)[] = [...people(4), null], f = new Formation<P>([...all], 'pairs');
    f.become('line'); expect(f.shape).toBe('line'); expect(new Set(f.order)).toEqual(new Set(all));
    f.become('pairs'); expect(f.shape).toBe('pairs'); expect(new Set(f.order)).toEqual(new Set(all));
  });
});

describe('trainings', () => {
  it('last between six and twenty minutes, warm up before anything hard, and ask for something a rider can do', () => {
    for (const plan of Object.values(PLANS)) {
      const total = plan.blocks.reduce((a, b) => a + b.seconds, 0), mean = plan.blocks.reduce((a, b) => a + b.seconds * b.share, 0) / total;
      expect(total).toBeGreaterThan(360); expect(total).toBeLessThan(1200);
      expect(plan.blocks[0]!.share).toBeLessThan(0.7);
      expect(mean).toBeGreaterThan(0.45); expect(mean).toBeLessThan(0.9);
    }
  });
  it('know which interval it is and what is left of it', () => {
    const p = PLANS.intervals, now = planAt(p, 60 + 60 + 80 + 15);
    expect(now).toMatchObject({ number: 2, count: 4, left: 45, done: false });
    expect(now.block.name).toBe('Hard');
    expect(planAt(p, 1e5)).toMatchObject({ left: 0, done: true });
  });
});
