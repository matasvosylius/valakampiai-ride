/**
 * Cyclists who go the rider's way: two to four in a group, the rider counted in. At the bus stop by Lizdeikos g. 14 up to three
 * teams wait, each for a training of its own; a small group ahead can be caught, and a few from a team who do intervals storm past.
 * Whoever comes near one is asked whether they want to ride along, and whoever pulls in at the stop (pull-in.ts) picks a team there. Together they follow a plan (see plans.ts) and take turns at the
 * front (formation.ts). Everybody holds the watts of the plan, the same uphill, downhill, at the front and on the wheel, and the group
 * rolls as fast as that takes the rider. It eases off or catches up a little, but it doesn't wait for a rider who can't hold them, nor chase one who rides away.
 * Triathletes pass alone. A rival on a Pinarello follows the rider and keeps trying to get back in front. No drawing here; see traffic.ts for how distances count.
 */
import type { MapId } from '../maps';
import { ALONG, AROUND, CYCLISTS, effort, glances, manners, newcomer, type Other, type Seen } from './bunch';
import { cueing, give, NOTICE, type Cue, type Cueing } from './cue';
import { shelter } from './draft';
import { Formation, LEFT, RIGHT, type Seat } from './formation';
import type { Passing } from './passing';
import { DEFAULT_RIDER, steadySpeed, stepSpeed, type RiderParams } from './physics';
import { planAt, PLANS, type Now, type Plan } from './plans';
import { TEAMS, type Cyclist, type Team, type Vehicle, type Who } from './road-users';
import type { Route } from './route';

interface Mate extends Other {
  /** In a group of their own: metres behind the first of them and right of the centre line. */
  back: number;
  lane: number;
  /** Seconds until setting off, and since coming to a stop. */
  wait: number;
  still: number;
}
/** `busy` are guests who ride with the friend they belong to, or have been picked by them. */
type Mode = 'wait' | 'cruise' | 'chase' | 'surge' | 'ease' | 'with' | 'leave' | 'busy';
/** What the other computers have to know of that: they wait for somebody at the stop, ride for themselves and would take somebody along, or have a rider already. */
export const STATES = ['wait', 'free', 'busy'] as const;
export type State = (typeof STATES)[number];
/**
 * A few who ride together. All of them are of the same party, and the party is what the group goes by on the other computers. If it belongs to one of
 * those, it is only a list here, and nothing in this file moves it.
 */
interface Pack {
  kind: 'crew' | 'club' | 'train';
  mates: Mate[];
  mode: Mode;
  /** Seconds left in this mode. */
  t: number;
  pace: number;
  /** On their way past somebody. */
  go: boolean;
  stuck: number;
  plan: Plan;
  /** How hard they go: 1 is the plan as it is written. */
  level: number;
  /** Together with the rider: seconds into the plan and since the last change of places, and the order they ride in. */
  clock: number;
  turn: number;
  /** Whoever leaves the front next has given a cue. */
  told: boolean;
  /** Seconds until whoever is in front may warn of the next thing in the way. */
  warned: number;
  form: Formation<Mate>;
  /** Where the front of the group belongs just now and how fast that goes; `pace` is what the plan wants. */
  at: number;
  v: number;
  /** Seconds left for finding together. Until then they go by the rider's speed, afterwards by their own. */
  meet: number;
  /** The rider wants to come along. */
  asked: boolean;
  /** They have ridden together before, until one was too fast for the other. */
  over: boolean;
  /** Seconds the rider has been stronger than the wheel in front, has been falling out of their place, has been past somebody who should be ahead, and still has to let the others by. */
  fast: number;
  slow: number;
  past: number;
  yields: number;
  /** Seconds after something hard during which they roll until everybody is back. */
  breather: number;
}
type Place = { s: number; x: number; v: number };
type Sizes = (v: Vehicle) => { len: number; wide: number };
interface Goal { v: number; x: number; /** Lets the one beside go first, whoever pushes from behind. */ yields?: boolean }

/** What the picture shows about the training just now. */
export interface Training {
  /** Whose training it is, or null for people without a team. */
  team: Team | null;
  plan: Plan;
  /** Seconds into the plan. */
  clock: number;
  now: Now;
  /** Watts to hold: those of the block, whatever the slope and the place in the group. */
  need: number;
  /** On the way to each other, waiting during a break, breaking the wind, sheltered, losing the wheel, or riding away from them. */
  place: 'meet' | 'break' | 'front' | 'wheel' | 'behind' | 'ahead';
  /** Metres to the wheel in front, or back to the first of them. */
  gap: number;
  /** The others, in metres ahead of the rider. */
  others: number[];
}
/** A group near enough to ride along with. */
export interface Offer {
  team: Team | null;
  people: number;
  plan: Plan;
  /** Minutes the training still takes, and the watts of its longest and of its hardest part. */
  minutes: number;
  watts: number;
  most: number;
  /** Metres to them, less than 0 if they are behind. */
  off: number;
  /** They wait at the bus stop. */
  waits: boolean;
  /** The rider has said yes. */
  asked: boolean;
}
/** The teams at the bus stop. */
export interface Meeting { /** Metres to where the rider stops there, less than 0 once they are past it. */ off: number; teams: Offer[] }
/** What has just changed between the rider and a group. */
export interface News { what: 'together' | 'dropped' | 'away' | 'done' | 'missed' | 'taken'; team: Team | null }

