/**
 * A ride with friends as the game sees it: who is there, where they are just now, and what they hear about the rider here. Loaded only by those who
 * ride with friends (`import()` in src/main.ts), so that nobody else has to wait for it.
 */
import { MAP } from '../maps';
import type { Companion } from '../ride/company';
import type { Who } from '../ride/road-users';
import type { FriendRow, VoiceNow } from '../ui/types';
import { apart, Friend, worthTelling } from './friend';
import { browser, Meeting, type World } from './link';
import { writeRoad } from './road';
import { Shared } from './shared';
import { browserStudio, Voice, type Studio } from './voice';
import type { News, Place } from './wire';

export { open } from './link';
export { cleanName } from './wire';

/** Milliseconds between two looks at whether there is something to tell. */
const LOOK = 200;
/** Up to so many metres a friend can see what the rider sees, or soon will. Then they hear of the cars and cyclists here at every look, the others only so many seconds after the last time. */
const SEES = 1500, SELDOM = 1;
/** Whoever starts from a standstill loses as much on somebody riding along as they ride in so many seconds, both at the same watts. */
const LEAD = 8;

/** Between 0 and 1, always the same for the same friend: chooses the body, the kit and the bike of those who don't look like the figure they chose. */
const lookOf = (id: string) => parseInt(id.slice(0, 6), 16) / 0x1000000;

export class Friends {
  private readonly all = new Map<string, Friend>();
  private readonly slots: (string | null)[] = [];
  private readonly meeting: Meeting;
  private last: { news: News; at: number } | null = null;
  private readonly timer: ReturnType<typeof setInterval>;
  private over = false;
  private shown = 0;
  /** Who was in the ride already. */
  private before = new Set<string>();
  /** Somebody came, went, or changed; or the connection did. Also once a second, as they ride on. */
  onChange = () => {};
  /** Somebody has just come or gone. Whoever was there before the rider is not news. */
  onNews = (_what: 'came' | 'went', _name: string) => {};
  trouble: string | null = null;
  /** Talking to each other. */
  readonly voice: Voice;
  /** The cars and cyclists, which are the same for everybody in the ride. */
  private shared: Shared | null = null;
  private told = -Infinity;

  /** The way they ride has two ends and is no loop. */
  open = false;
  /** `self`: where the rider here is just now. `length`: metres round the loop. */
  constructor(readonly ride: string, key: string, private readonly name: string, private readonly length: number, private readonly self: () => Place, private readonly world: World = browser, studio: Studio = browserStudio) {
    this.voice = new Voice(studio);
    this.voice.onChange = () => this.onChange();
    this.meeting = new Meeting(ride, key, () => this.news(), {
      news: (id, news, age) => this.hear(id, news, age),
      gone: (id) => {
        const f = this.all.get(id);
        if (!f) return;
        this.all.delete(id);
        this.slots[this.slots.indexOf(id)] = null;
        this.shared?.gone(id);
        this.onNews('went', f.name);
        this.onChange();
      },
      road: (id, road, age, every) => this.shared?.hear(id, road, age, every),
      trouble: (text) => { this.trouble = text; this.onChange(); },
      line: (id, line) => this.voice.line(id, line),
    }, world);
    this.timer = setInterval(() => this.tell(), LOOK);
  }

  async join() { this.before = new Set(await this.meeting.join()); if (this.shared) this.shared.me = this.meeting.me; }
  /** From now on everybody in the ride has the same road. `paused`: whether the rider here has stopped the ride for a moment. `plays`: who in the picture is the cyclist with this place. */
  share(road: ConstructorParameters<typeof Shared>[0], paused: () => boolean, plays: (slot: number) => number) {
    if (this.shared || this.over) return;
    const s = this.shared = new Shared(road, MAP.id, () => this.now);
    s.me = this.meeting.me; s.plays = plays; s.rides = () => this.self().riding;
    const said = () => writeRoad(s.tell(paused()));
    this.meeting.road = () => (this.self().riding ? said() : null);
    this.says = said;
  }
  private says: (() => string) | null = null;
  /** What this browser is known as to the others. */
  get me() { return this.meeting.me; }
  leave(now = false) { if (this.over) return; this.over = true; this.shared?.close(); this.shared = null; clearInterval(this.timer); this.voice.leave(); this.meeting.leave(now); this.all.clear(); }
  wake() { this.meeting.wake(); }

  private get now() { return this.world.now() / 1000; }
  private news(): News { return { ...this.self(), name: this.name, bye: false, map: MAP.id }; }

  private hear(id: string, news: News, age: number) {
    let f = this.all.get(id);
    const before = f?.news, now = this.now;
    if (!f) {
      this.all.set(id, (f = new Friend(id, this.length, this.open)));
      const free = this.slots.indexOf(null);
      if (free < 0) this.slots.push(id); else this.slots[free] = id;
    }
    f.hear(news, age, now);
    if (!before && !this.before.has(id)) this.onNews('came', news.name);
    if (!before || before.name !== news.name || before.riding !== news.riding || before.map !== news.map) this.onChange();
  }

