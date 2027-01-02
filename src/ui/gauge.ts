/** What the watts mean, and the training of a group: the zone bar, the plan as a row of blocks, and who rides where. */
import type { Plan } from '../ride/plans';
import { clamp, h } from './dom';
import { Marker } from './loop';

/** Training zones, each up to this share of the FTP. */
export const ZONES = [
  { to: 0.55, name: 'Recovery' }, { to: 0.75, name: 'Endurance' }, { to: 0.9, name: 'Tempo' },
  { to: 1.05, name: 'Threshold' }, { to: 1.2, name: 'VO₂ max' }, { to: Infinity, name: 'Sprint' },
] as const;
/** The bar ends at this share of the FTP. */
const TOP = 1.5;

/**
 * The watts as bike computers show them: the mean of the last three seconds. Nobody pushes evenly, and the watts of the moment
 * jump with every stroke. Only for the screen: the speed, the record and the leaderboard take the watts as they come.
 */
export class RecentWatts {
  static readonly SPAN = 3000;
  /** One for every picture, enough for 240 a second. */
  private readonly at = new Float64Array(1024).fill(-Infinity);
  private readonly watts = new Float32Array(1024);
  private head = 0;

  /** `now` in milliseconds. */
  add(now: number, watts: number) {
    this.at[this.head] = now;
    this.watts[this.head] = watts;
    this.head = (this.head + 1) % this.at.length;
  }
  mean(now: number): number {
    let sum = 0, n = 0;
    for (let i = 0; i < this.at.length; i++) if (now - this.at[i]! < RecentWatts.SPAN) { sum += this.watts[i]!; n++; }
    return n ? sum / n : 0;
  }
  clear() { this.at.fill(-Infinity); }
  /** The last seconds, for the page that goes on with the ride: how long ago, and how many watts. */
  handed(now: number): [ago: number, watts: number][] { return [...this.at].map((t, i): [number, number] => [now - t, this.watts[i]!]).filter(([ago]) => ago < RecentWatts.SPAN).sort((a, b) => b[0] - a[0]); }
}

/** The numbers of the moment as they stand on the screen, rounded: watts, rpm and km/h. The computer on the handlebar shows the same ones. */
export interface Readings { watts: number; cadence: number; speed: number }
/** `was` as long as they are the same. `speed` in m/s. */
export function readings(was: Readings, watts: number, cadence: number, speed: number): Readings {
  const is = { watts: Math.round(watts), cadence: Math.round(cadence), speed: Math.round(speed * 36) / 10 };
  return is.watts === was.watts && is.cadence === was.cadence && is.speed === was.speed ? was : is;
}

export type Way = '' | 'more' | 'less';

/**
 * Which way to go with the watts. A little off is fine, more so upwards, and an arrow that shows stays until the rider is nearly
 * there: at the edge it would come and go with every stroke.
 */
export class Aim {
  /** While the trainer holds the watts it needs this long to get there by itself. */
  static readonly PATIENCE = 6000;
  private shown: Way = '';
  private wanted: Way = '';
  private since = 0;

  /** `now` in milliseconds; `goal` is null while there is nothing to hold. */
  tell(now: number, watts: number, goal: number | null, held = false): Way {
    const off = goal === null ? 0 : watts - goal, band = (least: number, share: number) => Math.max(least, share * (goal ?? 0));
    const way: Way = off < -(this.shown === 'more' ? band(5, 0.04) : band(8, 0.08)) ? 'more' : off > (this.shown === 'less' ? band(8, 0.08) : band(12, 0.12)) ? 'less' : '';
    if (way !== this.wanted) { this.wanted = way; this.since = now; }
    if (way === '' || !held || now - this.since >= Aim.PATIENCE) this.shown = way;
    else if (way !== this.shown) this.shown = '';
    return this.shown;
  }
  clear() { this.shown = this.wanted = ''; }
}

/** 0 for zone 1, 5 for zone 6. */
export function zoneOf(share: number): number { return ZONES.findIndex((z) => share < z.to); }

/** A bar of all zones with a needle for the watts of now, and a bracket round those to hold. */
export class ZoneBar {
  readonly name = h('b', { className: 'zone-name' });
  readonly el: HTMLElement;
  private readonly parts: HTMLElement[];
  private readonly needle = new Marker('watt');
  private readonly aim = h('i', { className: 'hold', hidden: true });
  private zone = -1;
  private held = '';

  constructor() {
    let from = 0;
    this.parts = ZONES.map(({ to }, i) => {
      const part = h('i', { className: `z${i + 1}` }), end = Math.min(to, TOP);
      part.style.flexGrow = String(end - from);
      from = end;
      return part;
    });
    this.el = h('div', { className: 'zones', attrs: { 'aria-hidden': 'true' } }, h('div', { className: 'zone-bar' }, ...this.parts), this.aim, this.needle.el);
  }

  set(watts: number, ftp: number, hold: number | null) {
    const share = watts / ftp, zone = zoneOf(share);
    this.needle.move(clamp(share / TOP, 0, 1), 0);
    if (zone !== this.zone) {
      this.parts[this.zone]?.classList.remove('on');
      this.parts[zone]!.classList.add('on');
      this.zone = zone;
      this.name.textContent = `Z${zone + 1}`;
      this.name.title = ZONES[zone]!.name;
      this.name.setAttribute('aria-label', `Zone ${zone + 1}, ${ZONES[zone]!.name}`);
    }
    const held = hold === null ? '' : `${hold}/${ftp}`;
    if (held === this.held) return;
    this.held = held;
    this.aim.hidden = hold === null;
    if (hold === null) return;
    // As wide as the watts may waver without anybody losing a wheel.
    const from = clamp((hold * 0.95) / ftp / TOP, 0, 0.97), to = clamp((hold * 1.07) / ftp / TOP, from + 0.03, 1);
    this.aim.style.left = `${from * 100}%`;
    this.aim.style.width = `${(to - from) * 100}%`;
  }
}

/** The blocks of a training: as wide as they are long, as high as they are hard, in the colour of their zone. */
export class PlanBar {
  readonly el = h('div', { className: 'blocks', attrs: { 'aria-hidden': 'true' } });
  private readonly cursor = new Marker('line');
  private plan: Plan | null = null;
  private total = 1;
  set(plan: Plan, clock: number) {
    if (plan !== this.plan) {
      this.plan = plan;
      this.total = plan.blocks.reduce((a, b) => a + b.seconds, 0);
      this.el.replaceChildren(...plan.blocks.map((b) => {
        const el = h('i', { className: `z${zoneOf(b.share) + 1}` });
        el.style.flexGrow = String(b.seconds);
        el.style.height = `${clamp(b.share / 1.2, 0.2, 1) * 100}%`;
        return el;
      }), this.cursor.el);
    }
    this.cursor.move(clamp(clock / this.total, 0, 1), 0);
  }
}

/** Metres shown before and behind the rider. */
const REACH = 24;
/** The rider in the middle of a line, with the others where they are before and behind. */
export class Bunched {
  readonly el: HTMLElement;
  private readonly dots = [0, 1, 2, 3].map(() => new Marker('mate'));
  constructor() {
    const me = new Marker('rider');
    me.move(0.5, 0.5);
    this.el = h('div', { className: 'bunched', attrs: { 'aria-hidden': 'true' } }, ...this.dots.map((d) => d.el), me.el);
  }
  set(others: number[]) {
    this.dots.forEach((d, i) => {
      const off = others[i];
      d.show(off !== undefined);
      if (off !== undefined) d.move(0.5 + clamp(off / REACH, -1, 1) / 2, 0.5);
    });
  }
}