/** Metres between the rider and the nearest of them at which it is over. */
export const LOST = 40;
/** Shelter that the pace of a group reckons with while the rider is not among them. */
const SHARE = 0.22;
/** How much easier or harder than the plan the rider may make it. */
const EASIEST = 0.6, HARDEST = 1.2;
/** How much slower or faster than their pace the rider may lead them, and how much of it they give away or add for somebody who has fallen back or is ahead. */
const SLOWEST = 0.86, QUICKEST = 1.06, WAITS = 0.07, CHASES = 0.05;
/** Watts are given in steps of five. */
const five = (w: number) => Math.max(0, Math.round(w / 5) * 5);
/** Longest that a group goes by the rider's speed while they find together, in seconds. */
const MEETING = 45;
const HALF = 0.9, FASTEST = 13.4, clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** A bus stop where teams wait on the pavement, in the metres of the way that leads past it. */
export interface Yard {
  /** Where the rider stops, behind everybody and out of the way of the bus: distance, and metres right of the centre line. */
  stand: [number, number];
  /** For each team in a row: distance, metres right of the centre line, how the bike is turned, and how they rest. The foremost first. */
  teams: [number, number, number, 0 | 1 | 2][][];
  /** Metres right of the centre line of the strip along the kerb that everybody leaves free. */
  along: number;
  /** The road begins to narrow again, and from here on nobody may still be on the pavement. */
  narrows: number;
  end: number;
  /** Where a bus pulls off the road and the road's own list knows nothing of it: metres right of the centre line to the kerb, from distance to distance. */
  bay?: [number, number][];
}
/** The two stops by Lizdeikos g. 14, one on each side: the one for the usual way round, and the one across the road as those see it who ride the other way. */
export const YARD: Yard = {
  stand: [2763.4, 7.25], along: 7.42, narrows: 2790, end: 2815,
  teams: [[[2770.9, 8.42, 0.3, 2], [2768.6, 8.2, -0.22, 0]], [[2778.4, 8.22, -0.3, 0], [2776.1, 8.47, 0.34, 1]], [[2786, 8.42, 0.28, 1], [2783.7, 8.2, -0.26, 2]]],
};
export const yardBack = (L: number): Yard => ({
  stand: [L - 2735.4, 7.25], along: 7.6, narrows: L - 2698, end: L - 2684,
  teams: [[[L - 2727.4, 8.5, 0.3, 2], [L - 2729.7, 8.3, -0.22, 0]], [[L - 2719.9, 8.5, -0.3, 0], [L - 2722.2, 8.75, 0.34, 1]], [[L - 2712.3, 8.7, 0.28, 1], [L - 2714.6, 8.45, -0.26, 2]]],
});
/** The Ligoninė stop on Vytauto g. in Kazlų Rūda, on both sides. The bays are the ones in tools/ruda/seen.json; the shelter stands ahead of the teams on this side, and behind the rider on the other. */
export const ligonine = (L: number): [Yard, Yard] => [{
  stand: [470, 6.85], along: 7.02, narrows: 500, end: 512, bay: [[463, 3.6], [479, 6.5], [504, 6.5], [521, 3.6]],
  teams: [[[477, 8.02, 0.3, 2], [474.8, 7.8, -0.22, 0]], [[484, 7.85, -0.3, 0], [481.8, 8.08, 0.34, 1]], [[491, 8.02, 0.28, 1], [488.8, 7.82, -0.26, 2]]],
}, {
  stand: [L - 429.5, 6.75], along: 6.95, narrows: L - 404, end: L - 395.5, bay: [[L - 441, 3.7], [L - 426, 6.4], [L - 401, 6.4], [L - 389, 3.7]],
  teams: [[[L - 422.5, 8, 0.3, 2], [L - 424.7, 7.75, -0.22, 0]], [[L - 415.5, 7.8, -0.3, 0], [L - 417.7, 8.05, 0.34, 1]], [[L - 408.5, 8, 0.28, 1], [L - 410.7, 7.78, -0.26, 2]]],
}];
/** East of Vilnius: the bay of the Girinaičių stop just after the start. The road there goes one way only, so whoever rides the other way round finds the teams at the Balžio stop, on the other end of Balžio g. The bays are the ones in tools/bezdonys/seen.json. */
export const girinaiciai = (L: number): [Yard, Yard] => [{
  stand: [33.5, 6.5], along: 6.68, narrows: 52, end: 62, bay: [[20, 2.9], [29, 6.2], [55, 6.2], [67, 2.9]],
  teams: [[[39.6, 7.62, 0.3, 2], [37.4, 7.42, -0.22, 0]], [[45.6, 7.45, -0.3, 0], [43.4, 7.66, 0.34, 1]], [[51.4, 7.62, 0.28, 1], [49.2, 7.42, -0.26, 2]]],
}, {
  stand: [L - 3493, 4.65], along: 4.82, narrows: L - 3472, end: L - 3462, bay: [[L - 3516, 3.35], [L - 3510, 4.3], [L - 3469, 4.3], [L - 3464, 3.35]],
  teams: [[[L - 3487, 5.7, 0.3, 2], [L - 3489.2, 5.5, -0.22, 0]], [[L - 3481, 5.55, -0.3, 0], [L - 3483.2, 5.75, 0.34, 1]], [[L - 3475.2, 5.7, 0.28, 1], [L - 3477.4, 5.5, -0.26, 2]]],
}];
/** On the way out of Verkiai: the two Staviškės stops on Ožkinių g., one on each side. The bays are the ones in tools/treniruociu/seen.json; only the stop on the left has a shelter, at the back of its platform. */
export const staviskes = (L: number): [Yard, Yard] => {
  const teams = (at: number, off: number): Yard['teams'] => [[[at, off + 0.2, 0.3, 2], [at - 2.2, off, -0.22, 0]], [[at + 6, off + 0.03, -0.3, 0], [at + 3.8, off + 0.24, 0.34, 1]], [[at + 11.8, off + 0.2, 0.28, 1], [at + 9.6, off, -0.26, 2]]];
  return [
    { stand: [4097, 7.9], along: 8.3, narrows: 4123, end: 4134, bay: [[4085.8, 3.8], [4093.8, 7.57], [4123.8, 7.82], [4133.8, 4.17]], teams: teams(4103, 9.1) },
    { stand: [L - 4040, 6.83], along: 7.25, narrows: L - 4021, end: L - 3998, bay: [[L - 4045.7, 3.57], [L - 4041.7, 6.52], [L - 4017.7, 6.68], [L - 3997.7, 4.18]], teams: teams(L - 4034, 8) },
  ];
};
/** Where the teams wait on each map, the usual way round and the other; the first map has them at `YARD`. */
export const yardsOn = (map: MapId, L: number): [Yard, Yard] | undefined => (map === 'ruda' || map === 'ruda-plus' ? ligonine(L) : map === 'bezdonys' ? girinaiciai(L) : map === 'treniruociu' ? staviskes(L) : undefined);
/** One of each for whoever comes by: something easy, something steady, something hard. */
const MENU: Plan[][] = [[PLANS.zone2, PLANS.zone2, PLANS.recovery], [PLANS.tempo, PLANS.sweet], [PLANS.intervals, PLANS.sprints]];
const PAST = 0.2;
/** From so far away nobody notices people who come or go beside the road. */
export const FAR = 260;

export class Packs {
  readonly packs: Pack[] = [];
  /** Metres from the centre line to the right edge of the asphalt; without it nobody waits at the stop. */
  edge: ((s: number) => number) | null = null;
  /** How far from the centre line there is room on a narrow road, for those who ride this way round (1) or the other (-1). */
  keep: (s: number, dir: number) => number = () => Infinity;
  /** How far from the middle an island keeps whoever rides at `s`. */
  least: (s: number) => number = () => -Infinity;
  /** The bus stop on this way round. */
  yard: Yard = YARD;
  /** The rider is on the way to the stop or stands there: whoever they picked waits for their sign. */
  stay = false;
  /** The rider's FTP, and the build that everybody's pace is reckoned with: the group rolls like somebody of that build in some shelter. */
  ftp = 220;
  set legs(rider: RiderParams) { this.rider = rider; this.sheltered = { ...rider, cda: rider.cda * (1 - SHARE), pickup: 1 }; }
  /** The rider's own cue at the end of their turn at the front. */
  readonly cue: Cueing = { cue: 0, how: 'fingers' };
  /** What the rider saves of the air just now, see traffic.ts. */
  draft = 0;
  private rider: RiderParams = DEFAULT_RIDER;
  private sheltered: RiderParams = { ...DEFAULT_RIDER, cda: DEFAULT_RIDER.cda * (1 - SHARE), pickup: 1 };
  /** The rider takes a break by the roadside: they wait. */
  pause = false;
  /** The rider is on the way round a bus, or stands: nobody can sort themselves out just then. */
  private busy = false;
  private news: News[] = [];
  rideAs: Who = 'own';
  /** What comes next, decided once and then sent as soon as there is a place for it. */
  private due: NonNullable<Cyclist['solo']> | 'train' | 'club' = 'club';
  private tries = 0;
  private crewDue = true;
  private next = 60;
  private turn = -1;

  constructor(private route: Route, private random: () => number, private unseen: (s: number) => boolean, private taken: () => number[]) {}

  get riders(): Mate[] { return this.packs.flatMap((p) => p.mates); }
  /** Those who still wait at the stop, the nearest team first. */
  get waiting(): Pack[] { return this.packs.filter((p) => p.mode === 'wait'); }
  /** The group the rider belongs to just now. */
  private get mine() { return this.packs.find((p) => p.mode === 'with'); }

  clear() { this.packs.length = 0; this.news.length = 0; this.tries = 0; this.pause = this.stay = false; this.crewDue = true; this.next = 45 + this.random() * 60; this.turn = Math.floor(this.random() * TEAMS.length); }

  /** They come from the other way round in the middle of a ride: whoever is to wait at the stop takes their place there out of sight. */
  settle() { this.crewDue = false; }

  /** Where the group wants the rider to be across the road, or null if they ride alone. */
  seat(me: number): number | null {
    const p = this.mine;
    if (!p) return null;
    const x = p.form.seat(null)[1], i = p.form.rider;
    // Their turn is over, or somebody else has the place in front: to the side until they are by.
    return p.form.shape === 'line' && p.form.order.some((m, k) => m && k < i && m.x < 1.95 && m.s - me < 1.95 && m.s - me > -9) ? RIGHT : x;
  }
  training(me: number): Training | null {
    const p = this.mine;
    if (!p) return null;
    const now = planAt(p.plan, p.clock), others = p.mates.map((m) => m.s - me).sort((a, b) => b - a), ahead = others.filter((d) => d > 1.5);
    const next = ahead.length ? ahead.at(-1)! : null, first = others[0]!, leads = p.form.leads && !(next !== null && next < 6 && p.form.shape === 'line');
    const place = this.pause ? 'break' : p.meet > 0 ? 'meet' : next === null && first < -7 ? 'ahead' : leads ? 'front' : next !== null && next > 5.6 ? 'behind' : 'wheel';
    return {
      team: p.mates[0]?.team ?? null, plan: p.plan, clock: p.clock, now, place, others, need: this.watts(p, now),
      gap: place === 'ahead' ? -first - 1.8 : place === 'meet' || place === 'break' ? Math.max(0, Math.min(...others.map(Math.abs)) - 1.8) : Math.max(0, (next ?? 1.8) - 1.8),
    };
  }

