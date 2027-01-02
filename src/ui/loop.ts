/** The loop, or the way from one place to another, drawn as a map and as a height profile, and workouts drawn as bars. */
import type { Route } from '../ride/route';
import type { Workout } from '../workouts/parse';
import { h, minutes, svg } from './dom';

/** A dot moved by transform alone. The element fills its parent, so percentages mean "share of the drawing". */
export class Marker {
  readonly el: HTMLElement;
  private x = -1;
  private y = -1;
  private shown = true;
  constructor(className: string) { this.el = h('div', { className: `marker ${className}` }, h('i')); }
  /** x and y are shares of the drawing, 0..1. */
  move(x: number, y: number) {
    const qx = Math.round(x * 2000);
    const qy = Math.round(y * 2000);
    if (qx === this.x && qy === this.y) return;
    this.x = qx;
    this.y = qy;
    this.el.style.transform = `translate(${qx / 20}%, ${qy / 20}%)`;
  }
  show(on: boolean) {
    if (on === this.shown) return;
    this.shown = on;
    this.el.hidden = !on;
  }
}

interface Section { name: string; from: number; to: number }

/** The loop drawn twice, as a map and as a height profile. Both are drawn once; only the markers move. */
export class LoopDrawing {
  readonly sections: Section[];
  private minX = Infinity; private maxN = -Infinity;
  private w = 0; private h = 0;
  private minZ = Infinity; private spanZ = 1;
  private readonly pad = 110;

  /** `beside`: the road of another map that the drawing has to have room for, metres east and north. */
  constructor(readonly route: Route, streets: [number, string][], private readonly beside: [x: number, n: number][] = []) {
    const { x, n, z } = route.data;
    let maxX = -Infinity, minN = Infinity, maxZ = -Infinity;
    for (let i = this.first; i < this.last; i++) {
      this.minX = Math.min(this.minX, x[i]!); maxX = Math.max(maxX, x[i]!);
      minN = Math.min(minN, n[i]!); this.maxN = Math.max(this.maxN, n[i]!);
      this.minZ = Math.min(this.minZ, z[i]!); maxZ = Math.max(maxZ, z[i]!);
    }
    for (const [e, o] of beside) { this.minX = Math.min(this.minX, e); maxX = Math.max(maxX, e); minN = Math.min(minN, o); this.maxN = Math.max(this.maxN, o); }
    this.w = maxX - this.minX + 2 * this.pad;
    this.h = this.maxN - minN + 2 * this.pad;
    this.spanZ = maxZ - this.minZ || 1;
    this.sections = streets.map(([from, name], i) => ({ name, from: Math.max(from, route.from), to: Math.min(streets[i + 1]?.[0] ?? route.length, route.to) })).filter((s) => s.to > s.from);
  }

  /** The points of the route from the first one that can be ridden to the last. */
  private get first() { return Math.floor(this.route.from / this.route.ds); }
  private get last() { return Math.min(this.route.count, Math.ceil(this.route.to / this.route.ds)); }
  /** How far along the drawing a place is, 0 to 1, and back. */
  share(s: number) { const { from, to } = this.route; return (s - from) / (to - from); }
  placeAt(u: number) { const { from, to } = this.route; return from + u * (to - from); }

  /** Place on the loop nearest to a point of the map drawing, given as shares 0..1. */
  nearest(u: number, v: number): number {
    const { x, n } = this.route.data, e = u * this.w + this.minX - this.pad, q = this.maxN + this.pad - v * this.h;
    let best = Infinity, at = 0;
    for (let i = this.first; i < this.last; i++) { const d = (x[i]! - e) ** 2 + (n[i]! - q) ** 2; if (d < best) { best = d; at = i; } }
    return at * this.route.ds;
  }

  streetAt(s: number): string {
    let name = '';
    for (const q of this.sections) if (s >= q.from) name = q.name;
    return name;
  }

  mapX = (x: number) => (x - this.minX + this.pad) / this.w;
  mapY = (n: number) => (this.maxN + this.pad - n) / this.h;
  profileY = (z: number) => 0.9 - 0.75 * ((z - this.minZ) / this.spanZ);

  /** Lowest and highest point of the lap, metres above sea level. */
  get range(): [number, number] { return [this.minZ, this.minZ + this.spanZ]; }

  climb(): number {
    // Height is sampled every 20 m so that survey noise does not count as climbing.
    let up = 0;
    const step = 20, { zero, lap } = this.route, end = zero + lap;
    for (let s = zero; s < end; s += step) up += Math.max(0, this.route.elevation(Math.min(s + step, end)) - this.route.elevation(s));
    return up;
  }

