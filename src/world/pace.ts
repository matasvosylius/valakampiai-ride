/**
 * How finely the world is drawn, and when to change that by itself so that riding stays smooth. No three.js in here, so tests can run it.
 * What costs most is how much stands in the picture, not how many pixels it has. So each step down draws fewer pixels or fewer things in turn.
 */

export type Quality = 'high' | 'medium' | 'low';
/** `least` cannot be chosen: it is for computers on which even low is too slow. */
export type Level = Quality | 'least';
/** From the finest to the coarsest: level, and share of its pixels each way. `fine`: with the light in the air, the shade in corners and the shadows of lens.ts and sunlight.ts. */
export const STEPS: readonly { level: Level; scale: number; fine?: boolean }[] = [
  { level: 'high', scale: 1, fine: true }, { level: 'high', scale: 1 }, { level: 'high', scale: 0.82 }, { level: 'medium', scale: 1 }, { level: 'medium', scale: 0.82 },
  { level: 'low', scale: 1 }, { level: 'low', scale: 0.8 }, { level: 'least', scale: 0.8 }, { level: 'least', scale: 0.6 },
];
export const firstStep = (q: Quality) => STEPS.findIndex((s) => s.level === q);

/** Milliseconds from one picture to the next that count as too slow, and as smooth. High and medium aim at 60 pictures a second, the others are content with 30. */
const calm = (step: number) => step >= firstStep('low');
export const late = (step: number) => (calm(step) ? 38 : 21);
/** Milliseconds one picture may take to draw, with something to spare for what the browser does besides. */
export const budget = (step: number) => (calm(step) ? 27 : 15.5);

/** Steps down for something that takes `ms` where `most` is allowed: straight to a much coarser one if it is far too slow. */
export const down = (ms: number, most: number) => (ms <= most ? 0 : ms > most * 3 ? 4 : ms > most * 1.8 ? 2 : 1);

/**
 * Milliseconds a picture takes while somebody rides. `several` draws that many, waits until they are done and says how long it took.
 * After loading the first pictures are slow, for a second or so, until everything has reached the graphics chip and the chip has woken up. So this
 * goes on as long as pictures get faster, but not much longer than `most`, and stops as soon as one took no more than `enough`.
 * During a ride the processor is at the next picture already while the chip still draws this one. So a few in a row tell the truth, and
 * single ones take too long; those have to do where there is no time for more.
 */
export function timeOf(several: (n: number) => number, most: number, enough = 0): number {
  several(1); // waits for all that has to be got ready, and counts for nothing
  let best = Infinity;
  for (let i = 0, spent = 0, same = 0; (i < 2 || spent < most) && best > enough && same < 3; i++) {
    const n = best * 12 < most ? 4 : 1, took = several(n), ms = took / n;
    spent += took;
    same = ms < best * 0.93 ? 0 : same + 1;
    best = Math.min(best, ms);
  }
  return best;
}

/** Watches the time between pictures. */
export class Pace {
  private gaps: number[] = [];
  private span = 0;
  private quiet = 0;
  /** Seconds of smooth riding before a finer step is tried. Longer each time that turned out too slow. */
  private patience = 25;
  private tried = Infinity;
  /** Seconds in which slow pictures are not looked into again, and how long the next such time will be. */
  private excused = 0;
  private leave = 10;
  /** Milliseconds between pictures lately. */
  gap = 0;

  /** Called for every picture: `gap` milliseconds after the one before, drawn at `step`. Returns how many steps to go: + is coarser, - finer. */
  frame(gap: number, step: number, finest: number): number {
    if (gap > 1500) { this.reset(); return 0; } // the page was out of sight
    this.gaps.push(gap);
    this.span += gap;
    this.tried += gap / 1000;
    if (this.span < 1500 || this.gaps.length < 5) return 0;
    const seconds = this.span / 1000;
    this.gap = this.middle();
    const steps = down(this.gap, late(step));
    this.excused -= seconds;
    this.gaps = []; this.span = 0;
    if (steps) {
      if (this.excused > 0) return 0;
      if (this.tried < 20) this.patience = Math.min(600, this.patience * 3);
      this.quiet = 0; this.tried = Infinity;
      return Math.min(steps, STEPS.length - 1 - step);
    }
    this.excused = 0; this.leave = 10;
    this.quiet += seconds;
    if (this.quiet < this.patience || step <= finest) return 0;
    this.quiet = 0; this.tried = 0;
    return -1;
  }
  /**
   * Pictures came slowly, but drawing one takes only `ms`. Then the browser holds back, because the window is covered or the battery low, and
   * coarser pictures would not help. Says whether that is so, and leaves it at that for a while.
   */
  excuse(ms: number, step: number): boolean {
    // In a covered window the graphics chip dozes as well, so there drawing may take a little longer than allowed.
    if (ms * 4 > this.gap && (ms > budget(step) || ms * 2 > this.gap)) return false;
    this.excused = this.leave;
    this.leave = Math.min(120, this.leave * 2);
    return true;
  }
  private middle() { return [...this.gaps].sort((a, b) => a - b)[this.gaps.length >> 1]!; }
  reset() { this.gaps = []; this.span = 0; }
}
