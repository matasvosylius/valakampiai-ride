/**
 * Where the ground is paved. tools/streets.py bakes a picture whose pixels hold the distance to the nearest edge of
 * asphalt, footway and dirt track, so edges stay sharp and anything can ask how close it is to a street.
 */
import * as THREE from 'three';

/** Red-and-white posts, power poles, bays and so on: see tools/streets.py. Positions are [east, north]. */
export interface StreetData {
  x0: number; n1: number; step: number; w: number; h: number; range: number;
  kerbs: [number, number][][];
  /** Raised pavements beside the loop: [from, to, side (+1 left), width, width at the far end]. */
  pavements: [number, number, number, number, number?][];
  /** Raised pavement elsewhere, cut into pieces: corners as [east, north, east and north of the nearest asphalt], the slabs turned by `turn` degrees. */
  aprons: { turn: number; m: [number, number, number, number][][]; rim: [number, number, number, number][][] }[];
  /** A row or two of slabs that follows the kerb round a corner: points on the edge of the asphalt with the way out from it. */
  bands: { w: number; p: [number, number, number, number][] }[];
  /** Grass kept short, as polygons. */
  lawns: [number, number][][];
  /** Signs at a place of their own: [east, north, compass heading they face, height, plates from the top]. */
  signs: [number, number, number, number, string[]][];
  /** Other things there: [east, north, compass heading they face, what]. */
  things: [number, number, number, string][];
  /** Painted lines away from the loop's own centre line: [e0, n0, e1, n1, width, 1 for yellow or 2 for a tyre mark]. */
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
  /** Speed humps on the loop: [middle, half length]. */
  humps: [number, number][];
  /** [east, north, nose east, nose north, taken] */
  bays: [number, number, number, number, number][];
  bollards: [number, number][];
  /** Bendable orange posts at the car-park bend. */
  flex: [number, number][];
  posts: [number, number][];
  /** Tall lamps with an arm to each side. */
  twins: [number, number][];
  poles: { p: [number, number]; strut?: [number, number] }[];
  wires: [number, number][];
  /** The road bridge at 2.67 km: start, direction, length, height of the asphalt, metres its middle lies right of that line. */
  /** Verges that are cut short: [from, to, side, metres from the asphalt]. */
  mown?: [number, number, number, number][];
  bridge: { a: [number, number]; dir: [number, number]; len: number; top: number; shift: number };
}

export class Paving {
  private constructor(readonly info: StreetData, readonly image: HTMLImageElement, private px: Uint8ClampedArray) {}

  static async load(): Promise<Paving> {
    const [info, image] = await Promise.all([
      fetch('/data/streets.json').then((r) => { if (!r.ok) throw new Error(`Could not load the street map (${r.status})`); return r.json() as Promise<StreetData>; }),
      new THREE.ImageLoader().loadAsync('/data/streets.png'),
    ]);
    // Older iPhones refuse a canvas of more than 4096 x 4096 pixels, so the picture is read in strips.
    const { width, height } = image, fewer = info.w / width; // phones get a smaller copy
    Object.assign(info, { step: info.step * fewer, w: width, h: height });
    const px = new Uint8ClampedArray(width * height * 4), cv = document.createElement('canvas'), strip = 512;
    cv.width = width; cv.height = strip;
    const cx = cv.getContext('2d', { willReadFrequently: true })!;
    for (let y = 0; y < height; y += strip) {
      const rows = Math.min(strip, height - y);
      cx.drawImage(image, 0, y, width, rows, 0, 0, width, rows);
      px.set(cx.getImageData(0, 0, width, rows).data, y * width * 4);
    }
    return new Paving(info, image, px);
  }

  private read(e: number, n: number, ch: number): number {
    const { x0, n1, step, w, h, range } = this.info;
    const u = (e - x0) / step - 0.5, v = (n1 - n) / step - 0.5, i = Math.floor(u), j = Math.floor(v);
    if (i < 0 || j < 0 || i >= w - 1 || j >= h - 1) return -range;
    const o = (j * w + i) * 4 + ch, fu = u - i, fv = v - j, p = this.px;
    const a = p[o]! + (p[o + 4]! - p[o]!) * fu, b = p[o + w * 4]! + (p[o + w * 4 + 4]! - p[o + w * 4]!) * fu;
    return ((a + (b - a) * fv) / 255 - 0.5) * 2 * range;
  }

  /** Metres to the nearest edge of asphalt or paved footway (the loop included): negative on it, at most 4. */
  gap(e: number, n: number): number { return -Math.max(this.read(e, n, 0), this.read(e, n, 1)); }
  /** Same, asphalt only. */
  asphaltGap(e: number, n: number): number { return -this.read(e, n, 0); }
  /** Same, for dirt paths and gravel tracks. */
  dirtGap(e: number, n: number): number { return -this.read(e, n, 2); }
}
