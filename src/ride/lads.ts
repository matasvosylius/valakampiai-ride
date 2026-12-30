/**
 * Two lads who live in the flats in Kazlų Rūda, both made up. Whoever rides past never sees them. But whoever stops there has them coming out of one of the front doors, with the speaker that one of them
 * carries, and beside the bike in no time, wanting to know what this is about, dancing, boxing the air and showing off, until they ride on. Then the two are after them: a few steps if it is too fast for them,
 * down the road if it is slow. In the end they walk back and are gone behind their door.
 *
 * Distances are metres along the map's own route, `x` is metres right of the centre line, both whichever way round the rider goes. They change nothing about the ride.
 */
import type { Runner } from './dog';
import { LINES } from './lines';
import { MAP, MAPS } from '../maps';

export type Word = keyof typeof LINES;
/** How fast each of them is played: the one with the speaker a little slower, which makes his voice the deeper one. */
export const VOICE = [0.94, 1] as const;
/** How long it takes him to say it, seconds. */
export const lasts = (word: Word, who: 0 | 1) => LINES[word].at[who][1] / VOICE[who];
/** `in`: behind their door. `out`: on the way from there to the road. */
export type Mood = 'in' | 'out' | 'run' | 'face' | 'watch' | 'back';
/** What they do at the bike of whoever stops: `ask` means that they just stand and want to know. */
export type Act = 'ask' | 'dance' | 'flex' | 'box' | 'push';
/** One after the other from the moment both are there, and how many seconds of it. Only one of them is ever on the ground: there is no room for two. */
export const AT_BIKE: readonly (readonly [Act, Act, number])[] = [['ask', 'ask', 2.6], ['box', 'box', 6.5], ['dance', 'dance', 7], ['flex', 'flex', 6.5], ['flex', 'push', 11.5], ['ask', 'ask', 3], ['box', 'flex', 6], ['dance', 'dance', 7], ['push', 'box', 11.5], ['ask', 'box', 4]];
/** Where they do it, metres ahead of the middle of the bike and beside it, on the side of the kerb: in front of the bars and at the shoulder, and where each of them lies down. All of it is in the rider's view, on a phone held upright too. */
const STAND = [[1.5, 0.66], [0.35, 1.2]] as const, FLOOR = [[2.6, 0.95], [3.4, 1.25]] as const;
/** Seconds to get down on the hands, to get up again, and for one push-up. */
export const DOWN = 1.15, UP = 0.75, PUSH = 1.15;

/** Somebody who stops between these two places, for this many seconds, stands by the flats. */
const HERE = MAP.party ?? MAPS.ruda.party!;
export const AREA = { from: HERE, to: HERE + 140 } as const, WAITS = 1.2;
const at = ({ side, way }: { side: 1 | -1; way: readonly (readonly [number, number])[] }) => { const [inside, door, ...on] = way.map(([s, x]) => [HERE + s, x] as const); return { side, way: [inside!, door!, ...on] as const }; };
/**
 * The front doors that face the road, one on each side of it, and the way from there to the kerb as [s, x], s from where the flats begin, past trees and parked cars: it begins inside, the second point is the door itself, and between it
 * and the third there are the steps. `side`: 1 right of the road, -1 left of it.
 */