  private mapPath(from: number, to: number): string {
    let d = '';
    for (let s = from; ; s = Math.min(s + 8, to)) {
      const p = this.route.at(s);
      d += `${d ? 'L' : 'M'}${(this.mapX(p.x) * 1000).toFixed(1)} ${(this.mapY(p.n) * 1000).toFixed(1)}`;
      if (s >= to) return d;
    }
  }

  /** The top edge only, or closed down to the bottom to be filled. */
  private profilePath(from: number, to: number, closed = true): string {
    const x = (s: number) => (this.share(s) * 1000).toFixed(1);
    let d = closed ? `M${x(from)} 100` : '';
    for (let s = from; ; s = Math.min(s + 10, to)) {
      // elevation() wraps at the end of the lap, which is the same height as the start.
      d += `${d ? 'L' : 'M'}${x(s)} ${(this.profileY(this.route.elevation(s)) * 100).toFixed(2)}`;
      if (s >= to) return closed ? `${d}L${x(to)} 100Z` : d;
    }
  }

  private highlight(base: string, path: (from: number, to: number) => string) {
    const parts = new Map<string, string>();
    for (const s of this.sections) parts.set(s.name, (parts.get(s.name) ?? '') + path(s.from, s.to));
    const here = svg('path', { class: `${base} here`, d: '' });
    return { here, set: (street: string) => here.setAttribute('d', parts.get(street) ?? '') };
  }

  /** `start`: where laps begin. `own`: from where to where the road is not the same as that of the map beside. */
  map(start: number, own: [from: number, to: number] | null = null) {
    const { from, to, open } = this.route, full = own ? `${own[0] > from ? this.mapPath(from, own[0]) : ''}${this.mapPath(own[1], to)}` : `${this.mapPath(from, to)}${open ? '' : 'Z'}`;
    const other = this.beside.map(([x, n], i) => `${i ? 'L' : 'M'}${(this.mapX(x) * 1000).toFixed(1)} ${(this.mapY(n) * 1000).toFixed(1)}`).join('');
    const { here, set } = this.highlight('way', (a, b) => this.mapPath(a, b));
    /** The start line, drawn across the road. The drawing is stretched, so directions are stretched with it. */
    const across = (s: number) => {
      const p = this.route.at(s), x = this.mapX(p.x) * 1000, y = this.mapY(p.n) * 1000;
      const nx = (p.dn / this.w) * 1000 * 60, ny = (p.dx / this.h) * 1000 * 60;
      return `M${x - nx} ${y - ny}L${x + nx} ${y + ny}`;
    };
    const line = svg('path', { class: 'line', d: (open ?? [start]).map(across).join('') });
    const el = svg('svg', { viewBox: '0 0 1000 1000', preserveAspectRatio: 'none', 'aria-hidden': 'true' },
      ...(own ? [svg('path', { class: 'way other', d: other }), svg('path', { class: 'way own', d: this.mapPath(...own) })] : []), svg('path', { class: 'way', d: full }), here, line);
    const box = h('div', { className: 'map' });
    box.style.aspectRatio = `${this.w} / ${this.h}`;
    box.append(el);
    return { box, setStreet: set };
  }

  profile() {
    const { here, set } = this.highlight('ground', (a, b) => this.profilePath(a, b));
    const ticks = this.sections.slice(1)
      .map((s) => `M${(this.share(s.from) * 1000).toFixed(1)} 100V0`).join('');
    const box = h('div', { className: 'profile' });
    box.append(svg('svg', { viewBox: '0 0 1000 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' },
      svg('path', { class: 'ground', d: this.profilePath(this.route.from, this.route.to) }), here,
      svg('path', { class: 'ticks', d: ticks }), svg('path', { class: 'crest', d: this.profilePath(this.route.from, this.route.to, false) })));
    return { box, setStreet: set };
  }

  /**
   * Street names under the profile, at their real distances. Names that would collide drop to a second row.
   * Where even two rows are too few, as on a phone, the longer streets keep their names.
   */
  streetNames(): HTMLElement {
    const el = h('div', { className: 'streets', attrs: { 'aria-hidden': 'true' } });
    const names = this.sections.filter((s, i, all) => all.findIndex((o) => o.name === s.name) === i).map((s) => {
      const label = h('span', {}, s.name), at = this.share(s.from);
      el.append(label);
      return { label, at, metres: s.to - s.from, wide: 0 };
    });
    const longest = [...names].sort((a, b) => b.metres - a.metres);
    new ResizeObserver(() => {
      const width = el.clientWidth;
      if (!width) return;
      for (const s of names) { s.label.hidden = false; s.label.style.left = '0'; s.wide = s.label.offsetWidth; }
      // A street at the very end of the lap has its name end with it.
      const spots = longest.map((s) => { const from = Math.min(s.at * width, width - s.wide); return { from, to: from + s.wide + 10 }; });
      const rows = inRows(spots);
      longest.forEach((s, i) => { s.label.hidden = rows[i] === null; s.label.className = rows[i] ? 'low' : ''; s.label.style.left = `${spots[i]!.from.toFixed(1)}px`; });
    }).observe(el);
    return el;
  }
}

