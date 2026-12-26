/** A picture from the ride, for the rider to keep: just what the game drew, without the numbers on top. */

/** Riding seconds before the first one, and at least between two. Taking one costs a moment, so it happens rarely. */
const FIRST = 6, APART = 30;
/** After this many riding seconds a newer picture is better than one that is just as good. */
const STALE = 300;
/** Any slower and they are only just starting, or about to stop. m/s */
const ROLLING = 4;
const LONGEST = 1920;

export interface Moment { elapsed: number; speed: number; /** Other cyclists in the picture. */ company: number }

export class Picture {
  /** The best picture of this ride so far. */
  kept: Blob | null = null;
  private last = -Infinity;
  private best = -1;
  private ride = 0;
  private sheet: HTMLCanvasElement | null = null;

  reset() { this.kept = null; this.last = -Infinity; this.best = -1; this.ride++; }

  /** Is this moment worth a picture? Company makes one better, up to three cyclists. */
  wants({ elapsed, speed, company }: Moment): boolean {
    if (speed < ROLLING || elapsed < FIRST || elapsed - this.last < APART) return false;
    const good = Math.min(company, 3);
    return good > this.best || (good === this.best && elapsed - this.last > STALE);
  }

  /** Call this straight after the game has drawn: a moment later the browser has thrown the drawing away. */
  look(drawn: HTMLCanvasElement, m: Moment) {
    if (!this.wants(m)) return;
    this.last = m.elapsed;
    const k = Math.min(1, LONGEST / Math.max(drawn.width, drawn.height)), sheet = (this.sheet ??= document.createElement('canvas'));
    sheet.width = Math.round(drawn.width * k);
    sheet.height = Math.round(drawn.height * k);
    const cx = sheet.getContext('2d', { alpha: false });
    if (!cx) return;
    cx.drawImage(drawn, 0, 0, sheet.width, sheet.height);
    const ride = this.ride, good = Math.min(m.company, 3);
    // Without a picture the ride is just as good, so nothing is said when it fails.
    sheet.toBlob((b) => { if (b && ride === this.ride) { this.kept = b; this.best = good; } }, 'image/jpeg', 0.9);
  }
}
