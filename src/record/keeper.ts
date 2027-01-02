/**
 * Writes the ride down in the rider's own browser while it goes on, so that a crash, a reload or a closed page doesn't lose it. Every few seconds the
 * shelf gets the new samples and, together with them, how the ride stands. Whatever goes wrong here, the ride goes on as if there were no shelf.
 */
import type { Session, Written } from '../ride/session';
import { PARTS } from '../board/compare';
import type { Sample } from './fit';

/** Goes up whenever a ride is written down differently. Rides with another number are left alone. */
export const FORMAT = 1;
/** Seconds on the move below which a ride is not worth keeping. */
export const WORTH = 60;
/** Seconds between two times it is written down, and at most, if the shelf is full or out of order. */
const EVERY = 5, LONGEST = 300;
const LOCK = 'valakampiai-ride:', FIRST = 'valakampiai';

/** What else belongs to the ride. */
export interface Beside {
  /** Its metres are among the rider's own already, see board/ridden.ts. */
  counted: boolean;
  /** The watts of a rider on the keyboard, or null on a trainer. */
  keys: number | null;
  /** Points for greeting. */
  won: number; greeted: number;
}
export interface Head extends Beside {
  format: number; id: string;
  /** When it was written down, Unix milliseconds. */
  at: number;
  /** So many samples belong to it. */
  count: number;
  ride: Written;
  /** Which road it was on, unless it was the first map. */
  map?: string;
}
/** Samples from number `from` on. */
export interface Piece { id: string; from: number; samples: Sample[] }
export interface Shelf { write(head: Head, piece: Piece): Promise<void>; heads(): Promise<unknown[]>; pieces(id: string): Promise<unknown[]>; remove(id: string): Promise<void> }
/** A ride on the shelf, and how many of its samples are safe there. */
export interface Given { id: string; safe: number }
/** A ride that was not finished, with all its samples. */
export interface Kept extends Head { samples: Sample[] }
/** The browser's own locks. They are gone together with the tab, however it ends. */
export type Locks = Pick<LockManager, 'request' | 'query'>;

const number = (...all: unknown[]) => all.every((n) => typeof n === 'number' && Number.isFinite(n));
const list = (a: unknown): a is unknown[] => Array.isArray(a);
const none = (x: unknown, or: (x: any) => boolean) => x === null || or(x);

/** Whether this can be read. It may come from another version of the game, or be damaged. */
function readable(x: unknown): x is Head {
  const h = x as Head | null, r = h?.ride;
  if (h?.format !== FORMAT || !r || typeof h.id !== 'string') return false;
  return number(h.at, h.count, h.won, h.greeted, r.distance, r.elapsed, r.riding, r.ascent, r.top, r.base, r.lapFrom, r.lapStart, r.work, r.ghostLead, r.riderKg, r.bikeKg)
    && none(h.keys, number) && none(r.ghost, number) && none(r.erg, number)
    && list(r.laps) && number(...r.laps) && list(r.parts) && r.parts.length === PARTS && number(...r.parts)
    && list(r.marks) && r.marks.every((m) => number(m?.start, m?.end))
    && (r.came === undefined || (list(r.came) && r.came.every((c) => typeof c?.loop === 'string' && number(c.laps))))
    && none(r.best, (b) => number(b.seconds, b.watts) && list(b.parts) && number(...b.parts))
    && none(r.workout, (w) => number(w.duration) && list(w.segments) && w.segments.length > 0 && w.segments.every((s: any) => number(s?.duration) && none(s.from, number) && none(s.to, number)));
}
/** Puts the pieces together, or null if one is missing. Two may overlap: then the later one is right. */
function whole(count: number, pieces: Piece[]): Sample[] | null {
  const all: Sample[] = [];
  for (const { from, samples } of pieces.sort((a, b) => a.from - b.from)) {
    if (!(from <= all.length) || !list(samples)) return null;
    all.length = from;
    for (const s of samples) { if (!s || !number(s.time, s.lat, s.lon, s.ele, s.distance, s.speed, s.power, s.cadence) || !none(s.heartRate, number)) return null; all.push(s); }
  }
  return count > 1 && all.length >= count ? all.slice(0, count) : null;
}

export class Keeper {
  /** The ride that is written down just now, how many of its samples are safe, and how far it had got by then. */
  private id: string | null = null;
  private safe = 0;
  private far = 0;
  /** When it was last tried, by the clock of the page in seconds and by the calendar, and when to try again. */
  private last = 0;
  private at = 0;
  private wait = EVERY;
  private free = () => {};

  /** Without locks nobody could tell whether a ride still goes on in another tab, so then nothing is kept. */
  /** `map`: rides from another road wait there. */
  constructor(private readonly shelf: Shelf, private readonly locks: Locks | undefined, private readonly map = FIRST) {}

