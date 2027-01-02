/**
 * Other cyclists on the loop: a few come the other way, now and then one rides the rider's way and keeps them company.
 * They keep right, slow down behind cars and buses, and greet. No drawing here; see traffic.ts for how distances count.
 */
import { cueing } from './cue';
import { BLOW } from './nose';
import { owned, type Owned } from './owned';
import { FAR, Packs, type State } from './packs';
import type { Plan } from './plans';
import type { Passing } from './passing';
import { TEAMS, type Cyclist, type Vehicle } from './road-users';
import type { Route } from './route';

/** A bike as drivers see it. The rider and the ghost can't brake for anybody: they are `blind`. */
export interface Seen { id: number; dir: 1 | -1; s: number; v: number; x: number; blind: boolean }

export interface Other extends Cyclist, Owned {
  id: string;
  from: string | null;
  /** Speed it likes on the flat. */
  pace: number;
  /** Greets first when somebody comes the other way. */
  friendly: boolean;
  /** Seconds until its arm goes up, and then for how long it stays up. */
  delay: number;
  up: number;
  greeted: boolean;
  phase: number;
  /** Seconds until the nose wants clearing. */
  itch: number;
  /** Seconds since it came. */
  age: number;
  /** In a training with the rider: the watts of the plan as a share of the FTP. They hold them uphill and downhill. */
  holds?: number;
}

/** Everything new riders have in common. */
export function newcomer(slot: number, dir: 1 | -1, s: number, x: number, pace: number, random: () => number): Other {
  return {
    ...owned(), slot, dir, s, x, v: pace, drift: 0, look: random(), power: 150, cadence: 85, wave: 0, gaze: 0, pace, friendly: random() < 0.55, delay: 0, up: 0, greeted: false,
    phase: random() * 6, itch: 12 + random() * 200, team: null, solo: null, age: 0, rest: 0, way: 0, turn: 0, blow: 0, cue: 0, how: 'fingers',
  };
}

/** The FTP of everybody else, in watts. */
export const LEGS = 235;
/** Legs: how hard and how fast they turn for the speed `v` they want. */
export function effort(r: Other, grade: number, v: number, dt: number, shelter = 0) {
  const need = r.holds ? r.holds * LEGS : (r.solo === 'tri' ? 0.17 : 0.24) * (1 - shelter) * r.v ** 3 + (0.005 + grade) * 80 * 9.81 * r.v, coast = v < r.v - 0.3 || need < 25 || r.v < 0.5 || r.blow > 0;
  r.power += ((coast ? 0 : clamp(need, 60, 600)) - r.power) * (1 - Math.exp(-dt * 3));
  r.cadence = coast ? 0 : clamp(78 + 14 * Math.sin(r.phase) + (r.v - r.pace) * 2.5 + 16 * Math.max(0, (r.holds ?? 0) - 1), 62, 112);
}

/** Arm and head: waves back, looks at the rider, and now and then clears the nose, away from everybody. `off` is metres ahead of the rider. */
export function manners(r: Other, off: number, dt: number, random: () => number) {
  if (r.dir < 0 && !r.greeted && r.friendly && off < 34 && off > 12) { r.greeted = true; r.delay = 0; r.up = 1.8; }
  let want = 0;
  if (r.delay > 0) r.delay -= dt; else if (r.up > 0) { r.up -= dt; want = 1; }
  r.wave += clamp(want - r.wave, -dt / 0.55, dt / 0.45);
  r.age += dt;
  cueing(r, dt);
  // Looks at the rider while greeting, and glances over when they meet.
  const near = Math.abs(off) < (r.up > 0 || r.wave > 0.1 ? 60 : r.dir < 0 ? 22 : (r.age + r.phase * 3) % 13 < 2 ? 5 : 0), side = r.dir < 0 ? -1 : r.x > 1.2 ? -1 : 1;
  const turn = near ? side * clamp(r.dir < 0 ? 0.25 + 6 / Math.max(6, off) * 0.5 : 0.55, 0, 0.8) : 0;
  if (r.rest < 0.5) r.gaze += clamp((r.dir < 0 && off < 1 ? 0 : turn) - r.gaze, -2 * dt, 2 * dt);
  // Only while rolling steadily with both hands on the bars, and where the rider gets to see it.
  if (r.blow > 0) { r.blow += dt / BLOW; if (r.blow >= 1) { r.blow = 0; r.itch = 70 + random() * 160; } } else {
    r.itch -= dt;
    if (r.itch < 0) { if (r.v > 4 && r.wave === 0 && r.cue === 0 && r.up <= 0 && r.rest === 0 && r.solo !== 'tri' && off > 3.5 && off < 45) r.blow = 1e-6; else r.itch = 1.5; }
  }
}