const FROM_HERE = [
  { side: 1, way: [[103.32, 34.6], [104.25, 32.58], [106.05, 28.7], [108.4, 22], [108.5, 16.6], [105.6, 10.6], [104.9, 4.6]] },
  { side: -1, way: [[69.5, -17.15], [69.5, -14.95], [69.1, -11.8], [68.3, -9.5], [68, -4.6]] },
] as const;
export const FLATS = [at(FROM_HERE[0]), at(FROM_HERE[1])] as const;
/** The same in metres from its beginning: where each point is, and what is `d` metres along it. */
const MARKS = FLATS.map(({ way }) => way.reduce<number[]>((at, [s, x], i) => (i ? [...at, at[i - 1]! + Math.hypot(s - way[i - 1]![0], x - way[i - 1]![1])] : [0]), []));
export const DOOR = MARKS.map((m) => m[1]!), STEPS = MARKS.map((m) => m[2]!), LONG = MARKS.map((m) => m.at(-1)!);
export function onWay(flat: number, d: number): { s: number; x: number } {
  const { way } = FLATS[flat]!, marks = MARKS[flat]!, i = Math.max(1, Math.min(marks.length - 1, marks.findIndex((m) => m >= d) < 0 ? marks.length - 1 : marks.findIndex((m) => m >= d)));
  const f = clamp((d - marks[i - 1]!) / (marks[i]! - marks[i - 1]!), 0, 1), [s0, x0] = way[i - 1]!, [s1, x1] = way[i]!;
  return { s: s0 + (s1 - s0) * f, x: x0 + (x1 - x0) * f };
}
/** As fast as they run, and slower than this a rider is worth running after, m/s. */
export const TOP = 24 / 3.6, SLOW = 25 / 3.6;
/** Any slower and a rider stands, m/s. */
const STILL = 0.5;
/** They follow no farther than this from their door, metres, and give up this far behind. Seconds that they run at least, and at most. */
const LEASH = 130, LOST = 13, DASH = 2.4, PATIENCE = 30;
/** Once a rider is this far away nobody sees or hears any more of them, metres. */
const AWAY = 500;
/** This far from the middle they are off the road, and here they run along it and wait for a car to go by. */
const KERB = 3.9, WAIT = 4.35, WALK = 1.55;
/** What belongs together: which of them says it, 0 for the one who begins, and the pause after it. */
type Chat = readonly (readonly [who: 0 | 1, word: Word, pause: number])[];
/** What they call from their door, what they shout on the way to the bike and after somebody who rides off, what they talk about beside it, and the last word. One after the other, so that nothing comes twice. */
const TALK: Record<'call' | 'come' | 'run' | 'face' | 'last', readonly Chat[]> = {
  call: [[[0, 'timpom', 0.1], [0, 'privaz', 1.6]], [[0, 'svilpiu', 1.6]], [[0, 'trecias', 1.6]]],
  come: [[[0, 'eiduok', 2]], [[0, 'eikiek', 2]]],
  run: [[[0, 'skubi', 1.4]], [[0, 'davai', 0.15], [0, 'pescias', 1.5]], [[0, 'stabdziai', 1.5]], [[0, 'eisport', 1.4]]],
  face: [
    [[0, 'ziuri', 0.2], [1, 'nulipk', 0.6]], [[0, 'kiek', 0.25], [1, 'atimsiu', 0.7]], [[0, 'salma', 0.25], [1, 'dantis', 0.7]], [[0, 'rajonas', 0.3], [1, 'ieskai', 0.7]],
    [[0, 'duok', 0.25], [1, 'gaili', 0.6]], [[0, 'grazus', 0.3], [1, 'mano', 0.35], [1, 'kol', 0.8]], [[0, 'rukyt', 0.8]],
  ],
  last: [[[0, 'greitas', 1]], [[0, 'sportas', 1]]],
};
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), short = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Lad {
  s = 0; x = 0; v = 0;
  heading = 0;
  mood: Mood = 'in';
  /** Metres along the way from their door to the road, or null anywhere else. */
  on: number | null = 0;
  /** Strides so far, two steps each. */
  stride = 0;
  /** Whether his feet are moving. */
  steps = false;
  /** Which way the head turns against the body, + = right. */
  gaze = 0;
  /** What he said last, how many seconds ago he began, and how often he has said something. */
  word: Word = 'timpom'; since = 99; said = 0;
  act: Act = 'ask';
  /** 0 on his feet, 1 on his hands and toes, and how many push-ups he has done since he got there. */
  down = 0; pushed = 0;
  /** How far he is from where he wants to be, metres, and which way he would lie there. */
  off = 0; lies = 0;
  constructor(readonly me: 0 | 1) { this.home(0); }
  /** Behind the door of these flats, ready to go. */
  home(flat: number) { const p = onWay(flat, 0), q = onWay(flat, 0.5); Object.assign(this, { mood: 'in', on: 0, s: p.s, x: p.x, v: 0, heading: Math.atan2(q.x - p.x, q.s - p.s), since: 99, act: 'ask', down: 0, pushed: 0, steps: false, gaze: 0 }); }
}

