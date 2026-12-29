/**
 * Two lads on the pavement by the flats in Kazlų Rūda, both made up. They dance to the speaker that one of them carries, flex, shadow box and do push-ups, and take no notice of who
 * is still on the way. Whoever goes past has them after the bike: a few steps along the pavement if it is too fast for them, down the road if it is slow. And whoever stops has them beside it at once, wanting to know
 * what this is about, boxing the air and showing off, until they ride on. They are not there every time: chance decides, out of sight.
 *
 * Distances are metres along the map's own route, `x` is metres right of the centre line, both whichever way round the rider goes. They change nothing about the ride.
 */
import type { Runner } from './dog';
import { LINES } from './lines';

export type Word = keyof typeof LINES;
/** How fast each of them is played: the one with the speaker a little slower, which makes his voice the deeper one. */
export const VOICE = [0.94, 1] as const;
/** How long it takes him to say it, seconds. */
export const lasts = (word: Word, who: 0 | 1) => LINES[word].at[who][1] / VOICE[who];
export type Mood = 'dance' | 'run' | 'face' | 'watch' | 'back';
/** What they do on the pavement, and at the bike of whoever stops: there `dance` means that they just stand and ask. */
export type Act = 'dance' | 'flex' | 'box' | 'push';
/** One after the other, and how many seconds of it. Only one of them is ever on the ground: there is no room for two. */
export const SHOW: readonly (readonly [Act, Act, number])[] = [['dance', 'dance', 7], ['flex', 'flex', 9], ['box', 'box', 8], ['flex', 'push', 11], ['dance', 'dance', 6], ['box', 'flex', 8], ['push', 'dance', 11], ['flex', 'box', 8]];
/** The same beside a bike, from the moment both are there. */
export const AT_BIKE: readonly (readonly [Act, Act, number])[] = [['dance', 'dance', 2.6], ['box', 'box', 6.5], ['flex', 'flex', 6.5], ['flex', 'push', 11.5], ['dance', 'dance', 3], ['box', 'flex', 6], ['push', 'box', 11.5], ['dance', 'box', 4]];
/** Where they do it, metres ahead of the middle of the bike and beside it, on the side of the kerb: in front of the bars and at the shoulder, and where each of them lies down. All of it is in the rider's view, on a phone held upright too. */
const STAND = [[1.5, 0.66], [0.35, 1.2]] as const, FLOOR = [[2.6, 0.95], [3.4, 1.25]] as const;
/** Seconds to get down on the hands, to get up again, and for one push-up. Which way they lie on the pavement: along it, the head towards whoever comes. */
export const DOWN = 1.15, UP = 0.75, PUSH = 1.15, LIES = -3.05;

