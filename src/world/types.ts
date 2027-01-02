import type * as THREE from 'three';
import type { Route } from '../ride/route';
import type { BrookData } from './brook';
import type { PatchOptions } from './environment';
import type { HouseFact } from './house-facts';
import type { Paving } from './paving';
import type { ReliefData } from './relief';
import type { Sky } from './sky';
import type { Near } from './heights';
import type { Tiles } from './tiles';

/** public/data/world.json, baked by tools/world.py. Horizontal positions are [east, north] metres from the route origin. */
export interface WorldMeta {
  half: number;
  step: number;
  inner: number;
  grid: number;
  hmin: number;
  hscale: number;
  sun: { azimuth: number; elevation: number };
  river: { level: number; rings: [number, number][][] };
  /** Lakes and ponds, each with a level of its own. */
  ponds?: { level: number; ring: [number, number][]; /** Of a river, whose water falls: how much higher than `level` it stands at each corner. */ falls?: number[] }[];
  decks?: Deck[];
  /** Rivers and brooks that the loop crosses, with beds of their own. */
  brooks?: BrookData[];
  /** Set where the ground, its light and its woods are kept in squares along the road (tools/loop/world.py). */
  tiles?: Tiles;
  /** On a large map only the land near the road has a point every `step` metres (near.bin); height.bin has every fourth of them everywhere. */
  near?: Near;
  /** Steps to a metre in trees.bin, 5 if nothing is said. */
  per?: number;
  /** Ditches, banks and small mounds close to the road, on the long loop. */
  relief?: ReliefData;
  /** p: footprint corners, h: wall height, z: lowest ground height (y), roof type, d: distance from the road, use: what the map says it is. */
  buildings: { p: [number, number][]; /** Its number, where this map was put together out of two (tools/loop/join.py). Otherwise its place in the list. */ i?: number; h: number; z: number; roof: 'gable' | 'flat'; d: number; use?: string; /** Noted by eye from the road, on the long loop. */ fact?: Partial<HouseFact>; /** Metres from the asphalt to where its plot begins, and whether something fences it off there. What that is, front.ts draws. */ yard?: [number, 0 | 1] }[];
  /** Metres from the centre line to the farther edge of the asphalt at each route point, then to the left and right edge. */
  roadHalf: number[];
  roadLeft: number[];
  roadRight: number[];
  /** [distance along the lap, street name], in order. */
  streets: [number, string][];
  lamps: number[];
  crossings: number[];
  /** Traffic islands in the ridden road: metres along it from and to, and how far right of the line their left and right edges are. */
  islands?: [from: number, to: number, left: number, right: number][];
  /** [distance along the lap, side (+1 left of travel, -1 right), name, metres from the asphalt to its sign where that was noted] */
  stops: [number, number, string, number?][];
  /** Those of the stops that have a shelter, a bench or a bin, where the map says so. */
  shelters?: number[];
  benches?: number[];
  bins?: number[];
  /** [distance along the lap, km/h from there on], where they are not those of Valakampiai (ride/traffic.ts). */
  limits?: [number, number][];
  /** Stretches of deep wood away from houses, where birds can be heard: [from, to]. */
  wild?: [number, number][];
  fences: { k: 'fence' | 'hedge' | 'wall'; p: [number, number][]; h?: number }[];
}

/**
 * A long bridge. p: its middle line as [east, north, height of the asphalt]; wide: all of it, railings and footways too; own: from where to where the road of the ride runs over it;
 * piers: metres from its beginning, and the colour of the railing, where somebody has seen them.
 */
export interface Deck { p: [number, number, number][]; wide: number; own?: [number, number]; piers?: number[]; rail?: string;
  /** Its railing has upright bars, not three level ones. */
  bars?: boolean;
  /** A guard rail along both sides of its asphalt. */
  guard?: boolean;
  /** Rows of four round columns under it, in metres along it. */
  columns?: number[];
  /** Trusses of steel between the road and the footways: metres from the middle, height in the middle of a span, how many spans or from where to where each of them goes, colour. */
  truss?: { off: number; high: number; spans: number | [number, number][]; colour: string } }

/**
 * Handed to every world builder.
 * World axes: x = east, y = up (metres above sea level), z = -north.
 */
export interface WorldContext {
  scene: THREE.Scene;
  renderer: THREE.WebGLRenderer;
  route: Route;
  /** The loop in the direction the rider goes just now: everybody on the road is placed along this one. */
  way: Route;
  /** The same for the cars, who keep to the road where the loop follows a path for bikes. */
  drive: Route;
  meta: WorldMeta;
  /** Where nothing grows because of a brook or a bridge over it. */
  bare?: (e: number, n: number) => boolean;
  /** Ground height (y) at east/north. */
  heightAt(east: number, north: number): number;
  /** Metres from the centre line to the edge of the asphalt at distance s: side +1 left, -1 right, 0 whichever is farther. */
  roadHalfAt(s: number, side?: number): number;
  /** Sharp outlines of streets, car parks, pavements and paths. */
  paving: Paving;
  /** Unit vector pointing at the sun. */
  sunDir: THREE.Vector3;
  /** The one sky every view shares. */
  sky: Sky;
  /** Adds haze and baked forest light. Call once on every lit material you create; returns the same material. */
  patch<M extends THREE.Material>(material: M, o?: PatchOptions): M;
  /** How near other riders must be to be drawn in full: 1 as usual, less on slower computers. */
  detail?: { value: number };
  /** Loads a texture from /assets, repeating, with the right colour space. */
  texture(url: string, kind: 'color' | 'data'): THREE.Texture;
}

/** What a world builder returns. update() is called every frame. */
export interface WorldPart {
  object: THREE.Object3D;
  update?(camera: THREE.PerspectiveCamera, dt: number, elapsed: number): void;
}
