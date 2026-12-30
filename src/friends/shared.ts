/**
 * One road for everybody in a ride. Every car and every cyclist belongs to one of the computers, see ride/owned.ts. Here this one writes down
 * a few times a second what belongs to it, and puts what the others say onto its own road. If somebody leaves, pauses or can't be heard any more,
 * whoever is first by name among those near it looks after what was theirs, so that nothing vanishes before anybody's eyes.
 *
 * Places on the way are given as the map counts them, whichever way anybody rides, as in wire.ts.
 */
import type { MapId } from '../maps';
import { glances, manners, newcomer, type Other } from '../ride/bunch';
import { give, type Cue } from '../ride/cue';
import type { Guests, Owned } from '../ride/owned';
import type { State } from '../ride/packs';
import { PLANS, type Plan } from '../ride/plans';
import type { Cyclist, Team, Vehicle } from '../ride/road-users';
import { sizeOf, type Driven, type Traffic } from '../ride/traffic';

/** What both kinds have in common. `s`, `x`, `v`, `dir` as in wire.ts, `drift` metres a second to the right. */
interface Moves { id: string; s: number; x: number; v: number; dir: 1 | -1; drift: number; look: number }
export interface CarNews extends Moves {
  hand: number;
  kind: Vehicle['kind'];
  mood: number;
  braking: boolean; passing: boolean; waits: boolean; diesel: boolean;
  signal: -1 | 0 | 1;
  horns: number;
  /** Buses: which line, when it began, its next stop, seconds left there, and how far the doors are open. */
  bus: { line: number; start: number; stop: number; halt: number; doors: number } | null;
}
export interface RiderNews extends Moves {
  pace: number; power: number; cadence: number; turn: number;
  team: Team | null; solo: Cyclist['solo']; way: 0 | 1 | 2;
  rests: boolean; friendly: boolean; waves: boolean; blows: boolean;
  cue: Cue | null;
  /** Who of the people in world/cyclists.ts plays them, or -1. */
  as: number;
}
export type PlanName = keyof typeof PLANS;
export interface PartyNews { id: string; hand: number; state: State; plan: PlanName; riders: RiderNews[] }
export interface RoadNews {
  map: MapId;
  /** One more each time: older news may take a longer way. */
  n: number;
  /** False while the ride there is paused or out of sight: nobody drives what is not in here any more, and the others may have it. */
  live: boolean;
  cars: CarNews[];
  parties: PartyNews[];
}

/** Both ways round the loop, see ride/turning.ts. */
interface Road { readonly traffic: Traffic; readonly roads: readonly Traffic[]; readonly back: boolean }
interface Teller { news: RoadNews; /** When that was so, in seconds of this computer's clock. */ at: number; /** Seconds from one of these to the next. */ every: number }

