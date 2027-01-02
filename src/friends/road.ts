/**
 * The message about the cars and cyclists that belong to a computer, see shared.ts: a few hundred characters, five times a second to friends who are
 * near. Like everything that comes from somebody else's computer it is checked before the game uses it. A page from before there was such a message
 * takes it for nonsense and leaves it alone.
 */
import { STATES } from '../ride/packs';
import { PLANS } from '../ride/plans';
import { TEAMS } from '../ride/road-users';
import type { CarNews, PartyNews, PlanName, RiderNews, RoadNews } from './shared';

const KIND = 'road', VERSION = 1;
/** Characters, and more of each than any computer has of its own. As much fits into the letterbox (MOST_ROAD in server/friends.mjs). */
const LONGEST = 5000, MOST_CARS = 16, MOST_PARTIES = 24, MOST_RIDERS = 6;
const MAPS = ['valakampiai', 'ruda', 'bezdonys', 'ruda-plus', 'treniruociu'] as const, KINDS = ['car', 'bus', 'truck'] as const, SOLO = [null, 'tri', 'rival'] as const, CUES = [null, 'elbow', 'fingers', 'sweep'] as const, PLAN = Object.keys(PLANS) as PlanName[];
/** The look decides on paint and body by this many steps (world/cars.ts), so it has to arrive to the last of them. */
const LOOKS = 2 ** 31;
const round = (v: number, places = 2) => { const k = 10 ** places; return Math.round(v * k) / k; };
const lookOut = (look: number) => Math.floor(look * LOOKS).toString(36), lookIn = (n: number) => (n + 0.5) / LOOKS;
/** Yes or no, packed into one number, the first one lowest. */
const pack = (...on: boolean[]) => on.reduce((sum, b, i) => sum + (b ? 2 ** i : 0), 0);

export const isRoad = (raw: unknown): raw is string => typeof raw === 'string' && raw.startsWith(`["${KIND}"`);

export function writeRoad({ map, n, live, cars, parties }: RoadNews): string {
  return JSON.stringify([KIND, VERSION, MAPS.indexOf(map), n, live ? 1 : 0,
    cars.map((c) => [c.id, c.hand, KINDS.indexOf(c.kind), pack(c.dir < 0, c.braking, c.passing, c.waits, c.diesel), c.signal, lookOut(c.look), round(c.s), round(c.x), round(c.v), round(c.drift), round(c.mood, 3), c.horns, ...(c.bus ? [c.bus.line, round(c.bus.start, 1), c.bus.stop, round(c.bus.halt, 1), round(c.bus.doors)] : [])]),
    parties.map((p) => [p.id, p.hand, STATES.indexOf(p.state), PLAN.indexOf(p.plan), p.riders.map((r) => [
      r.id, pack(r.dir < 0, r.rests, r.friendly, r.waves, r.blows), r.team ? TEAMS.indexOf(r.team) : -1, SOLO.indexOf(r.solo), r.way, CUES.indexOf(r.cue), r.as, lookOut(r.look),
      round(r.s), round(r.x), round(r.v), round(r.drift), round(r.pace, 1), Math.round(r.power), Math.round(r.cadence), round(r.turn),
    ])]),
  ]);
}

