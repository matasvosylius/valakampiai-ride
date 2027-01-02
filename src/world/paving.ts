/**
 * Where the ground is paved. tools/streets.py bakes a picture whose pixels hold the distance to the nearest edge of
 * asphalt, footway and dirt track, so edges stay sharp and anything can ask how close it is to a street.
 */
import * as THREE from 'three';
import { mapFile } from '../maps';
import type { Front } from './front';
import type { Living } from './life';
import type { Mound, Stack } from './heaps';
import type { Made } from './made';
import type { Grave } from './graves';
import type { NameSign } from './names';
import type { Sculpture } from './sculptures';
import { Sheet, coarser, pixels, type Tiles } from './tiles';

/** Red-and-white posts, power poles, bays and so on: see tools/streets.py. Positions are [east, north]. */
export interface StreetData {
  x0: number; n1: number; step: number; w: number; h: number; range: number; /** Wide bare sand and gravel stays bare, but for its edges: everywhere, or in these squares of the file only. */ trodden?: boolean | number[];
  kerbs: [number, number][][];
  /** Raised pavements beside the loop: [from, to, side (+1 left), width, width at the far end, 1 if it is asphalt, 2 if crossroads.ts lays it]. */
  pavements: [number, number, number, number, number?, number?][];
  /** Raised pavement elsewhere, cut into pieces: corners as [east, north, east and north of the nearest asphalt], the slabs turned by `turn` degrees. */
  aprons: { turn: number; m: [number, number, number, number][][]; rim: [number, number, number, number][][] }[];
  /** A row or two of slabs that follows the kerb round a corner: points on the edge of the asphalt with the way out from it. */
  bands: { w: number; p: [number, number, number, number][] }[];
  /** Only in Kazlų Rūda, see crossroads.ts. Paving cut into small pieces: kind, angle of its pattern in degrees, a corner [east, north], and outlines in centimetres from there. */
  paved?: { k: number; a: number; o: [number, number]; p: number[][] }[];
  /** White lines on what is laid for sports: [e0, n0, e1, n1, width]. */
  courts?: [number, number, number, number, number][];
  /** Railway tracks that the loop crosses, a point every few metres: see railway.ts. */
  tracks?: [number, number][][];
  /** Thin concrete borders of pavements. */
  edging?: [number, number][][];
  /** Where a kerb is let into the ground: [east, north, half length]. */
  drops?: [number, number, number][];
  /** Manholes [east, north, radius] and drains [east, north, compass heading of the street]. */
  covers?: [number, number, number][];
  drains?: [number, number, number][];
  /** Grass kept short, as polygons. */
  lawns: [number, number][][];
  /** How many of the last of them somebody looks after, parks and cemeteries: no wild flower stands there. */
  tidy?: number;
  /** Signs at a place of their own: [east, north, compass heading they face, height, plates from the top]. */
  signs: [number, number, number, number, string[]][];
  /** Other things there: [east, north, compass heading they face, what, side of the road, colour]. */
  things: [number, number, number, string, number?, string?][];
  /** Only on the long loop: animals, bales and the like in its fields, from tools/loop/life.py. */
  life?: Living[];
  /** Only on the long loop: one-off things, put together from simple parts. */
  made?: Made[];
  /** Painted lines away from the loop's own centre line: [e0, n0, e1, n1, width, 1 for yellow, 2 for a tyre mark or 3 for fresher yellow]. */
  lines: [number, number, number, number, number, number?][];
  /** Give-way triangles: [east, north, way the tip points]. */
  teeth: [number, number, number, number][];
  /** Long hollow triangles on the loop: [distance, metres right of centre, +1 tip points along the ride]. */
  wedges: [number, number, number][];
  /** Lines and arrows on the loop, by distance and metres right of centre. */
  lanes: { s0: number; s1: number; x: number; w: number; dash?: [number, number] }[];
  arrows: [number, number, number, string][];
  /** Centre line of the loop from this distance on: 0 long gaps, 1 short gaps, 2 solid, 3 none. */
  centre: [number, number][];
  /** Speed humps on the loop: [middle, half length without the ramps, 1 if each lane has its checks on the far ramp only, 2 if there is red paint between the white squares]. */
  humps: [number, number, number?][];
  /** Where the loop goes over planks instead of asphalt: from, to, colour. */
  decks?: [number, number, string][];
  /** [east, north, nose east, nose north, taken] */
  bays: [number, number, number, number, number][];
  bollards: [number, number][];
  /** Bendable orange posts at the car-park bend. */
  flex: [number, number][];
  posts: [number, number][];
  /** Tall lamps with an arm to each side. */
  twins: [number, number][];
  /** The same between the two carriageways of a main road, higher: [east, north, height]. */
  masts?: [number, number, number, string?][];
  poles: { p: [number, number]; strut?: [number, number]; /** An A of two legs. */ legs?: 2; /** stub: of wood, bolted to a short foot of concrete. */ kind?: 'wood' | 'concrete' | 'stub'; /** Height and number of wires, if not 9.2 m and 4. */ high?: number; wires?: number; /** Old concrete, streaked by the rain. */ colour?: string; /** Compass heading its lamp faces. */ lamp?: number }[];
  wires: [number, number][];
  /** Only on the long loop: name posts at corners as [east, north, [way the blade points, name][]], lamps as [east, north, compass heading they face, kind], guard rails, and high-voltage lines as [thousands of volts, cables, pylons]. */
  corners?: [number, number, [number, number, string][]][];
  lamps?: [number, number, number, 'steel' | 'black' | 'concrete' | 'wood'][];
  rails?: [number, number][][];
  /** Lower rails between the road and the path beside it. */
  barriers?: [number, number][][];
  /** White lines along the edge of the road: [from, to, side, 1 solid or 2 dashed, where a bus pulls out]. */
  edges?: [number, number, number, number][];
  pylons?: [number, number, [number, number][]][];
  /** The road bridge at 2.67 km: start, direction, length, height of the asphalt, metres its middle lies right of that line. */
  /** Verges that are cut short: [from, to, side, metres from the asphalt]. */
  mown?: [number, number, number, number][];
  bridge?: { a: [number, number]; dir: [number, number]; len: number; top: number; shift: number };
  /** Only on the long loop: fences, hedges, drives and garden trees along the front of the yards. */
  front?: Front;
  /** Also only there: writing on shops and boards, carved figures, heaps, and stacks of wood. */
  names?: NameSign[];
  sculptures?: Sculpture[];
  mounds?: Mound[];
  stacks?: Stack[];
  /** The plots of a cemetery. */
  graves?: Grave[];
  /** State of the asphalt from this distance on: [distance, 0 fresh and dark to 1 old and pale, 0 perfect to 3 cracked and patched, metres of bare earth at its edges]. */
  asphalt?: [number, number, number, number][];
  /** Where the loop turns at a junction: from, to, and 1 where its own road bends with it. With 0 it goes from one road onto another, and has no paint and no wheel tracks of its own in between. */
  turns?: [number, number, number][];
  /** Set where the picture is kept in squares. */
  tiles?: Tiles;
}

