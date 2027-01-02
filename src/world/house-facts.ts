/**
 * What the houses beside the loop look like in real life: general traits noted by eye from street-level views
 * (2026, 2024 and, on the southern half of Vaidilutės g., 2012). Shapes and positions come from OpenStreetMap.
 * Houses that are not listed were hidden by trees, blurred at someone's request, or built after the last visit;
 * buildings.ts invents those from the same local mix.
 */
import { inValakampiai } from '../maps';

export type RoofKind = 'gable' | 'halfhip' | 'hip' | 'mansard' | 'flat' | 'slab' | /** Half a barrel from the ground up, as the hangars of the old collective farms: doors and bands of glass in its ends. */ 'arch';
export type Look = 'villa' | 'eighties' | 'modern' | 'cottage' | 'shed' | 'institution' | 'block';
/**
 * mesh: welded panels on a concrete base. pillars: rendered pillars with mesh between them. timber: brown pickets.
 * slats: dark horizontal boards. screen: tall raw upright laths. iron: black bars. hedge: clipped green wall.
 */
export type FenceKind = 'mesh' | 'pillars' | 'timber' | 'slats' | 'screen' | 'iron' | 'hedge' | 'none';

export interface HouseFact {
  /** Average of the footprint's corners, rounded: [east, north]. */
  at: [number, number];
  /** clear: most of a side was in view. partly: glimpsed between trees, so some traits are still guesses. */
  seen: 'clear' | 'partly';
  look?: Look;
  storeys?: number;
  /** Rooms under the roof. */
  attic?: boolean;
  storeyHeight?: number;
  /** Stays as noted on a house of several wings too: a gable then has one over each of them. */
  roof?: RoofKind;
  cover?: 'clay' | 'slate' | 'sheet' | 'thatch';
  /** Tint over the roof picture for tiles, plain colour for sheet metal. */
  roofColour?: string;
  pitch?: number;
  wall?: 'plaster' | 'brick' | 'timber';
  colour?: string;
  /** Boards laid level instead of upright. */
  level?: boolean;
  frames?: string;
  /** Second material: the top storey, the ground floor, the gables, brick fields between pale piers, or upright stripes over the whole height (between the `boxes`, if there are any). */
  accent?: { on: 'top' | 'base' | 'attic' | 'piers' | 'bands' | 'columns'; wall: 'plaster' | 'brick' | 'timber'; colour: string; /** The stripes themselves, on the wall with the `boxes`: from and to in metres from its left end. */ at?: [number, number][] };
  /** Glazed balconies that stand out from a block like boxes, one above the other: at every how many windows, from which storey (0 the ground floor), and their colour. On walls that face the way `on` says (compass), or on all long ones. */
  boxes?: { every?: number; from?: number; colour?: string; on?: number; /** Instead of `every`: their middles in metres from the left end of that wall, for who stands before it, and how wide they are. */ at?: number[]; wide?: number };
  /** Single walls that differ from the rest, each named by its middle [east, north]: another material (on all of it, or `from` one place to another), no windows but those listed, its own stacks of `boxes`. Metres count from the wall's left end, for who stands before it, and up from the floor. */
  faces?: { at: [number, number]; wall?: 'plaster' | 'brick' | 'timber'; colour?: string; from?: [number, number]; blind?: boolean; windows?: [middle: number, sill: number, width: number, height: number][]; boxes?: number[]; /** Loggias one above the other in every storey, let into the wall behind a parapet of boards or sheet (`rails`): from and to, and on the ground floor maybe the middle of a door. */ loggias?: [from: number, to: number, door?: number][] }[];
  /** The foundation, and what closes off the loggias, one colour or another. */
  plinth?: string;
  rails?: string[];
  /** Pale fields around and below the windows. */
  panels?: string;
  /** small: little ones high up, far apart, as a cowshed has them. church: one row of high ones over the whole wall, on a high wall also small ones below them, those of a tower at its top, on a high one in two storeys; only a part with a `porch` has a door. */
  windows?: 'tall' | 'ribbon' | 'wide' | 'small' | 'church';
  extras?: ('dormers' | 'rooflights' | 'bays' | 'beams' | 'tower' | 'towers' | 'loggias' | 'garage' | 'porch' | 'veranda' | 'balcony' | 'chimney2' | /** An arched window in the gable of a wing. */ 'arched' | /** A cross on the ridge, at the end nearer to the road, or in the middle of a hipped roof. */ 'cross' | 'church' | 'panels' | 'hall' | /** A hall with doors for lorries in its long walls. A shop, whose front a plan has built, has only one: at the free end of the front or round that corner. */ 'docks' | /** Upright ribs of render between the windows, from the ground to the roof, and brown tiles between them along its edge. */ 'ribs')[];
  /** Compass directions that a wall without windows faces; a short one keeps a single window at its left end. */
  blind?: number[];
  parapet?: number;
  /** Metres from the lowest ground at the house up to its floor. For big houses in flat towns: the hill that the map of heights has under them is the house itself. */
  over?: number;
  /** A place [east, north] in front of the front door, or false where no door can be seen. */
  door?: [number, number] | false;
  fence?: FenceKind;
  /** The ridge runs along the shorter side. */
  turn?: boolean;
  /** [east, north] of the end where the tower or the cross stands, if it is not the one nearer to the road. */
  end?: [number, number];
  /** What grows along the front. */
  front?: 'thuja' | 'hedge' | 'pines' | 'lawn' | 'wood';
}