/** Thrown for anything that no such game has written. */
class Nonsense extends Error {}
const list = (v: unknown, least: number, most = least): unknown[] => { if (!Array.isArray(v) || v.length < least || v.length > most) throw new Nonsense(); return v; };
const number = (v: unknown, least: number, most: number): number => { if (typeof v !== 'number' || !(v >= least && v <= most)) throw new Nonsense(); return v; };
const whole = (v: unknown, least: number, most: number): number => { if (!Number.isInteger(v)) throw new Nonsense(); return number(v, least, most); };
const one = <T>(of: readonly T[], v: unknown): T => of[whole(v, 0, of.length - 1)]!;
const name = (v: unknown): string => { if (typeof v !== 'string' || !/^[0-9a-z]{4,14}$/.test(v)) throw new Nonsense(); return v; };
const look = (v: unknown): number => { if (typeof v !== 'string' || !/^[0-9a-z]{1,6}$/.test(v)) throw new Nonsense(); return lookIn(whole(parseInt(v, 36), 0, LOOKS - 1)); };
const bits = (v: unknown, n: number): boolean[] => { const sum = whole(v, 0, 2 ** n - 1); return Array.from({ length: n }, (_, i) => (sum & (1 << i)) !== 0); };
const moves = ([s, x, v, drift]: unknown[]) => ({ s: number(s, 0, 100_000), x: number(x, -40, 40), v: number(v, 0, 40), drift: number(drift, -6, 6) });

function readCar(raw: unknown): CarNews {
  const a = list(raw, 12, 17), kind = one(KINDS, a[2]), [back, braking, passing, waits, diesel] = bits(a[3], 5) as [boolean, boolean, boolean, boolean, boolean];
  if (a.length !== (kind === 'bus' ? 17 : 12)) throw new Nonsense();
  return {
    id: name(a[0]), hand: whole(a[1], 0, 1e6), kind, dir: back ? -1 : 1, braking, passing, waits, diesel, signal: whole(a[4], -1, 1) as -1 | 0 | 1, look: look(a[5]), ...moves(a.slice(6, 10)), mood: number(a[10], 0.5, 2), horns: whole(a[11], 0, 1e4),
    bus: kind === 'bus' ? { line: whole(a[12], 0, 9), start: number(a[13], -1e4, 1e4), stop: whole(a[14], 0, 40), halt: number(a[15], 0, 600), doors: number(a[16], 0, 1) } : null,
  };
}
function readRider(raw: unknown): RiderNews {
  const a = list(raw, 16), [back, rests, friendly, waves, blows] = bits(a[1], 5) as [boolean, boolean, boolean, boolean, boolean], team = whole(a[2], -1, TEAMS.length - 1);
  return {
    id: name(a[0]), dir: back ? -1 : 1, rests, friendly, waves, blows, team: team < 0 ? null : TEAMS[team]!, solo: one(SOLO, a[3]), way: whole(a[4], 0, 2) as 0 | 1 | 2, cue: one(CUES, a[5]), as: whole(a[6], -1, 200), look: look(a[7]),
    ...moves(a.slice(8, 12)), pace: number(a[12], 0, 25), power: number(a[13], 0, 2500), cadence: number(a[14], 0, 250), turn: number(a[15], -4, 4),
  };
}
function readParty(raw: unknown): PartyNews {
  const a = list(raw, 5), riders = list(a[4], 1, MOST_RIDERS).map(readRider);
  // Whoever rides together goes the same way.
  if (riders.some((r) => r.dir !== riders[0]!.dir)) throw new Nonsense();
  return { id: name(a[0]), hand: whole(a[1], 0, 1e6), state: one(STATES, a[2]), plan: one(PLAN, a[3]), riders };
}

/** Null for anything that isn't such a message. */
export function readRoad(raw: unknown): RoadNews | null {
  if (!isRoad(raw) || raw.length > LONGEST) return null;
  try {
    const a = list(JSON.parse(raw), 7);
    if (a[1] !== VERSION) return null;
    const cars = list(a[5], 0, MOST_CARS).map(readCar), parties = list(a[6], 0, MOST_PARTIES).map(readParty), ids = [...cars.map((c) => c.id), ...parties.flatMap((p) => p.riders.map((r) => r.id))];
    if (new Set(ids).size !== ids.length || new Set(parties.map((p) => p.id)).size !== parties.length) return null;
    return { map: one(MAPS, a[2]), n: whole(a[3], 1, 1e9), live: whole(a[4], 0, 1) === 1, cars, parties };
  } catch { return null; }
}