export class Paving {
  private sheet: Sheet | null = null;
  private px: Uint8ClampedArray = new Uint8ClampedArray(0);
  private constructor(readonly info: StreetData, readonly image: HTMLImageElement) {
    for (const way of info.front?.drives ?? []) {
      const [half, a, b] = way, near = half + 4, cell = (v: number) => Math.floor(v / 16);
      for (let i = cell(Math.min(a[0], b[0]) - near); i <= cell(Math.max(a[0], b[0]) + near); i++) for (let j = cell(Math.min(a[1], b[1]) - near); j <= cell(Math.max(a[1], b[1]) + near); j++) { const key = i * 65536 + j, all = this.drives.get(key); if (all) all.push(way); else this.drives.set(key, [way]); }
    }
    if (info.tiles) this.sheet = new Sheet(info.tiles, image, [0, 1, 2]); else this.px = pixels(image);
  }

  static async load(): Promise<Paving> {
    const [info, image] = await Promise.all([
      fetch(mapFile('streets.json')).then((r) => { if (!r.ok) throw new Error(`Could not load the street map (${r.status})`); return r.json() as Promise<StreetData>; }),
      new THREE.ImageLoader().loadAsync(mapFile('streets.png')),
    ]);
    const { width, height } = image, fewer = info.w / width; // phones get a smaller copy
    Object.assign(info, { step: info.step * fewer, w: width, h: height, ...(info.tiles && { tiles: coarser(info.tiles, fewer) }) });
    return new Paving(info, image);
  }

