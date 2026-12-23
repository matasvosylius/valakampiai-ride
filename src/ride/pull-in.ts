/**
 * Pulling in at the bus stop where the teams wait: the bike slows down by itself, rolls up onto the pavement behind them and
 * stands there until the rider has picked a team or rides on alone; then a short countdown, and back onto the road. Where the
 * bike is across the road follows from how far along it is, so that it always ends at the same place.
 */
import type { Session } from './session';
import type { Traffic } from './traffic';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), smooth = (t: number) => { const q = clamp(t, 0, 1); return q * q * (3 - 2 * q); };
/** Metres before the stop at which the bike starts to move over, the shortest way that still works, and metres along the kerb at the end. */
const REACH = 38, SHORTEST = 13, ALONG = 3;
/** Metres back onto the road, and the seconds everybody gets to clip in. */
const OUT = 27, COUNT = 3;
/** Metres a second squared: how they slow down for the stop, and the most that is asked of the brakes. */
const GENTLY = 1.5, HARD = 2.3, CREEP = 2.2;

export class PullIn {
  /** Riding by; on the way and still in the lane; moving over; standing there; counting down; rolling off again. */
  phase: 'off' | 'asked' | 'in' | 'stands' | 'count' | 'out' = 'off';
  /** Metres right of the centre line while they are out of the lane, and how fast that changes. */
  x: number | null = null;
  drift = 0;
  /** Seconds left of the countdown, and whether something on the road holds everybody up. */
  left = COUNT;
  blocked = false;
  private from = { x: 0, dist: 0 };
  /** The place in the lane they are heading for. */
  private lane = 0;

  /** On the way there or standing. */
  get busy() { return this.phase !== 'off'; }
  get holds() { return this.phase === 'stands' || this.phase === 'count'; }

  /** Can somebody at `speed` still stop there, `dist` metres on? */
  static reaches(dist: number, speed: number) { return dist > SHORTEST && dist > (speed * speed) / (2 * HARD) + 4; }

  /** Pull in, or stay on the road after all. */
  ask() { if (this.phase === 'off') this.phase = 'asked'; else if (this.phase === 'asked') this.cancel(); }
  /** Everybody gets ready, with a team or without one. */
  go(alone = false) { if (this.phase === 'stands') { this.phase = 'count'; this.left = alone ? 0 : COUNT; } }
  /** Another look at the teams. */
  wait() { if (this.phase === 'count') this.phase = 'stands'; }
  cancel() { this.phase = 'off'; this.x = null; this.drift = 0; this.blocked = false; this.left = COUNT; }

  /** Moves it all on; call it before the traffic. */
  step(dt: number, session: Session, traffic: Traffic) {
    const [stand, over] = traffic.yard, dist = stand - traffic.placed(session.at), v = session.speed;
    session.cap = session.most = null;
    if (this.phase === 'asked' || this.phase === 'in') {
      // Past it already, for instance because it took them so long to ask.
      if (dist < -4 || dist > 1e3) { this.cancel(); return; }
      if (this.phase === 'asked' && dist < REACH) { this.phase = 'in'; this.from = { x: traffic.rider.x, dist: Math.max(dist, SHORTEST) }; }
      // Slower and slower, and never into whoever is in front.
      let most = Math.sqrt(2 * GENTLY * Math.max(0, dist - 0.1));
      for (const f of traffic.before(this.x ?? traffic.rider.x)) most = Math.min(most, f.gap > 4 ? Math.sqrt(f.v * f.v + 2 * GENTLY * (f.gap - 4)) : f.v * 0.8);
      // Without pedalling they still roll all the way.
      if (v < CREEP) session.cap = Math.min(most, CREEP + 0.1); else session.most = most;
      if (this.phase === 'in') {
        this.across(this.from.x + (over - this.from.x) * smooth((this.from.dist - dist) / (this.from.dist - ALONG)), dt);
        if (dist < 0.35) { this.phase = 'stands'; session.speed = 0; session.cap = session.most = null; this.across(over, 0); }
      }
    } else if (this.phase === 'count') {
      this.blocked = !traffic.roomToLeave();
      // Whoever comes along just now goes first.
      if (this.blocked) this.left = Math.min(COUNT, Math.max(this.left, 1)); else if ((this.left -= dt) <= 0) { this.phase = 'out'; this.from = { x: over, dist }; this.lane = traffic.rider.home; }
    } else if (this.phase === 'out') {
      // Their place in the group may change on the way there.
      const lane = this.lane += clamp(traffic.rider.home - this.lane, -0.7 * dt, 0.7 * dt), t = (this.from.dist - dist - 0.6) / OUT;
      this.across(over + (lane - over) * smooth(t), dt);
      // The others need a moment to get going: nobody runs into the wheel in front.
      for (const f of traffic.before(this.x!)) { const v = f.gap > 0.9 ? Math.sqrt(f.v * f.v + 2 * GENTLY * (f.gap - 0.9)) : f.v * 0.9; session.most = Math.min(session.most ?? Infinity, v); }
      if (t >= 1 || this.x! < lane + 0.35) { this.cancel(); session.most = null; }
    }
  }

  private across(x: number, dt: number) { this.drift = dt > 0 && this.x !== null ? clamp((x - this.x) / dt, -3, 3) : 0; this.x = x; }
}
