import { describe, expect, it } from 'vitest';
import { GREETED, IGNORED, PATIENCE, Rep } from '../src/ride/rep';
import type { Cyclist } from '../src/ride/road-users';

const someone = (s: number) => ({ slot: 0, dir: -1, s } as Cyclist), nobody = () => false;
/** Rides past one person after the other; greets those for whom `wave` is true. */
function meet(rep: Rep, waves: boolean[], mine = nobody) {
  const out: number[] = [];
  let me = 0;
  for (const w of waves) {
    const c = someone(me + 60);
    for (; me < c.s + 10; me++) {
      const change = rep.watch(me, [c], mine) ?? (w && c.s - me === 20 ? rep.wave([c]) : null);
      if (change) out.push(change.by);
    }
  }
  return out;
}

describe('rep points', () => {
  it('come from greeting, once for each person', () => {
    const rep = new Rep(10), a = someone(30), b = someone(40);
    expect(rep.wave([a, b])).toEqual({ by: 2 * GREETED, why: 'greeted', people: 2 });
    expect(rep.wave([a, b])).toBeNull();
    expect(rep.wave([])).toBeNull();
    expect(rep).toMatchObject({ points: 10 + 2 * GREETED, won: 2 * GREETED, greeted: 2 });
  });
  it('go down only after several in a row without a greeting', () => {
    const rep = new Rep(100);
    expect(meet(rep, Array(PATIENCE - 1).fill(false))).toEqual([]);
    expect(meet(rep, [false])).toEqual([-IGNORED]);
    expect(meet(rep, [false])).toEqual([-IGNORED]);
    expect(rep.ignored).toBe(PATIENCE + 1);
  });
  it('one greeting makes up for the row', () => { const rep = new Rep(100); expect(meet(rep, [false, false, true, false, false, true])).toEqual([GREETED, GREETED]); });
  it('never fall below zero, and the rider\'s own group never counts as ignored', () => {
    const rep = new Rep(3);
    expect(meet(rep, [false, false, false])).toEqual([-3]);
    expect(rep.points).toBe(0);
    expect(meet(new Rep(50), [false, false, false, false], () => true)).toEqual([]);
  });
  it('start again with a new ride, keeping the points', () => { const rep = new Rep(5); rep.wave([someone(9)]); rep.start(); expect(rep).toMatchObject({ points: 5 + GREETED, won: 0, greeted: 0, row: 0 }); });
});