export class Lads {
  readonly both: readonly [Lad, Lad] = [new Lad(0), new Lad(1)];
  /** Which of the flats they are in, or came out of, and how far each of the doors stands open, 0 to 1. */
  flat: 0 | 1 = 0;
  readonly open: [number, number] = [0, 0];
  /** How long the rider has been standing there. */
  private waited = 0;
  /** What they are talking about, how far they have got with it, which of them began, and what comes next of each kind. */
  private chat: Chat = [];
  private line = 0;
  private first: 0 | 1 = 0;
  private kind: keyof typeof TALK = 'last';
  private next = new Map<keyof typeof TALK, number>();
  private quiet = 0;
  private left = 0;
  private rest = 0;
  private dash = 0;
  /** They still owe the rider a last word. */
  private owed = false;
  /** Which part of the show it is, and how much of it is left. */
  private part = 0;
  private more = 0;
  private there = false;
  /** In a ride with friends: the dice for whoever they come out for, the same on every computer, so that everybody hears the same words. */
  dice: ((id: string) => () => number) | null = null;
  /** Whom they came out for. */
  private after = '';
  constructor(private length: number, private random: () => number = Math.random) { this.first = random() < 0.5 ? 0 : 1; }

  /** Whether there is anything of them to see or hear. */
  get here() { return this.both.some((l) => l.mood !== 'in'); }
  private get side() { return FLATS[this.flat]!.side; }
  /** The shorter way from `a` to `b` along the loop. */
  private along(a: number, b: number) { const d = (((b - a) % this.length) + this.length) % this.length; return d > this.length / 2 ? d - this.length : d; }
  /** The one that others would call their mood: what the one who is most upset does. */
  get mood(): Mood { const [a, b] = this.both; for (const m of ['face', 'run', 'out', 'watch', 'back'] as const) if (a.mood === m || b.mood === m) return m; return 'in'; }

  /** Which of several riders they mind: whoever they came out for, or else somebody who stands there, the first of them by name. Friends who ride together see the same two. */
  pick(riders: readonly Runner[]): Runner | null {
    const name = (r: Runner) => r.id ?? '', stands = (r: Runner) => { const here = this.along(AREA.from, r.s); return here >= 0 && here <= AREA.to - AREA.from && r.v < STILL; };
    const far = (r: Runner) => Math.abs(this.along(AREA.from, r.s)), by = [...riders].sort((a, b) => (name(a) < name(b) ? -1 : 1));
    const r = (this.here && by.find((q) => name(q) === this.after)) || by.find(stands) || by.sort((a, b) => far(a) - far(b))[0];
    this.after = r ? name(r) : '';
    return r ?? null;
  }

  /** Call it with every picture. `rider` is null where nobody rides. */
  step(dt: number, rider: Runner | null, cars: readonly Runner[] = []) {
    for (let left = Math.min(dt, 1); left > 1e-6; left -= 0.05) this.move(Math.min(left, 0.05), rider, cars);
  }
  /** Behind their door at once: nobody is near any more. */
  reset() { for (const l of this.both) l.home(this.flat); this.open[0] = this.open[1] = 0; this.rest = this.waited = 0; this.owed = false; }

  /** The next line of this kind. */
  private say(kind: keyof typeof TALK) {
    if (kind !== this.kind || this.line >= this.chat.length) {
      const all = TALK[kind], n = this.next.get(kind) ?? Math.floor(this.random() * all.length); this.next.set(kind, n + 1);
      this.kind = kind; this.chat = all[n % all.length]!; this.line = 0; this.first = this.first ? 0 : 1;
    }
    const [whose, word, pause] = this.chat[this.line++]!, who = whose ? (this.first ? 0 : 1) : this.first, l = this.both[who];
    l.word = word; l.since = 0; l.said++; this.quiet = lasts(word, who) + pause * (0.8 + 0.5 * this.random());
  }
  /** Whether somebody is in the middle of a line. */
  private get talks() { return this.both.some((l) => l.since < lasts(l.word, l.me)); }