export const HOUSE_FACTS: HouseFact[] = [
  // ---- Svajonių g.
  { at: [-167, 748], seen: 'clear', look: 'institution', storeys: 1, storeyHeight: 3.7, parapet: 1.15, roof: 'flat', wall: 'timber', colour: '#8d8477', level: true, frames: '#22302b', windows: 'ribbon', fence: 'none', front: 'lawn' },
  { at: [-207, 729], seen: 'clear', look: 'institution', storeys: 3, storeyHeight: 3.2, roof: 'hip', cover: 'sheet', roofColour: '#5d666b', pitch: 17, wall: 'plaster', colour: '#dedbd2', frames: '#dcdad4', accent: { on: 'piers', wall: 'brick', colour: '#8d6558' }, fence: 'mesh', front: 'lawn' },
  { at: [-258, 718], seen: 'partly', look: 'institution', storeys: 4, storeyHeight: 2.9, roof: 'flat', wall: 'plaster', colour: '#b9b3a6', frames: '#e2e0da', extras: ['loggias'], fence: 'none', front: 'wood' },
  { at: [-503, 670], seen: 'partly', look: 'institution', storeys: 3, storeyHeight: 3, roof: 'hip', cover: 'slate', roofColour: '#8b8984', pitch: 27, wall: 'plaster', colour: '#d9d3c6', frames: '#e6e4de', extras: ['dormers'], fence: 'iron', front: 'hedge' },
  { at: [-680, 708], seen: 'clear', look: 'modern', storeys: 2, storeyHeight: 3.6, roof: 'flat', parapet: 0.25, wall: 'timber', colour: '#8d8172', frames: '#6b5a48', accent: { on: 'base', wall: 'timber', colour: '#5f5347' }, windows: 'tall', extras: ['bays'], blind: [193], fence: 'none', front: 'lawn' },
  // ---- Lizdeikos g.
  { at: [509, -879], seen: 'partly', look: 'villa', storeys: 1, attic: true, storeyHeight: 2.9, roof: 'gable', cover: 'sheet', roofColour: '#3a3d42', pitch: 45, wall: 'plaster', colour: '#e6e3db', frames: '#e8e6e0', fence: 'none', front: 'wood' },
  { at: [502, -899], seen: 'partly', look: 'shed', storeys: 1, storeyHeight: 2.6, roof: 'gable', cover: 'slate', roofColour: '#8a857c', pitch: 24, wall: 'timber', colour: '#6d5b49', frames: '#6a6358', fence: 'none', front: 'wood' },
  // ---- Vaidilutės g.
  { at: [-827, 191], seen: 'partly', look: 'institution', storeys: 2, storeyHeight: 3.3, roof: 'hip', cover: 'sheet', roofColour: '#85898a', pitch: 14, wall: 'plaster', colour: '#d8d5cb', frames: '#e4e2dc', accent: { on: 'bands', wall: 'plaster', colour: '#6a6660' }, fence: 'iron', front: 'lawn' },
  { at: [-788, -12], seen: 'partly', look: 'institution', storeys: 2, storeyHeight: 3.3, roof: 'hip', cover: 'slate', roofColour: '#77777b', pitch: 26, wall: 'plaster', colour: '#dfdcd4', frames: '#e4e2dc', extras: ['tower', 'dormers'], fence: 'iron', front: 'lawn' },
  { at: [-667, -39], seen: 'clear', look: 'eighties', storeys: 1, attic: true, roof: 'halfhip', cover: 'thatch', roofColour: '#463c32', pitch: 50, wall: 'timber', colour: '#5c4637', frames: '#b08d3e', extras: ['rooflights'], fence: 'none', front: 'lawn' },
  { at: [-665, -19], seen: 'partly', look: 'cottage', storeys: 1, storeyHeight: 2.9, roof: 'gable', cover: 'slate', roofColour: '#8b7f74', pitch: 32, wall: 'timber', colour: '#6b5747', frames: '#e2dfd6', windows: 'wide', fence: 'none', front: 'lawn' },
  { at: [-730, -144], seen: 'partly', look: 'modern', storeys: 2, storeyHeight: 3.1, roof: 'flat', wall: 'plaster', colour: '#e9e8e3', frames: '#2c2e31', windows: 'wide', fence: 'mesh', front: 'wood' },
  { at: [-719, -178], seen: 'clear', look: 'villa', storeys: 2, storeyHeight: 3.1, roof: 'hip', cover: 'slate', roofColour: '#77777a', pitch: 24, wall: 'plaster', colour: '#c3b5a0', frames: '#3a2f28', accent: { on: 'piers', wall: 'brick', colour: '#5d4a40' }, extras: ['garage'], fence: 'pillars', front: 'thuja' },
  { at: [-702, -200], seen: 'clear', look: 'villa', storeys: 2, storeyHeight: 3.3, roof: 'hip', cover: 'slate', roofColour: '#6d6c6e', pitch: 22, wall: 'brick', colour: '#7d5c50', frames: '#ece8dc', panels: '#ddd5c2', windows: 'tall', fence: 'hedge', front: 'pines' },
  { at: [-685, -223], seen: 'clear', look: 'modern', storeys: 2, storeyHeight: 3, roof: 'flat', wall: 'brick', colour: '#66504a', frames: '#e2e0da', windows: 'tall', fence: 'hedge', front: 'pines' },
  { at: [-628, -175], seen: 'clear', look: 'eighties', storeys: 1, attic: true, roof: 'halfhip', cover: 'clay', roofColour: '#8a6a60', pitch: 46, wall: 'brick', colour: '#a5886a', frames: '#5a3f2c', extras: ['rooflights'], fence: 'none', front: 'wood' },
  { at: [-618, -196], seen: 'clear', look: 'shed', storeys: 1, roof: 'flat', wall: 'plaster', colour: '#d8c9a0', frames: '#d8d6cf', fence: 'none' },
  { at: [-593, -190], seen: 'partly', look: 'shed', storeys: 1, roof: 'flat', wall: 'plaster', colour: '#b8b6b0', extras: ['garage'], fence: 'none' },
  { at: [-621, -219], seen: 'clear', look: 'villa', storeys: 2, storeyHeight: 3.1, roof: 'hip', cover: 'slate', roofColour: '#66666b', pitch: 28, wall: 'plaster', colour: '#cdbba2', frames: '#3b2f29', extras: ['dormers'], windows: 'tall', fence: 'mesh', front: 'lawn' },
  { at: [-595, -248], seen: 'partly', look: 'modern', storeys: 1, storeyHeight: 3.6, roof: 'slab', wall: 'timber', colour: '#5a3a30', frames: '#2c2622', windows: 'wide', fence: 'none', front: 'pines' },
  { at: [-473, -468], seen: 'partly', look: 'cottage', storeys: 2, storeyHeight: 2.7, roof: 'gable', cover: 'slate', roofColour: '#8c8078', pitch: 26, wall: 'plaster', colour: '#e4d6b8', frames: '#3a2a20', extras: ['beams'], fence: 'none', front: 'wood' },
  // ---- Valakupių g.
  { at: [720, 30], seen: 'clear', look: 'cottage', storeys: 1, attic: true, roof: 'mansard', cover: 'slate', roofColour: '#a3a3a3', wall: 'timber', colour: '#e3e3de', level: true, frames: '#e9e8e4', extras: ['dormers'], fence: 'none', front: 'wood' },
  { at: [734, -367], seen: 'partly', look: 'modern', storeys: 2, storeyHeight: 3.1, roof: 'flat', wall: 'plaster', colour: '#cfcdc7', frames: '#2c2e31', accent: { on: 'top', wall: 'timber', colour: '#54565a' }, windows: 'wide', fence: 'mesh', front: 'wood' },
  { at: [755, -534], seen: 'clear', look: 'modern', storeys: 2, storeyHeight: 2.9, roof: 'slab', wall: 'brick', colour: '#6f6660', frames: '#2c2e31', accent: { on: 'top', wall: 'timber', colour: '#8a4630' }, fence: 'timber', front: 'wood' },
  { at: [810, -656], seen: 'clear', look: 'modern', storeys: 2, storeyHeight: 2.9, roof: 'gable', cover: 'sheet', roofColour: '#3a3d41', pitch: 42, wall: 'timber', colour: '#43474b', frames: '#26282a', windows: 'wide', fence: 'slats', front: 'lawn' },
  { at: [785, -704], seen: 'partly', look: 'modern', storeys: 2, storeyHeight: 2.9, roof: 'gable', cover: 'sheet', roofColour: '#3a3d41', pitch: 38, wall: 'plaster', colour: '#54585c', frames: '#26282a', fence: 'slats', front: 'wood' },
];