  /** What everybody holds in this block. */
  private watts(p: Pack, now: Now) { return five(this.ftp * p.level * now.block.share); }

  // ---- the rider's answer
  /** The group nearest to the rider that they could ride along with. */
  private near(me: number): Pack | null {
    if (this.mine) return null;
    let best: Pack | null = null, least = Infinity;
    for (const p of this.packs) {
      if (p.mode === 'leave' || p.mode === 'busy' || p.mates.some((m) => m.solo) || (this.busy && p.mode !== 'wait')) continue;
      const off = p.mates.map((m) => m.s - me), first = Math.max(...off), last = Math.min(...off);
      // Whoever has been dropped has to get back by themselves first.
      if (p.mode === 'wait' ? last > 170 || first < (p.asked ? -25 : -6) : last > (p.over ? 12 : 60) || first < -14) continue;
      // First they have to get past.
      if (p.go && first < 2) continue;
      const far = Math.min(...off.map(Math.abs)) - (p.asked ? 1e3 : 0);
      if (far < least) { least = far; best = p; }
    }
    return best;
  }
  offer(me: number): Offer | null {
    const p = this.near(me);
    return p && this.describe(p, me);
  }
  /** The teams at the stop, as soon as they are near enough to be seen. */
  meeting(me: number): Meeting | null {
    const all = this.waiting;
    if (!all.length || this.mine) return null;
    const off = this.close(this.yard.stand[0], me) - me;
    return off > 170 || Math.max(...all.flatMap((p) => p.mates.map((m) => m.s))) < me - 6 ? null : { off, teams: all.map((p) => this.describe(p, me)) };
  }
  /** Picks one of the teams at the stop, or none of them. */
  choose(team: number | null) { this.waiting.forEach((p, i) => { p.asked = i === team; if (p.asked) this.claim(p); }); }
  private describe(p: Pack, me: number): Offer {
    const blocks = p.plan.blocks, all = blocks.reduce((a, b) => a + b.seconds, 0), watts = (share: number) => five(this.ftp * p.level * share), off = p.mates.map((m) => m.s - me);
    return {
      team: p.mates[0]!.team, people: p.mates.length, plan: p.plan, minutes: Math.max(1, Math.round((all - p.clock) / 60)),
      watts: watts(blocks.reduce((a, b) => a + b.share * b.seconds, 0) / all), most: watts(Math.max(...blocks.map((b) => b.share))),
      off: Math.min(...off) > 0 ? Math.min(...off) : Math.max(...off) < 0 ? Math.max(...off) : 0, waits: p.mode === 'wait', asked: p.asked,
    };
  }
  /** The rider wants to come along, or changes their mind while the others still wait at the stop. */
  accept(me: number): boolean {
    const p = this.near(me);
    if (!p) return false;
    if (p.mode === 'wait') this.choose(p.asked ? null : this.waiting.indexOf(p)); else { this.claim(p); this.join(p, me); }
    return true;
  }

  // ---- guests
  private find(party: string) { return this.packs.findIndex((p) => p.mates[0]!.party === party); }
  /** Whoever picks a group of guests gets it: from now on this computer looks after them. */
  private claim(p: Pack) { if (p.mates[0]!.from) for (const m of p.mates) Object.assign(m, { from: null, hand: m.hand + 1, lost: 0, itch: 12 + this.random() * 200 }); }
  doing(party: string): { state: State; plan: Plan } {
    const p = this.packs[this.find(party)];
    return { state: !p ? 'free' : p.mode === 'wait' && !p.asked ? 'wait' : ['wait', 'with', 'leave', 'busy'].includes(p.mode) ? 'busy' : 'free', plan: p?.plan ?? PLANS.zone2 };
  }
  /** Has the rider picked them, or are they riding together already? */
  tied(party: string) { const p = this.packs[this.find(party)]; return !!p && (p.mode === 'with' || p.asked); }
  /** A friend was a moment quicker. */
  lose(party: string) { const p = this.packs[this.find(party)]; if (p) this.say('taken', p); }
  drop(party: string) { const i = this.find(party); if (i >= 0) this.packs.splice(i, 1); }
  /** Teams of this computer who stand where some of those guests do. */
  sameSpot(riders: readonly { s: number; x: number }[]) { return this.packs.filter((p) => p.mode === 'wait' && !p.mates[0]!.from && p.mates.some((m) => riders.some((r) => Math.abs(r.x - m.x) < 1.2 && Math.abs(this.close(r.s, m.s) - m.s) < 2))).map((p) => ({ party: p.mates[0]!.party, asked: p.asked })); }
  guest(party: string, riders: Other[], state: State, plan: Plan) {
    const mates = riders.map((r) => ('still' in r ? r as Mate : Object.assign(r, { back: 0, lane: r.x, wait: 0, still: 0 }))), mode: Mode = state === 'free' ? 'cruise' : state, i = this.find(party), pace = clamp(mates[0]!.pace, 4.5, 11);
    if (i < 0) this.pack(mode === 'wait' ? 'crew' : 'club', mode, 0, pace, plan, mates); else Object.assign(this.packs[i]!, { mates, mode, plan, pace, form: new Formation<Mate>([...mates, null]) });
  }
  /** Those who waited go on waiting. The others ride on by themselves, each where they are just now. */
  inherit(party: string) {
    const p = this.packs[this.find(party)];
    if (!p) return;
    const by = [...p.mates].sort((a, b) => b.s - a.s), stands = p.mates.every((m) => m.x > 4.2 && m.v < 0.3), rival = by[0]!.solo === 'rival';
    if (stands) { Object.assign(p, { kind: 'crew', mode: 'wait', asked: false }); p.mates.forEach((m, i) => { m.wait = i * 0.35; }); return; }
    for (const m of by) { m.back = by[0]!.s - m.s; m.lane = Math.min(m.x, 2.1); m.wait = 0; }
    Object.assign(p, { mates: by, kind: rival ? 'train' : 'club', mode: rival ? 'chase' : 'cruise', t: 0, go: false, asked: false, over: false, pace: clamp(by[0]!.v, 5, 11) });
  }
  /** The whole training a little harder or easier, for everybody: the plan says when, the rider how much. So nobody is dropped for wanting less. */
  harder(by: number) { const p = this.mine; if (p) p.level = clamp(Math.round((p.level + by) * 100) / 100, EASIEST, HARDEST); }
  /** What has happened since the last look. */
  tell(): News[] { return this.news.splice(0); }
  private say(what: News['what'], p: Pack) { this.news.push({ what, team: p.mates[0]?.team ?? null }); }

  /** Somebody of them was greeted: the others at the stop take it for a sign too. */
  greeted(r: Other) { if (this.waiting.some((p) => p.mates.includes(r as Mate))) r.greeted = true; }

  private close(v: number, to: number) { return this.route.close(v, to); }

  /** Where the first and the last of the rider's own group are. */
  together(me: number): [number, number] {
    const near = this.mine?.mates.filter((m) => m.x < 4.2 && m.s - me > -60 && m.s - me < 34).map((m) => m.s) ?? [];
    return [Math.max(me, ...near), Math.min(me, ...near)];
  }
  /** Are they just rolling down from the pavement near `s`? */
  rolling(s: number) { return !!this.mine?.mates.some((m) => m.x > 2.6 && m.s > s - 14 && m.s < s + 30); }
  /** Is this one of the rider's own group? */
  joined(r: Other) { return !!this.mine?.mates.includes(r as Mate); }
  /** Has the time together with this one ended? */
  leaving(r: Other) { return this.packs.some((p) => p.mode === 'leave' && p.mates.includes(r as Mate)); }