  private move(dt: number, r: Runner | null, cars: readonly Runner[]) {
    this.quiet -= dt; this.left -= dt; this.rest -= dt; this.dash -= dt;
    for (const l of this.both) l.since += dt;
    const was = this.mood, here = r ? this.along(AREA.from, r.s) : -1, by = here >= 0 && here <= AREA.to - AREA.from;
    if (r && !by && Math.min(Math.abs(here), Math.abs(this.along(AREA.to, r.s))) > AWAY) { if (was !== 'in') this.reset(); return; }
    this.waited = r && by && r.v < STILL ? this.waited + dt : 0;
    const stands = this.waited > WAITS && this.rest < 0;
    if (was === 'in') {
      if (stands) {
        // Out of the door on the rider's own side of the road.
        this.flat = r!.dir === FLATS[0].side ? 0 : 1; this.quiet = 1.1; this.kind = 'last'; this.dash = DASH;
        for (const l of this.both) { l.home(this.flat); l.mood = 'out'; }
        if (this.dice) { this.random = this.dice(r!.id ?? ''); this.first = this.random() < 0.5 ? 0 : 1; this.next.clear(); }
      }
    } else if (was === 'back') {
      if (stands) { this.left = PATIENCE; this.dash = DASH; this.quiet = 0.1; this.kind = 'last'; for (const l of this.both) l.mood = l.on === null ? 'run' : 'out'; }
    } else if (was !== 'watch') {
      const behind = r ? Math.min(...this.both.map((l) => this.along(l.s, r.s) * r.dir)) : 0, from = onWay(this.flat, LONG[this.flat]!).s, far = Math.max(...this.both.map((l) => Math.abs(this.along(from, l.s))));
      // Whoever rides off before they are through their door has never seen them.
      if ((!r || r.v > 1.3) && this.both.every((l) => l.on !== null && l.on < DOOR[this.flat]!)) for (const l of this.both) l.mood = 'back';
      // Enough is enough: they stop where they are, and the last word is theirs.
      else if (!r || far > LEASH || (this.dash < 0 && ((behind > LOST && r.v > 1) || (r.v > SLOW + 0.8 && behind > 3))) || (was === 'run' && this.left < 0)) {
        for (const l of this.both) l.mood = r ? 'watch' : 'back';
        this.left = 3.4; this.rest = 6; this.owed = !!r;
      }
    } else if (this.left < 0) for (const l of this.both) l.mood = 'back';
    this.doors(dt);
    this.perform(dt);
    for (const l of this.both) if (l.mood !== 'in') this.walk(l, dt, r, cars);
    // They never talk at the same time, and what is being said is said to the end.
    const mood = this.mood; if (this.owed && !this.talks) this.quiet = 0;
    if (this.quiet > 0 || !r) return;
    if (this.owed && mood === 'watch') { this.owed = false; this.say('last'); }
    else if (mood === 'face') this.say('face');
    else if (mood === 'run' || mood === 'out') this.say(this.kind === 'last' || (this.kind === 'call' && this.line < this.chat.length) ? 'call' : r.v < 1.3 ? 'come' : 'run');
  }

  /** A door opens for whoever wants to go through it, and falls shut behind them. */
  private doors(dt: number) {
    for (const i of [0, 1] as const) {
      const wants = i === this.flat && this.both.some((l) => (l.mood === 'out' || l.mood === 'back') && l.on !== null && l.on < DOOR[i]! + (l.mood === 'out' ? 1.6 : 2.4));
      this.open[i] = clamp(this.open[i] + (wants ? dt / 0.6 : -dt / 1.1), 0, 1);
    }
  }

  /** Whose turn it is for what. Whatever comes up, somebody on the ground has to get up first. */
  private perform(dt: number) {
    const there = this.both.every((l) => l.mood === 'face');
    if (there && !this.there) { this.part = 0; this.more = AT_BIKE[0]![2]; }
    this.there = there;
    if (there && (this.more -= dt) < 0) { this.part = (this.part + 1) % AT_BIKE.length; this.more = AT_BIKE[this.part]![2]; }
    for (const l of this.both) {
      l.act = there ? AT_BIKE[this.part]![l.me]! : 'ask';
      const lies = l.act === 'push' && this.more > UP && l.v < 0.05 && (l.down > 0 || (l.off < 0.2 && Math.abs(short(l.lies - l.heading)) < 0.08));
      l.down = clamp(l.down + (lies ? dt / DOWN : -dt / UP), 0, 1);
      if (l.down === 0) l.pushed = 0; else if (l.down === 1) l.pushed += dt / PUSH;
    }
  }

