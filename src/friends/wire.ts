/**
 * The one message friends send each other, about 80 characters: who they are and where they ride. Whatever arrives comes from somebody else's
 * computer, so everything in it is checked before the game uses it. Places are given as the map counts them, whichever way anybody rides:
 * `s` metres past the start line, `x` metres right of the centre line for somebody who rides the usual way.
 */
import type { MapId } from '../maps';
import { WHO, type Who } from '../ride/road-users';

/** Where somebody is and what they do. */
export interface Place {
  /** On the road, and not on the start page or looking at the ride they have finished. */
  riding: boolean;
  s: number;
  x: number;
  /** Metres a second along the road, the way they go. Less than 0 only for a moment while they turn round. */
  v: number;
  dir: 1 | -1;
  /** How far round the bike is while they turn, radians to the left. */
  turn: number;
  power: number;
  cadence: number;
  /** Stands with a foot on the ground: a pause, a break, or simply no watts. */
  rests: boolean;
  waves: boolean;
  blows: boolean;
  /** Whom they ride as. */
  who: Who;
}
export interface News extends Place {
  name: string;
  /** Their last word: they leave the ride. */
  bye: boolean;
  /** The map they are on. Metres mean nothing on another one. */
  map: MapId;
}
/** For finding out how old a message is: the sender's clock, the last clock they have heard from here, and how long ago. All in milliseconds. */
export interface Stamp { t: number; echo: number; held: number }

const VERSION = 1, LONGEST = 400;
/** Every map but the first has a bit of its own. */
const ELSEWHERE = ['ruda', 'bezdonys', 'ruda-plus', 'treniruociu'] as const satisfies readonly MapId[];
/**
 * The first six are as old as the game. New ones go at the end: a page still open from before a map was added takes no message with a bit it doesn't
 * know (SPAN), so it leaves out whoever rides there, instead of showing them on the wrong road.
 */
const BITS = ['riding', 'back', 'rests', 'waves', 'blows', 'bye', ...ELSEWHERE] as const;
const round = (v: number, places: number) => { const k = 10 ** places; return Math.round(v * k) / k; };

export function write(n: News, { t, echo, held }: Stamp): string {
  const on = { ...n, back: n.dir < 0, ruda: n.map === 'ruda', bezdonys: n.map === 'bezdonys', 'ruda-plus': n.map === 'ruda-plus', treniruociu: n.map === 'treniruociu' }, bits = BITS.reduce((sum, b, i) => sum + (on[b] ? 2 ** i : 0), 0);
  return JSON.stringify([VERSION, Math.round(t), Math.round(echo), Math.round(held), bits, round(n.s, 2), round(n.x, 2), round(n.v, 2), round(n.turn, 2), Math.round(n.power), Math.round(n.cadence), WHO.indexOf(n.who), n.name]);
}

/** What a name may be: the same rule as for the leaderboard (`cleanName` in server/board.mjs). Null if nothing is left of it. */
export function cleanName(given: unknown): string | null {
  if (typeof given !== 'string') return null;
  const name = given.normalize('NFC').replace(/[^\p{L}\p{M}\p{N} .'’_-]/gu, '').replace(/\s+/g, ' ').trim(), long = [...name].length;
  return long >= 2 && long <= 20 && /[\p{L}\p{N}]/u.test(name) && !/www\.|\.(com|lt|net|org|io|ru)\b/i.test(name) ? name : null;
}

/** Least and most of each number, in the order in which they are written. */
const SPAN: [number, number][] = [[0, 1e13], [0, 1e13], [0, 1e9], [0, 2 ** BITS.length - 1], [0, 100_000], [-6, 6], [-6, 34], [-0.1, 3.3], [0, 2500], [0, 250], [0, WHO.length - 1]];

/** Null for anything that isn't such a message, or says something nobody on a bike can do. */
export function read(raw: unknown): { news: News; stamp: Stamp } | null {
  if (typeof raw !== 'string' || raw.length > LONGEST) return null;
  let m: unknown;
  try { m = JSON.parse(raw); } catch { return null; }
  if (!Array.isArray(m) || m.length !== SPAN.length + 2 || m[0] !== VERSION) return null;
  const n = m.slice(1, -1) as number[], name = cleanName(m.at(-1));
  if (!name || !n.every((v, i) => typeof v === 'number' && v >= SPAN[i]![0] && v <= SPAN[i]![1])) return null;
  const [t, echo, held, bits, s, x, v, turn, power, cadence, who] = n as [number, number, number, number, number, number, number, number, number, number, number];
  if (!Number.isInteger(bits) || !Number.isInteger(who)) return null;
  const on = (b: (typeof BITS)[number]) => (bits & (1 << BITS.indexOf(b))) !== 0, maps = ELSEWHERE.filter(on);
  // Nobody is in two places at once.
  if (maps.length > 1) return null;
  return { news: { name, riding: on('riding'), rests: on('rests'), waves: on('waves'), blows: on('blows'), bye: on('bye'), map: maps[0] ?? 'valakampiai', dir: on('back') ? -1 : 1, s, x, v, turn, power, cadence, who: WHO[who]! }, stamp: { t, echo, held } };
}