  // ---- who comes and goes
  come(dt: number, me: number, speed: number, vehicles: readonly Vehicle[], viewers: readonly number[] = [me], quiet = false) {
    const stop = this.close(this.yard.stand[0], me), ahead = stop - me;
    const nearStop = this.edge && ahead > -50 && ahead < 1300;
    for (let i = this.packs.length; i--;) {
      const p = this.packs[i]!;
      if (p.mates[0]!.from) continue;
      if (p.mode === 'wait') {
        for (const m of p.mates) m.s = this.close(m.s, me);
        // Others will be there when the rider comes by the next time. Friends who are still on their way to the stop meet the same ones.
        if (p.mates.every((m) => m.s < me - 60 && viewers.every((at) => m.s < at - 60 || m.s > at + 720) && this.unseen(m.s))) this.packs.splice(i, 1);
        continue;
      }
      if (p.mode === 'with') continue;
      // A rival gives up after four minutes, when the rider stops, or in time to make room for the teams.
      const lead = p.mates[0]!;
      if (lead.solo === 'rival' && (lead.age > 240 || speed < 2 || nearStop)) p.mode = 'leave';
      // Done with: those who said goodbye, those the rider has left behind, those who are long past, and whoever is far off or would be flown past.
      const off = lead.s - me, done = p.mode === 'leave' || Math.abs(off) > (p.over ? 260 : 750) || (p.mode === 'cruise' && speed > 12.5) || (off < 0 ? p.mode === 'cruise' : p.kind === 'train' && p.mode !== 'ease');
      if (p.mates.every((m) => !this.route.has(m.s) || (done && Math.abs(m.s - me) > 90 && this.unseen(m.s)))) { this.packs.splice(i, 1); this.next = Math.max(this.next, 60 + this.random() * 90); }
    }
    const waits = this.waiting.length > 0;
    if (this.edge && !quiet && ((this.crewDue && !waits) || (!waits && ahead > 150 && ahead < 720 && (viewers.every((at) => Math.abs(stop - at) > FAR) || [0, 12, 24].every((d) => this.unseen(stop + d)))))) this.meet(me);
    this.crewDue = false;
    this.next -= dt;
    if (this.next > 0 || speed < 3 || quiet) return;
    this.next = 5;
    // Nor is there anybody to catch at a speed no group rides at.
    if (this.packs.some((p) => p.mode !== 'wait' && (!p.mates[0]!.from || p.mates.some((m) => Math.abs(m.s - me) < AROUND))) || (waits && nearStop) || speed > 12.5) return;
    // A bus close in front would only hold everybody up.
    if (vehicles.some((c) => c.kind === 'bus' && c.dir > 0 && c.s > me && c.s < me + 160)) return;
    if (this.tries-- <= 0) {
      // Keep the usual mix of teams and triathletes for the rest of the draws.
      const chance = this.busy || nearStop ? 0 : this.rideAs === 'teal' ? 0.6 : 0.15;
      const luck = this.random() / (1 - chance);
      this.due = luck >= 1 ? 'rival' : luck < 0.18 ? 'tri' : luck < 0.6 ? 'train' : 'club';
      this.tries = 12;
    }
    const sent = this.due === 'club' || (speed >= 10.5 && this.due !== 'rival')
      ? this.club(me, speed, vehicles)
      : this.train(me, speed, vehicles, this.due === 'train' ? null : this.due);
    if (sent) { this.next = 70 + this.random() * 90; this.tries = 0; }
  }

  private slots(n: number) { const taken = this.taken(), out: number[] = []; if (this.riders.filter((m) => !m.from).length + n <= ALONG) for (let i = 0; out.length < n && i < CYCLISTS; i++) if (!taken.includes(i)) out.push(i); return out; }
  /** Somebody on their own who goes the rider's way from now on. */
  alone(r: Other) {
    r.greeted = false;
    const rival = r.solo === 'rival';
    this.pack(rival ? 'train' : 'club', rival ? 'chase' : 'cruise', 0, clamp(r.pace, 5, 9.2), PLANS.zone2, [Object.assign(r, { back: 0, lane: 1.9, wait: 0, still: 0 })]);
  }
  /** The rider goes another way: a wave, and they ride on. */
  goodbye(me: number) { const p = this.mine; if (p) this.leave(p, me); }
  private leave(p: Pack, me: number) { p.mode = 'leave'; for (const m of p.mates) if (m.s > me - 3) { m.delay = this.random() * 0.8; m.up = 2; } }
  private mate(slot: number, s: number, x: number, pace: number, team: Team | null, look: number): Mate {
    return Object.assign(newcomer(slot, 1, s, x < 2.6 ? Math.min(x, this.keep(s, 1)) : x, pace, this.random), { team, look, back: 0, lane: x, wait: 0, still: 0 });
  }
  private pick(...plans: Plan[]) { return plans[Math.floor(this.random() * plans.length)]!; }
  private pack(kind: Pack['kind'], mode: Mode, t: number, pace: number, plan: Plan, mates: Mate[]) {
    for (const m of mates) m.party = mates[0]!.party;
    this.packs.push({ kind, mode, t, pace, plan, level: 1, mates, go: false, stuck: 0, clock: 0, turn: 0, told: false, warned: 0, form: new Formation<Mate>([...mates, null]), at: 0, v: 0, meet: 0, asked: false, over: false, fast: 0, slow: 0, past: 0, yields: 0, breather: 0 });
    return true;
  }
  /** The teams take turns. One group is always one team: they don't ride mixed. */
  private team(): Team { if (this.turn < 0) this.turn = Math.floor(this.random() * TEAMS.length); return TEAMS[this.turn++ % TEAMS.length]!; }
  /** As many teams of two as there is room for take their places at the stop. */
  private meet(me: number) {
    this.yard.teams.forEach((places, k) => {
      const n = places.length, slots = this.slots(n);
      // Somebody whom a friend has picked may still stand there.
      if (slots.length < n || this.riders.some((m) => places.some(([s, x]) => Math.abs(m.x - x) < 1.2 && Math.abs(this.close(s, m.s) - m.s) < 2))) return;
      const team = this.team();
      this.pack('crew', 'wait', 0, 9, this.pick(...MENU[k]!), slots.map((slot, i) => { const [s, x, turn, way] = places[i]!; return Object.assign(this.mate(slot, this.close(s, me), x, 9, team, (i + this.random()) / n), { v: 0, rest: 1, turn, way, wait: i * 0.35, friendly: true, power: 0, cadence: 0 }); }));
    });
  }
  private place(me: number, behind: boolean, vehicles: readonly Vehicle[]): number | null {
    for (let k = 0; k < 10; k++) {
      const s = me + (behind ? -1 : 1) * (110 + this.random() * 380);
      if ([0, -12].every((d) => this.route.has(s + d) && this.unseen(s + d)) && !vehicles.some((c) => Math.abs(c.s - s) < 70 || (c.dir > 0 && (behind ? c.s > s && c.s < me : c.kind === 'bus' && c.s > me && c.s < s + 200)))) return s;
    }
    return null;
  }
  /** From behind, faster than the rider. */
  private train(me: number, speed: number, vehicles: readonly Vehicle[], solo: Cyclist['solo']): boolean {
    const n = solo ? 1 : 2 + Math.floor(this.random() * 2);
    const s = this.place(me, true, vehicles), slots = this.slots(n), v = clamp(speed + 3.5, 9, 14), team = solo ? null : this.team();
    if (s === null || slots.length < n) return false;
    return this.pack('train', 'chase', 90, v, this.pick(PLANS.intervals, PLANS.intervals, PLANS.sprints, PLANS.tempo), slots.map((slot, i) => Object.assign(this.mate(slot, s - i * 2.45, 1.55, v, team, (i + this.random()) / n), { back: i * 2.45, solo })));
  }
  /** Ahead, a little slower than the rider: one to three. */
  private club(me: number, speed: number, vehicles: readonly Vehicle[]): boolean {
    const n = this.random() < 0.3 ? 1 : 2 + Math.floor(this.random() * 2), s = this.place(me, false, vehicles), slots = this.slots(n), team = n === 1 && this.random() < 0.4 ? null : this.team(), v = clamp(speed - 1.3 - this.random() * 0.8, 4.5, 9.6);
    if (s === null || slots.length < n) return false;
    // On a path for bikes there is no room for two abreast: they come along one behind the other.
    const abreast = Math.min(RIGHT, this.keep(s, 1)) - LEFT > 0.75;
    return this.pack('club', 'cruise', 0, v, this.pick(PLANS.zone2, PLANS.zone2, PLANS.recovery, PLANS.tempo, PLANS.sprints), slots.map((slot, i) => { const back = Math.floor(i / 2) * 2.75, lane = i === 1 ? RIGHT : LEFT, at = i || n === 1 || !abreast ? lane : Math.min(lane, this.keep(s, 1) + LEFT - RIGHT); return Object.assign(this.mate(slot, s - (abreast ? back : i * 2.75), n === 1 ? 1.7 : at, v, team, (i + this.random()) / n), { back, lane: n === 1 ? 1.7 : lane }); }));
  }

