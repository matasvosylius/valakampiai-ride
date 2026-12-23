/**
 * What the rider does when they come to a stand. A foot goes down at once. If the verge allows it and they stay, they get off,
 * wheel the bike onto the grass, lay it down, and walk a few steps to the trees; then everything the other way round, and they
 * wait beside the road, a foot on the ground. Pedalling calls them back quickly at any moment. Numbers only; stances.ts draws it.
 */
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** It takes a moment to come, runs, gets weaker, and there is a last bit twice. `t` seconds after they stand there. */
export const flowing = (t: number) => (t < 8.6 ? ease((t - 1.1) / 0.6) * (1 - ease((t - 7) / 1.6)) : 0.35 * Math.max(0, Math.sin(Math.PI * clamp((t - 9) / 0.35, 0, 1)), Math.sin(Math.PI * clamp((t - 9.7) / 0.3, 0, 1))));
const ease = (t: number) => { const q = clamp(t, 0, 1); return q * q * (3 - 2 * q); };

/** Where bike and person are: metres to the right of and on along the road from where the bike stopped; angles in radians, + = to the right. */
export interface Away {
  bike: { right: number; along: number; turn: number; /** Lying over to its left. */ roll: number };
  body: { right: number; along: number; turn: number };
  /** 0 astride the bike, 1 both feet beside it. */
  over: number;
  /** The right hand on the saddle. */
  hold: number;
  walked: number; stride: number; squat: number; relieve: number; look: number; nod: number;
  /** 0..1: how strongly it flows. */
  flow: number;
}

/** Seconds: from standing to getting off, over the saddle, onto the grass, laying it down; then how long they stand there. */
const WAIT = 3.5, OVER = 1.3, WHEEL = 2.6, LAY = 1.1, OUT = OVER + WHEEL + LAY, STAY = 11;
/** Metres a second on foot, and how much quicker everything goes when the rider wants to be off. */
const WALK = 1.25, HURRY = 2.8;
/** Which way they face there: away from the road, and from whoever comes along behind them. */
export const FACES = 1.15;
/** How far the bike is turned towards the grass, and how flat it lies. */
const TURN = 1.12, LIES = 1.31;
/** From the bike to the person who holds the saddle: metres to its right and forward; and the step back while it goes down. */
const SIDE = -0.36, BEHIND = -0.45, STEP = -0.75;
/** Seconds of riding until they need to go again. */
const AGAIN = 150, FIRST = 60;
/** Rolling on for so long without pedalling, slower than this, they mean to stop. */
const ROLLS = 4, SLOWLY = 3.4;

/** The bike after a share `t` of the way onto the grass, for one metre of rolling: first it swings round, then it goes straight. */
function wheeled(t: number) {
  const n = 40, end = Math.round(n * clamp(t, 0, 1));
  let right = 0, along = 0;
  for (let i = 0; i < end; i++) { const turn = TURN * ease((i + 0.5) / n / 0.55); right += Math.sin(turn) / n; along += Math.cos(turn) / n; }
  return { right, along, turn: TURN * ease(t / 0.55) };
}
const WHEELED = Array.from({ length: 41 }, (_, i) => wheeled(i / 40));

/** A place by the trees, metres right and along from where the bike stopped, and how far to the right the grass begins that takes the bike. */
export interface Verge { right: number; along: number; grass: number }

const beside = (b: { right: number; along: number; turn: number }, side: number, forward: number) => {
  const c = Math.cos(b.turn), s = Math.sin(b.turn);
  return { right: b.right + c * side + s * forward, along: b.along - s * side + c * forward };
};
/** Where the bike lies for that place. */
export function lying(spot: Verge) {
  const end = WHEELED[40]!, roll = spot.grass / end.right;
  return { right: end.right * roll, along: end.along * roll, turn: end.turn };
}
/** From where the bike lies to the trees, in a bend round its bars: 25 places, each with the metres walked until there. */
export function walk(spot: Verge): { right: number; along: number; at: number }[] {
  const a = beside(lying(spot), SIDE + STEP, BEHIND), b = { right: a.right + 0.35, along: Math.max(spot.along, a.along + 1.1) + 0.15 };
  let metres = 0;
  const way = Array.from({ length: 25 }, (_, i) => { const t = i / 24, u = 1 - t; return { right: u * u * a.right + 2 * u * t * b.right + t * t * spot.right, along: u * u * a.along + 2 * u * t * b.along + t * t * spot.along, at: 0 }; });
  way.forEach((p, i) => { const q = way[i - 1]; if (q) metres += Math.hypot(p.right - q.right, p.along - q.along); p.at = metres; });
  return way;
}