  private walk(l: Lad, dt: number, r: Runner | null, cars: readonly Runner[]) {
    const { side } = this, end = onWay(this.flat, LONG[this.flat]!), off = r ? this.along(l.s, r.s) : 0, far = r ? Math.hypot(off, r.x - l.x) : 1e6;
    const beside = r ? (l.x - r.x) * r.dir : 0, out = l.x * side; // out: metres from the middle of the road, on the side of their flats
    if (r && l.mood === 'run' && r.v < 0.7 && far < 2.4 && beside > 0.45) l.mood = 'face'; else if (r && l.mood === 'face' && (r.v > 1.3 || far > 3.5)) { l.mood = 'run'; this.left = Math.max(this.left, 9); this.dash = Math.max(this.dash, DASH); } // however long the stop was
    let ts = 0, tx = 0, most = 0, carry = 0, look = l.heading;
    if (l.on !== null && l.mood !== 'watch') {
      // Down the steps and over the grass, or back that way. He walks through the door, once it is open, one behind the other.
      const door = DOOR[this.flat]!, goes = l.mood === 'back' ? -1 : 1, o = this.both[l.me ? 0 : 1], waits = l.on < door && (this.open[this.flat] < 0.7 || (goes > 0 && !!l.me && o.on !== null && o.on < door + 0.5));
      l.on = clamp(l.on + goes * l.v * dt, 0, LONG[this.flat]!);
      if (goes > 0 && l.on > LONG[this.flat]! - 0.6) { l.on = null; l.mood = 'run'; this.left = PATIENCE; }
      else if (goes < 0 && l.on < 0.25) { l.home(this.flat); return; }
      const aim = onWay(this.flat, l.on === null ? LONG[this.flat]! : l.on + goes * 1.1), slowly = (l.on ?? 99) < STEPS[this.flat]! + 0.4;
      ts = this.along(l.s, aim.s); tx = aim.x; most = waits ? 0 : slowly || (goes < 0 && l.on! < 12) ? WALK : goes < 0 ? 2.6 : clamp(far / 6, 2.6, TOP);
    } else if (r && (l.mood === 'run' || l.mood === 'face')) {
      // On the kerb's side of the bike: one in front of the bars, the other at the hip. While it still rolls, both beside and behind it.
      const at = -off * r.dir, still = r.v < 1.3, [ahead, wide] = still ? (l.act === 'push' ? FLOOR : STAND)[l.me] : l.me ? [-1.7, 1.15] : [-0.35, 1.1];
      ts = off + r.dir * ahead; tx = r.x + r.dir * wide; carry = still ? 0 : r.dir * r.v; most = l.mood === 'face' ? WALK : TOP;
      // The one with the speaker belongs in front, and overtakes the other on the outside.
      const o = this.both[1], lead = this.along(l.s, o.s) * r.dir; if (!still && !l.me && lead > -0.8 && lead < 2.2 && Math.abs(o.x - tx) < 1) tx += r.dir * 0.85;
      // On the wrong side of it he goes round behind.
      if (beside < 0.35) { const clear = at < -1.7; ts = off - r.dir * 2.5; tx = clear ? r.x + r.dir * 1.1 : r.x - r.dir * 1.15; }
      // Along the pavement as long as it is far, and all the way after somebody they have no chance to catch.
      if (r.dir === side && (far > 9 || (r.v >= SLOW && out > KERB))) tx = side * Math.max(side * tx, WAIT);
      if (far > 6) { const lead = clamp(far / TOP, 0, 3) * 0.75; ts += r.dir * r.v * lead; carry = 0; }
      // He looks before he runs into the road.
      if (out > KERB && out < KERB + 1.2 && tx * side < KERB - 0.6 && cars.some((c) => { const t = (this.along(c.s, l.s) * c.dir) / Math.max(c.v, 1); return c.v > 1 && t > -0.5 && t < 1.8 && (c.x * side > 0 || r.dir !== side); })) { tx = side * WAIT; ts = clamp(ts, -2, 2); }
      if (l.mood === 'face' || far < 2.6) look = Math.atan2(r.x - l.x, off);
      // On the ground he has the head towards the rider.
      l.lies = r.dir > 0 ? Math.PI : 0; if (l.act === 'push' && l.mood === 'face') look = l.lies;
    } else if (l.mood === 'watch') { tx = r && l.on === null && out < KERB && r.dir === side ? side * Math.min(out + 0.4, WAIT) : l.x; if (r && l.v < 0.4) look = Math.atan2(r.x - l.x, off); most = 0; }
    else {
      const way = this.along(l.s, end.s), road = out < KERB - 0.1 && Math.abs(way) > 3;
      most = Math.abs(way) > 25 ? 2.6 : WALK;
      // Over to the pavement first, along it from there, and then the way they came.
      ts = road ? clamp(way, -1.5, 1.5) : way; tx = road ? side * WAIT : end.x;
      if (Math.hypot(way, end.x - l.x) < 0.7) l.on = LONG[this.flat]!;
    }
    if (l.down > 0) { l.v = 0; l.steps = false; return; }

    const dx = tx - l.x, near = Math.hypot(ts, dx); l.off = near;
    let ws = carry + ts * 2, wx = dx * 2.4;
    if (l.mood === 'watch') { ws = 0; wx = 0; }
    if (l.mood === 'back' || l.mood === 'out') { ws = (ts / Math.max(near, 0.2)) * most; wx = (dx / Math.max(near, 0.2)) * most; }
    const w = Math.hypot(ws, wx);
    if (w > most) { ws *= most / Math.max(w, 1e-6); wx *= most / Math.max(w, 1e-6); }
    // The last half metre is a shuffle, with the eyes on the rider.
    const shuffles = l.mood === 'face' && near < 0.55 && near > 0.02 ? Math.min(near, dt * 0.6) : 0;
    const want = Math.hypot(ws, wx), goes = want > 0.35 && !shuffles && !(l.mood === 'face' && near < 0.55), turn = short((goes ? Math.atan2(wx, ws) : look) - l.heading), pace = goes ? want * Math.max(0.12, Math.cos(clamp(turn, -1.45, 1.45))) : 0;
    l.v += clamp(pace - l.v, -8 * dt, 4.2 * dt);
    const by = clamp(turn, -dt * 6.5 / (1 + l.v / 6), dt * 6.5 / (1 + l.v / 6));
    l.heading = short(l.heading + by);
    l.s = (((l.s + Math.cos(l.heading) * l.v * dt) % this.length) + this.length) % this.length;
    l.x += Math.sin(l.heading) * l.v * dt;
    if (shuffles) { l.s += (ts / near) * shuffles; l.x += (dx / near) * shuffles; }
    if (r && l.on === null) {
      // Never through the bike, and never through each other.
      const at = -this.along(l.s, r.s) * r.dir, side = Math.sign(l.x - r.x) || 1;
      if (at > -1.3 && at < 1.25 + r.v * 0.5 && Math.abs(l.x - r.x) < 0.72 && !(at > 1.15 && r.v < 0.7)) l.x += side * Math.min(3.2 * dt, 0.72 - Math.abs(l.x - r.x));
    }
    const o = this.both[l.me ? 0 : 1], gs = this.along(o.s, l.s), gx = l.x - o.x, gap = Math.hypot(gs, gx);
    if (gap < 0.75 && l.on === null && o.on === null) { l.s += (gs / Math.max(gap, 0.05)) * (0.75 - gap) * Math.min(1, dt * 6); l.x += (gx / Math.max(gap, 0.05)) * (0.75 - gap) * Math.min(1, dt * 6); }
    l.steps = l.v >= 0.12 || Math.abs(by) > dt * 0.6 || shuffles > 0;
    if (l.steps) l.stride += dt * (l.v < 0.12 ? 0.7 : l.v / strideOf(l.v));
    l.gaze = r && l.mood !== 'back' && far < 60 ? clamp(short(Math.atan2(r.x - l.x, this.along(l.s, r.s)) - l.heading), -1.2, 1.2) : 0;
  }
}

/** Metres from one print of a foot to the next of the same one, walking and running. */
export const strideOf = (v: number) => (v < 2.2 ? 0.75 + 0.42 * v : 1.67 + (v - 2.2) * 0.42);