/** Where they dance: on the slabs between the road and the lawn. `look`: which way, 0 along the route, a quarter turn is to the right of it. */
export const SPOT = { s: 31033, x: 4.95 } as const;
export const HOMES = [{ s: SPOT.s - 0.85, x: SPOT.x - 0.1, look: -2.2 }, { s: SPOT.s + 0.85, x: SPOT.x + 0.2, look: -2.05 }] as const;
/** As fast as they run, and slower than this a rider is worth running after, m/s. */
export const TOP = 24 / 3.6, SLOW = 25 / 3.6;
/** They leave a rider alone until the bike is all but level with them, metres and seconds short of their spot, unless it stands still no farther than `NEXT` before it. */
const SHORT = 2, SOON = 0.45, NEXT = 25;
/** Behind the spot they still go for somebody slow up to here, follow no farther than that from it, and give up this far behind. Seconds that they run at least, and at most. */
const BEHIND = 75, LEASH = 130, LOST = 13, DASH = 2.4, PATIENCE = 30;
/** How often they are there when somebody comes by, and how far away the rider is, metres, when that is decided for the next time: nobody sees or hears them from there. */
export const CHANCE = 0.5;
const AWAY = 500;
/** From this near they glance at who comes, metres. */
const GLANCE = 9;
/** Right of here they are off the road, and here they wait for a car to go by. */
const KERB = 3.9, WAIT = 4.35, WALK = 1.55;
/** What belongs together: which of them says it, 0 for the one who begins, and the pause after it. */
type Chat = readonly (readonly [who: 0 | 1, word: Word, pause: number])[];
/** The first thing that anybody who passes gets to hear, what they shout while they run, what they talk about at the bike, and what they call after somebody who gets away. One after the other, so that nothing comes twice. */
const TALK: Record<'call' | 'run' | 'face' | 'last', readonly Chat[]> = {
  call: [[[0, 'timpom', 0.1], [0, 'privaz', 1]], [[0, 'eisport', 1]], [[0, 'svilpiu', 1]], [[0, 'skubi', 1]]],
  run: [[[0, 'davai', 0.15], [0, 'pescias', 1.5]], [[0, 'eiduok', 1.4]], [[0, 'stabdziai', 1.5]], [[0, 'eikiek', 1.4]], [[0, 'trecias', 1.5]]],
  face: [
    [[0, 'ziuri', 0.2], [1, 'nulipk', 0.6]], [[0, 'kiek', 0.25], [1, 'atimsiu', 0.7]], [[0, 'salma', 0.25], [1, 'dantis', 0.7]], [[0, 'rajonas', 0.3], [1, 'ieskai', 0.7]],
    [[0, 'duok', 0.25], [1, 'gaili', 0.6]], [[0, 'grazus', 0.3], [1, 'mano', 0.35], [1, 'kol', 0.8]], [[0, 'rukyt', 0.8]],
  ],
  last: [[[0, 'greitas', 1]], [[0, 'sportas', 1]]],
};
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), short = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Lad {
  s: number; x: number; v = 0;
  heading: number;
  mood: Mood = 'dance';
  /** Strides so far, two steps each. */
  stride = 0;
  /** Whether his feet are moving. */
  steps = false;
  /** Which way the head turns against the body, + = right, or null while it is free to look around. */
  gaze: number | null = null;
  /** What he said last, how many seconds ago he began, and how often he has said something. */
  word: Word = 'timpom'; since = 99; said = 0;
  act: Act = 'dance';
  /** 0 on his feet, 1 on his hands and toes, and how many push-ups he has done since he got there. */
  down = 0; pushed = 0;
  /** How far he is from where he wants to be, metres, and which way he would lie there. */
  off = 0; lies: number = LIES;
  constructor(readonly me: 0 | 1) { const h = HOMES[me]; this.s = h.s; this.x = h.x; this.heading = h.look; }
}

export class Lads {
  readonly both: readonly [Lad, Lad] = [new Lad(0), new Lad(1)];
  /** Whether they are out today at all. */
  here: boolean;
  /** Somebody has been near since that was decided. */
  private met = false;
  /** What they are talking about, how far they have got with it, which of them began, and what comes next of each kind. */
  private chat: Chat = [];
  private line = 0;
  private first: 0 | 1 = 0;
  private kind: keyof typeof TALK = 'call';
  private next = new Map<keyof typeof TALK, number>();
  private quiet = 0;
  private left = 0;
  private rest = 0;
  private dash = 0;
  /** Whether they go onto the road: only after somebody they have a chance to catch. */
  private bold = false;
  /** They still owe the rider a last word. */
  private owed = false;
  /** Which part of the show it is, and how much of it is left. */
  private part: number;
  private more: number;
  private there = false;
  constructor(private length: number, private random: () => number = Math.random, private chance = CHANCE) { this.here = this.out(); this.part = Math.floor(random() * SHOW.length) % SHOW.length; this.more = SHOW[this.part]![2]; this.first = random() < 0.5 ? 0 : 1; }

  private out() { return this.chance >= 1 || this.random() < this.chance; }
  /** The shorter way from `a` to `b` along the loop. */
  private along(a: number, b: number) { const d = (((b - a) % this.length) + this.length) % this.length; return d > this.length / 2 ? d - this.length : d; }
  /** The one that others would call their mood: what the one who is most upset does. */
  get mood(): Mood { const [a, b] = this.both; for (const m of ['face', 'run', 'watch', 'back'] as const) if (a.mood === m || b.mood === m) return m; return 'dance'; }

