/**
 * When somebody gets out of the saddle: to sprint, on a climb, and to get going from a standstill. Everything follows from how
 * hard they push, as a share of their own FTP. Numbers only; stances.ts and rider.ts draw it.
 */
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** From here on it is a sprint, and below the second one it is over. */
export const SPRINT = 1.6, OVER = 1.3;
/** On a climb this is enough to stand up, and below the second one they sit down again. */
const CLIMB = 1.15, EASED = 1;
/** Nobody stands for longer than this, in seconds: then they sprint on sitting down, or climb sitting for a while. */
const SPRINT_LASTS = 24, CLIMB_LASTS = 18, SITS = 22;

export class Saddle {
  /** 0..1: how far out of the saddle, and how far down in the drops. */
  up = 0;
  low = 0;
  doing: 'sits' | 'climbs' | 'sprints' = 'sits';
  /** The push of the last half second, as a share of the FTP: one odd reading makes nobody jump up. */
  private hard = 0;
  /** Seconds of this sprint or climb, and until they stand up on a climb again. */
  private since = 0;
  private rest = 0;

  reset() { this.up = this.low = this.hard = this.since = this.rest = 0; this.doing = 'sits'; }

  /** `share` = watts / FTP, `grade` as a fraction, `speed` in m/s. `free`: both hands on the bars and nothing else to do. */
  step(dt: number, share: number, cadence: number, grade: number, speed: number, free = true) {
    this.hard += (share - this.hard) * (1 - Math.exp(-dt / 0.45));
    this.rest = Math.max(0, this.rest - dt);
    const turning = cadence > 25, was = this.doing, { hard } = this;
    if (!free || !turning) this.doing = 'sits';
    else if (hard > SPRINT || (was === 'sprints' && hard > OVER)) this.doing = 'sprints';
    else {
      const climb = grade > (was === 'climbs' ? 0.014 : 0.024) && hard > (was === 'climbs' ? EASED : CLIMB), start = speed < (was === 'climbs' ? 6 : 3.5) && hard > (was === 'climbs' ? 0.7 : 0.85);
      this.doing = (climb || start) && this.rest === 0 ? 'climbs' : 'sits';
    }
    this.since = this.doing === was ? this.since + dt : 0;
    if (this.doing === 'climbs' && this.since > CLIMB_LASTS) { this.doing = 'sits'; this.since = 0; this.rest = SITS; }
    const stands = this.doing === 'climbs' || (this.doing === 'sprints' && this.since < SPRINT_LASTS);
    this.up = clamp(this.up + (stands ? dt / 0.5 : -dt / 0.6), 0, 1);
    this.low = clamp(this.low + (this.doing === 'sprints' ? dt / 0.45 : -dt / 0.7), 0, 1);
  }
}