export class Stop {
  /** 0..1: how much of a foot is on the ground. */
  foot = 0;
  /** Where everything is while they are off the bike. */
  away: Away | null = null;
  /** On the way back and somebody is coming along the road: they wait beside it. */
  waits = false;
  /** Metres a second squared they brake with. */
  brake = 0;
  /** On their way to a stand: over to the edge of the road. */
  pulls = false;
  /** 0 arms crossed on the bars, 2 astride the frame, hands on the bars, as in stances.ts. */
  way: 0 | 2 = 2;
  /** They want to stop now and get off; `deaf` while the pedals still turn from before. */
  asked = false;
  private deaf = false;
  /** Asked for, but there is no place for it here. Whoever shows it takes it down again. */
  refused = false;
  /** Seconds without pedalling, and since they stand. */
  private coast = 0;
  private stood = 0;
  /** Seconds they have been standing, and of riding since they went the last time. */
  private still = 0;
  private since = Infinity;
  private phase: 'out' | 'stay' | 'back' = 'out';
  /** Seconds along the way out. */
  private t = 0;
  private clock = 0;
  private settle = 0;
  private facing = 0;
  private roll = 1;

  /** Before the start, a foot on the ground. Nobody has to go in the first minute. */
  reset() { this.foot = 1; this.away = null; this.waits = this.asked = this.deaf = this.refused = this.pulls = false; this.still = this.coast = this.stood = this.brake = 0; this.way = 2; this.since = AGAIN - FIRST; }
  /** Stop here and get off. Asked again: back on the bike. */
  ask() { if (this.away) this.phase = 'back'; else this.asked = this.deaf = !this.asked; }

  /** The rider pushes harder: that is no longer the turning from before. */
  heed() { this.deaf = false; }

  /** The bike doesn't move whatever the pedals do. */
  get holds() { return this.away !== null || this.foot > 0.55; }
  /** Metres the bike stands to the right of where it stopped. */
  get aside() { return this.away?.bike.right ?? 0; }

  /**
   * `speed` in m/s, `pedals` whether they turn. `verge` looks for a place from here, or gives null where it wouldn't do.
   * `clear` tells whether nobody comes close just now.
   */
  step(dt: number, speed: number, pedals: boolean, verge: () => Verge | null, clear: () => boolean) {
    // Asked for, the stop goes on although the pedals still turn for a moment. Pedalling again later calls it off.
    if (!pedals) this.deaf = false; else if (this.deaf) pedals = false; else this.asked = false;
    const standing = speed < 0.25 && !pedals;
    if (speed > 1) this.since += dt;
    this.coast = pedals ? 0 : this.coast + dt;
    this.stood = standing ? this.stood + dt : 0;
    if (this.stood === 0) this.way = 2; else if (this.stood > 9) this.way = 0;
    this.pulls = speed > 0 && (this.asked || (this.coast > 1.5 && speed < SLOWLY * 1.4));
    this.brake = this.asked ? 2.2 : this.coast > ROLLS && speed < SLOWLY ? 0.7 : 0;
    if (!this.away) {
      this.still = standing ? this.still + dt : 0;
      this.foot = clamp(this.foot + (standing ? dt / 0.7 : -dt / 0.45), 0, 1);
      if (this.asked ? this.still < 0.8 : this.still < WAIT || this.since < AGAIN) return;
      const at = verge();
      this.refused = !at && this.asked;
      this.asked = false;
      // Nowhere to go here: they look again after a while.
      if (!at) { this.still = -8; this.deaf = false; return; }
      this.roll = at.grass / WHEELED[40]!.right;
      this.t = this.clock = this.settle = this.facing = 0;
      this.phase = 'out'; this.foot = 1;
      this.path = walk(at);
    }
    const metres = this.path[24]!.at, all = OUT + metres / WALK, quick = pedals ? HURRY : 1;
    if (pedals) this.phase = 'back';
    this.waits = false;
    if (this.phase === 'out') { this.t = Math.min(all, this.t + dt); if (this.t >= all) this.phase = 'stay'; }
    else if (this.phase === 'stay') { this.settle = Math.min(1, this.settle + dt / 0.9); if ((this.clock += dt) > STAY) this.phase = 'back'; }
    else {
      this.settle = Math.max(0, this.settle - (dt * quick) / 0.7);
      const t = this.settle > 0.2 ? this.t : Math.max(0, this.t - dt * quick), road = OVER + WHEEL * 0.8;
      this.waits = this.t >= road && t < road && !clear();
      if (!this.waits) this.t = t;
      // Back on the bike, pedals count again, also those that have been turning all the time.
      if (this.t <= 0) { this.away = null; this.since = 0; this.still = 0; this.deaf = false; return; }
    }
    // They face where they walk, stand with their back to the road, and beside the bike look the way it points.
    const going = clamp((this.t - OUT) * WALK, 0, metres), { leads } = this.along(going);
    const want = going <= 0 ? this.bike().turn : this.phase === 'back' && this.settle <= 0.2 ? (going > 0.45 ? leads + Math.PI : TURN) : going > metres - 0.35 ? FACES : leads;
    let off = (want - this.facing) % (2 * Math.PI);
    if (off > Math.PI) off -= 2 * Math.PI; else if (off < -Math.PI) off += 2 * Math.PI;
    this.facing += clamp(off, -5 * quick * dt, 5 * quick * dt);
    this.away = this.picture(going, metres);
  }

