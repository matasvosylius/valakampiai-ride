import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_RIDER, resistance, riderOf, steadySpeed, stepSpeed, type RiderParams } from '../src/ride/physics';
import { Route, ghostDistance, type GhostLap, type RouteData } from '../src/ride/route';

const data = JSON.parse(readFileSync('public/data/route.json', 'utf8')) as RouteData;
const route = new Route(data);
/** The road to the letter, for comparing with real laps, and the air of that July evening, which was slower than on most other days. */
const ROAD: RiderParams = { ...DEFAULT_RIDER, pickup: 1 }, JULY: RiderParams = { ...ROAD, cda: 0.375 };

/** Ride one lap on the recorded power and return the predicted time. */
function lapTime(lap: GhostLap, p: RiderParams): number {
  let s = 0;
  let v = (lap.s[5]! - lap.s[0]!) / (lap.t[5]! - lap.t[0]!);
  let t = 0;
  while (s < route.length && t < 2000) {
    const w = lap.w[Math.min(lap.w.length - 1, Math.floor(t))]!;
    v = stepSpeed(v, w, route.grade(s), 0.25, p);
    s += v * 0.25;
    t += 0.25;
  }
  return t - (s - route.length) / v;
}

describe('route', () => {
  it('is one closed lap of the measured length', () => {
    expect(route.length).toBeGreaterThan(5260 * 0.99);
    expect(route.length).toBeLessThan(5260 * 1.01);
    const a = route.at(route.length - 0.01);
    const b = route.at(0.01);
    expect(Math.hypot(a.x - b.x, a.n - b.n)).toBeLessThan(0.1);
    expect(Math.abs(a.z - b.z)).toBeLessThan(0.05);
  });
  it('keeps gradients in the measured range', () => {
    expect(Math.max(...route.grades)).toBeLessThan(0.05);
    expect(Math.min(...route.grades)).toBeGreaterThan(-0.06);
  });
  it('never turns sharper than a real road', () => {
    for (let s = 0; s < route.length; s += 2) {
      const a = route.at(s);
      const b = route.at(s + 2);
      expect(a.dx * b.dx + a.dn * b.dn).toBeGreaterThan(Math.cos(0.45));
    }
  });
});