/** The same along the loop from Kazlų Rūda, for the few buildings everybody remembers. */
const LANDMARKS: HouseFact[] = [
  // The wooden church of Bagotoji, see church.ts.
  { at: [-4553, -2069], seen: 'clear', look: 'institution', extras: ['church'], fence: 'none', front: 'lawn' },
  // The furniture factory: long dark walls of sheet metal.
  ...([[4238, -2725], [4018, -2718], [3989, -2782], [3671, -2715]] as const).map(([e, n]): HouseFact => ({ at: [e, n], seen: 'clear', look: 'shed', storeys: 1, storeyHeight: 9.5, roof: 'flat', parapet: 0.4, wall: 'timber', colour: '#2b313b', blind: [0, 60, 120, 180, 240, 300], fence: 'none', front: 'lawn' })),
];
const byPlace = new Map(inValakampiai(HOUSE_FACTS, LANDMARKS).map((f) => [`${f.at[0]},${f.at[1]}`, f]));

/** Facts for a footprint, found by the rounded average of its corners. */
const ROUND = [0, 60, 120, 180, 240, 300];
/**
 * What the map says a building is for tells most of its looks: blocks of flats, halls of sheet metal, the long white-brick barns of the old
 * farms. `n`: any number that belongs to the building, so that not all of a kind look the same.
 */
