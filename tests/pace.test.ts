import { describe, expect, it } from 'vitest';
import { Pace, STEPS, budget, down, firstStep, late, timeOf } from '../src/world/pace';

/** Rides for `sec` seconds on a computer that needs `ms(step)` for a picture, on a 60 Hz screen, and returns the steps it went through. */
function ride(pace: Pace, sec: number, ms: (step: number) => number, step = 0, finest = 0) {
  const seen = [step];
  for (let t = 0; t < sec;) {
    const gap = Math.ceil(ms(step) / (1000 / 60) - 0.02) * (1000 / 60), go = pace.frame(gap, step, finest);
    t += gap / 1000;
    if (go) { step += go; seen.push(step); }
  }
  return seen;
}

describe('drawing more coarsely on slow computers', () => {
  it('stays as chosen on a fast one', () => expect(ride(new Pace(), 600, () => 11)).toEqual([0]));
  it('gets from the finest to a smooth step within seconds, even at two pictures a second', () => {
    const cost = [520, 500, 420, 320, 260, 90, 60, 36, 22], seen = ride(new Pace(), 12, (s) => cost[s]!);
    expect(cost[seen.at(-1)!]!).toBeLessThan(late(7));
    expect(seen.length).toBeLessThan(6);
  });
  it('takes a single step when only a little too slow', () => expect(ride(new Pace(), 10, (s) => (s === 0 ? 19 : 14))).toEqual([0, 1]));
  it('never goes past the last step, nor finer than what was chosen', () => {
    expect(ride(new Pace(), 60, () => 400).at(-1)).toBe(STEPS.length - 1);
    const low = firstStep('low');
    expect(Math.min(...ride(new Pace(), 900, () => 8, low + 1, low))).toBe(low);
  });
  it('tries a finer step now and then, but ever more seldom when that is too slow', () => {
    const seen = ride(new Pace(), 1800, (s) => (s === 0 ? 24 : 12));
    expect(seen.slice(0, 3)).toEqual([0, 1, 0]);
    expect(seen.length).toBeLessThan(14);
  });
  it('does not mind one long pause, or the page being out of sight', () => {
    const pace = new Pace();
    let sum = 0;
    for (let i = 0; i < 600; i++) sum += Math.abs(pace.frame(i % 90 === 40 ? 700 : i === 300 ? 60_000 : 16.7, 0, 0));
    expect(sum).toBe(0);
  });
  it('blames the browser when pictures come slowly but are drawn quickly', () => {
    const pace = new Pace();
    // A covered window gets one picture a second, a low battery 30.
    for (const gap of [1000, 33.3]) {
      let asked = 0, step = 0;
      for (let t = 0; t < 600; t += gap / 1000) { const go = pace.frame(gap, step, 0); if (go > 0) { asked++; if (!pace.excuse(9, step)) step += go; } }
      expect(step).toBe(0);
      expect(asked).toBeGreaterThan(0);
      expect(asked).toBeLessThan(12); // each time costs a few pictures
    }
  });
  it('looks again at once after the window has come back', () => {
    const pace = new Pace(), slow = (gap: number, n: number) => { for (let i = 0; i < n; i++) if (pace.frame(gap, 0, 0) > 0) return true; return false; };
    for (let k = 0; k < 6; k++) { slow(1000, 200); pace.excuse(9, 0); }
    expect(slow(1000, 20)).toBe(false);
    expect(slow(16.7, 200)).toBe(false);
    expect(slow(50, 40)).toBe(true);
  });
  it('does not excuse a computer that draws slowly', () => {
    const pace = new Pace();
    for (let i = 0; i < 50; i++) pace.frame(50, 0, 0);
    expect(pace.excuse(45, 0)).toBe(false);
    expect(pace.excuse(20, 0)).toBe(false);
    expect(pace.excuse(9, 0)).toBe(true);
    pace.reset();
    for (let i = 0; i < 5; i++) pace.frame(1000, 0, 0);
    expect(pace.excuse(18, 0)).toBe(true);
    expect(pace.excuse(600, 0)).toBe(false);
  });
  it('goes farther down the slower it is', () => {
    expect([10, 17, 30, 80].map((ms) => down(ms, budget(0)))).toEqual([0, 1, 2, 4]);
    expect(STEPS[firstStep('medium')]).toEqual({ level: 'medium', scale: 1 });
  });
  it('gives up the light in the air before it draws anything more coarsely', () => {
    expect(STEPS.map((s) => !!s.fine)).toEqual(STEPS.map((_, i) => i === 0));
    expect(STEPS[1]).toEqual({ level: 'high', scale: 1 });
  });
  /** A computer on which a picture keeps the processor and then the graphics chip busy, each for so many ms, and the first `cold` ones take that much longer. */
  const computer = (cpu: number, gpu: number, cold: number[] = []) => {
    const drawn: number[] = [];
    return { drawn, several: (n: number) => { drawn.push(n); let ms = Math.min(cpu, gpu); for (let i = 0; i < n; i++) ms += Math.max(cpu, gpu) + (cold.shift() ?? 0); return ms; } };
  };
  it('does not take the first slow pictures after loading for a slow computer', () => {
    // As measured on a MacBook Pro M1 where Kazlųrūdietiškas starts: a picture took 226, 190 and 150 ms, then less and less, and about 14 from then on.
    const mac = computer(4, 14, [210, 175, 135, 40, 20, 13, 8, 8, 5, 5, 13, 7, 7, 3]), ms = timeOf(mac.several, 2000, budget(0));
    expect(down(ms, budget(0))).toBe(0);
    // Nothing is drawn any more once it is clear.
    const quick = computer(2, 7); timeOf(quick.several, 2000, budget(0));
    expect(quick.drawn).toEqual([1, 1]);
  });
  it('still sees when a computer is too slow, and does not take long over it', () => {
    const slow = computer(12, 60, [900]);
    expect(down(timeOf(slow.several, 2000, budget(0)), budget(0))).toBe(4);
    expect(slow.drawn.reduce((a, b) => a + b)).toBeLessThan(20);
    const poor = computer(20, 300, [2000]);
    expect(down(timeOf(poor.several, 2000, budget(0)), budget(0))).toBe(4);
    expect(poor.drawn).toEqual([1, 1, 1, 1, 1]);
    // During a ride there is time for single pictures only.
    const busy = computer(8, 20); timeOf(busy.several, 60);
    expect(busy.drawn.every((n) => n === 1) && busy.drawn.length < 5).toBe(true);
  });
});
