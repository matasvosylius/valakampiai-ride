/** Everyone the rider can meet on the loop, as the drawing code sees them. Distances are metres along the loop, `x` is metres right of the centre line as the rider sees it. */
import type { Cueing } from './cue';

interface Moving {
  /** Which of the drawn vehicles or people this is. */
  slot: number;
  /** +1 goes the rider's way, -1 comes the other way. */
  dir: 1 | -1;
  /** Middle of the vehicle, or midway between the wheels of a bike. */
  s: number;
  x: number;
  /** Speed in its own direction, never negative. */
  v: number;
  /** How fast it moves sideways, + = to the right as seen by the rider. */
  drift: number;
  /** 0 to 1, chosen anew for everyone who appears, so the look varies. */
  look: number;
  /** The friend whose computer drives it, or null if this one does. */
  from?: string | null;
}

/** The amateur teams of Vilnius that ride here. */
export const TEAMS = ['energus', 'siandien', 'colibri', 'topteam', 'kalve', 'blitz'] as const;
export type Team = (typeof TEAMS)[number];
export const TEAM_NAMES: Record<Team, string> = { energus: 'Energus Cycling', siandien: 'Šiandien lengvai', colibri: 'Colibri Cycling', topteam: 'Top Team Cycling', kalve: 'Atletų kalvė', blitz: 'BLITZ Cycling' };

/** Add riders at the end. Friends send the index of the chosen rider. */
export const WHO = ['own', 'vest', 'white', 'violet', 'teal'] as const;
export type Who = (typeof WHO)[number];
export const isWho = (w: unknown): w is Who => WHO.includes(w as Who);

export interface Vehicle extends Moving {
  /** A truck is one that carries logs, with a trailer. */
  kind: 'car' | 'bus' | 'truck';
  braking: boolean;
  /** The black BMW: an old diesel in the hands of somebody in a hurry. */
  diesel?: boolean;
  /** Buses: 0 shut, 1 wide open. */
  doors: number;
  /** Which indicator blinks, seen from the driver's seat: -1 left, 1 right. */
  signal: -1 | 0 | 1;
  /** Trucks: how often the horn has sounded, one more each time. */
  horns: number;
  /** Buses: what the display says, the number of the line first, such as "15 Turniškės". */
  sign: string;
}

export interface Cyclist extends Moving, Cueing {
  /** Watts and turns a minute; both 0 while coasting. */
  power: number;
  cadence: number;
  /** 0 = both hands on the bars, 1 = left arm up with an open palm. */
  wave: number;
  /** Where the head turns: -1 far to its own left, 1 far to its own right. */
  gaze: number;
  /** Whose kit they wear, or null for their own. */
  team: Team | null;
  /** Somebody who rides along from another computer: whom they ride as. */
  who?: Who | null;
  /** What every computer in a ride with friends knows them as. */
  id?: string;
  /** Who of the people in world/cyclists.ts plays them on the computer they come from, or -1. */
  as?: number;
  /** These riders pass on their own and never offer a group ride. */
  solo: 'tri' | 'rival' | null;
  /** 0 rides, 1 has stopped with a foot on the ground, and in which of the three ways: leaning on the bars, sitting up, or standing over the frame. */
  rest: number;
  way: 0 | 1 | 2;
  /** How far the bike points away from the road, radians, + = to their own right. */
  turn: number;
  /** Clears the nose: 0 not at all, then rising to 1 while it lasts. */
  blow: number;
}