/** Metres from the rider up to which guests are on the road here, and up to which somebody looks after what a friend has left. */
const REACH = 1600;
/** Seconds without a picture after which this computer counts as asleep. */
const ASLEEP = 0.7;
/** How fast small differences go away, a second. Farther off than so many metres, they are simply put where they belong. */
const PULL = 4, JUMP = 30;
/** Seconds that something rolls on without anybody driving it. */
const ORPHAN = 3;
const NAMES = Object.keys(PLANS) as PlanName[];
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export class Shared implements Guests {
  /** What the others know this browser as. */
  me = '';
  /** Who plays the cyclist with this place here, for `RiderNews.as`. */
  plays: (slot: number) => number = () => -1;
  /** Whether the rider here is on the road, and doesn't just look around. */
  rides: () => boolean = () => true;
  /** Something has just changed hands: the others should hear it at once. */
  urgent = false;
  private readonly tellers = new Map<string, Teller>();
  private n = 0;
  private rolled = -Infinity;
  private look = 0;

  /** `now` in seconds. */
  constructor(private readonly on: Road, private readonly map: MapId, private readonly now: () => number, private readonly random: () => number = Math.random) { for (const t of on.roads) t.guests = this; }

  private get traffic() { return this.on.traffic; }
  private get length() { return this.traffic.length; }
  /** Of two who both think that something is theirs: is the one with this news right? */
  private later(hand: number, by: string, has: Owned) { return hand > has.hand || (hand === has.hand && by < (has.from ?? this.me)); }

  // ---- what the others hear
  /** Everything that belongs to this computer. `paused`: the rider has stopped the ride for a moment, and their group waits for them. */
  tell(paused: boolean): RoadNews {
    const { traffic: t, length: L } = this, { back } = this.on, live = this.now() - this.rolled < ASLEEP, left = live ? t.ahead : 0;
    const moves = (o: Driven | Other): Moves => {
      const s = o.s + o.dir * o.v * left;
      return { id: o.id, s: (((back ? L - s : s) % L) + L) % L, x: back ? -o.x : o.x, v: o.v, dir: (back ? -o.dir : o.dir) as 1 | -1, drift: back ? -o.drift : o.drift, look: o.look };
    };
    const cars = live ? t.cars.filter((c) => !c.from).map((c): CarNews => ({
      ...moves(c), hand: c.hand, kind: c.kind, mood: c.mood, braking: c.braking, passing: c.passing, waits: c.waits, diesel: !!c.diesel, signal: c.signal, horns: c.horns,
      bus: c.kind === 'bus' ? { line: t.lineOf(c), start: c.start, stop: c.stop, halt: Math.max(0, c.halt), doors: c.doors } : null,
    })) : [];
    const parties: PartyNews[] = [];
    for (const [id, riders] of t.riders.parties()) {
      if (riders[0]!.from || (!live && !(paused && t.riders.packs.tied(id)))) continue;
      const { state, plan } = t.riders.doing(id);
      parties.push({ id, hand: riders[0]!.hand, state, plan: NAMES.find((k) => (PLANS[k] as Plan) === plan) ?? 'zone2', riders: riders.map((r) => ({
        ...moves(r), ...(!live && { v: 0, drift: 0 }), pace: r.pace, power: live ? r.power : 0, cadence: live ? r.cadence : 0, turn: r.turn, team: r.team, solo: r.solo, way: r.way,
        rests: !live || (r.v < 0.25 && r.rest > 0.05), friendly: r.friendly, waves: r.up > 0 && r.delay <= 0, blows: r.blow > 0, cue: r.cue > 0 ? r.how : null, as: this.plays(r.slot),
      })) });
    }
    this.urgent = false;
    return { map: this.map, n: ++this.n, live, cars, parties };
  }

  // ---- what they say
  /** News from a friend, `age` seconds old, and the next is to be expected in `every` seconds. */
  hear(from: string, news: RoadNews, age: number, every: number) {
    if (news.map !== this.map || news.n <= (this.tellers.get(from)?.news.n ?? 0)) return;
    const teller = { news, at: this.now() - Math.max(0, age), every };
    this.tellers.set(from, teller);
    this.put(from, teller);
  }
  /** Somebody has left. */
  gone(from: string) { this.tellers.delete(from); }
  /** The rider here leaves, and keeps everybody they see. */
  close() {
    for (const t of this.on.roads) {
      for (const c of t.cars) if (c.from) t.inherit(c);
      for (const [party, [r]] of t.riders.parties()) if (r!.from) t.riders.inherit(party);
      t.guests = null;
    }
    this.tellers.clear();
  }
  again() { for (const [from, t] of this.tellers) if (this.now() - t.at < this.trust(t)) this.put(from, t); }
  /** Seconds for which somebody is believed without another word. */
  private trust(t: Teller) { return Math.max(2, t.every * 3.5); }

  /** Where something is by now, as this road counts it. */
  private here(k: Moves, age: number) {
    const { back } = this.on, L = this.length, dir = (back ? -k.dir : k.dir) as 1 | -1, drift = back ? -k.drift : k.drift;
    return { dir, goal: this.traffic.placed(back ? L - k.s : k.s) + dir * k.v * age, across: (back ? -k.x : k.x) + drift * Math.min(age, 0.3), slide: drift };
  }
  private near(s: number) { return Math.abs(s - this.traffic.at) < REACH; }
  /** Moves somebody to where they belong, gently unless they are new or far off. */
  private move(o: Driven | Other, to: ReturnType<Shared['here']>, fresh: boolean) {
    const jumps = fresh || o.dir !== to.dir || Math.abs(o.s - to.goal) > JUMP;
    Object.assign(o, to, { lost: 0 }, jumps && { s: to.goal, x: to.across, drift: 0 });
  }

  private put(from: string, { news, at }: Teller) {
    const age = clamp(this.now() - at, 0, 5);
    this.putCars(from, news, age);
    this.putParties(from, news, age);
  }

  private putCars(from: string, news: RoadNews, age: number) {
    const { traffic: t } = this, told = new Set(news.cars.map((k) => k.id)), out = new Set<Driven>();
    for (const c of t.cars) if (c.from === from && !told.has(c.id)) { if (news.live) out.add(c); else c.lost ||= 1e-6; }
    for (const k of news.cars) {
      const to = this.here(k, age), had = t.cars.find((c) => c.id === k.id);
      if (had && had.from !== from && !this.later(k.hand, from, had)) continue;
      if (!this.near(to.goal)) { if (had) out.add(had); continue; }
      const slot = had?.slot ?? t.slotFor(k.kind), c = had ?? (slot === undefined ? undefined : t.guest(k.kind, slot, k.bus?.line ?? -1));
      // There is no such bus here, or no room for one more.
      if (!c) continue;
      if (!had) {
        // Two have been sent to the same place at the same moment. The one from the first of the computers by name stays.
        const there = t.cars.filter((o) => !o.from && !out.has(o) && o.dir === to.dir && Math.abs(o.s - to.goal) < (sizeOf(o).len + sizeOf(c).len) / 2 + 2);
        if (there.length && this.me < from) continue;
        for (const o of there) out.add(o);
      }
      this.move(c, to, !had);
      Object.assign(c, { id: k.id, party: k.id, from, hand: k.hand, look: k.look, v: k.v, mood: k.mood, braking: k.braking, passing: k.passing, waits: k.waits, signal: k.signal, horns: k.horns, ...(k.diesel && { diesel: true }) });
      if (k.bus) Object.assign(c, { start: k.bus.start, stop: k.bus.stop, halt: k.bus.halt, doors: k.bus.doors });
      if (!had) { t.cars.push(c); t.welcome(c); }
    }
    for (let i = t.cars.length; i--;) if (out.has(t.cars[i]!)) t.cars.splice(i, 1);
  }

  private putParties(from: string, news: RoadNews, age: number) {
    const { traffic: t } = this, { riders: bunch } = t, told = new Set(news.parties.map((p) => p.id)), known = new Map(bunch.riders.map((r) => [r.id, r]));
    for (const [party, riders] of bunch.parties()) if (riders[0]!.from === from && !told.has(party)) { if (news.live) bunch.drop(party); else for (const r of riders) r.lost ||= 1e-6; }
    for (const party of news.parties) {
      const first = [...known.values()].find((r) => r.party === party.id), mine = !!first && !first.from && bunch.packs.tied(party.id);
      if (first && first.from !== from) {
        // The rider's own group stays with them, whoever looked after it meanwhile.
        if (mine && party.state !== 'busy') { for (const r of known.values()) if (r.party === party.id) r.hand = Math.max(r.hand, party.hand + 1); this.urgent = true; continue; }
        if (!this.later(party.hand, from, first)) continue;
        if (mine) bunch.packs.lose(party.id);
      }
      const places = party.riders.map((k) => this.here(k, age));
      if (!places.some((p) => this.near(p.goal))) { bunch.drop(party.id); continue; }
      if (!this.settle(from, party, places)) continue;
      const riders: Other[] = [];
      for (const [i, k] of party.riders.entries()) riders.push(this.rider(from, party, k, places[i]!, known.get(k.id), riders));
      bunch.guest(party.id, riders, party.state, PLANS[party.plan]);
    }
  }
  /** Two computers have each sent teams to the same stop. Those of the first by name stay, unless a rider has picked one of the others. False if these ones go. */
  private settle(from: string, party: PartyNews, places: { goal: number; across: number }[]): boolean {
    if (party.riders.some((r) => r.v > 0.3)) return true;
    const { packs } = this.traffic.riders, there = packs.sameSpot(places.map((p) => ({ s: p.goal, x: p.across })));
    const stays = there.some((p) => (p.asked ? party.state !== 'busy' || this.me < from : party.state !== 'busy' && this.me < from));
    if (!stays) for (const p of there) { if (p.asked) packs.lose(p.party); packs.drop(p.party); }
    return !stays;
  }
  private rider(from: string, party: PartyNews, k: RiderNews, to: ReturnType<Shared['here']>, had: Other | undefined, others: readonly Other[]): Other {
    const { riders: bunch, at } = this.traffic, r = had ?? newcomer(bunch.freeSlot(others), to.dir, to.goal, to.across, k.pace, this.random);
    this.move(r, to, !had);
    // Whatever they do by themselves is decided where they belong; here they only greet and look around.
    Object.assign(r, { id: k.id, party: party.id, from, hand: party.hand, look: k.look, v: k.v, pace: k.pace, power: k.power, cadence: k.cadence, team: k.team, solo: k.solo, way: k.way, friendly: k.friendly, as: k.as, itch: 1e9, bears: k.turn, rests: k.rests });
    if (!had) { Object.assign(r, { rest: k.rests ? 1 : 0, turn: k.turn }); bunch.welcome(r, at); }
    if (k.waves) r.up = Math.max(r.up, 0.4);
    if (k.blows && !r.blow) r.blow = 1e-6;
    if (k.cue && !r.cue) give(r, k.cue);
    return r;
  }

  // ---- in between
  roll(dt: number) {
    this.rolled = this.now();
    const { traffic: t } = this, me = t.at, x = this.rides() ? t.rider.x : null, ease = 1 - Math.exp(-dt * PULL);
    for (const o of [...t.cars, ...t.riders.riders]) {
      if (!o.from) continue;
      if (o.lost) o.lost += dt;
      o.goal += o.dir * o.v * dt; o.across += o.slide * dt; o.slide *= Math.exp(-dt * 3);
      // Nobody ever rolls backwards.
      const on = o.v * dt, more = clamp((o.goal - o.s) * o.dir * ease, -0.9 * on, on + 6 * dt);
      o.s += o.dir * (on + more);
      o.drift = clamp((o.across - o.x) * 6, -1.7, 1.7); o.x += o.drift * dt;
    }
    for (const r of t.riders.riders) {
      if (!r.from) continue;
      const { rests, bears } = r as Other & { rests: boolean; bears: number }, off = r.s - me;
      r.rest += clamp((rests ? 1 : 0) - r.rest, -dt / 0.9, dt / 0.8);
      r.turn += clamp(bears - r.turn, -0.5 * dt, 0.5 * dt);
      if (r.rest > 0.5 && r.dir > 0 && !r.greeted && off < 58 && off > 10) { r.greeted = true; r.delay = 0; r.up = 1.9; }
      manners(r, off, dt, this.random);
      if (r.rest > 0.5) glances(r, off, x, dt);
    }
    if ((this.look -= dt) < 0) { this.look = 0.25; this.care(); }
  }

  /** Looks after what a friend has left. */
  private care() {
    const { traffic: t } = this, now = this.now(), there = new Map<string, number>();
    // Who still drives, and where they are.
    for (const [id, teller] of this.tellers) { const s = t.company.where(id); if (s !== null && now - teller.at < this.trust(teller)) there.set(id, s); }
    const heirs = [...there].filter(([id]) => this.tellers.get(id)!.news.live);
    const fate = (o: Owned & { s: number }): 'stays' | 'mine' | 'goes' => {
      if (there.has(o.from!) && !o.lost) return 'stays';
      o.lost ||= 1e-6;
      const first = heirs.filter(([id, s]) => id !== o.from && Math.abs(s - o.s) < REACH).map(([id]) => id).sort()[0];
      return this.rides() && (!first || this.me < first) ? 'mine' : o.lost > ORPHAN ? 'goes' : 'stays';
    };
    for (let i = t.cars.length; i--;) { const c = t.cars[i]!; if (!c.from) continue; const f = fate(c); if (f === 'mine') { t.inherit(c); this.urgent = true; } else if (f === 'goes') t.cars.splice(i, 1); }
    for (const [party, [r]] of t.riders.parties()) {
      if (!r!.from) continue;
      const f = fate(r!);
      for (const o of t.riders.riders) if (o.party === party) o.lost = r!.lost;
      if (f === 'mine') { t.riders.inherit(party); this.urgent = true; } else if (f === 'goes') t.riders.drop(party);
    }
  }
}