  // ---- how they ride
  /** Friends from other computers who ride the same way on the road. */
  private friends: readonly Place[] = [];
  move(dt: number, me: number, rider: Seen | null, vehicles: readonly Vehicle[], sizes: Sizes, rush: ReadonlyMap<number, number>, passing: Passing, friends: readonly Place[] = []) {
    this.friends = friends;
    cueing(this.cue, dt);
    const all = this.riders;
    this.busy = !!passing.claim || !rider || rider.v < 2;
    // The rider has moved on already in this step; here everybody looks at where the others were at its start, and then all move at once.
    if (rider) { rider = { ...rider, s: rider.s - rider.v * dt }; me -= rider.v * dt; }
    for (const p of this.packs) {
      if (p.mates[0]!.from) continue;
      const goals = p.kind === 'crew' || p.mode === 'with' || p.mode === 'leave' ? this.company(p, dt, me, rider, vehicles, sizes, passing, all) : this.column(p, dt, me, rider, vehicles, sizes, rush, passing);
      const share = p.mode === 'with' && !this.pause ? p.level * planAt(p.plan, p.clock).block.share : 0;
      p.mates.forEach((m, i) => { m.holds = m.v > 4 ? share : 0; this.roll(m, goals[i]!, p, dt, rider, vehicles, sizes, rush, all, p.mode === 'with' && passing.claim ? passing : null); this.body(m, goals[i]!.v, dt, me, rider, all); });
    }
    for (const m of all) if (!m.from) { m.s += m.v * dt; m.x += m.drift * dt; }
    for (const p of this.packs) if (p.mode === 'with') p.at += p.v * dt;
  }

  /** From now on they ride with the rider. */
  private begin(p: Pack, form: Formation<Mate>) {
    Object.assign(p, { mode: 'with', turn: 0, told: false, fast: 0, slow: 0, past: 0, yields: 0, breather: 0, stuck: 0, go: false, meet: MEETING, asked: false, form });
    // Whoever comes back finds the training where it is by now.
    if (!p.over) p.clock = 0;
  }
  /** They take the places they have already, and those in front ease off until the rider is there. */
  private join(p: Pack, me: number) {
    const order: (Mate | null)[] = [...p.mates].sort((a, b) => b.s - a.s), last = order.findIndex((m) => m!.s < me);
    order.splice(last < 0 ? order.length : last, 0, null);
    const form = new Formation<Mate>(order);
    if (last < 0 && p.kind === 'club' && !p.over && p.mates.length > 1) { form.shape = 'pairs'; if (p.mates.length === 3) form.order = [order[0]!, order[1]!, null, order[2]!]; }
    this.begin(p, form);
    for (const m of p.mates) if (m.s > me) { m.delay = 0.3 + this.random(); m.up = 1.6; m.greeted = true; }
    this.say('together', p);
  }
  /** One was too fast for the other: they ride on by themselves, at the pace of their plan. */
  private part(p: Pack, what: 'dropped' | 'away') {
    const by = [...p.mates].sort((a, b) => b.s - a.s);
    by.forEach((m, i) => { m.back = i * 2.62; m.lane = 1.6; m.wait = 0; });
    Object.assign(p, { mates: by, kind: 'club', mode: 'cruise', over: true, asked: false, stuck: 0, go: false, t: 0, pace: clamp(steadySpeed(this.ftp * Math.min(0.9, p.level * planAt(p.plan, p.clock).block.share), 0, this.sheltered), 5, 11) });
    this.say(what, p);
  }

  /** A small group or a team at its intervals, by themselves. */
  private column(p: Pack, dt: number, me: number, rider: Seen | null, vehicles: readonly Vehicle[], sizes: Sizes, rush: ReadonlyMap<number, number>, passing: Passing): Goal[] {
    const lead = p.mates[0]!, last = p.mates.at(-1)!, slope = clamp(1 - this.route.grade(lead.s) * 7, 0.6, 1.3), rv = rider?.v ?? 0, front = lead.s - me, tail = last.s - me, rival = lead.solo === 'rival';
    p.t -= dt;
    let v = p.pace * slope;
    if (rider && rival) {
      // Sit on the wheel for a few seconds. After a pass, ease up until the rider comes past again.
      if (p.mode === 'chase') {
        v = rv + clamp((-6 - front) * 0.5, -1.5, 3.5);
        if (front < -8) p.t = 5;
        else if (p.t <= 0) p.mode = 'surge';
      } else if (p.mode === 'surge') {
        v = rv + 2;
        if (front > 6) p.mode = 'ease';
      } else {
        v = rv - 1.3;
        if (front < -5) { p.mode = 'chase'; p.t = 5; }
      }
      v = Math.min(v, 14.2 * Math.sqrt(slope));
    } else if (rider) switch (p.mode) {
      case 'cruise':
        p.stuck = front < -3 && front > -25 && lead.v < p.pace * slope - 1 ? p.stuck - dt : 0;
        // Caught up by them after all, with nowhere to go: they pass in single file.
        if (p.stuck < -5) { p.kind = 'train'; p.mode = 'chase'; p.stuck = 0; p.t = 90; p.mates.forEach((m, i) => { m.back = i * 2.45; m.lane = 1.55; }); }
        break;
      case 'chase':
        v = clamp(rv + 3.7, 8.5, 14.2) * Math.sqrt(slope);
        if (tail > 9) { p.mode = 'surge'; p.t = 9 + this.random() * 10; }
        // Too fast for them.
        if (rv > 12.5) { p.mode = 'cruise'; p.t = 1e9; p.pace = 10; }
        break;
      case 'surge':
        v = clamp(rv + 3.4, 8.5, 14.2) * Math.sqrt(slope);
        if (p.t <= 0 && !lead.solo) { p.mode = 'ease'; p.t = 50; }
        break;
      case 'ease':
        // The easy part between two hard ones.
        v = clamp(rv - 2.2, 4.2, 8.8);
        if (p.t <= 0) p.mode = 'leave';
        break;
    }
    // Is there room to pass the rider and whoever is with them?
    const slow = rider ? [rider.s, ...this.packs.filter((q) => q !== p && q.mode === 'with').flatMap((q) => q.mates.filter((m) => m.x < 4.2).map((m) => m.s))] : [], from = Math.min(...slow), to = Math.max(...slow);
    if (p.kind === 'train' && rider && (!rival || p.mode === 'surge')) {
      const reach = to - from + 30;
      if (!p.go && lead.s > from - 34 && lead.s < from && v > rv + 0.5) {
        const time = (to - lead.s + 15) / Math.max(1, v - rv);
        p.go = !passing.out && !passing.claim && !passing.by && rider.x > 0.9 && !vehicles.some((c) => { const z = sizes(c).len / 2; return c.dir > 0 ? c.s + z > last.s - 30 && c.s - z < to + (c.kind === 'bus' ? 260 : 40) : (c.x > -0.8 || c.kind === 'bus') && c.s > last.s - 10 && c.s < to + 25 + time * (c.v + v); });
        if (!p.go) { const gap = from - lead.s - 15; v = Math.min(v, gap > 0 ? Math.sqrt(rv * rv + 2.4 * gap) : Math.max(0, rv + gap * 0.3)); }
      }
      if (p.go && (last.s > to + 4 || lead.s < from - reach - 10)) p.go = false;
      if (p.go) v = Math.max(v, rv + 1.6);
    }
    // Another group with the rider in it comes up from behind: nobody wants to be overtaken by them.
    const ours = this.mine, nose = ours && Math.max(me, ...ours.mates.map((m) => m.s));
    if (ours && p.mode === 'cruise' && last.s > nose! - 2 && last.s - nose! < 30) v = Math.max(v, Math.max(ours.v, rv) + (30 - last.s + nose!) * 0.06);
    for (const m of p.mates) { const h = rush.get(10 + m.slot) ?? 0; if (h > v && !(p.kind === 'train' && lead.s < from)) v = h; }
    return p.mates.map((m, i) => {
      const past = p.go && slow.some((s) => s - m.s > -4.4 && s - m.s < 24), own = i ? lead.v + clamp((lead.s - m.back - m.s) * 0.6, -1.4, 1.5) : v;
      return { v: Math.max(0, own), x: past ? PAST : m.lane };
    });
  }

