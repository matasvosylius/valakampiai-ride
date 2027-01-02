/**
 * The rider's own line on the road. They can't brake for anybody, so whoever is slower gets passed: they swing out round a
 * bus at its stop, or one that creeps along, and whatever waits behind it. The stretch of the other lane they need is
 * claimed early, so that oncoming drivers hold back before it. Distances and x as in traffic.ts.
 */
import { WARNING } from './cue';
import type { Cyclist, Vehicle } from './road-users';

/** Metres right of the centre line when nobody is in the way. */
export const LINE = 1.25, GHOST_LINE = 2.15;
/** From the middle of the bike to the side of whatever it passes. */
export const CLEAR = 1.08;
/** Seconds before reaching something that stands from which the others know about it. */
const NOTICE = 12;

/** Something in the rider's lane that is slower than they are. */
export interface Slow {
  c: Vehicle | Cyclist;
  /** Where it is now, and how fast. */
  rear: number; front: number; v: number;
  /** Its left side when the rider gets there. */
  side: number;
  /** Metres it still rolls until it stands, or null if it drives on. */
  halts: number | null;
}
/** What the rider needs of the other lane. */
export interface Claim { from: number; to: number; /** Another number for every new claim. */ id: number }

/** Somebody else on a bike who goes the same way. */
export interface Mate { s: number; x: number; v: number; /** One of the rider's own group, who keeps out of the way. */ own?: boolean; /** Rides off or drops back: nobody to follow. */ gone?: boolean }

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export class Passing {
  x: number;
  drift = 0;
  /** True from swinging out until everybody is back in. */
  out = false;
  claim: Claim | null = null;
  /** What is being passed, from the nearest to the farthest. */
  row: Slow[] = [];
  private ids = 0;
  /** About to swing out, or on the way out: time to tell those behind. */
  near = false;
  /** On the way past slower bikes, within the lane. */
  by = false;
  /** Seconds they have been waiting for somebody to come by. */
  held = 0;

  /** The place across the road that the rider's own group leaves for them, or null when they ride alone. */
  seat: number | null = null;

  /** While turning round: the side of the road to go to first, and then the exact place. */
  aim: number | null = null;
  /** No farther to the left than this just now: somebody drives beside them. */
  wall = -Infinity;
  /** No nearer to the middle of the road than this: an island lies there. */
  least = -Infinity;
  /** How far to the right there is asphalt. */
  edge = Infinity;
  fixed: number | null = null;
  /** How fast that place moves sideways. */
  veer = 0;
  /** Where they ride when nobody is in the way: with their group, or on their own line. */
  get home() { return this.seat ?? this.line; }

  constructor(private line = LINE) { this.x = line; }

  reset() { this.x = this.line; this.drift = 0; this.out = this.near = false; this.claim = null; this.row = []; this.held = 0; this.by = false; this.aim = this.fixed = null; this.veer = 0; }

  /** Metres before the first of them at which a bike starts to swing out. */
  static lead(closing: number) { return 2.6 + Math.max(0, closing) * 2.5; }

  /**
   * `slow` is what stands or creeps ahead, `mates` those who go the same way, `free(to)` tells whether nobody comes along the other
   * lane meanwhile. `tight`: somebody comes towards them after all. `nose` and `tail` are the first and the last of the rider's group.
   */
  step(dt: number, me: number, v: number, slow: Slow[], mates: readonly Mate[], free: (to: number) => boolean, tight = false, nose = me, tail = me) {
    if (this.fixed !== null) { this.x = this.fixed; this.drift = this.veer; this.out = this.by = this.near = false; this.claim = null; this.row = []; return; }
    // Whoever is behind everybody by now is done with.
    this.row = slow.filter((q) => q.front > Math.min(me, tail) - 2.6);
    let want = this.among(me, v, mates);
    this.near = false;
    const first = this.row.find((q) => q.front > me - 2.6), last = this.row.at(-1);
    if (first && last) {
      const closing = v - first.v, gap = first.rear - me - 0.9, eta = Math.min(gap / Math.max(closing, 0.5), first.halts === null ? Infinity : (gap + first.halts) / Math.max(v, 1));
      // Someone who drives on is left behind at three and a half metres a second or so.
      const time = Math.max(0, last.front + 4 - me) / Math.max(v - last.v, 2.5), to = last.halts === null ? Math.min(me + v * Math.min(time, 14) + 9, me + 190) : last.front + last.halts + 11;
      if (this.out || eta < (this.claim ? NOTICE + 6 : NOTICE)) {
        this.claim ??= { from: 0, to, id: ++this.ids };
        this.claim.from = Math.min(me, first.rear - Passing.lead(closing));
        // Never creeps back towards those who already wait.
        this.claim.to = Math.max(Math.min(this.claim.to, to + 12), to);
      } else this.claim = null;
      const swing = (q: Slow) => Passing.lead(v - q.v) + (q.halts ? 4 : 0);
      this.tight = tight;
      // Somebody comes along just now: whoever drives on in front keeps ahead for a moment longer, a bus that stops can't.
      this.held = !this.out && !!this.claim && gap < swing(first) + 6 + nose - me && !free(this.claim.to) ? this.held + dt : 0;
      if (!this.out && this.claim && gap < swing(first) + 6 + nose - me && (!this.held || (gap < swing(first) - 2 && (this.held > 9 || (first.halts !== null && first.halts < 60))))) this.out = true;
      this.near = !!this.claim && gap > 0 && gap < swing(first) + 6 + nose - me + v * WARNING;
      if (this.out) want = Math.min(want, this.at(me, v));
    } else if (last && this.out && this.claim) this.claim.to = Math.max(me + 6, last.front + 4); // the rest of the group is still on its way
    else { this.out = false; this.claim = null; this.held = 0; }
    this.slide(want, v, dt);
  }

  private tight = false;
  /** Where somebody at `s` rides who goes round the same things. */
  at(s: number, v: number): number {
    let want = this.line;
    for (const q of this.row) if (s > q.rear - 1.9 - Passing.lead(v - q.v) - (q.halts ? 4 : 0) && s < q.front + 2.6) want = Math.min(want, q.side - (this.tight ? CLEAR - 0.11 : CLEAR));
    return want;
  }

  /** On the wheel in front as long as that is quick enough, otherwise past it. */
  private among(me: number, v: number, mates: readonly Mate[]): number {
    let line = this.aim ?? this.seat ?? this.line, wheel: Mate | null = null, best = Infinity;
    for (const m of mates) { const off = m.s - me, cost = off + 1.6 * Math.abs(m.x - this.x); if (!m.gone && off > 1.6 && off < 13 && m.x > 0.7 && m.x < 2.7 && (!m.own || Math.abs(m.x - this.x) < 0.75) && cost < best) { best = cost; wheel = m; } }
    if (wheel) {
      const off = wheel.s - me, closing = v - wheel.v;
      if (!this.by && this.seat === null && this.aim === null && closing > -0.6) line = clamp(wheel.x, 1.1, 2.35);
      if (off < (wheel.own ? 2.05 : 2.25) + Math.max(0, closing) * (wheel.own ? 1.1 : 1.7) && closing > 0.05) this.by = true;
    }
    if (this.by) {
      const beside = mates.filter((m) => m.s - me > (m.own ? -1.95 : -2.7) && m.s - me < (m.own ? 2.45 : 3) + Math.max(0, v - m.v) * (m.own ? 1 : 3) && m.x > 0.7 && m.x < 2.9 && (!m.own || m.x < this.x + 1.02));
      // One of their own who rides to the left of them already is passed on the right.
      const over = beside.filter((m) => !m.own || this.x < m.x + 0.4);
      if (over.length) line = Math.min(line, ...over.map((m) => m.x - 1)); else if (beside.length) line = Math.min(2.4, Math.max(line, ...beside.map((m) => m.x + 1))); else this.by = false;
    }
    // Never into somebody who is beside them already.
    for (const m of mates) if (Math.abs(m.s - me) < 2.15 + 1.5 * Math.max(0, (m.v - v) * Math.sign(me - m.s)) && Math.abs(m.x - this.x) > 0.45) line = m.x > this.x ? Math.min(line, Math.max(this.x, m.x - 0.98)) : Math.max(line, Math.min(this.x, m.x + 0.98));
    return Math.max(line, 0.2);
  }

  private slide(want: number, v: number, dt: number) {
    want = Math.max(Math.min(want, this.edge), Math.min(this.x, this.wall), this.least);
    const most = Math.min(1.25, 0.1 + 0.5 * v) * clamp(v / 0.4, 0, 1), aim = clamp((want - this.x) * 1.7, -most, most);
    this.drift += clamp(aim - this.drift, -3 * dt, 3 * dt);
    this.x += this.drift * dt;
  }
}