  private read(e: number, n: number, ch: number): number {
    const { x0, n1, step, w, h, range } = this.info;
    if (this.sheet) return (this.sheet.smooth(e, n, ch, 0) / 255 - 0.5) * 2 * range;
    const u = (e - x0) / step - 0.5, v = (n1 - n) / step - 0.5, i = Math.floor(u), j = Math.floor(v);
    if (i < 0 || j < 0 || i >= w - 1 || j >= h - 1) return -range;
    const o = (j * w + i) * 4 + ch, fu = u - i, fv = v - j, p = this.px;
    const a = p[o]! + (p[o + 4]! - p[o]!) * fu, b = p[o + w * 4]! + (p[o + w * 4 + 4]! - p[o + w * 4]!) * fu;
    return ((a + (b - a) * fv) / 255 - 0.5) * 2 * range;
  }

  /** Metres to the nearest edge of asphalt or paved footway (the loop included): negative on it, at most 4. */
  gap(e: number, n: number): number { return Math.min(this.street(e, n), this.drive(e, n)); }
  /** Same, without the paved drives to the houses: those are not in the picture. */
  street(e: number, n: number): number { return -Math.max(this.read(e, n, 0), this.read(e, n, 1)); }
  private drive(e: number, n: number): number {
    let gap = 4;
    for (const [half, a, b] of this.drives.get(Math.floor(e / 16) * 65536 + Math.floor(n / 16)) ?? []) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, de = (b[0] - a[0]) / len, dn = (b[1] - a[1]) / len, x = e - a[0], y = n - a[1], t = x * de + y * dn, ends = Math.max(-t, t - len), sides = Math.abs(y * de - x * dn) - half;
      gap = Math.min(gap, ends > 0 && sides > 0 ? Math.hypot(ends, sides) : Math.max(ends, sides));
    }
    return gap;
  }
  /** The paved drives by squares of 16 m, each also in those it is near to. */
  private drives = new Map<number, Front['drives']>();
  /** Same, asphalt only. */
  asphaltGap(e: number, n: number): number { return -this.read(e, n, 0); }
  /** Does a kerb stand between this place, `off` metres from the asphalt, and the road? */
  kerbed(e: number, n: number, off: number): boolean {
    const cell = (x: number, y: number) => Math.floor(x) * 100003 + Math.floor(y);
    if (!this.stones) {
      this.stones = new Set();
      for (const line of this.info.kerbs) for (let i = 1; i < line.length; i++) {
        const [a, b] = line[i - 1]!, [c, d] = line[i]!, steps = Math.max(1, Math.ceil(Math.hypot(c - a, d - b) / 0.7));
        for (let k = 0; k <= steps; k++) this.stones.add(cell(a + ((c - a) * k) / steps, b + ((d - b) * k) / steps));
      }
    }
    const reach = Math.ceil(off + 0.3);
    for (let i = -reach; i <= reach; i++) for (let j = -reach; j <= reach; j++) if (Math.hypot(i, j) <= off + 1 && this.stones.has(cell(e + i, n + j))) return true;
    return false;
  }
  private stones: Set<number> | null = null;
  /** Same as `gap`, for dirt paths and gravel tracks. */
  dirtGap(e: number, n: number): number { return -this.read(e, n, 2); }
}
