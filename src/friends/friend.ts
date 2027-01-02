/**
 * Somebody who rides along from another computer. A few messages a second are enough: in between they roll on at the speed they had, and when the
 * next message says that they are a little farther on or behind, they get there gently instead of jumping. No drawing here.
 */
import { MAP } from '../maps';
import type { News } from './wire';

/** Seconds after which the last news is too old: whoever it was about is no longer shown. */
export const SILENT = 8;
/** Farther off than this many metres, they are simply put where they are. */
const JUMP = 30;
/** How fast small differences go away, a second. */
const PULL = 4, EVEN = 10;

/** The way from `a` to `b` round the loop, the shorter one. On an `open` way there is only one. */
export const apart = (a: number, b: number, length: number, open = false) => (open ? b - a : ((((b - a) % length) + length * 1.5) % length) - length / 2);

export class Friend {
  name = '';
  /** Where they are shown, as the map counts it, and how fast they go there. */
  s = 0;
  v = 0;
  news: News | null = null;
  /** The moment the last news is about, in seconds of this computer's clock. */
  private at = -Infinity;

  constructor(readonly id: string, private readonly length: number, private readonly open = false) {}

  /** `age`: seconds since they sent it. `now` in seconds. Older news than what is known already is left out: it took a longer way. */
  hear(news: News, age: number, now: number) {
    const at = now - Math.max(0, age);
    if (at < this.at - 0.25) return;
    const was = this.news, comes = !was?.riding || now - this.at > SILENT;
    this.news = news; this.at = at; this.name = news.name;
    if (comes || Math.abs(apart(this.s, this.expected(now), this.length, this.open)) > JUMP) { this.s = this.expected(now); this.v = news.v; }
  }

  /** Are they on the road, as far as anybody knows? */
  rides(now: number) { return !!this.news?.riding && !this.elsewhere && now - this.at < SILENT; }
  /** They are on another map. */
  get elsewhere() { return !!this.news && this.news.map !== MAP.id; }
  /** Nothing has been heard of them for a while. */
  silent(now: number) { return now - this.at >= SILENT; }

  /** Where the last news puts them now. They don't roll on for ever. */
  private expected(now: number) {
    const n = this.news!, t = Math.min(Math.max(0, now - this.at), 5);
    return this.wrap(n.s + n.dir * n.v * t);
  }
  private wrap(s: number) { return this.open ? Math.min(this.length, Math.max(0, s)) : ((s % this.length) + this.length) % this.length; }

  step(dt: number, now: number) {
    const n = this.news;
    if (!n?.riding || dt <= 0) return;
    this.v += (n.v - this.v) * (1 - Math.exp(-dt * EVEN));
    const s = this.s + n.dir * this.v * dt;
    this.s = this.wrap(s + apart(s, this.expected(now), this.length, this.open) * (1 - Math.exp(-dt * PULL)));
  }
}

/**
 * Is there anything to tell? Only when the others would by now show somebody in the wrong place, or something has changed that can be seen.
 * Riding along steadily that is once a second, in a sprint up to five times.
 */
export function worthTelling(last: { news: News; at: number } | null, n: News, now: number): boolean {
  if (!last) return true;
  const { news: l } = last, t = now - last.at;
  if (l.riding !== n.riding || l.rests !== n.rests || l.waves !== n.waves || l.blows !== n.blows || l.dir !== n.dir || l.name !== n.name || l.who !== n.who || l.bye !== n.bye || l.map !== n.map) return true;
  if (!n.riding) return t >= 4;
  if (t >= 1 || n.turn !== l.turn) return true;
  return Math.abs(l.s + l.dir * l.v * t - n.s) > 0.12 || Math.abs(l.x - n.x) > 0.1 || Math.abs(l.power - n.power) > 40;
}
