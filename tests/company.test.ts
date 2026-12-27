import { describe, expect, it } from 'vitest';
import { FRIEND, type Companion } from '../src/ride/company';
import { sizeOf, Traffic } from '../src/ride/traffic';
import { dice, facts, route } from './traffic-ride';

const L = route.length, apart = (a: number, b: number) => ((((a - b) % L) + L * 1.5) % L) - L / 2;
const friend = (f: Partial<Companion> = {}): Companion => ({ slot: 0, dir: 1, s: 0, x: 1.25, v: 9, turn: 0, power: 200, cadence: 88, rests: false, waves: false, blows: false, team: null, who: null, look: 0.4, ...f });

/** The rider and friends ride on, each at their own speed. */
function together(seed: number, minutes: number, me: { s: number; v: number }, others: { s: number; v: number; dir?: 1 | -1; x?: number; rests?: boolean }[], watch: (t: Traffic, time: number) => void) {
  const t = new Traffic(route, facts, dice(seed)), dt = 1 / 30;
  let s = me.s;
  const at = others.map((o) => o.s);
  for (let k = 0; k < (minutes * 60) / dt; k++) {
    s += me.v * dt;
    others.forEach((o, i) => { at[i]! += (o.dir ?? 1) * o.v * dt; });
    t.update(dt, route.wrap(s), me.v, [{ s: route.wrap(s), v: me.v, x: 1.25 }], false, others.map((o, i) => friend({ slot: i, s: route.wrap(at[i]!), v: o.v, dir: o.dir ?? 1, x: o.x ?? 1.25 * (o.dir ?? 1), rests: !!o.rests, look: 0.1 + i / 10 })));
    watch(t, k * dt);
  }
}

describe('friends on the road', () => {
  it('get as much room from cars and buses as the rider', () => {
    let least = Infinity, met = 0;
    for (const seed of [1, 2, 3, 5, 6, 7]) together(seed, 7, { s: 2680, v: 9 }, [{ s: 2640, v: 9.4 }, { s: 2800, v: 8.2 }], (t) => {
      for (const c of t.cars) for (const f of t.company.riders) {
        const { len, wide } = sizeOf(c);
        if (Math.abs(apart(c.s, f.s)) > len / 2 + 0.9) continue;
        met++;
        least = Math.min(least, Math.abs(c.x - f.x) - wide / 2);
      }
    });
    expect(met).toBeGreaterThan(500);
    // Half a metre from the middle of the bike: tight, but nobody is touched.
    expect(least).toBeGreaterThan(0.5);
  });
  it('break the wind for the rider, and are overtaken without a touch', () => {
    let draft = 0, elbow = Infinity, passed = false;
    // Everybody on the wheel for a while, then the rider goes by.
    together(4, 0.4, { s: 3000, v: 9 }, [{ s: 3002.6, v: 9 }], (t) => { draft = Math.max(draft, t.draft); });
    expect(draft).toBeGreaterThan(0.2);
    for (const seed of [1, 2, 3, 4]) together(seed, 1, { s: 3000, v: 10 }, [{ s: 3040, v: 8 }], (t) => {
      const f = t.company.riders[0]!, off = apart(f.s, t.at);
      if (Math.abs(off) < 1.8) elbow = Math.min(elbow, Math.abs(f.x - t.rider.x));
      if (off < -5) passed = true;
    });
    expect(passed).toBe(true);
    expect(elbow).toBeGreaterThan(0.55);
  });
  it('are where they say across the road, except where a bus of this computer stands in their way', () => {
    let off = 0, n = 0;
    together(9, 4, { s: 600, v: 8.5 }, [{ s: 640, v: 8.5, x: 0.9 }], (t, time) => { if (time > 3) { n++; if (Math.abs(t.company.riders[0]!.x - 0.9) > 0.35) off++; } });
    expect(off / n).toBeLessThan(0.35);
  });
  it('come towards the rider on the other side when they ride the other way', () => {
    let x = 0;
    together(3, 0.5, { s: 1000, v: 9 }, [{ s: 1400, v: 9, dir: -1, x: -1.3 }], (t) => { const f = t.company.riders[0]!; if (Math.abs(apart(f.s, t.at)) < 3) x = f.x; });
    expect(x).toBeCloseTo(-1.3, 1);
  });
  it('stand with a foot on the ground, wave, and are gone when they leave', () => {
    const t = new Traffic(route, facts, dice(1)), step = (list: Companion[], seconds: number) => { for (let k = 0; k < seconds * 30; k++) t.update(1 / 30, 1000, 0, [{ s: 1000, v: 0, x: 1.25 }], false, list); };
    step([friend({ s: 1010, v: 0, rests: true, waves: true })], 3);
    expect(t.company.riders[0]).toMatchObject({ slot: FRIEND, rest: 1, wave: 1, s: 1010 });
    expect(t.shown.cyclists.some((c) => c.slot === FRIEND)).toBe(true);
    step([friend({ s: 1010, v: 5 })], 2);
    expect(t.company.riders[0]).toMatchObject({ rest: 0, wave: 0 });
    step([], 0.1);
    expect(t.company.riders).toEqual([]);
  });
  it('nobody greets them for points: they are no strangers', () => {
    const t = new Traffic(route, facts, dice(1));
    for (let k = 0; k < 30; k++) t.update(1 / 30, 1000, 0, [{ s: 1000, v: 0, x: 1.25 }], false, [friend({ s: 1010, v: 0 })]);
    expect(t.greet(FRIEND)).toEqual([]);
    expect(t.cyclists.some((c) => c.slot >= FRIEND)).toBe(false);
  });
});