  /** Riding with the rider, or waiting for them at the stop. */
  private company(p: Pack, dt: number, me: number, rider: Seen | null, vehicles: readonly Vehicle[], sizes: Sizes, passing: Passing, all: readonly Mate[]): Goal[] {
    const stay = p.mates.map((m) => ({ v: 0, x: m.x }));
    if (!rider) return stay;
    if (p.mode === 'wait') {
      // They set off so that both meet at the same speed. Without an answer they only wave.
      // Whoever has stopped among them sets off together with them.
      const v = rider.v, far = Math.min(...p.mates.map((m) => m.s)) - me, stood = rider.x > 4.2;
      if (p.asked && !this.stay && v > (stood ? 0.5 : 2) && far < (v * v) / 2.1 + (stood ? 30 : 5) && far > -25 && !this.packs.some((q) => q.mode !== 'wait' && q.mode !== 'busy' && q.mates.some((m) => Math.abs(m.s - me) < 90))) {
        // One of them brings up the rear, unless they all stand in front of the rider.
        const last = p.mates.at(-1)!;
        this.begin(p, new Formation<Mate>(stood && last.s > me ? [...p.mates, null] : [...p.mates.slice(0, -1), null, last]));
        this.say('together', p);
      } else if (p.asked && far < -25) { p.asked = false; this.say('missed', p); }
      p.mates.forEach((m, i) => { const off = m.s - me; if (!m.greeted && off < 62 - i * 6 && off > 10) { m.greeted = true; m.delay = i * 0.3; m.up = 1.9; } });
      return stay;
    }
    const slope = (s: number, k: number) => clamp(1 - this.route.grade(s) * k, 0.6, 1.2), most = FASTEST * slope(me, 5), tied = p.mode === 'with' && this.lead(p, dt, me, rider, most, passing);
    const { form } = p;
    /** Whoever rides next to `m`, nearer to the middle of the road. */
    const beside = (m: Mate) => p.mates.find((o) => o !== m && o.x < m.x && m.x - o.x < 2.5 && Math.abs(o.s - m.s) < 2.8);
    const seats = new Map(form.order.map((o): [Mate | null, Seat] => [o, form.seat(o)])), mine = form.seat(null);
    return p.mates.map((m) => {
      const off = m.s - me;
      // The last one lets the rider by first.
      if (form.order.at(-1) === m && m.v === 0 && m.wait > 0 && off > 13) return { v: 0, x: m.x };
      if (m.wait > 0) { m.wait -= dt; return { v: 0, x: m.x }; }
      const seat = seats.get(m)!, k = form.order.indexOf(m);
      let x = seat[1], v: number, yields = false;
      if (p.mode === 'leave') {
        x = RIGHT;
        v = (off > -1.5 && rider.v < 10.8 ? Math.max(6, rider.v + 2.4) : Math.max(3, rider.v - 1.9)) * slope(m.s, 4);
        // Too quick for them: first to the side, then slower.
        if (off > 0.5 && off < 14 && m.x < rider.x + 0.95) v = Math.max(v, rider.v + 0.1);
      } else {
        // The rider comes by on the left: a little room.
        if (form.shape === 'line' && passing.by && Math.abs(off) < 5 && rider.x < m.x) x = 1.65;
        // Whoever belongs further back keeps to the side until the others are by.
        if (form.shape === 'line' && !passing.out) for (let j = 0; j < k; j++) { const o = form.order[j]!, at = o ? o.s : me, across = o ? o.x : rider.x; if (across < 1.95 && at - m.s < 1.95 && at - m.s > -14) x = RIGHT; }
        const miss = p.at - seat[0] - m.s, stop = tied && rider.v < 0.6 && Math.abs(miss) < 6, hasty = tied && passing.claim && miss < 0;
        v = stop ? 0 : clamp(p.v + (hasty ? (off > 1.9 ? clamp(miss * 0.8, -0.9, 0) : clamp(miss * 1.4, -3, 0)) : clamp(miss * 0.42, -1.4, 1.9)), 0, Math.max(most, p.v));
        // The rider has fallen back on the right and wants in on the left: whoever they belong behind goes ahead far enough, also where the rider rolls faster.
        const room = mine[0] - seat[0] + 0.1;
        if (!tied && form.shape === 'pairs' && seat[1] === LEFT && mine[1] === LEFT && rider.x > LEFT + 0.4 && room > 1 && off > -1 && off < room) v = Math.max(v, Math.min(rider.v + clamp((room - off) * 0.8, 0, 1.4), Math.max(most, p.v)));
        // Never brakes in front of a wheel: to the side first.
        if (miss < -0.6) for (const o of passing.claim ? [rider] : [rider, ...all]) if (o !== m && m.s - o.s > 0.5 && m.s - o.s < 4.6 && Math.abs(o.x - m.x) < 0.9 && m.s + miss < o.s + 2.2) v = Math.max(v, o.v + 0.05);
        // The one with the place in front comes in from the side: let them.
        const next = form.order[k - 1];
        if (form.shape === 'line' && next && next.x > m.x + 0.6 && next.s > m.s - 0.5 && next.s < m.s + 2.4) v = Math.min(v, next.v - 1);
        if (passing.out) x = passing.at(m.s, m.v);
        // A stop: they wait at the edge, so that cars can get by.
        else if (tied && rider.v < 2.6 && m.x < 3.4) {
          const kerb = Math.min(2.6, (this.edge?.(m.s) ?? 3.1) - 0.5);
          x = Math.max(x, kerb);
          // Nobody can step sideways: they roll over there, and those in front make room for it.
          if (p.mates.some((o) => o.x < kerb - 0.2 && o.s <= m.s && m.s - o.s < 9)) v = Math.max(v, 1);
        }
      }
      // From the pavement onto the road: past whatever stands or drives there, and before the wide part ends.
      if (m.x > 3.4) {
        const end = this.close(this.yard.end, m.s), shut = vehicles.some((c) => { if (c.dir < 0) return false; const z = sizes(c), gap = c.s - m.s; return c.x + z.wide / 2 > -0.5 && (gap > 0 ? gap < z.len / 2 + 3 + m.v * 0.6 && (c.v < m.v + 2 || gap < z.len / 2 + 2) : -gap < z.len / 2 + 5 + Math.max(0, c.v - m.v) * 4); });
        if (shut) { x = m.x > this.yard.along - 0.6 ? this.yard.along : m.x; v = Math.min(v, Math.sqrt(3 * Math.max(0, end - m.s))); }
        // Whoever has to wait stays before the end, and so keeps the width of the road there.
        const reach = shut ? Math.max(1, end - m.s) : Infinity, room = Math.min(...[1, 7, m.v * 1.6].map((d) => this.edge?.(m.s + Math.min(d, reach)) ?? 9));
        if (m.s > this.close(this.yard.narrows, m.s)) x = Math.min(x, room - 0.6);
        // Two abreast don't fit through: the outer one lets the other go first.
        const inner = beside(m);
        if (inner && inner.v > 1 && m.s > this.close(this.yard.stand[0] + 9, m.s)) { v = Math.min(v, Math.max(0, inner.v - 3.5)); yields = true; }
      } else if (m.x > 2.6 && this.edge) {
        // On the wide part already, but it ends soon.
        const room = Math.min(this.edge(m.s + 1), this.edge(m.s + m.v), this.edge(m.s + m.v * 2.4)) - 0.6, inner = beside(m);
        if (m.x > room) { x = Math.min(x, room); if (inner) { v = Math.min(v, Math.max(1, inner.v - 2.8)); yields = true; } }
      }
      return { v, x, yields };
    });
  }

