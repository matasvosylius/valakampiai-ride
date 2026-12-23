/** The Farmer's Blow: head to the verge, one short push through the nose, and on it goes. Everybody on the road does it now and then; the rider when asked. */

/** Seconds the whole business takes. */
export const BLOW = 2.4;
/** How far into it the push comes. */
export const PUSH = 0.5;

export class Nose {
  /** 0 while nothing happens, else how far along it is, up to 1. */
  at = 0;
  get busy() { return this.at > 0; }
  /** Starts it, unless one is under way. */
  blow(): boolean {
    if (this.busy) return false;
    this.at = 1e-6;
    return true;
  }
  /** Call it with every picture. True for the one in which it flies. */
  step(dt: number): boolean {
    if (!this.busy) return false;
    const was = this.at;
    this.at += dt / BLOW;
    const flies = was <= PUSH && this.at > PUSH;
    if (this.at >= 1) this.at = 0;
    return flies;
  }
  reset() { this.at = 0; }
}
