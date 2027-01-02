/**
 * Another map while somebody rides: a second page of the game, inside this one and out of sight. The browser gives it a process of its own (Document-Isolation-Policy,
 * see vercel.json), so it can take half a minute to grow its forest without a hitch here. That begins on the start page already, so that nobody ever waits for it. Once
 * the rider chooses the road of the other map the whole ride goes over to it, and the page it came from waits underneath in case they come back. The two only ever send
 * each other words.
 */
import { MAP, type MapId } from '../maps';
import { INSIDE, SIDE } from './inside';
import type { Handed as Pictures } from '../record/picture';
import type { Path } from './crossing';
import type { Given } from '../record/keeper';
import type { Handed, Lapping, Session } from '../ride/session';
import type { Passed } from '../ride/traffic';
import type { Nose } from '../ride/nose';
import type { Saddle } from '../ride/saddle';
import type { Settled } from '../cameras';
import type { Reading, SimSettings } from '../trainer/codec';
import type { TrainerState } from '../trainer/types';
import type { Shown } from '../ui/types';

/** Where the ride goes on: about how many metres along the other map's lap, the place itself, and which way round they ride there. */
export interface Place {
  about: number;
  at: [lat: number, lon: number];
  back: boolean;
  /** They come over a road that the other map doesn't have, in this direction, east and north. From `at` a line leads straight over the junction to `about`. */
  from?: [dx: number, dn: number];
}
/** What moves in the picture just now. While the one page fades into the other both have to show the same, down to the pedals. */
export interface Moment {
  /** When that was: milliseconds, as every page counts them. */
  sent: number;
  /** Wind and light, see World.air. The rider's legs and wheels, see Rider.moves. */
  air: [number, number];
  legs: number[] | null;
  lean: number;
  drift: number;
  palm: { left: number; up: number; to: number | null; gaze: number };
  saddle: Partial<Saddle>;
  nose: Partial<Nose>;
  camera: Settled;
}
/** A ride on its way to the other map, with everything that belongs to it. */
export interface Handover extends Place {
  ride: Handed;
  lap: Lapping;
  road: Passed;
  kept: Given | null;
  counted: boolean;
  keyed: number;
  won: number;
  greeted: number;
  /** The fastest lap on each map that they have ridden on this ride. */
  bests: Partial<Record<MapId, Session['best']>>;
  /** The trainer, or the watts of a rider on the keyboard. */
  trainer: { name: string; protocol: string; state: TrainerState } | number;
  moment: Moment;
  muted: boolean;
  pictures: Pictures;
  shown: Shown;
  /** How finely the pictures are drawn on this computer, see World.go. */
  step: number;
}

export type Word =
  /** The page inside has begun, `apart` if it has a process of its own. It is there. */
  | { is: 'here'; apart: boolean } | { is: 'ready' } | { is: 'failed' }
  /** The road that only the map of this page has, for the small map of the other one. */
  | { is: 'way'; way: [lat: number, lon: number][] }
  /** Get everything ready that can be seen from there. That is done, and so runs the line that leads there straight over a junction. Take the ride. It can be seen by now. */
  | { is: 'near'; place: Place; step: number } | { is: 'rest' } | { is: 'set'; path: Path | null } | { is: 'ride'; over: Handover } | { is: 'drawn' }
  /** It took too long, so the ride goes on where it was. */
  | { is: 'stay' }
  /** The page inside was loaded anew after a ride: nobody comes, so it shows its start page. */
  | { is: 'alone' }
  /** What the trainer and the heart rate strap say, which only the outer page can hear, and what the trainer shall do. */
  | { is: 'reading'; reading: Reading } | { is: 'trainer'; state: TrainerState; note?: string } | { is: 'heart'; bpm: number | null }
  | { is: 'grade'; sim: SimSettings } | { is: 'watts'; watts: number } | { is: 'unplug' }
  /** Go to this address, the whole window. */
  | { is: 'open'; url: string };

interface About { userAgentData?: { brands?: { brand: string; version: string }[] }; deviceMemory?: number }
/** Since about this version Chrome tells 16 GB from 8. Before, 8 was the most it said. */
const TELLS = 147;
/**
 * Can this browser do it at all? Only those with the engine of Chrome know how to give a page a process. Two maps take about 5 GB, those on the graphics card included, and one takes 3:
 * phones don't have that, and a computer with 8 GB would begin to stutter in the middle of the ride.
 */
export function able(phone: boolean, about: About | undefined = typeof navigator === 'undefined' ? undefined : (navigator as About)): boolean {
  if (phone || !about?.userAgentData) return false;
  const version = Number(about.userAgentData.brands?.find((b) => b.brand === 'Chromium')?.version ?? 0);
  return (about.deviceMemory ?? 8) >= (version >= TELLS ? 16 : 8);
}

export class Link {
  /** The other page: not there, on its way, there, or it can't be had in this browser. */
  state: 'none' | 'loads' | 'ready' | 'no' = INSIDE ? 'ready' : 'none';
  /** Which map it shows. */
  map: MapId | null = null;
  private frame: HTMLIFrameElement | null = null;

  constructor(hear: (w: Word) => void) {
    addEventListener('message', (e: MessageEvent<Word>) => {
      if (e.origin !== location.origin || !e.source || e.source !== this.other) return;
      const w = e.data;
      if (w.is === 'here' && !w.apart) { this.close(); this.state = 'no'; }
      else if (w.is === 'here') this.state = 'loads'; // also once more, after a ride that ended there
      else if (w.is === 'ready') this.state = 'ready';
      else if (w.is === 'failed') { this.close(); this.state = 'no'; }
      hear(w);
    });
  }

  private get other(): Window | null { return INSIDE ? window.parent : this.frame?.contentWindow ?? null; }
  say(w: Word) { this.other?.postMessage(w, location.origin); }

  /** Loads that map out of sight. */
  open(map: MapId) {
    if (INSIDE || this.map === map || this.state === 'no') return;
    this.close();
    this.map = map;
    this.state = 'loads';
    const f = this.frame = document.createElement('iframe');
    f.id = 'side';
    f.title = 'The other road';
    f.allow = 'autoplay; bluetooth; fullscreen; microphone; screen-wake-lock';
    // Nobody can get into it, not even with Tab, before it is in sight.
    f.inert = true;
    f.src = `${location.pathname}?map=${map}&${SIDE}=1`;
    document.body.append(f);
  }
  private close() { this.frame?.remove(); this.frame = null; this.map = null; this.state = 'none'; }

  /** The ride is about to go over. A page that isn't on the screen at all gets one picture a second from the browser, so until then it is there, too faint for anybody to see. */
  soon(on: boolean) { this.frame?.classList.toggle('soon', on); }

  /** Brings the page inside into sight, or puts it away again. It fades, so that nobody sees the one follow the other. */
  show(on: boolean) {
    const f = this.frame;
    if (!f) return;
    f.classList.toggle('on', on);
    f.inert = !on;
    // The keys go to the page that is in sight.
    if (on) f.focus(); else { f.blur(); window.focus(); }
    history.replaceState(history.state, '', `${location.pathname}?map=${on ? this.map : MAP.id}`);
  }
}
