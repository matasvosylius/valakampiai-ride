/**
 * A man on an electric scooter, made up, who is late for mowing somebody's lawn. Once in a ride, on a path for bikes, he comes up from behind at 50 to 60 km/h with the music on, goes past and is gone.
 *
 * Distances are metres along the map's own route, `x` is metres right of the middle of the path, both whichever way round the rider goes. He changes nothing about the ride: it is he who finds a way past.
 */
import type { Runner } from './dog';

/** m/s. His scooter does no more, and he never goes slower than this on a free path. */
export const TOP = 60 / 3.6, CRUISE = 50 / 3.6;
/** He sets out so far behind the rider, metres, and is forgotten once he is so far ahead, or has not got past in so many seconds. */
export const BEHIND = 130, GONE = 320, PATIENCE = 80;
/** He comes at the earliest so many metres after the path begins, and at the latest so many before it ends: enough to get past and out of sight on it. */
export const FIRST = 350, LAST = 1500;
/** From the middle of the scooter to the middle of whatever he passes, and to the edge of the path. */
const ROOM = 0.92, EDGE = 0.3;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export class Scooter {
  s = 0; x = 0; v = 0;
  /** Which way he goes, and how fast he moves to the right of that way, m/s. */
  dir: 1 | -1 = 1; drift = 0;
  /** Whether there is anything of him to see or hear. */
  here = false;
  /** Which way his head turns, + = right, towards whoever he passes. */
  gaze = 0;
  /** In a ride with friends: where on the path he comes for the one with this name, 0 to 1, so that it is the same place on every computer. Otherwise it is left to chance. */
  dice: ((id: string) => number) | null = null;
  private place: number | null = null;
  /** He has come in this ride. */
  done = false;
  private since = 0;
  private after = '';
  /** Where the rider was last. */
  private was = 0;

  /** `half`: from the middle of the path, or of the road, to the edge of its asphalt at a place. */
  constructor(private length: number, private paths: readonly { from: number; to: number }[], private half: (s: number) => number = () => 1.25, private random: () => number = Math.random) {}

  /** A new ride begins, and he comes once more. */
  reset() { this.here = this.done = false; this.place = null; this.v = this.drift = 0; }

  /** The shorter way from `a` to `b` along the loop. */
  private along(a: number, b: number) { const d = (((b - a) % this.length) + this.length) % this.length; return d > this.length / 2 ? d - this.length : d; }
  /** The path that leads past there, and how far along it that is for whoever goes that way. */
  private on(r: Runner) { const s = ((r.s % this.length) + this.length) % this.length, p = this.paths.find(({ from, to }) => s > from && s < to); return p ? { at: r.dir > 0 ? s - p.from : p.to - s, long: p.to - p.from } : null; }

  /** Which of several riders he comes for: the same one on every computer. */
  pick(riders: readonly Runner[]): Runner | null {
    const name = (r: Runner) => r.id ?? '', all = [...riders].sort((a, b) => (name(a) < name(b) ? -1 : 1)), r = (this.here && all.find((q) => name(q) === this.after)) || all.find((q) => this.on(q)) || all[0];
    this.after = r ? name(r) : '';
    return r ?? null;
  }

  /** Call it with every picture. `rider` is null where nobody rides, `others` are all those on bikes but that one. */
  step(dt: number, rider: Runner | null, others: readonly Runner[] = []) {
    if (!this.here) { if (rider && !this.done) this.wait(rider); if (!this.here) return; }
    for (let left = Math.min(dt, 1); left > 1e-6; left -= 0.05) this.go(Math.min(left, 0.05), rider, others);
  }

  private wait(r: Runner) {
    const on = this.on(r);
    if (!on) { this.place = null; return; }
    // Whoever begins in the middle of the path gets a moment to settle in first.
    this.place ??= Math.max(FIRST + (this.dice?.(r.id ?? '') ?? this.random()) * Math.max(0, on.long - FIRST - LAST), on.at + 120);
    if (on.at < this.place || on.at > on.long - LAST + 150 || r.v < 1.5) return;
    this.here = this.done = true; this.dir = r.dir; this.v = CRUISE; this.drift = this.since = 0; this.x = 0.3 * r.dir; this.was = r.s;
    this.s = (((r.s - r.dir * BEHIND) % this.length) + this.length) % this.length;
  }

  private go(dt: number, r: Runner | null, others: readonly Runner[]) {
    const { dir } = this, u = this.x * dir, ahead = (q: Runner) => this.along(this.s, q.s) * dir, half = this.half(this.s), past = r ? -ahead(r) : -this.along(this.s, this.was) * dir;
    if (r) this.was = r.s;
    this.since += dt;
    if (past > GONE || past < -BEHIND - 60 || (this.since > PATIENCE && past < -40)) { this.here = false; return; }
    let least = -half + EDGE, v = clamp((r?.v ?? 0) + 6.5, CRUISE, TOP), slow = Infinity;
    const all = r ? [r, ...others] : others, coming = all.some((q) => { const t = ahead(q) / (this.v + q.v + 0.1); return q.dir !== dir && t > -0.1 && t < 3.4; });
    // On a free path he keeps to the right of its middle, and where it runs into a road to the right of that. Once he is past he stays on the left for a while, in no hurry to clear the way.
    let want = half > 2 ? 1.7 : past > -30 && past < 110 && !coming ? -0.5 : 0.3;
    for (const q of all) {
      const gap = ahead(q), at = q.x * dir;
      if (q.dir !== dir) { if (gap > -2.5 && gap < (this.v + q.v) * 2.6) { want = Math.max(want, at + ROOM); least = Math.max(least, Math.min(at + 0.8, half - EDGE)); } continue; }
      const closing = Math.max(0, this.v - q.v);
      if (gap < -2.6 || gap > 7 + closing * 2.2) continue;
      // While somebody comes towards him he stays behind, unless he is beside them already.
      if (coming && gap > 2.2) slow = Math.min(slow, q.v + Math.max(-2, (gap - 5) * 0.6)); else want = Math.min(want, at - ROOM);
    }
    v = Math.min(v, Math.max(0, slow));
    this.v += clamp(v - this.v, -5 * dt, 2.2 * dt);
    want = clamp(want, least, half - EDGE);
    const most = Math.min(1.5, 0.15 * this.v), aim = clamp((want - u) * 1.9, -most, most);
    this.drift += clamp(aim - this.drift, -4.5 * dt, 4.5 * dt);
    this.x += this.drift * dir * dt;
    this.s = (((this.s + dir * this.v * dt) % this.length) + this.length) % this.length;
    const look = r && past > -9 && past < 5 ? Math.atan2(r.x * dir - u, -past + 1.5) : 0;
    this.gaze += (clamp(look, -1.25, 1.25) - this.gaze) * (1 - Math.exp(-dt * 5));
  }
}