  /**
   * Where the group belongs and how fast it goes. Before everybody has found together, while the rider takes a break and round a bus
   * it goes by the rider; the return value says so. Otherwise it goes as fast as the watts of the plan take the rider on this slope and in
   * this shelter: whoever holds them stays with the others, and what they do instead changes the group's speed only a little.
   */
  private lead(p: Pack, dt: number, me: number, rider: Seen, most: number, passing: Passing): boolean {
    const { form } = p, by = [...p.mates].sort((a, b) => b.s - a.s), seat = () => form.seat(null)[0], was = planAt(p.plan, p.clock);
    if (this.pause) p.meet = Math.max(p.meet, MEETING / 2);
    const tied = p.meet > 0 || (!!passing.claim && Math.abs(p.at - seat() - me) < 14);
    if (p.meet > 0 ? rider.v > 2 && !this.pause : true) p.clock += dt;
    const now = planAt(p.plan, p.clock);
    p.breather = was.block.hard && !now.block.hard ? 40 : Math.max(0, p.breather - dt);
    if (now.done && !passing.claim) { this.say('done', p); this.leave(p, me); return tied; }
    p.pace = p.meet > 0 ? Math.max(rider.v, 2) : stepSpeed(p.pace, this.watts(p, now), this.route.grade(me), dt, { ...this.rider, cda: this.rider.cda * (1 - this.draft), pickup: 1 });
    if (tied) {
      p.v = rider.v; p.at = me + seat();
      this.order(p, now, dt, me, rider, most, passing, by);
      p.at = me + seat();
      const there = rider.v > 2.5 && !passing.claim && p.mates.every((m) => { const [back, x] = form.seat(m); return m.wait <= 0 && Math.abs(p.at - back - m.s) < 1.2 && Math.abs(m.x - x) < 0.5; });
      if (!this.pause) p.meet = there ? 0 : Math.max(0, p.meet - dt);
      return true;
    }
    // Whoever is in front sets the pace, within reason. Otherwise they make up for a gap, as far as they are willing to; a surge or two is none of their business.
    const miss = p.at - seat() - me, leads = form.leads && miss < 3 && miss > -8, waits = p.breather > 0 && miss > 3 ? 1 - SLOWEST : WAITS;
    // Somebody who is beside the others on the way back from the front has to get past them, though.
    const calm = Math.abs(rider.x - form.seat(null)[1]) < 0.35 ? 0.8 : 0;
    const v = leads ? clamp(rider.v - clamp(miss * 0.5, -1, 1), p.pace * SLOWEST, p.pace * QUICKEST) : p.pace - clamp((miss - clamp(miss, -calm, calm)) * 0.12, -CHASES * p.pace, waits * p.pace);
    // Gently: the rider can't brake, and needs time to go round.
    p.v += clamp(v - p.v, -0.6 * dt, (now.block.hard ? 1.6 : 0.9) * dt);
    this.order(p, now, dt, me, rider, most, passing, by);
    // Never far from where they really are: something may hold them up.
    const spots = p.mates.map((m) => m.s + form.seat(m)[0]);
    p.at = clamp(p.at, Math.min(...spots) - 3, Math.max(...spots) + 3);
    // Somebody who was held up far away from everybody is on their own.
    const stray = by.length > 1 && by.find((m) => Math.abs(m.s - me) > 1.5 * LOST && by.every((o) => o === m || Math.abs(o.s - m.s) > LOST));
    if (stray) {
      p.mates = by.filter((m) => m !== stray); form.without(stray);
      // Whoever the party was named after may be the one who goes.
      if (stray.party === stray.id) for (const m of p.mates) m.party = p.mates[0]!.id; else stray.party = stray.id;
      this.alone(stray); return false;
    }
    if (by.at(-1)!.s - me > LOST) this.part(p, 'dropped'); else if (me - by[0]!.s > LOST) this.part(p, 'away');
    return false;
  }

  /** Changes places around the rider: they stay where they are, the others move. */
  private change(p: Pack, how: () => void) { const was = p.form.seat(null)[0]; how(); p.at += p.form.seat(null)[0] - was; p.turn = 0; p.fast = p.slow = p.past = 0; }

  /** Gives a cue, null for the rider, unless a hand is busy. */
  private signal(first: Mate | null, how: Cue): boolean {
    const who = first ?? this.cue, free = who.cue === 0 && (!first || (first.wave < 0.05 && !first.blow));
    if (free) give(who, how);
    return free;
  }

  /** Who changes places, and when. `by`: the others, the foremost first. */
  private order(p: Pack, now: Now, dt: number, me: number, rider: Seen, most: number, passing: Passing, by: Mate[]) {
    const { form } = p;
    p.warned = Math.max(0, p.warned - dt);
    if (passing.claim) {
      // One behind the other round a bus: whoever is in front stays there, and so does whoever rides on the rider's left, or in front of them on the right. The others fall in behind.
      p.turn = 0;
      const first = (m: Mate) => (m.x < 2 ? m.s - me > (m.x < rider.x - 0.6 ? -1.2 : 1.9) : rider.x > 1.9 && m.s - me > 1.9), from = by.filter(first).sort((a, b) => Number(a.x > 2) - Number(b.x > 2)), order = [...from, null, ...by.filter((m) => !from.includes(m))];
      if (form.shape === 'pairs' || form.step || order.some((o, i) => o !== form.order[i])) this.change(p, () => form.file(order));
      // Something stands there: whoever is in front warns the others, once for all of it.
      if (passing.near && !p.warned && rider.v > 3 && this.signal(form.order[0]!, 'sweep')) p.warned = 20;
      return;
    }
    const mine = form.seat(null), i = form.rider, last = form.order.length - 1, miss = p.at - mine[0] - me;
    if (p.meet <= 0) {
      p.yields = Math.max(0, p.yields - dt);
      // Falling out of their place: the others come by, and the rider may sit on at the end.
      p.slow = i < last && miss > 2.2 ? p.slow + dt : Math.max(0, p.slow - dt);
      if (p.slow > 1.5) { form.file([...by, null]); p.turn = 0; p.slow = p.fast = p.past = 0; return; }
      // Stronger than the wheel in front: then they let the rider do the work.
      const wheel = form.order.slice(0, i).find((m) => m && m.s > me && m.s - me < 2.5 && Math.abs(m.x - rider.x) < 0.8);
      p.fast = wheel && !p.yields && rider.v > p.v + 0.12 ? p.fast + dt : Math.max(0, p.fast - dt);
      if (p.fast > 4) { this.change(p, () => form.file([null, ...by])); return; }
    }
    // Two abreast somebody may stand before them in the order and still ride in the row behind, or be on the way up to their side.
    p.past = !p.yields && form.order.slice(0, i).some((m) => m && m.s < me - 1 && form.seat(m)[0] < mine[0] + (m.v > rider.v + 0.1 ? -0.5 : 0.5)) ? p.past + dt : 0;
    if (p.past > 1) { this.change(p, () => form.file([...by.filter((m) => m.s > me), null, ...by.filter((m) => m.s <= me)])); return; }
    // Whoever is right behind the rider can't be closer than their wheel.
    const settled = Math.abs(miss) < 1.7 && Math.abs(rider.x - mine[1]) < 0.35 && p.mates.every((m) => {
      const [back, x] = form.seat(m), goal = p.at - back, near = back > mine[0] && Math.abs(x - mine[1]) < 0.5 ? Math.min(goal, me - (back - mine[0]) + 0.2) : goal;
      return Math.abs(near - m.s) < 0.9 && Math.abs(m.x - x) < 0.3;
    });
    p.turn = settled || form.step ? p.turn + dt : p.turn;
    if (p.v < 3 || p.v > most - 0.9) return;
    // After their turn the rider may settle in behind the others first.
    const next = () => { const front = form.leads; this.change(p, () => form.next()); if (front && !form.leads) p.yields = 12; };
    if (form.step) { if (settled && p.turn > 1.5) next(); return; }
    if (!settled) return;
    // Whoever comes up beside the rider needs a moment for it.
    if (form.shape !== now.block.shape) {
      // Keep the rider's passing lane clear until they are through.
      if (form.shape === 'line' && passing.by) return;
      this.change(p, () => form.become(now.block.shape)); p.yields = 12; return;
    }
    const spell = form.shape === 'pairs' ? 55 : now.block.hard ? 16 : now.block.share > 0.8 ? 32 : 45;
    const due = p.turn - spell * (0.8 + 0.4 * by[0]!.look);
    if (due <= -NOTICE) { p.told = false; return; }
    if (!p.told) {
      // Whoever goes first says so before they move, unless a hand is busy.
      p.told = true;
      this.signal(form.order[0]!, Math.sin(p.clock * 7.3) > 0 ? 'elbow' : 'fingers');
    }
    if (due > 0) next();
  }