  /** Call it with every picture. `rider` is null where nobody rides. */
  step(dt: number, rider: Runner | null, cars: readonly Runner[] = []) {
    for (let left = Math.min(dt, 1); left > 1e-6; left -= 0.05) this.move(Math.min(left, 0.05), rider, cars);
  }
  /** Back to dancing at once: the view has jumped to another place. */
  reset() { for (const l of this.both) { const h = HOMES[l.me]; l.s = h.s; l.x = h.x; l.v = 0; l.heading = h.look; l.mood = 'dance'; l.gaze = null; l.since = 99; l.down = 0; l.act = 'dance'; } this.rest = 0; }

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
    const out = r ? this.along(SPOT.s, r.s) * r.dir : 1e6;
    if (r && Math.abs(out) > AWAY) { if (this.met) { this.met = false; this.here = this.out(); } if (this.mood !== 'dance') this.reset(); return; }
    if (r) this.met = true;
    if (!this.here) return;
    const was = this.mood, slow = !!r && r.v < SLOW, comes = !!r && (out < 0 ? out > -SHORT - SOON * r.v || (r.v < 1.5 && out > -NEXT) : out < (slow ? BEHIND : 4));
    if (slow) this.bold = true;
    if ((was === 'dance' || was === 'back') && comes && this.rest < 0) { this.left = PATIENCE; this.dash = DASH; this.bold = slow; this.quiet = 0.1; this.kind = 'last'; for (const l of this.both) l.mood = 'run'; }
    else if (was === 'run' || was === 'face') {
      const [a, b] = this.both, behind = r ? Math.min(...[a, b].map((l) => this.along(l.s, r.s) * r.dir)) : 0, far = Math.max(...[a, b].map((l) => Math.abs(this.along(SPOT.s, l.s))));
      // Enough is enough: they stop where they are, and the last word is theirs.
      if (!r || far > LEASH || (this.dash < 0 && ((behind > LOST && r.v > 1) || (r.v > SLOW + 0.8 && behind > 3))) || (was === 'run' && this.left < 0)) {
        for (const l of this.both) if (l.mood !== 'dance') l.mood = r ? 'watch' : 'back';
        this.left = 3.4; this.rest = 6; this.owed = !!r;
      }
    } else if (was === 'watch' && this.left < 0) for (const l of this.both) l.mood = 'back';
    this.perform(dt);
    for (const l of this.both) this.walk(l, dt, r, cars);
    // They never talk at the same time, and what is being said is said to the end.
    const mood = this.mood; if (this.owed && !this.talks) this.quiet = 0;
    if (this.quiet > 0 || !r) return;
    if (this.owed && mood === 'watch') { this.owed = false; this.say('last'); }
    else if (mood === 'face') this.say('face');
    else if (mood === 'run') this.say(this.kind === 'last' || (this.kind === 'call' && this.line < this.chat.length) ? 'call' : 'run');
  }

  /** Whose turn it is for what. Whatever comes up, somebody on the ground has to get up first. */
  private perform(dt: number) {
    const there = this.both.every((l) => l.mood === 'face'), idle = there || this.both.every((l) => l.mood === 'dance'), show = there ? AT_BIKE : SHOW;
    if (idle && there !== this.there) { this.there = there; this.part = there ? 0 : Math.floor(this.random() * show.length) % show.length; this.more = show[this.part]![2]; }
    if (idle && (this.more -= dt) < 0) { this.part = (this.part + 1) % show.length; this.more = show[this.part]![2]; }
    for (const l of this.both) {
      l.act = idle ? show[this.part]![l.me]! : 'dance';
      const lies = l.act === 'push' && this.more > UP && l.v < 0.05 && (l.down > 0 || (l.off < 0.2 && Math.abs(short(l.lies - l.heading)) < 0.08));
      l.down = clamp(l.down + (lies ? dt / DOWN : -dt / UP), 0, 1);
      if (l.down === 0) l.pushed = 0; else if (l.down === 1) l.pushed += dt / PUSH;
    }
  }

  private walk(l: Lad, dt: number, r: Runner | null, cars: readonly Runner[]) {
    const home = HOMES[l.me], off = r ? this.along(l.s, r.s) : 0, far = r ? Math.hypot(off, r.x - l.x) : 1e6;
    const beside = r ? (l.x - r.x) * r.dir : 0;
    if (r && l.mood === 'run' && r.v < 0.7 && far < 2.4 && beside > 0.45) l.mood = 'face'; else if (r && l.mood === 'face' && (r.v > 1.3 || far > 3.5)) { l.mood = 'run'; this.left = Math.max(this.left, 9); } // however long the stop was
    let ts = 0, tx = 0, most = 0, carry = 0, look = l.heading;
    if (r && (l.mood === 'run' || l.mood === 'face')) {
      // On the kerb's side of the bike: one in front of the bars, the other at the hip. While it still rolls, both beside and behind it.
      const side = r.dir, at = -off * r.dir, still = r.v < 1.3, [ahead, wide] = still ? (l.act === 'push' ? FLOOR : STAND)[l.me] : l.me ? [-1.7, 1.15] : [-0.35, 1.1];
      ts = off + r.dir * ahead; tx = r.x + side * wide; carry = still ? 0 : r.dir * r.v; most = l.mood === 'face' ? WALK : TOP;
      // The one with the speaker belongs in front, and overtakes the other on the outside.
      const o = this.both[1], lead = this.along(l.s, o.s) * side; if (!still && !l.me && lead > -0.8 && lead < 2.2 && Math.abs(o.x - tx) < 1) tx += side * 0.85;
      // On the wrong side of it he goes round behind.
      if (beside < 0.35) { const clear = at < -1.7; ts = off - r.dir * 2.5; tx = clear ? r.x + side * 1.1 : r.x - side * 1.15; }
      if (!this.bold) tx = Math.max(tx, WAIT);
      if (far > 6) { const lead = clamp(far / TOP, 0, 3) * 0.75; ts += r.dir * r.v * lead; carry = 0; }
      // He looks before he runs into the road.
      if (l.x > KERB && l.x < KERB + 1.2 && tx < KERB - 0.6 && cars.some((c) => { const t = (this.along(c.s, l.s) * c.dir) / Math.max(c.v, 1); return c.v > 1 && t > -0.5 && t < 1.8 && (c.x > 0 || r.dir < 0); })) { tx = WAIT; ts = clamp(ts, -2, 2); }
      if (l.mood === 'face' || far < 2.6) look = Math.atan2(r.x - l.x, off);
      // On the ground he has the head towards the rider.
      l.lies = r.dir > 0 ? Math.PI : 0; if (l.act === 'push' && l.mood === 'face') look = l.lies;
    } else if (r && l.mood === 'watch') { tx = l.x < KERB && r.dir > 0 ? Math.min(l.x + 0.4, WAIT) : l.x; if (l.v < 0.4) look = Math.atan2(r.x - l.x, off); most = 0; }
    else if (l.mood === 'back') {
      const way = this.along(l.s, home.s);
      most = Math.abs(way) > 25 ? 2.6 : WALK;
      // Over to the pavement first, and along it from there.
      ts = way; tx = l.x < KERB - 0.1 && Math.abs(way) > 3 ? WAIT : home.x;
      if (l.x < KERB - 0.1 && Math.abs(way) > 3) ts = clamp(way, -1.5, 1.5);
      if (Math.hypot(way, home.x - l.x) < 0.12) { l.mood = 'dance'; }
    } else { ts = this.along(l.s, home.s); tx = home.x; most = 0.4; l.lies = LIES; look = l.act === 'push' ? LIES : home.look; }
    if (l.down > 0) { l.v = 0; l.steps = false; return; }

    const dx = tx - l.x, near = Math.hypot(ts, dx); l.off = near;
    let ws = carry + ts * 2, wx = dx * 2.4;
    if (l.mood === 'watch') { ws = 0; wx = 0; }
    if (l.mood === 'back') { ws = (ts / Math.max(near, 0.2)) * most; wx = (dx / Math.max(near, 0.2)) * most; }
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
    if (r) {
      // Never through the bike, and never through each other.
      const at = -this.along(l.s, r.s) * r.dir, side = Math.sign(l.x - r.x) || 1;
      if (at > -1.3 && at < 1.25 + r.v * 0.5 && Math.abs(l.x - r.x) < 0.72 && !(at > 1.15 && r.v < 0.7)) l.x += side * Math.min(3.2 * dt, 0.72 - Math.abs(l.x - r.x));
    }
    const o = this.both[l.me ? 0 : 1], gs = this.along(o.s, l.s), gx = l.x - o.x, gap = Math.hypot(gs, gx);
    if (gap < 0.75 && l.mood !== 'dance') { l.s += (gs / Math.max(gap, 0.05)) * (0.75 - gap) * Math.min(1, dt * 6); l.x += (gx / Math.max(gap, 0.05)) * (0.75 - gap) * Math.min(1, dt * 6); }
    l.steps = l.v >= 0.12 || Math.abs(by) > dt * 0.6 || shuffles > 0;
    if (l.steps) l.stride += dt * (l.v < 0.12 ? 0.7 : l.v / strideOf(l.v));
    l.gaze = r && l.mood !== 'back' && far < (l.mood === 'dance' ? GLANCE : 60) ? clamp(short(Math.atan2(r.x - l.x, this.along(l.s, r.s)) - l.heading), -1.2, 1.2) : l.mood === 'dance' ? null : 0;
  }
}

/** Metres from one print of a foot to the next of the same one, walking and running. */
export const strideOf = (v: number) => (v < 2.2 ? 0.75 + 0.42 * v : 1.67 + (v - 2.2) * 0.42);