  /** Tells the others where the rider is, if they need to know. */
  private tell() {
    const news = this.news(), now = this.now;
    if (now - this.shown >= 1) { this.shown = now; this.onChange(); }
    if (worthTelling(this.last, news, now)) { this.last = { news, at: now }; this.meeting.tell(news); }
    this.tellRoad(news, now);
  }
  /** Tells them what belongs to this computer. */
  private tellRoad(news: News, now: number) {
    const { shared, says } = this;
    if (!shared || !says || !news.riding || !this.direct) return;
    const near = [...this.all.values()].some((f) => f.rides(now) && Math.abs(apart(news.s, f.s, this.length, this.open)) < SEES);
    if (!near && !shared.urgent && now - this.told < SELDOM) return;
    this.told = now;
    this.meeting.tellRoad(says());
  }

  /** Call it with every picture. */
  step(dt: number) { for (const f of this.all.values()) f.step(dt, this.now); }

  /** Those on the road, for somebody who goes the usual way, or `back` the other way round. */
  road(back: boolean): Companion[] {
    const out: Companion[] = [], now = this.now, seen = [this.self().who];
    for (const f of this.all.values()) {
      const n = f.news;
      if (!n) continue;
      // No two look the same: whoever was here first keeps the figure, the next one with it wears something else.
      const who = seen.includes(n.who) ? null : n.who;
      seen.push(n.who);
      if (!f.rides(now)) continue;
      const dir = (back ? -n.dir : n.dir) as 1 | -1;
      out.push({
        id: f.id, slot: this.slots.indexOf(f.id), dir, s: back ? this.length - f.s : f.s, x: back ? -n.x : n.x, v: f.v, turn: n.turn, power: n.power, cadence: n.cadence,
        rests: n.rests, waves: n.waves, blows: n.blows, team: null, who, look: lookOf(f.id),
      });
    }
    return out;
  }

  /** Everybody in the ride, from the one farthest ahead to the one farthest behind; `me` is null as long as the rider is not on the road. */
  rows(me: { s: number; back: boolean } | null): FriendRow[] {
    const now = this.now, rows = [...this.all.values()].map((f): FriendRow => {
      const n = f.news!, rides = f.rides(now), way = me?.back ? -1 : 1;
      return {
        id: f.id, name: f.name, power: n.power, gap: me && rides ? apart(me.s, f.s, this.length, this.open) * way : null,
        state: f.elsewhere ? 'elsewhere' : !n.riding ? 'waits' : !rides ? 'silent' : n.rests ? 'rests' : 'rides', towards: rides && n.dir !== way, s: rides ? f.s : null,
        talks: this.voice.talks(f.id), voice: this.meeting.voice(f.id),
      };
    });
    return rows.sort((a, b) => (b.gap ?? -1e6) - (a.gap ?? -1e6) || (a.name < b.name ? -1 : 1));
  }
  /** How the rider talks to them. */
  get talk(): VoiceNow { const { how, mic, problem, deaf } = this.voice; return { how, mic, problem, deaf }; }
  /** Whom the others ride as, or will once they start. */
  get figures(): Who[] { const mine = this.self().who; return [...this.all.values()].flatMap((f) => (f.news && f.news.who !== mine ? f.news.who : [])); }
  get count() { return this.all.size; }
  /** How many of them this browser talks to without the site in between. */
  get direct() { return [...this.all.keys()].filter((id) => this.meeting.direct(id)).length; }
  /** The name of whoever has this place among the companions. */
  nameOf(slot: number) { return this.all.get(this.slots[slot] ?? '')?.name ?? ''; }
  talksAt(slot: number) { return this.voice.talks(this.slots[slot] ?? ''); }

  /**
   * Where to start, `later` seconds from now, to ride along with whoever is on the road already: a little ahead of somebody who comes riding, so that
   * there is time to pick up speed, or behind those who still stand. Null if there is nobody.
   */
  beside(later: number): { s: number; name: string } | null {
    const now = this.now, there = [...this.all.values()].filter((f) => f.rides(now) && f.news!.dir > 0);
    if (!there.length) return null;
    // With most of them, if they are apart.
    const near = (f: Friend) => there.filter((o) => Math.abs(apart(f.s, o.s, this.length, this.open)) < 60), best = there.reduce((a, b) => (near(b).length > near(a).length ? b : a));
    const off = best.v > 2 ? best.v * (later + LEAD) : Math.min(...near(best).map((o) => apart(best.s, o.s, this.length, this.open))) - 3.5;
    return { s: this.open ? Math.max(0, best.s + off) : (((best.s + off) % this.length) + this.length) % this.length, name: best.name };
  }
}
