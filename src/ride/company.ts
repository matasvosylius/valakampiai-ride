/**
 * Friends who ride along from their own computers (src/friends). Where they are and how fast they go is decided there. Here they become part of this
 * road: they go round the buses and the cyclists, and drivers mind them as they mind the rider. No drawing here; see traffic.ts for how distances
 * count.
 */
import type { Seen } from './bunch';
import { Nose } from './nose';
import { Passing, type Mate, type Slow } from './passing';
import type { Cyclist, Team, Who } from './road-users';

/** A friend, as the rider here sees the road. */
export interface Companion {
  /** What every computer in the ride knows them as. */
  id?: string;
  /** 0 to 7, the same for as long as they stay. */
  slot: number;
  dir: 1 | -1;
  s: number;
  x: number;
  /** Less than 0 only for a moment while they turn round. */
  v: number;
  /** How far round they are while they turn, radians to the left. */
  turn: number;
  power: number;
  cadence: number;
  /** A foot on the ground, an arm up, clearing the nose. */
  rests: boolean;
  waves: boolean;
  blows: boolean;
  team: Team | null;
  /** Which of the friends they ride as, or null: somebody else by their `look`. */
  who: Who | null;
  look: number;
}

/** Friends take the places after everybody else's: 100 and up. */
export const FRIEND = 100;
/** Eight can be in one ride (MOST in server/friends.mjs), the rider here counted in. */
export const MOST_FRIENDS = 7;
export const isFriend = (slot: number) => slot >= FRIEND;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

interface Along { c: Cyclist; given: Companion; pass: Passing; nose: Nose; blew: boolean; /** Where they are at the time of the picture. */ from: number }

export class Company {
  private readonly along = new Map<number, Along>();

  clear() { this.along.clear(); }
  get riders(): Cyclist[] { return [...this.along.values()].map((a) => a.c); }
  /** For the drivers. Nobody can brake for a driver on somebody else's computer, so the friends are as `blind` as the rider. */
  seen(): Seen[] { return [...this.along.values()].map(({ c }) => ({ id: c.slot, dir: c.dir, s: c.s, v: c.v, x: c.x, blind: c.dir > 0 })); }
  /** How this one gets past whoever is slower. */
  passing(id: number) { return this.along.get(id)?.pass; }
  /** Those who go the rider's way, and how they get past. */
  get passes(): { pass: Passing; c: Cyclist }[] { return [...this.along.values()].filter((a) => a.c.dir > 0); }
  /** Where the friend is whom the others know by this name, or null if they are not on the road. */
  where(id: string): number | null { for (const a of this.along.values()) if (a.given.id === id) return a.c.s; return null; }

  /** Everybody who is on the road just now. `near` counts a place like the other distances here. */
  set(friends: readonly Companion[], near: (s: number) => number) {
    for (const slot of [...this.along.keys()]) if (!friends.some((f) => f.slot + FRIEND === slot)) this.along.delete(slot);
    for (const f of friends) {
      const slot = f.slot + FRIEND, s = near(f.s);
      let a = this.along.get(slot);
      // Somebody else, or the same one the other way round.
      if (!a || a.c.look !== f.look || a.c.dir !== f.dir) {
        a = { given: f, pass: new Passing(), nose: new Nose(), blew: f.blows, from: s, c: { slot, dir: f.dir, s, x: f.x, v: Math.max(0, f.v), drift: 0, look: f.look, power: f.power, cadence: f.cadence, wave: 0, gaze: 0, team: f.team, who: f.who, solo: null, rest: f.rests ? 1 : 0, way: 2, turn: 0, blow: 0, cue: 0, how: 'fingers' } };
        a.pass.x = f.x;
        this.along.set(slot, a);
      }
      a.given = f; a.from = s;
      Object.assign(a.c, { v: Math.max(0, f.v), power: f.power, cadence: f.cadence, team: f.team, who: f.who, turn: -f.turn });
    }
  }

  /** The rules run a little behind the picture: `left` seconds of it. */
  at(left: number) { for (const a of this.along.values()) a.c.s = a.from - a.c.dir * a.c.v * left; }

  /** Across the road, and arms and head. `slow` finds what stands in somebody's way, `mates` are the other cyclists who go the rider's way. */
  move(dt: number, me: number | null, slow: (who: Passing, at: { s: number; v: number }) => Slow[], mates: readonly Mate[]) {
    for (const { c, given, pass, nose, ...a } of this.along.values()) {
      const was = c.x, turns = Math.abs(given.turn) > 0.02;
      if (c.dir > 0 && !turns && c.v > 0.5) {
        pass.fixed = null; pass.seat = given.x;
        pass.step(dt, c.s, c.v, slow(pass, c), mates, () => true);
        c.x = pass.x;
      } else {
        // While they turn, stand, or come towards the rider, simply where they say.
        c.x += turns ? given.x - c.x : clamp((given.x - c.x) * 2.5 * dt, -1.2 * dt, 1.2 * dt);
        pass.x = c.x;
      }
      c.drift = turns ? 0 : (c.x - was) / dt;
      const off = me === null ? Infinity : c.s - me, near = Math.abs(off) < (c.wave > 0.1 ? 40 : 4);
      c.wave = clamp(c.wave + (given.waves ? dt / 0.45 : -dt / 0.55), 0, 1);
      c.rest = clamp(c.rest + (given.rests ? dt / 0.7 : -dt / 0.45), 0, 1);
      // They look at the rider while they wave, and now and then when they ride side by side.
      c.gaze += clamp((near ? (c.dir < 0 ? -1 : Math.sign(LOOKS - c.x)) * 0.5 : 0) - c.gaze, -2 * dt, 2 * dt);
      const entry = this.along.get(c.slot)!;
      if (given.blows && !a.blew) nose.blow();
      entry.blew = given.blows;
      nose.step(dt);
      c.blow = nose.at;
    }
  }
}
/** The rider's usual place across the road. */
const LOOKS = 1.25;