  private bike() {
    const k = clamp((this.t - OVER) / WHEEL, 0, 1), f = (ease(k) * 0.6 + k * 0.4) * 40, i = Math.min(39, Math.floor(f)), a = WHEELED[i]!, b = WHEELED[i + 1]!;
    return { right: lerp(a.right, b.right, f - i) * this.roll, along: lerp(a.along, b.along, f - i) * this.roll, turn: lerp(a.turn, b.turn, f - i), k };
  }
  private path: ReturnType<typeof walk> = [];
  /** The place after `going` metres of it, and which way it leads there. */
  private along(going: number) {
    const i = Math.min(23, Math.max(0, this.path.findIndex((p) => p.at > going) - 1)), a = this.path[going >= this.path[24]!.at ? 23 : i]!, b = this.path[this.path.indexOf(a) + 1]!, u = clamp((going - a.at) / (b.at - a.at), 0, 1);
    return { right: lerp(a.right, b.right, u), along: lerp(a.along, b.along, u), leads: Math.atan2(b.right - a.right, b.along - a.along) };
  }

  private picture(going: number, metres: number): Away {
    const over = clamp(this.t / OVER, 0, 1), lay = clamp((this.t - OVER - WHEEL) / LAY, 0, 1), b = this.bike(), off = ease(over);
    const by = going > 0 ? this.along(going) : beside(b, SIDE * off + STEP * ease(lay), BEHIND * off), walks = going > 0.002 && going < metres - 0.002;
    return {
      bike: { right: b.right, along: b.along, turn: b.turn, roll: LIES * ease(lay) },
      body: { right: by.right, along: by.along, turn: this.facing },
      over, hold: ease(over / 0.6) * (1 - ease((lay - 0.8) / 0.2)),
      walked: b.k * this.roll + lay * 0.5 + going,
      stride: walks ? Math.min(1, going / 0.4 + 0.1, (metres - going) / 0.35 + 0.1) : b.k > 0 && b.k < 1 ? 0.75 * Math.sqrt(Math.sin(Math.PI * b.k)) : 0.3 * Math.sin(Math.PI * lay),
      squat: ease(lay / 0.75) * (1 - ease(going / 0.5)), relieve: ease(this.settle), flow: flowing(this.clock) * ease((this.settle - 0.8) / 0.2),
      look: this.settle * Math.sin(this.clock * 0.6 - 0.5) * 0.45, nod: this.settle * 0.2 * ease((this.clock - 3) / 1.5) * ease((9 - this.clock) / 1.5),
    };
  }
}