describe('physics', () => {
  it('predicts laps it was not tuned on within 3%', () => {
    // Tune drag on laps 1 and 2 only.
    let best = { err: Infinity, cda: 0 };
    for (let cda = 0.18; cda <= 0.5; cda += 0.005) {
      const p = { ...ROAD, cda };
      const err = data.ghost.slice(0, 2).reduce((e, l) => e + (lapTime(l, p) / l.time - 1) ** 2, 0);
      if (err < best.err) best = { err, cda };
    }
    const fitted = { ...ROAD, cda: best.cda };
    const errs = data.ghost.map((l) => lapTime(l, fitted) / l.time - 1);
    console.log('fitted CdA', best.cda.toFixed(3), 'lap errors %', errs.map((e) => (e * 100).toFixed(2)).join(', '));
    expect(best.cda).toBeGreaterThan(0.22);
    expect(best.cda).toBeLessThan(0.45);
    expect(Math.abs(errs[2]!)).toBeLessThan(0.03);
    expect(Math.abs(errs[3]!)).toBeLessThan(0.03);
    expect(Math.abs(JULY.cda - best.cda)).toBeLessThan(0.0151);
    // The game rides in the air of a usual day, about a tenth thinner.
    expect(DEFAULT_RIDER.cda / best.cda).toBeGreaterThan(0.85);
    expect(DEFAULT_RIDER.cda / best.cda).toBeLessThan(0.95);
  });
  it('goes as fast as the real rider did all the way round, not only on average', () => {
    // The game on the recorded watts, against the recorded speed, over every 250 m of all four laps.
    const B = 250, n = Math.floor(route.length / B);
    for (const lap of data.ghost) {
      const real = new Array<number>(n + 1).fill(0), game = new Array<number>(n + 1).fill(0);
      for (let i = 1; i < lap.s.length; i++) real[Math.min(n, Math.floor(lap.s[i]! / B))]! += lap.t[i]! - lap.t[i - 1]!;
      let s = 0, i = 0, v = (lap.s[5]! - lap.s[0]!) / (lap.t[5]! - lap.t[0]!);
      while (s < route.length) {
        while (i < lap.s.length - 1 && lap.s[i]! < s) i++;
        v = stepSpeed(v, lap.w[Math.min(i, lap.w.length - 1)]!, route.grade(s), 0.1, JULY);
        s += v * 0.1;
        game[Math.min(n, Math.floor(s / B))]! += 0.1;
      }
      const off = Array.from({ length: n }, (_, k) => (B / game[k]! - B / real[k]!) * 3.6);
      expect(Math.sqrt(off.reduce((a, d) => a + d * d, 0) / n)).toBeLessThan(1.8);
      expect(Math.max(...off.map(Math.abs))).toBeLessThan(5);
    }
  });
  it('picks up speed 1.5 times as fast when pushed, and loses it as slowly as on the road', () => {
    const after = (from: number, to: number, seconds: number, p: RiderParams) => { let v = steadySpeed(from, 0, p); const was = v; for (let t = 0; t < seconds - 1e-9; t += 0.1) v = stepSpeed(v, to, 0, 0.1, p); return (v - was) * 3.6; };
    for (const to of [300, 500, 700]) {
      expect(after(200, to, 1, DEFAULT_RIDER) / after(200, to, 1, ROAD)).toBeGreaterThan(1.4);
      expect(after(200, to, 1, DEFAULT_RIDER) / after(200, to, 1, ROAD)).toBeLessThan(1.5);
      expect(after(200, to, 200, DEFAULT_RIDER)).toBeCloseTo(after(200, to, 200, ROAD), 1);
    }
    for (const to of [0, 100]) for (const s of [2, 10, 60]) expect(after(300, to, s, DEFAULT_RIDER)).toBeCloseTo(after(300, to, s, ROAD), 9);
    // Nobody gets anything out of it by rolling downhill.
    let a = 5, b = 5;
    for (let i = 0; i < 100; i++) { a = stepSpeed(a, 0, -0.04, 0.1, DEFAULT_RIDER); b = stepSpeed(b, 0, -0.04, 0.1, ROAD); }
    expect(a).toBe(b);
  });
  it('is worth a second or two in a hundred over a real lap, not more', () => {
    for (const lap of data.ghost) { const gain = 1 - lapTime(lap, DEFAULT_RIDER) / lapTime(lap, ROAD); expect(gain).toBeGreaterThan(0.005); expect(gain).toBeLessThan(0.02); }
  });
  it('takes the July laps two to six in a hundred quicker on the same watts', () => {
    for (const lap of data.ghost) { const gain = 1 - lapTime(lap, DEFAULT_RIDER) / lap.time; expect(gain).toBeGreaterThan(0.02); expect(gain).toBeLessThan(0.06); }
  });
  it('gives the speeds riders know from the road', () => {
    const flat = (w: number, p = DEFAULT_RIDER) => steadySpeed(w, 0, p) * 3.6;
    for (const [watts, lo, hi] of [[100, 23.5, 26], [200, 31, 34], [300, 36, 39.5], [400, 40, 43.5]] as const) { expect(flat(watts)).toBeGreaterThan(lo); expect(flat(watts)).toBeLessThan(hi); }
    // On a steep climb nearly everything goes into lifting the weight: 84 kg at 6 % and 250 W, a little under 5 m/s times 0.06 straight up.
    expect(steadySpeed(250, 0.06, DEFAULT_RIDER) * 3.6).toBeGreaterThan(14.5);
    expect(steadySpeed(250, 0.06, DEFAULT_RIDER) * 3.6).toBeLessThan(16.5);
  });
  it('lets light riders climb faster and heavy ones roll faster, at the same watts for each kilo', () => {
    const at = (kg: number, grade: number, perKg: number) => steadySpeed(perKg * kg, grade, riderOf(kg, 9));
    expect(at(95, 0, 3)).toBeGreaterThan(at(55, 0, 3) * 1.08);
    expect(steadySpeed(220, 0.05, riderOf(55, 9))).toBeGreaterThan(steadySpeed(220, 0.05, riderOf(95, 9)) * 1.25);
    expect(riderOf(75, 9)).toEqual(DEFAULT_RIDER);
  });
  it('settles at the steady speed whatever the frame rate', () => {
    const want = steadySpeed(200, 0.01, DEFAULT_RIDER);
    for (const dt of [1 / 120, 1 / 30, 0.5]) {
      let v = 0;
      for (let t = 0; t < 300; t += dt) v = stepSpeed(v, 200, 0.01, dt, DEFAULT_RIDER);
      expect(v).toBeCloseTo(want, 2);
    }
  });
  it('slows to a stop uphill without power, never rolls backwards', () => {
    let v = 8;
    for (let i = 0; i < 600; i++) v = stepSpeed(v, 0, 0.04, 0.1, DEFAULT_RIDER);
    expect(v).toBe(0);
    expect(resistance(0, 0.04, DEFAULT_RIDER)).toBeGreaterThan(0);
  });
  it('coasts downhill', () => {
    let v = 0;
    for (let i = 0; i < 600; i++) v = stepSpeed(v, 0, -0.045, 0.1, DEFAULT_RIDER);
    expect(v).toBeGreaterThan(8);
  });
});

describe('ghost', () => {
  it('moves forward and joins laps without a jump', () => {
    const lap = data.ghost[1]!;
    let last = -1;
    for (let t = 0; t < lap.time * 2.2; t += 0.5) {
      const s = ghostDistance(lap, route.length, t);
      expect(s).toBeGreaterThanOrEqual(last);
      expect(s - last).toBeLessThan(12);
      last = s;
    }
    expect(ghostDistance(lap, route.length, lap.time)).toBeCloseTo(route.length, 0);
  });
});