  /** Moves one of them, never into anybody. */
  private roll(m: Mate, goal: Goal, p: Pack, dt: number, rider: Seen | null, vehicles: readonly Vehicle[], sizes: Sizes, rush: ReadonlyMap<number, number>, all: readonly Other[], along: Passing | null) {
    let { v, x } = goal, most = Infinity, hurried = false;
    const room = m.x < 2.6 ? Math.min(this.keep(m.s, 1), this.keep(m.s + m.v * 2, 1)) : Infinity; x = Math.max(Math.min(x, room), this.least(m.s));
    const road = m.x < 4.2, follow = (gap: number, other: number, keep: number, hard = 3) => { most = Math.min(most, gap > keep ? Math.sqrt(other * other + hard * (gap - keep)) : other * clamp(gap / keep, 0, 1)); };
    if (p.mode === 'wait' || m.wait > 0) { m.v = 0; m.drift = 0; return; }
    for (const o of all) if (o !== m && Math.abs(o.x - m.x) < 0.74) {
      const gap = o.s - m.s - 2 * HALF;
      // Somebody who waits behind the bus that all of them go round.
      if (along?.row.some((q) => q.c === o) && gap > (m.v - o.v) * ((m.x + 0.8 - o.x) / 1.1 + 0.35) + 1) continue;
      // Far enough ahead to slow down gently: the rider close behind can't brake, and needs time to go round.
      if (gap > -HALF && gap < 60) follow(gap, o.v, 0.55);
    }
    // On a road as narrow as this nobody goes out past the rider with a car coming: they wait behind until it is by.
    if (rider && road && room < Infinity && p.mode !== 'with' && m.s < rider.s - 2 && x < rider.x - 0.6 && m.x > rider.x - 0.6 && vehicles.some((c) => c.dir < 0 && c.s > m.s && c.s - m.s < 200)) x = Math.max(rider.x - 0.3, Math.min(m.x, room));
    if (rider && (road || rider.x > 4.2)) {
      const gap = rider.s - m.s - 2 * HALF, beside = Math.abs(rider.x - m.x) < 0.78;
      if (beside && gap > -HALF && gap < 30 && (x > rider.x - 0.8 || gap < 0.4 + Math.max(0, m.v - rider.v) * (m.x - rider.x + 0.8) * 1.3)) follow(gap, rider.v, p.mode === 'with' ? 0.6 : 1.2);
      // Never slower than a wheel close behind. The rider can't brake, but whoever pushes for longer has to go round.
      else if (beside && gap < -2 * HALF && gap > -4.15 - (along ? Math.max(0, rider.v - m.v) * 1.5 : 0) && m.s > rider.s) v = Math.max(v, p.mode === 'with' && p.meet <= 0 && gap < -3.8 - 0.35 * Math.max(0, rider.v - m.v) ? Math.min(rider.v + 0.4, p.v + 0.5) : rider.v + 0.4);
    }
    if (road) {
      for (const c of vehicles) {
        const z = sizes(c);
        if (c.dir > 0) {
          // Goes round this one together with the rider.
          if (along?.row.some((q) => q.c === c)) {
            // But not before they are out far enough.
            const gap = c.s - m.s - z.len / 2 - HALF, need = m.x + 0.75 - (c.x - z.wide / 2);
            if (gap > -1 && need > 0 && gap < (m.v - c.v) * (need / 1.1 + 0.35) + 1) { follow(gap, c.v, 2.5); if (gap > 0.7) most = Math.max(most, 1.2); }
            continue;
          }
          const gap = c.s - m.s - z.len / 2 - HALF; if (gap > -z.len / 2 && gap < 60 && Math.abs(c.x - m.x) < z.wide / 2 + (c.x < m.x ? 0.75 : 0.45) && (x > c.x - z.wide / 2 - 0.6 || gap < 4)) follow(gap, c.v, 1.5 + m.v * 0.5, rider && p.mode === 'with' && m.s > rider.s ? 4.6 : 3); }
        // Somebody overtakes on this side of the road.
        else { const gap = c.s - m.s - z.len / 2; if (gap > 0 && gap < 90 && -c.x - z.wide / 2 < -0.7) most = Math.min(most, Math.max(0, (gap - 14) * 0.16)); }
      }
      const hurry = rush.get(10 + m.slot) ?? 0;
      if (hurry > v && !goal.yields && !(rider && m.s < rider.s && m.s > rider.s - 30)) { v = hurry; hurried = true; }
    }
    // A slower friend in front: to the left of them and past, and no closer behind them than there is time to get out of the line.
    if (road) for (const f of this.friends) {
      const gap = f.s - m.s, quicker = m.v - f.v;
      if (gap < -2.2 || gap > 3 + clamp(quicker, 0, 9) * 4 || (gap < 2 * HALF && f.x < m.x - 0.45)) continue;
      x = Math.min(x, f.x - 0.98);
      if (Math.abs(f.x - m.x) < 0.78 && gap > HALF && gap - 2 * HALF < quicker * ((m.x - f.x + 0.78) / 0.8 + 0.5) + 0.5) follow(gap - 2 * HALF, f.v, 0.8);
    }
    // However much they hurry, never into the one in front.
    v = Math.min(v, most);
    const near = rider && p.mode === 'with' && Math.abs(m.s - rider.s) < 16;
    m.v = Math.max(0, m.v + clamp(v - m.v, -3.2 * dt, (road ? (p.mode === 'with' ? clamp(1.7 + (near ? rider.v - m.v : 0) * 2.5, 1.7, 4.5) : hurried ? 2.6 : 1.3) : 1.6) * dt));
    // Never sideways into somebody who rides there already.
    for (const o of [...all, ...this.friends, ...(rider ? [rider] : [])]) if (o !== m && Math.abs(o.s - m.s) < (p.mode === 'leave' ? 3 : 2.3) + Math.max(0, (o.v - m.v) * Math.sign(m.s - o.s)) * 1.5 && Math.abs(o.x - m.x) > 0.45) x = o.x > m.x ? Math.min(x, Math.max(Math.min(m.x, 1), o.x - 0.98)) : Math.max(x, Math.min(m.x, o.x + 0.98));
    x = Math.min(x, room);
    // Nor to a car that is beside them, but no farther out while another one comes towards them.
    const met = vehicles.some((c) => c.dir < 0 && c.s - m.s > -8 && c.s - m.s < 70);
    if (m.x < 3 || m.x > this.yard.along - 0.6) for (const c of vehicles) {
      const z = sizes(c); if (c.dir < 0 || Math.abs(c.s - m.s) > z.len / 2 + 1.5 + Math.max(0, (c.v - m.v) * Math.sign(m.s - c.s)) * 0.8) continue;
      x = c.x < m.x ? Math.max(x, Math.min(m.x, c.x + z.wide / 2 + (m.x > 5 ? 0.8 : 0.95))) : Math.min(x, Math.max(met ? m.x : Math.min(m.x, -0.6), c.x - z.wide / 2 - 0.95));
    }
    const widest = road ? (along ? 1.25 : 0.95) : 1.7, slide = clamp((x - m.x) * 1.1, -widest, widest) * Math.max(clamp(m.v / 2.5, 0, 1), !road && m.still > 2.5 ? 0.25 : 0);
    m.drift += clamp(slide - m.drift, -2.5 * dt, 2.5 * dt);
  }

  /** What they do with legs, arms and head. */
  private body(m: Mate, v: number, dt: number, me: number, rider: Seen | null, all: readonly Other[]) {
    const off = m.s - me;
    m.still = m.v < 0.25 ? m.still + dt : 0;
    const rest = m.v < 0.25 && (m.still > 0.7 || m.rest > 0.5) ? 1 : 0;
    // Nobody climbs over a frame in the middle of the road.
    if (rest && m.rest === 0) m.way = m.look < 0.5 ? 1 : 0;
    m.rest += clamp(rest - m.rest, -dt / 0.9, dt / 0.8);
    m.turn += clamp(-m.turn, -0.5 * dt, 0.5 * dt) * clamp(m.v, 0, 1);
    effort(m, this.route.grade(m.s), v, dt, shelter(m, rider ? [rider, ...all] : all));
    manners(m, off, dt, this.random);
    if (m.rest > 0.5) glances(m, off, rider && rider.x, dt);
  }
}
