/**
 * The small dog of the farm in Skindeliškė. It hears every rider coming, runs out of the drive barking, keeps up for a while and then lets them go.
 * It is quick, but only a small dog: 25 km/h and no more. Whoever rides at 30 is gone; at 15 it runs along beside the rear wheel.
 *
 * Distances are metres along the map's own route, `x` is metres right of the centre line, both whichever way round the rider goes.
 */
import { MAP, MAPS } from '../maps';

export interface Runner { s: number; x: number; /** Speed in its own direction. */ v: number; dir: 1 | -1; /** What every computer in a ride with friends knows them as. */ id?: string }
export type Mood = 'home' | 'chase' | 'bay' | 'watch' | 'back';

/** As fast as it runs, m/s. */
export const TOP = 25 / 3.6;
/** Where it lives, and the end of the drive, where it gets onto the road. */
const FARM = MAP.dog ?? MAPS.ruda.dog!;
export const YARD = { s: FARM + 0.2, x: -12.6 }, GATE = { s: FARM + 0.4, x: -4.4 };
/** It hears a rider this many metres before the drive. So far from home it follows, for so many seconds, and until they are this far ahead. */
const HEARS = 42, LEASH = 130, PATIENCE = 45, LOST = 20;
/** Beside the road, where it runs home. */
const VERGE = -3.9;
const TROT = 2.7, clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export class Dog {
  s = YARD.s; x = YARD.x;
  v = 0;
  /** Which way it looks and runs: 0 along the route, a quarter turn is to the right of it. */
  heading = Math.PI / 2;
  mood: Mood = 'home';
  /** Counts its barks. */
  barks = 0;
  /** Seconds since the last one. */
  since = 9;
  /** Strides so far; the part after the point is how far it is through this one. */
  stride = 0;
  /** Which way the head turns against the body, + = right. */
  gaze = 0;
  private left = 0;
  private next = 0;
  private yaps = 0;
  /** It has had its fun with this rider, until they come round again. */
  private done = false;

  constructor(private length: number, private random: () => number = Math.random) {}

  /** The shorter way from `a` to `b` along the loop. */
  private along(a: number, b: number) { const d = (((b - a) % this.length) + this.length) % this.length; return d > this.length / 2 ? d - this.length : d; }

  /** Whom it runs after. */
  private after = '';
  /**
   * Which of several riders it minds: whoever it runs after already, or else the one nearest to its drive. Friends who ride together
   * see the same dog, so of two side by side it is the one whose name comes first, on every computer.
   */
  pick(riders: readonly Runner[]): Runner | null {
    const far = (r: Runner) => Math.abs(this.along(YARD.s, r.s)), least = Math.min(...riders.map(far));
    const r = (this.mood !== 'home' && riders.find((q) => (q.id ?? '') === this.after)) || riders.filter((q) => far(q) < least + 2.5).sort((a, b) => ((a.id ?? '') < (b.id ?? '') ? -1 : 1))[0];
    this.after = r?.id ?? '';
    return r ?? null;
  }

  /** Call it with every picture. `rider` is null where nobody rides. */
  step(dt: number, rider: Runner | null, cars: readonly Runner[] = []) {
    if (dt <= 0) return;
    this.since += dt;
    // Never so far at once that it would jump over what it runs to.
    for (let left = Math.min(dt, 1); left > 1e-6; left -= 0.05) this.move(Math.min(left, 0.05), rider, cars);
  }

  /** Back home at once: the view has jumped to another place. */
  reset() { this.s = YARD.s; this.x = YARD.x; this.v = 0; this.heading = Math.PI / 2; this.mood = 'home'; this.done = false; this.since = 9; this.gaze = 0; }

  private bark(again: number) { this.barks++; this.since = 0; this.next = again; }

  private move(dt: number, r: Runner | null, cars: readonly Runner[]) {
    this.next -= dt; this.left -= dt;
    const off = r ? this.along(this.s, r.s) : 1e6, far = Math.hypot(off, r ? r.x - this.x : 0), out = r ? this.along(YARD.s, r.s) * r.dir : 1e6;
    if (!r || Math.abs(out) > 400) { if (this.mood !== 'home' || this.done) this.reset(); return; }
    if (Math.abs(out) > 150 && this.mood === 'home') this.done = false;

    // What it feels like doing.
    if (this.mood === 'home' && !this.done && out > -HEARS && out < 4) { this.mood = 'chase'; this.left = PATIENCE; this.next = 0; this.yaps = 0; }
    else if (this.mood === 'chase') {
      const ahead = off * r.dir;
      if (this.left < 0 || (out > 5 && ahead > LOST) || Math.abs(this.along(YARD.s, this.s)) > LEASH) this.stop(4);
      else if (r.v < 0.6 && far < 3.2) { this.mood = 'bay'; this.left = 9; }
    } else if (this.mood === 'bay') {
      if (r.v > 1.2) { this.mood = 'chase'; this.left = Math.max(this.left, 14); } else if (this.left < 0) this.stop(1);
    } else if (this.mood === 'watch' && this.yaps <= 0 && this.next < 0) { this.mood = 'back'; }

    // Where to, and how fast.
    let ts = this.s, tx = this.x, most = 0, look: number | null = null, carry = 0;
    if (this.mood === 'chase') {
      // Beside the rear wheel on the side of the farm. Right behind it while a car goes by.
      const car = cars.some((c) => Math.abs(this.along(this.s, c.s)) < 14 + c.v), lead = clamp(far / TOP, 0, 2) * 0.8;
      ts = r.s - r.dir * (car ? 1.7 : 0.55); tx = r.x - (car ? 0.1 : 0.95);
      const gap = this.along(this.s, ts) + r.dir * r.v * lead;
      carry = r.dir * r.v; most = TOP;
      if (this.x < -5.4) { ts = GATE.s + clamp(gap, -1, 1); tx = GATE.x + 0.6; carry = 0; }
      else { ts = this.s + gap - carry * lead * (far < 6 ? 1 : 0); }
      // It looks before it runs into the road.
      if (this.x < -2.6 && this.x > -5.6 && cars.some((c) => { const t = (this.along(c.s, this.s) * c.dir) / Math.max(c.v, 1); return c.x < 1 && t > -0.7 && t < 1.9; })) { tx = VERGE; if (Math.abs(this.x - VERGE) < 0.3) most = Math.min(most, 3); }
    } else if (this.mood === 'bay') { ts = r.s - r.dir * 0.4; tx = r.x - 1.9; most = 2; look = Math.atan2(r.x - this.x, off); }
    else if (this.mood === 'watch') { tx = VERGE; ts = this.s + r.dir * 0.8; most = this.x > VERGE + 0.25 ? 3 : 0; look = Math.atan2(r.x - this.x, off); }
    else if (this.mood === 'back') {
      const home = this.along(this.s, GATE.s);
      most = TROT;
      if (Math.abs(home) > 1.2 && this.x > -5.4) { ts = this.s + clamp(home, -6, 6); tx = VERGE; } else { ts = YARD.s; tx = YARD.x; }
      if (Math.hypot(this.along(this.s, YARD.s), YARD.x - this.x) < 0.4) { this.mood = 'home'; this.done = true; most = 0; }
    }
    if (this.mood === 'home') look = far < 70 ? Math.atan2(r.x - this.x, off) : Math.PI / 2;

    // Along the wanted way, with the push and the turning that four short legs allow.
    const ds = this.along(this.s, ts), dx = tx - this.x, near = Math.hypot(ds, dx);
    let ws = carry + ds * 1.8, wx = dx * 2.2;
    const w = Math.hypot(ws, wx);
    if (this.mood === 'back') { ws = (ds / Math.max(near, 0.01)) * TROT; wx = (dx / Math.max(near, 0.01)) * TROT; } else if (w > most) { ws *= most / w; wx *= most / w; }
    const want = Math.hypot(ws, wx), to = want > 0.25 ? Math.atan2(wx, ws) : look ?? this.heading;
    let turn = Math.atan2(Math.sin(to - this.heading), Math.cos(to - this.heading));
    const pace = want > 0.25 ? want * Math.max(0.15, Math.cos(clamp(turn, -1.4, 1.4))) : 0;
    this.v += clamp(pace - this.v, -9 * dt, 6.5 * dt);
    turn = clamp(turn, -dt * 7 / (1 + this.v / 5), dt * 7 / (1 + this.v / 5));
    this.heading += turn;
    this.s = (((this.s + Math.cos(this.heading) * this.v * dt) % this.length) + this.length) % this.length;
    this.x += Math.sin(this.heading) * this.v * dt;
    // Never under the wheels.
    const on = this.along(this.s, r.s) * r.dir;
    if (this.mood !== 'home' && on < 1.35 && on > -1.35 - r.v * 0.6 && this.x > r.x - 0.75 && this.x < r.x + 1) this.x = Math.max(this.x - 3 * dt, r.x - 0.75);
    this.stride += dt * (this.v < 0.15 ? Math.abs(turn) > 0.02 ? 1.2 : 0 : this.v / strideOf(this.v));
    const eyes = Math.atan2(r.x - this.x, this.along(this.s, r.s)) - this.heading, aim = far < 60 && this.mood !== 'back' ? clamp(Math.atan2(Math.sin(eyes), Math.cos(eyes)), -1.1, 1.1) : 0;
    this.gaze += (aim - this.gaze) * (1 - Math.exp(-dt * 7));

    // Its voice: a few in a row, a breath, and on.
    if (this.next > 0) return;
    if (this.mood === 'chase' || this.mood === 'bay') { this.yaps = this.yaps > 0 ? this.yaps - 1 : 2 + Math.floor(this.random() * 5); this.bark(this.yaps > 0 ? 0.36 + 0.12 * this.random() : 0.85 + 0.6 * this.random()); }
    else if (this.mood === 'watch' && this.yaps > 0) { this.yaps--; this.bark(0.5 + 0.5 * this.random()); }
  }

  private stop(yaps: number) { this.mood = 'watch'; this.yaps = yaps; this.next = 0.4; }
}

/** Metres from one print of a paw to the next of the same one: walking, trotting, at full stretch. */
export const strideOf = (v: number) => (v < 1 ? 0.42 : v < 3.2 ? 0.42 + (v - 1) * 0.2 : 0.95 + (v - 3.2) * 0.32);
/** 0 while it walks or trots, 1 at a gallop. */
export const gallops = (v: number) => clamp((v - 3) / 0.8, 0, 1);