/** Whoever stands at the stop looks down the road, at the others, and at whoever comes. `x` is where the rider is across the road, or null if nobody rides. */
export function glances(r: Other, off: number, x: number | null, dt: number) {
  const near = x !== null && off > -30 && off < 75, want = near ? clamp((Math.atan2(x - r.x, -off) - r.turn) / 0.9, -1, 1) : Math.sin(r.age * 0.37 + r.phase) * 0.55 * Math.sin(r.age * 0.11 + 2 * r.phase);
  r.gaze += clamp(want - r.gaze, -0.8 * dt, 0.8 * dt);
}

/** Most that are out at once: those who come the other way, and those who go the rider's way, at the stop included. */
export const LONERS = 3, ALONG = 6, CYCLISTS = LONERS + ALONG;
/** Guests have these places, so that nobody from here ever gets one of them. */
const GUESTS = [20, 80] as const;
/** Only those guests count for the number of people on the road who are within so many metres. */
export const AROUND = 1000;
const HALF = 0.9;
/** Metres right of the centre line, in their own direction. */
const LINE = 2.45;
/** On a road narrower than all of Valakampiai's, how far right of the centre line there still is asphalt under a wheel. */
export const within = (edge: number) => (edge < 2.85 ? edge - 0.38 : Infinity);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export class Bunch {
  readonly loners: Other[] = [];
  readonly packs: Packs;
  /** Metres of approach until the next one comes the other way. */
  private nextTowards = 0;

  constructor(private route: Route, private random: () => number, private unseen: (s: number) => boolean) { this.packs = new Packs(route, random, unseen, () => this.riders.map((r) => r.slot)); }

  get riders(): Other[] { return [...this.loners, ...this.packs.riders]; }

  clear() {
    this.loners.length = 0;
    this.across = [];
    this.packs.clear();
    this.nextTowards = 150 + this.random() * 500;
  }

  /** Everybody from the other way round, each turned by `flip`: those who came towards the rider now ride ahead of them or behind, and the others come towards them. */
  adopt(o: Bunch, me: number, flip: <T extends Other>(r: T) => T, viewers: readonly number[] = [me]) {
    // Teams that wait at a stop stay there, on the other side of the road from now on, unless nobody sees them any more.
    // The guests only turn with the road. What they are doing there is told again right after, see Guests.again.
    const guests = o.riders.filter((r) => r.from), loners = o.loners.filter((r) => !r.from), waiting = o.packs.waiting.filter((p) => !p.mates[0]!.from), mates = o.packs.riders.filter((r) => !r.from && !waiting.some((p) => p.mates.includes(r)));
    this.across = waiting.filter((p) => p.mates.some((r) => viewers.some((at) => Math.abs(r.s - at) < FAR) && !o.unseen(r.s)));
    this.loners.push(...guests.map(flip), ...mates.map((r) => Object.assign(flip(r), { party: r.id })), ...this.across.flatMap((p) => p.mates.map(flip)));
    for (const p of o.across) if (p.mates.every((r) => loners.includes(r))) { p.mates.forEach(flip); this.packs.packs.push(p); }
    for (const r of loners) if (Math.abs(r.x) < 4.2) this.packs.alone(flip(r));
    this.packs.settle();
  }
  /** Everybody who rides near the rider, for another map to go on with, by their distance from them. Teams that wait at a stop stay behind. */
  handed(me: number, near: (off: number) => boolean): Other[] {
    const stay = new Set<Other>([...this.packs.waiting, ...this.across].flatMap((p) => p.mates));
    return this.riders.filter((r) => !r.from && !stay.has(r) && Math.abs(r.x) < 4.2 && near(r.s - me)).map((r) => ({ ...r, s: r.s - me, party: r.id }));
  }
  /** Goes on with them: those who ride the rider's way each for themselves from now on. */
  receive(riders: readonly Other[], me: number) {
    for (const q of riders) { const r = { ...q, s: q.s + me }; if (r.dir > 0) this.packs.alone(r); else this.loners.push(r); }
    this.packs.settle();
  }
  /** Those who can't come along to another map as they are: a group, whoever trains with the rider, and the teams at a stop. */
  get bound(): Other[] { return [...this.packs.packs.filter((p) => p.mates.length > 1 || p.mode === 'wait' || p.mode === 'with').flatMap((p) => p.mates), ...this.across.flatMap((p) => p.mates)]; }

  /** The teams at the stop across the road, whose people are among the `loners` meanwhile. */
  private across: Packs['waiting'] = [];

  // ---- guests, and what the other computers hear about everybody else
  /** Those who belong together, everybody here and every guest. */
  parties(): Map<string, Other[]> { const out = new Map<string, Other[]>(); for (const r of this.riders) { const p = out.get(r.party); if (p) p.push(r); else out.set(r.party, [r]); } return out; }
  /** What a party is doing, and what for if that is a training. */
  doing(party: string): { state: State; plan: Plan } {
    const p = this.across.find((q) => q.mates[0]!.party === party);
    return p ? { state: 'wait', plan: p.plan } : this.packs.doing(party);
  }
  /** They are not on this road any more. */
  drop(party: string) {
    for (let i = this.loners.length; i--;) if (this.loners[i]!.party === party) this.loners.splice(i, 1);
    this.across = this.across.filter((p) => p.mates[0]!.party !== party);
    this.packs.drop(party);
  }
  /** A place for one more guest among those who are drawn. */
  freeSlot(others: readonly Other[] = []) { const taken = [...this.riders, ...others].map((r) => r.slot); for (let i: number = GUESTS[0]; i < GUESTS[1]; i++) if (!taken.includes(i)) return i; return -1; }
  /** A party of guests, all of whom go the same way: does what its own computer says. */
  guest(party: string, riders: Other[], state: State, plan: Plan) {
    const mine = (r: Other) => !riders.includes(r) && r.party !== party;
    this.across = this.across.filter((p) => p.mates[0]!.party !== party);
    if (riders[0]!.dir > 0) {
      const others = this.loners.filter(mine);
      if (others.length < this.loners.length) this.loners.splice(0, Infinity, ...others);
      this.packs.guest(party, riders, state, plan);
      return;
    }
    this.packs.drop(party);
    const others = this.loners.filter(mine);
    this.loners.splice(0, Infinity, ...others, ...riders);
  }
  /** Somebody has just come the other way who belongs to a friend: enough for a while. */
  welcome(r: Other, me: number) { if (r.dir < 0 && Math.abs(r.x) < 4.2 && r.s > me && r.s < me + AROUND) this.nextTowards = Math.max(this.nextTowards, 1200 + this.random() * 1700); }
  /** This computer looks after them from now on. */
  inherit(party: string) {
    for (const r of this.riders) if (r.party === party) Object.assign(r, { from: null, hand: r.hand + 1, lost: 0, itch: 12 + this.random() * 200 });
    this.packs.inherit(party);
  }

  /** Those on the road; whoever waits beside it is nobody's business. */
  seen(): Seen[] { return this.riders.filter((r) => Math.abs(r.x) < 4.2).map((r) => ({ id: 10 + r.slot, dir: r.dir, s: r.s, v: r.v, x: r.x, blind: false })); }

  /** The rider raises a palm, to everybody near or to one of them. Returns who saw it. */
  greet(me: number, slot: number | null = null): Other[] {
    const saw: Other[] = [];
    for (const r of this.riders) {
      const off = r.s - me;
      if (slot === null ? off < -4 || off > 70 : r.slot !== slot) continue;
      if (Math.abs(off) < 90) saw.push(r);
      this.packs.greeted(r);
      r.greeted = true;
      if (r.up <= 0) { r.delay = 0.35 + this.random() * 0.45; r.up = 1.7 + this.random() * 0.6; }
    }
    return saw;
  }

  move(dt: number, me: number, rider: Seen | null, vehicles: readonly Vehicle[], sizes: (v: Vehicle) => { len: number; wide: number }, rush: ReadonlyMap<number, number>, passing: Passing, friends: readonly { s: number; x: number; v: number }[] = []) {
    this.packs.move(dt, me, rider, vehicles, sizes, rush, passing, friends);
    for (const r of this.loners) {
      if (r.from) continue;
      const d = r.dir, off = r.s - me;
      // Those who still wait at the stop stay there.
      if (Math.abs(r.x) > 4.2) { r.v = 0; manners(r, off, dt, this.random); continue; }
      r.rest = Math.max(0, r.rest - dt / 0.9); r.turn *= 1 - Math.min(1, dt);
      let v = r.pace * clamp(1 - this.route.grade(r.s) * d * 7, 0.55, 1.35);
      const follow = (gap: number, other: number, keep: number) => { v = Math.min(v, gap > keep ? Math.sqrt(other * other + 3 * (gap - keep)) : other * clamp(gap / keep, 0, 1)); };
      // Whoever rides in front in the same line, the rider too if they have turned round.
      for (const o of [...this.riders, ...(rider && d > 0 ? [rider] : [])]) if (o !== r && o.dir === d && Math.abs(o.x - r.x) < 0.8) { const gap = (o.s - r.s) * d - 2 * HALF; if (gap > -HALF && gap < 30) follow(gap, o.v, 0.7); }
      // Cars and buses in front.
      for (const c of vehicles) if (c.dir === d) { const z = sizes(c), gap = (c.s - r.s) * d - z.len / 2 - HALF; if (gap > -z.len / 2 && gap < 60 && Math.abs(c.x - r.x) < z.wide / 2 + 0.45) follow(gap, c.v, 1.5 + r.v * 0.5); }
      // Somebody overtakes on this side of the road: slow down and let them finish.
      for (const c of vehicles) if (c.dir !== d) { const z = sizes(c), gap = (c.s - r.s) * d - z.len / 2; if (gap > 0 && gap < 90 && c.dir * c.x - z.wide / 2 < -0.7) v = Math.min(v, Math.max(0, (gap - 14) * 0.16)); }
      const hurry = rush.get(10 + r.slot) ?? 0;
      if (hurry > v) v = hurry;
      r.v = Math.max(0, r.v + clamp(v - r.v, -3.2 * dt, (hurry ? 2.6 : 0.9) * dt));
      r.s += d * r.v * dt;
      const slide = clamp((this.line(r.s, r.v, d) * d - r.x) * 1.1, -0.95, 0.95) * clamp(r.v / 4, 0, 1);
      r.drift = slide;
      r.x += slide * dt;
      effort(r, this.route.grade(r.s) * d, v, dt);
      manners(r, off, dt, this.random);
    }
  }

  /** Lets others join and leave out of sight. `bikes` and `vehicles` are everybody already there, `viewers` where everybody is who looks. `quiet`: nobody comes. */
  come(dt: number, me: number, speed: number, vehicles: readonly Vehicle[], bikes: readonly Seen[], viewers: readonly number[] = [me], quiet = false) {
    this.packs.come(dt, me, speed, vehicles, viewers, quiet);
    for (let i = this.loners.length; i--;) {
      const r = this.loners[i]!;
      if (!r.from && !this.route.has(r.s)) this.loners.splice(i, 1);
      else if (!r.from && viewers.every((at) => { const off = r.s - at; return Math.abs(off) > 1500 || ((off * r.dir > 0 || r.dir > 0) && Math.abs(off) > 100); }) && (viewers.every((at) => Math.abs(r.s - at) > 1500) || this.unseen(r.s))) this.loners.splice(i, 1);
    }
    this.nextTowards -= (Math.max(speed, 3) + 8) * dt;
    if (this.nextTowards > 0 || quiet) return;
    const there = this.loners.filter((r) => !r.from || Math.abs(r.s - me) < AROUND).length, pair = this.random() < 0.3 && there + 2 <= LONERS;
    this.nextTowards = there < LONERS && this.join(me, 6.6 + this.random() * 3, vehicles, bikes, pair) ? 1200 + this.random() * 1700 : 50;
  }

  /** Where a single rider keeps, metres to their right of the centre line: at the edge, and in good time nearer to the middle where the road becomes narrow. */
  /** How far from the middle an island keeps them. */
  least: (s: number, dir: number) => number = () => -Infinity;
  private line(s: number, v: number, dir: number) { return Math.max(this.least(s, dir), Math.min(LINE, ...[0, 1, 2, 3, 4].map((t) => this.packs.keep(s + dir * v * t, dir)))); }

  private join(me: number, pace: number, vehicles: readonly Vehicle[], bikes: readonly Seen[], pair: boolean): boolean {
    const taken = this.riders.map((r) => r.slot), free = Array.from({ length: CYCLISTS }, (_, i) => i).filter((i) => !taken.includes(i));
    if (free.length < (pair ? 2 : 1)) return false;
    for (let k = 0; k < 8; k++) {
      const s = me + 90 + this.random() * 700;
      if (!this.route.has(s) || !this.unseen(s) || vehicles.some((c) => Math.abs(c.s - s) < 60) || bikes.some((b) => Math.abs(b.s - s) < 45) || this.loners.some((r) => Math.abs(r.s - s) < 30)) continue;
      // Now and then a triathlete on a time trial bike, or two from one of the teams.
      const luck = this.random(), solo = !pair && luck < 0.16 ? 'tri' : null, team = luck > 0.62 ? TEAMS[Math.floor(this.random() * TEAMS.length)]! : null, friendly = this.random() < (solo ? 0.3 : 0.55);
      for (let i = 0; i < (pair ? 2 : 1); i++) this.loners.push(Object.assign(newcomer(free[i]!, -1, s + (i ? 2.7 : 0), -this.line(s, pace, -1), solo ? Math.max(pace, 9.8) : pace, this.random), { friendly, solo, team }));
      return true;
    }
    return false;
  }
}