/** Metres before the end of a lap from which it is announced, and the seconds for which its beginning is. */
const NEAR = 500, FRESH = 8;
/** What there is to say about the line across the road: that a lap has begun there, or how far it is to its end. `returns`: they ride back to where it began. `ahead`: metres to go before the first lap. Else nothing. */
export function lapNews(lap: number, seconds: number, metres: number, length: number, returns = false, ahead = 0): string {
  const left = length - metres, tens = (m: number) => Math.max(10, Math.ceil(m / 10) * 10);
  if (ahead > 0) return `Lap ${lap} starts in ${ahead > 990 ? `${(ahead / 1000).toFixed(1)} km` : `${tens(ahead)} m`}`;
  if (returns) return metres <= NEAR ? `New lap in ${tens(metres)} m` : '';
  if (seconds < FRESH && metres < length / 2) return `Lap ${lap} starts`;
  return left > 0 && left <= NEAR ? `Lap ${lap} ends in ${tens(left)} m` : '';
}

/**
 * The same for a way with two ends. `metres`: from its first line, `length`: from line to line, `left`: to where the ride ends by itself. `untimed`: no clock runs, because they
 * have set off in the middle or are through. `on`: they have chosen to ride on over another road where this one ends.
 */
export function wayNews(seconds: number, metres: number, length: number, left: number, { returns = false, untimed = false, ahead = 0, on = false } = {}, keys = true): string {
  const tens = (m: number) => Math.max(10, Math.ceil(m / 10) * 10);
  if (ahead > 0) return `The start line is in ${ahead > 990 ? `${(ahead / 1000).toFixed(1)} km` : `${tens(ahead)} m`}`;
  if (returns) return metres <= NEAR ? `Back at the start line in ${tens(metres)} m` : '';
  if (!untimed && seconds < FRESH && metres < length / 2) return 'The clock is running';
  if (metres >= length) return left > 0 && !on ? `The ride ends in ${tens(left)} m${keys ? '. T turns round.' : ''}` : '';
  return length - metres <= NEAR ? `Finish in ${tens(length - metres)} m` : '';
}

/** Which of two rows each name goes to, or null where there is no room for it. The names that matter most come first. */
export function inRows(names: { from: number; to: number }[]): (0 | 1 | null)[] {
  let rows: (0 | 1 | null)[] = names.map(() => null);
  names.forEach((_, i) => {
    const next: typeof rows = names.map(() => null), ends = [-1, -1];
    for (const k of names.map((__, j) => j).filter((j) => j === i || rows[j] !== null).sort((a, b) => names[a]!.from - names[b]!.from)) {
      const row = ([0, 1] as const).find((r) => names[k]!.from >= ends[r]!);
      if (row === undefined) return;
      next[k] = row;
      ends[row] = names[k]!.to;
    }
    rows = next;
  });
  return rows;
}

/** Workout bars. Width is time, height is watts, a flat outline is free riding. */
export function workoutChart(w: Workout, ftp: number) {
  const top = Math.max(ftp * 1.1, ...w.segments.map((s) => Math.max(s.from ?? 0, s.to ?? 0))) * 1.04;
  const gap = w.duration * 0.0022;
  const y = (watts: number) => (100 - (watts / top) * 100).toFixed(1);
  const bars: string[] = [];
  let t = 0;
  let solid = '';
  let free = '';
  for (const s of w.segments) {
    const x0 = t;
    const x1 = t + s.duration - (s.duration > gap * 4 ? gap : 0);
    t += s.duration;
    const isFree = s.from === null || s.to === null;
    const d = isFree
      ? `M${x0} 100V${y(ftp * 0.5)}H${x1}V100Z`
      : `M${x0} 100L${x0} ${y(s.from!)}L${x1} ${y(s.to!)}L${x1} 100Z`;
    bars.push(d);
    if (isFree) free += d; else solid += d;
  }
  const now = svg('path', { class: 'now', d: '' });
  const ftpShare = 1 - ftp / top;
  const box = h('div', { className: 'chart', attrs: { role: 'img', 'aria-label': `${w.segments.length} intervals, ${minutes(w.duration)}` } });
  box.append(svg('svg', { viewBox: `0 0 ${w.duration} 100`, preserveAspectRatio: 'none', 'aria-hidden': 'true' },
    svg('path', { class: 'bars', d: solid }), svg('path', { class: 'free', d: free }), now,
    svg('path', { class: 'ftp', d: `M0 ${ftpShare * 100}H${w.duration}` })));
  return { box, ftpShare, setNow: (i: number) => now.setAttribute('d', bars[i] ?? '') };
}
