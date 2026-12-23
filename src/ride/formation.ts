/**
 * The order in which a small group rides, the rider among them, and how the places change. `null` stands for the rider.
 * Seen from above they always go round clockwise: forwards on the left, over to the right at the front, back on the right.
 *
 * One behind the other: whoever has done their turn at the front moves to the right, drifts back and falls in behind the last.
 * Two abreast: the left one of the first two rolls ahead and over to the right, the left row moves up, and whoever is last on the
 * right crosses over to the left. That is the slow rotation of a real group ride; it comes in steps, so that nobody touches.
 */
import type { Shape } from './plans';

/** Metres right of the centre line: the wheel line, and the row beside it. */
export const LEFT = 1.25, RIGHT = 2.32;
/** From one bike to the next, middle to middle, and from row to row two abreast. */
export const WHEEL = 2.62, ROW = 2.75;

type Who<T> = T | null;
/** Metres behind the front, and right of the centre line. */
export type Seat = [back: number, x: number];

/** The steps of one rotation two abreast as [row, right?], by place in the order: front left, front right, then round. The last step is the new order, one row further on. */
const STEPS: Record<number, [number, 0 | 1][][]> = {
  2: [[[0, 0], [0, 1]]],
  3: [[[0, 0], [0, 1], [1, 0]], [[-1, 0], [0, 1], [0, 0]], [[-1, 1], [0, 1], [0, 0]], [[-1, 1], [0, 1], [-1, 0]], [[-1, 1], [0, 0], [-1, 0]]],
  4: [[[0, 0], [0, 1], [1, 1], [1, 0]], [[-1, 0], [0, 1], [1, 1], [0, 0]], [[-1, 1], [0, 1], [1, 0], [0, 0]], [[-1, 1], [0, 1], [0, 0], [-1, 0]]],
};

export class Formation<T extends object> {
  shape: Shape;
  /** Which step of a rotation two abreast they are at. */
  step = 0;

  constructor(public order: Who<T>[], shape: Shape = 'line') { this.shape = shape; }

  get rider() { return this.order.indexOf(null); }
  /** Does the rider break the wind? Two abreast they share it with whoever is beside them. */
  get leads() { const i = this.rider; return this.shape === 'line' ? i === 0 : i >= 0 && i < 2; }

  seat(who: Who<T>): Seat {
    const i = this.order.indexOf(who);
    if (this.shape === 'line') return [i * WHEEL, LEFT];
    const [row, right] = (STEPS[this.order.length] ?? STEPS[4]!)[this.step]![i]!;
    return [row * ROW, right ? RIGHT : LEFT];
  }

  /** The next one goes to the front, or two abreast the rotation takes its next step. */
  next() {
    if (this.shape === 'line') { this.order.push(this.order.shift()!); return; }
    const steps = STEPS[this.order.length] ?? STEPS[4]!;
    if (steps.length === 1) return;
    if (++this.step === steps.length - 1) { this.step = 0; this.order.unshift(this.order.pop()!); }
  }

  /** From two abreast to one behind the other, or back. */
  become(shape: Shape) {
    if (shape === this.shape || this.step) return;
    const [a, b, c, d, ...rest] = this.order as Who<T>[];
    // The first moves over to the right and the second comes up on the left, and so do the two behind them. Back in line the left one goes first.
    if (this.order.length > 3) this.order = shape === 'pairs' ? [b!, a!, c!, d!, ...rest] : [a!, b!, d!, c!, ...rest];
    else if (this.order.length === 3 && shape === 'pairs') this.order = [b!, a!, c!];
    this.shape = shape;
  }

  /** One behind the other in just this order, whatever they were doing. */
  file(order: Who<T>[]) { this.order = order; this.shape = 'line'; this.step = 0; }
  without(gone: T) { this.file(this.order.filter((o) => o !== gone)); }
}