export function byUse(use: string, area: number, n: number): Omit<HouseFact, 'at' | 'seen'> | undefined {
  const one = <T>(list: readonly T[]) => list[n % list.length]!, open = { fence: 'none', front: 'lawn' } as const;
  switch (use) {
    case 'apartments': return n % 3
      ? { look: 'block', roof: 'flat', wall: 'brick', colour: one(['#d6cfbd', '#cbbd9f', '#d9d4c6']), frames: '#eceae4', ...(n % 2 ? { extras: ['loggias'] } : {}), ...open }
      : { look: 'block', roof: 'flat', wall: 'plaster', colour: one(['#ddd3bd', '#cfc9bb', '#d8c4a0']), frames: '#eceae4', ...open };
    case 'industrial': return { look: 'shed', storeys: 1, storeyHeight: area > 5000 ? 9.5 : area > 1500 ? 7 : 5, roof: 'flat', parapet: 0.3, cover: 'sheet', wall: 'timber', colour: one(['#a9aeb0', '#b9bbb8', '#9aa3a8']), blind: ROUND, ...open };
    case 'hall': return { look: 'institution', storeys: area > 900 ? 2 : 1, storeyHeight: 3.4, roof: 'flat', wall: n % 4 ? 'brick' : 'plaster', colour: one(['#d3ccba', '#c9bb9f', '#d8d2c4']), frames: '#e9e7e0', ...open };
    case 'garages': return { look: 'shed', storeys: 1, storeyHeight: 2.5, roof: 'flat', wall: 'brick', colour: '#cfc8b6', blind: ROUND, ...open };
    case 'barn': return { look: 'shed', storeys: 1, storeyHeight: 3.3, roof: 'gable', cover: 'slate', roofColour: one(['#8d8a84', '#97938b', '#84827d']), pitch: 22, wall: 'brick', colour: one(['#d5cfbf', '#cdc4b0', '#d9d3c6']), ...open };
    case 'greenhouse': return { look: 'shed', storeys: 1, storeyHeight: 1.9, roof: 'gable', cover: 'sheet', roofColour: '#cfd8d6', pitch: 26, wall: 'plaster', colour: '#d3dcd9', blind: ROUND, ...open };
    case 'school': return { look: 'institution', storeyHeight: 3.3, roof: 'flat', wall: n % 2 ? 'plaster' : 'brick', colour: one(['#dcd3bf', '#d2cab8']), frames: '#eceae4', windows: 'tall', ...open };
    case 'commercial': return area < 200 ? undefined : { look: 'institution', storeys: 1, storeyHeight: 5.2, roof: 'flat', parapet: 0.7, wall: 'plaster', colour: '#c3c5c4', frames: '#33373a', windows: 'ribbon', ...open };
    case 'church': return { look: 'institution', storeys: 1, storeyHeight: 7, roof: 'gable', cover: 'sheet', roofColour: '#6b6f70', pitch: 44, wall: 'plaster', colour: '#e4dfd2', frames: '#d9d5c9', windows: 'tall', extras: ['towers'], ...open };
    default: return undefined;
  }
}

/** `noted`: what world.json says about this very house, on the long loop. */
export function factFor(p: readonly (readonly [number, number])[], use?: string, area = 0, noted?: Partial<HouseFact>): HouseFact | undefined {
  const e = p.reduce((s, q) => s + q[0], 0) / p.length, n = p.reduce((s, q) => s + q[1], 0) / p.length;
  for (const de of [0, -1, 1]) for (const dn of [0, -1, 1]) {
    const f = byPlace.get(`${Math.round(e) + de},${Math.round(n) + dn}`);
    if (f) return noted ? { ...f, ...noted } : f;
  }
  const at: [number, number] = [Math.round(e), Math.round(n)], kind = use && byUse(use, area, Math.abs(at[0] * 7 + at[1]));
  // A fence of its own is not drawn there: what stands along the road is noted apart from the houses.
  return kind || noted ? { at, seen: 'partly', ...kind, ...noted } : undefined;
}