  /** A new ride begins. */
  begin() {
    this.leave();
    if (!this.locks) return;
    this.id = crypto.randomUUID();
    this.safe = 0;
    this.wait = EVERY;
    void this.hold(this.id);
  }

  /** The ride is on the shelf, and can be continued after the page was closed. */
  get keeps() { return this.id !== null && this.safe > 0; }
  /** `now`: seconds. */
  due(now: number) { return this.id !== null && now - this.last >= this.wait; }

  /** Returns at once; the browser writes by itself. What didn't get there goes with the next piece. */
  write(session: Session, beside: Beside, now: number) {
    const { id, safe } = this, { samples, distance } = session, count = samples.length;
    this.last = now;
    if (!id || session.riding < WORTH || (count === safe && distance === this.far)) return;
    this.at = Date.now();
    this.shelf.write({ ...beside, format: FORMAT, id, at: this.at, count, ride: session.written(), ...(this.map === FIRST ? {} : { map: this.map }) }, { id, from: safe, samples: samples.slice(safe) }).then(
      () => { if (this.id === id) { this.safe = Math.max(this.safe, count); this.far = distance; this.wait = EVERY; } },
      () => { if (this.id === id) this.wait = Math.min(LONGEST, this.wait * 2); });
  }

  /** The last unfinished ride that can be read and doesn't go on in another tab, or null. */
  look() { return this.newest(true); }
  /** The same from another road, where it can be continued. */
  elsewhere() { return this.newest(false); }
  private async newest(here: boolean): Promise<Kept | null> {
    try {
      if (!this.locks) return null;
      const busy = new Set((await this.locks.query()).held?.map((l) => l.name)), heads = (await this.shelf.heads()).filter(readable).filter((h) => ((h.map ?? FIRST) === this.map) === here).sort((a, b) => b.at - a.at);
      for (const head of heads) {
        const samples = busy.has(LOCK + head.id) ? null : whole(head.count, await this.shelf.pieces(head.id) as Piece[]);
        if (samples) return { ...head, samples };
      }
    } catch { /* then there is none */ }
    return null;
  }

  /** Goes on with a ride from `look`, as it stands by now. Null if another tab was quicker. */
  async take(id: string): Promise<Kept | null> {
    this.leave();
    if (!(await this.hold(id))) return null;
    try {
      const head = (await this.shelf.heads()).filter(readable).find((h) => h.id === id), samples = head && whole(head.count, await this.shelf.pieces(id) as Piece[]);
      if (samples) { Object.assign(this, { id, safe: samples.length, far: head.ride.distance, wait: EVERY, at: head.at }); return { ...head, samples }; }
    } catch { /* it stays where it is */ }
    this.free();
    return null;
  }

  /** Another page of the game writes the ride down from here on, see `adopt`. Null if there is none to write down. */
  give(): Given | null { const { id, safe } = this; this.leave(); return id === null ? null : { id, safe }; }
  /** Goes on writing down a ride that another page has just given away. */
  async adopt({ id, safe }: Given): Promise<void> {
    this.leave();
    if (!this.locks) return;
    Object.assign(this, { id, safe, far: -1, wait: EVERY });
    // The other page may need a moment to let go of it.
    for (let tries = 0; tries < 20 && this.id === id; tries++) { if (await this.hold(id)) return; await new Promise((r) => setTimeout(r, 100)); }
  }

  /** The rider has the ride somewhere else now, or doesn't want it. */
  async drop() {
    const { id } = this;
    this.id = null;
    if (id) await this.shelf.remove(id).catch(() => { /* then it is offered once more */ });
    this.free();
  }
  /** No more is written down of this ride, and what there is stays. */
  private leave() { this.id = null; this.free(); }

  /** The page leaves the screen, perhaps for good. The browser may still keep it for the way back, and then it must not stand in the way of a new one. */
  rest() { this.free(); }
  /** The browser has brought the page back, with the ride in it. */
  async wake() {
    const { id } = this;
    if (!id) return;
    try {
      if (await this.hold(id)) {
        const head = (await this.shelf.heads() as Partial<Head>[]).find((h) => h.id === id);
        if (head ? head.at! <= this.at : !this.safe) return;
        this.free();
      }
    } catch { /* as below */ }
    // It went on elsewhere in the meantime.
    if (this.id === id) this.id = null;
  }

  /** So that no other tab takes this ride, for as long as this one is there. */
  private hold(id: string): Promise<boolean> {
    return new Promise((got) => {
      this.locks!.request(LOCK + id, { ifAvailable: true }, (lock) => { got(!!lock); return lock ? new Promise<void>((free) => { this.free = free; }) : undefined; }).catch(() => got(false));
    });
  }
}
