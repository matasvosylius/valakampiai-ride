/**
 * Sprinting in ERG mode. To hold the watts, the trainer takes the load off as soon as somebody pushes harder, and the legs spin with
 * nothing to push against. So whoever pushes far beyond the watts to hold gets the hills back, until they have eased off again.
 * No drawing and no Bluetooth.
 */

/** A push counts from this many times the watts to hold, and at least this many watts more, for this many seconds. */
const TIMES = 1.5, MORE = 100, SOON = 0.4;
/** It is over when they push less than this many times the watts for so many seconds. Resting legs don't count: the wheel slows down on the hills. */
const EASY = 1.2, CALM = 2.5, REST = 0.4;
/** After fewer watts are asked for, the legs need this many seconds to follow. That is no sprint. */
const FOLLOW = 8;

export class Sprint {
  /** The hills are back for a sprint. */
  on = false;
  private since = 0;
  private calm = 0;
  /** The most that was asked for lately. */
  private lately = 0;

  /** `asked`: the watts to hold, or null without any. Tells whether something has just changed. */
  step(dt: number, pushed: number, asked: number | null): boolean {
    if (asked === null) return this.end();
    this.lately = asked >= this.lately ? asked : asked + (this.lately - asked) * Math.exp(-dt / (FOLLOW / 3));
    if (this.on) {
      if (pushed >= asked * EASY) this.calm = 0; else if (pushed > asked * REST) this.calm += dt;
      return this.calm >= CALM && this.end();
    }
    this.since = pushed >= Math.max(this.lately * TIMES, this.lately + MORE) ? this.since + dt : 0;
    return this.since >= SOON && (this.on = true);
  }
  /** At once, for a pause, a stop, or when the rider changes something. */
  end(): boolean { const was = this.on; this.on = false; this.since = this.calm = 0; return was; }
}
