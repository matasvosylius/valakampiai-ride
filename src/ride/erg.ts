/** ERG mode: the trainer holds the watts the rider chose, whatever the hill, the gear and the cadence. No drawing and no Bluetooth. */
export const FIRST = 200, LEAST = 50, MOST = 600;

/** A number of watts that can be held. */
export const holdable = (watts: number) => Math.min(MOST, Math.max(LEAST, Math.round(watts)));

/**
 * The slower the legs turn, the more force the same watts take, until nobody can push them any more. So below SLOW rpm the
 * trainer asks for less, quicker than the legs slow down, and below STILL it lets go.
 */
const SLOW = 50, STILL = 25;
/** Seconds the legs may rest before that begins, and seconds until all the watts are back. */
const PATIENCE = 1.5, BACK = 6;
/** Seconds in which the watts of a team reach the pedals for the most part, so that nothing jerks when a new block begins. */
const SOFT = 1.5;

export class Erg {
  /** The watts the rider chose. They wait while the trainer follows a team. */
  private own: number | null = null;
  /** What a team needs from the rider just now, while the trainer follows it, and how much of that has reached the pedals. */
  private team: number | null = null;
  private soft = 0;
  /** How much of them the trainer is asked for just now, 0..1. */
  private share = 0;
  private slow = 0;

  /** The watts to hold, or null for the feel of the hills. */
  get watts(): number | null { return this.team ?? this.own; }
  get follows() { return this.team !== null; }

  /** Hold these watts, beginning with those the rider pushes just now, so that nothing jerks. */
  hold(watts: number, pushed: number) { this.begin(this.own = holdable(watts), pushed); }
  /** Hold what a team needs, in the same way. From then on `guide` tells how much that is. */
  follow(need: number, pushed: number) { this.begin(this.team = this.soft = need, pushed); }
  guide(need: number) { if (this.team !== null) this.team = need; }
  /** The team is gone: back to the rider's own watts, or to the hills. */
  leave() { this.team = null; }
  /** Hold on after a sprint, a workout's watts too, in the same way. */
  resume(watts: number, pushed: number) { this.begin(watts, pushed); }
  private begin(watts: number, pushed: number) { this.share = Math.min(1, pushed / Math.max(1, watts)); this.slow = 0; }
  /** Back to the hills. */
  off() { this.own = this.team = null; }
  change(by: number) { if (this.own !== null) this.own = holdable(this.own + by); }

  step(dt: number, rpm: number) {
    if (this.team !== null) this.soft += (this.team - this.soft) * (1 - Math.exp(-dt / SOFT));
    this.slow = rpm < SLOW ? this.slow + dt : 0;
    const room = rpm < STILL ? 0 : Math.min(1, (rpm / SLOW) ** 2);
    if (room >= this.share) this.share = Math.min(room, this.share + dt / BACK);
    else if (this.slow > PATIENCE) this.share = room;
  }
  /** At once, for a pause or a stop. Afterwards the watts come back gently. */
  letGo() { this.share = 0; }

  /** As many of these watts, the rider's own or a workout's, as the trainer is asked for just now, or null while it lets go. */
  of(watts: number): number | null { return this.share <= 0 ? null : Math.round(Math.max(Math.min(LEAST, watts), watts * this.share)); }
  /** What there is to hold at this moment, and what the trainer is asked for. */
  get asked() { return this.team === null ? this.own : this.soft; }
  get target() { return this.asked === null ? null : this.of(this.asked); }
}
