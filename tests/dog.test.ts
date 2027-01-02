import { describe, expect, it } from 'vitest';
import { Dog, GATE, TOP, YARD, type Runner } from '../src/ride/dog';
import { seeded } from '../src/world/buildings';

const L = 31802.55;
/** Somebody rides past the farm at a steady speed. What the dog did, picture by picture. */
function pass(kmh: number, dir: 1 | -1 = 1, o: { from?: number; seconds?: number; cars?: (t: number) => Runner[]; speed?: (t: number) => number } = {}) {
  const dog = new Dog(L, seeded(5)), v = kmh / 3.6, r: Runner = { s: YARD.s - dir * (o.from ?? 90), x: dir * 1.5, v, dir }, log: { t: number; gap: number; side: number; v: number; mood: string; s: number; x: number; barks: number; ahead: number; heading: number }[] = [];
  for (let t = 0; t < (o.seconds ?? 120); t += 1 / 60) {
    r.v = o.speed?.(t) ?? v; r.s += dir * r.v / 60;
    dog.step(1 / 60, r, o.cars?.(t));
    log.push({ t, gap: Math.hypot(r.s - dog.s, r.x - dog.x), side: dog.x - r.x, v: dog.v, mood: dog.mood, s: dog.s, x: dog.x, barks: dog.barks, ahead: (r.s - dog.s) * dir, heading: dog.heading });
  }
  return { dog, log, r };
}

describe('the dog at the farm in Skindeliškė', () => {
  it('sleeps on while nobody comes near', () => {
    const { log } = pass(30, 1, { from: 300, seconds: 25 });
    expect(log.every((q) => q.mood === 'home' && q.v === 0 && q.barks === 0)).toBe(true);
  });
  it('runs out barking, but never faster than 25 km/h', () => {
    for (const kmh of [10, 20, 30, 40]) for (const dir of [1, -1] as const) {
      const { log } = pass(kmh, dir);
      expect(log.some((q) => q.mood === 'chase' && q.x > GATE.x)).toBe(true);
      expect(Math.max(...log.map((q) => q.v))).toBeLessThanOrEqual(TOP + 1e-9);
      expect(log.at(-1)!.barks).toBeGreaterThan(6);
    }
  });
  it('catches up with somebody who rides at 10 or 15, and runs beside the wheel', () => {
    for (const kmh of [10, 15]) for (const dir of [1, -1] as const) {
      const { log } = pass(kmh, dir), beside = log.filter((q) => q.mood === 'chase' && q.gap < 1.6);
      expect(beside.length / 60).toBeGreaterThan(10);
      const out = log.find((q) => q.mood === 'chase')!.t;
      expect(Math.max(...log.filter((q) => q.t > out + 11 && q.mood === 'chase').map((q) => q.gap))).toBeLessThan(3);
    }
  });
  it('is left behind by somebody who rides at 30 or 40', () => {
    for (const kmh of [30, 40]) for (const dir of [1, -1] as const) {
      const { log } = pass(kmh, dir), over = log.findIndex((q) => q.mood === 'watch');
      expect(over).toBeGreaterThan(0);
      expect(log[over]!.ahead).toBeGreaterThan(15);
      expect(log[over]!.t).toBeLessThan(40);
    }
  });
  it('lets everybody go in the end and runs home', () => {
    for (const kmh of [8, 15, 25, 38]) {
      const { log } = pass(kmh, 1, { seconds: 170 }), last = log.at(-1)!;
      expect(last.mood).toBe('home');
      expect(Math.hypot(last.s - YARD.s, last.x - YARD.x)).toBeLessThan(0.6);
      expect(Math.max(...log.map((q) => Math.abs(q.s - YARD.s)))).toBeLessThan(140);
    }
  });
  it('never gets under the wheels', () => {
    for (const kmh of [6, 12, 18, 24, 30]) for (const dir of [1, -1] as const) for (const q of pass(kmh, dir).log) if (Math.abs(q.ahead) < 1.2) expect(Math.abs(q.side)).toBeGreaterThan(0.55);
  });
  it('stands barking beside somebody who stops, and goes home after a while', () => {
    const { log } = pass(12, 1, { speed: (t) => (t < 34 ? 12 / 3.6 : 0), seconds: 110 }), bay = log.filter((q) => q.mood === 'bay');
    expect(bay.length / 60).toBeGreaterThan(5);
    expect(bay.at(-1)!.gap).toBeLessThan(3);
    expect(log.at(-1)!.mood).toBe('home');
  });
  it('waits at the edge until a car has gone by', () => {
    const car = (t: number): Runner[] => [{ s: GATE.s + 22 * (9.6 - t), x: -1.6, v: 22, dir: -1 }];
    for (const [i, q] of pass(14, 1, { cars: car }).log.entries()) { const c = car(i / 60)[0]!; if (Math.abs(c.s - q.s) < 2.6) expect(Math.abs(q.x - c.x)).toBeGreaterThan(1.05); }
  });
  it('comes out again on the next lap, not twice on the same one', () => {
    const dog = new Dog(L, seeded(8)), r: Runner = { s: YARD.s - 90, x: 1.5, v: 10, dir: 1 };
    let chases = 0, was = 'home';
    for (let t = 0; t < L * 2 / 10; t += 1 / 30) { r.s += 10 / 30; if (r.s > L) r.s -= L; dog.step(1 / 30, r); if (dog.mood === 'chase' && was === 'home') chases++; was = dog.mood; }
    expect(chases).toBe(2);
  });
  it('runs smoothly: no jumps from one picture to the next', () => {
    for (const kmh of [10, 16, 28]) { const { log } = pass(kmh, 1, { seconds: 1500 / kmh }); for (let i = 1; i < log.length; i++) { expect(Math.hypot(log[i]!.s - log[i - 1]!.s, log[i]!.x - log[i - 1]!.x)).toBeLessThan(0.2); expect(Math.abs(log[i]!.v - log[i - 1]!.v)).toBeLessThan(0.2); } }
  });
  it('is the same dog for friends who ride together: it picks one of them on every computer, and stays with that one', () => {
    const one = new Dog(L, seeded(5)), other = new Dog(L, seeded(77)), a: Runner = { id: 'a', s: YARD.s - 90, x: 1.5, v: 5, dir: 1 }, b: Runner = { id: 'b', s: YARD.s - 89, x: 0.4, v: 5, dir: 1 }, c: Runner = { id: 'c', s: YARD.s - 130, x: 1.5, v: 5, dir: 1 };
    const after = new Set<string>();
    let worst = 0, out = 0;
    for (let t = 0; t < 60; t += 1 / 60) {
      for (const r of [a, b, c]) r.s += r.v / 60;
      const p = one.pick([a, b, c])!, q = other.pick([c, b, a])!;
      expect(q.id).toBe(p.id);
      one.step(1 / 60, p); other.step(1 / 60, q);
      if (one.mood === 'home') continue;
      out++; after.add(p.id!); worst = Math.max(worst, Math.hypot(one.s - other.s, one.x - other.x));
    }
    expect(out).toBeGreaterThan(600);
    expect([...after]).toEqual(['a']);
    expect(worst).toBeLessThan(2.5);
    // Alone it minds whoever there is, and nobody if there is nobody.
    expect(one.pick([])).toBeNull();
  });
});
