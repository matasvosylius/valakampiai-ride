/**
 * A long loop needs its ground in detail only near the road. So a picture of it is cut into squares, and those near the road lie side by side
 * in one file (tools/loop). Around each square its neighbours' points are repeated, so that nothing shows where two of them meet.
 */
import * as THREE from 'three';

export interface Tiles {
  /** Metres along the side of a square, points along it, and points repeated around it. */
  size: number; px: number; rim: number;
  /** Squares beside and below each other in the file. */
  across: number; down: number;
  /** The whole map: squares along its side, and its north-western corner. */
  cols: number; x0: number; n1: number;
  /** Which square of the map each one in the file is: row from the north, times `cols`, plus column from the west. */
  at: number[];
}

/** For every square of the map its place in the file, or -1. */
export function places(t: Tiles): Int32Array {
  const out = new Int32Array(t.cols * t.cols).fill(-1);
  t.at.forEach((square, i) => { out[square] = i; });
  return out;
}

/** The same for the graphics card: the place plus one in two bytes, 0 for none. The highest bit is set for the `marked` places. `more`: two bytes more for every square of the map, in blue and alpha. */
export function placesTexture(t: Tiles, marked: number[] = [], more?: Uint8Array): THREE.DataTexture {
  const many = more ? 4 : 2, px = new Uint8Array(t.cols * t.cols * many);
  t.at.forEach((square, i) => { px[square * many] = (i + 1) & 255; px[square * many + 1] = (i + 1) >> 8; });
  for (const i of marked) px[t.at[i]! * many + 1]! |= 128;
  if (more) for (let i = 0; i < more.length; i += 2) { px[i * 2 + 2] = more[i]!; px[i * 2 + 3] = more[i + 1]!; }
  const out = new THREE.DataTexture(px, t.cols, t.cols, more ? THREE.RGBAFormat : THREE.RGFormat, THREE.UnsignedByteType);
  out.unpackAlignment = 1;
  out.needsUpdate = true;
  return out;
}

const f = (v: number) => (Number.isInteger(v) ? `${v}.0` : `${v}`);
/** GLSL: `vec2 name(sampler2D places, vec2 p)`, where in the file the place p = (x, z) is, from 0 to 1, or (-1, -1) if in no square. With marks also `bool nameMarked(places, p)`. */
export function placeGlsl(name: string, t: Tiles, marks = false): string {
  const full = t.px + 2 * t.rim;
  return /* glsl */ `${marks ? `
bool ${name}Marked(sampler2D places, vec2 p) { return texture2D(places, (floor((p + vec2(${f(-t.x0)}, ${f(t.n1)})) / ${f(t.size)}) + 0.5) / ${f(t.cols)}).g > 0.5; }` : ''}
vec2 ${name}(sampler2D places, vec2 p) {
  vec2 g = (p + vec2(${f(-t.x0)}, ${f(t.n1)})) / ${f(t.size)}, c = floor(g), k = floor(texture2D(places, (c + 0.5) / ${f(t.cols)}).rg * 255.0 + 0.5);
  float i = k.x + ${marks ? 'mod(k.y, 128.0)' : 'k.y'} * 256.0 - 1.0;
  if (i < 0.0) return vec2(-1.0);
  float row = floor((i + 0.5) / ${f(t.across)});
  return (vec2(i - row * ${f(t.across)}, row) * ${f(full)} + ${f(t.rim)} + (g - c) * ${f(t.px)}) / vec2(${f(t.across * full)}, ${f(t.down * full)});
}`;
}

/** Reads a picture strip by strip, as older iPhones refuse a canvas of more than 4096 x 4096 pixels. `strip` gets four numbers for each point, and the first row they belong to. */
function read(image: HTMLImageElement, strip: (px: Uint8ClampedArray, row: number) => void) {
  const { width, height } = image, cv = document.createElement('canvas'), most = 512;
  cv.width = width; cv.height = most;
  const cx = cv.getContext('2d', { willReadFrequently: true })!;
  for (let y = 0; y < height; y += most) {
    const rows = Math.min(most, height - y);
    cx.drawImage(image, 0, y, width, rows, 0, 0, width, rows);
    strip(cx.getImageData(0, 0, width, rows).data, y);
  }
}

/** All numbers of a picture, four for each point. */
export function pixels(image: HTMLImageElement): Uint8ClampedArray {
  const out = new Uint8ClampedArray(image.width * image.height * 4);
  read(image, (px, row) => out.set(px, row * image.width * 4));
  return out;
}

/** A picture in squares, to be asked for the number at a place. It keeps only the channels somebody needs. */
export class Sheet {
  private where: Int32Array;
  private full: number;
  private w: number;
  private layers: (Uint8Array | undefined)[] = [];
  constructor(readonly tiles: Tiles, image: HTMLImageElement, channels: number[]) {
    this.where = places(tiles);
    this.full = tiles.px + 2 * tiles.rim;
    this.w = image.width;
    for (const ch of channels) this.layers[ch] = new Uint8Array(image.width * image.height);
    read(image, (px, row) => {
      const from = row * image.width, n = px.length / 4;
      for (const ch of channels) { const to = this.layers[ch]!; for (let i = 0; i < n; i++) to[from + i] = px[i * 4 + ch]!; }
    });
  }

  static async load(url: string, tiles: Tiles, channels: number[]): Promise<Sheet> {
    const image = await new THREE.ImageLoader().loadAsync(url);
    return new Sheet(coarser(tiles, Math.round((tiles.across * (tiles.px + 2 * tiles.rim)) / image.width)), image, channels);
  }

  /** The point nearest to a place, or -1. */
  private near(e: number, n: number): number {
    const { size, px, rim, across, cols, x0, n1 } = this.tiles, u = (e - x0) / size, v = (n1 - n) / size, a = Math.floor(u), b = Math.floor(v);
    if (a < 0 || b < 0 || a >= cols || b >= cols) return -1;
    const i = this.where[b * cols + a]!;
    if (i < 0) return -1;
    const row = Math.floor(i / across);
    return (row * this.full + Math.floor(rim + (v - b) * px)) * this.w + (i - row * across) * this.full + Math.floor(rim + (u - a) * px);
  }
  /** The number at the nearest point, 0 to 255, or `none` where the picture has nothing. */
  at(e: number, n: number, ch: number, none: number): number { const o = this.near(e, n); return o < 0 ? none : this.layers[ch]![o]!; }
  /** The largest of it and its four neighbours. */
  most(e: number, n: number, ch: number, none: number): number {
    const { size, px, rim } = this.tiles, o = this.near(e, n), p = this.layers[ch]!, w = this.w, m = size / px;
    if (rim < 1) return Math.max(this.at(e, n, ch, none), this.at(e + m, n, ch, none), this.at(e - m, n, ch, none), this.at(e, n + m, ch, none), this.at(e, n - m, ch, none)); // its neighbours may lie in the next square
    return o < 0 ? none : Math.max(p[o]!, p[o + 1]!, p[o - 1]!, p[o + w]!, p[o - w]!);
  }
  /** Evenly between the four points around the place. */
  smooth(e: number, n: number, ch: number, none: number): number {
    const { size, px, rim, across, cols, x0, n1 } = this.tiles, u = (e - x0) / size, v = (n1 - n) / size, a = Math.floor(u), b = Math.floor(v);
    if (a < 0 || b < 0 || a >= cols || b >= cols) return none;
    const i = this.where[b * cols + a]!;
    if (i < 0) return none;
    const row = Math.floor(i / across), x = (i - row * across) * this.full + rim + (u - a) * px - 0.5, y = row * this.full + rim + (v - b) * px - 0.5;
    const i0 = Math.floor(x), j0 = Math.floor(y), fu = x - i0, fv = y - j0, w = this.w, o = j0 * w + i0, p = this.layers[ch]!;
    const top = p[o]! + (p[o + 1]! - p[o]!) * fu, low = p[o + w]! + (p[o + w + 1]! - p[o + w]!) * fu;
    return top + (low - top) * fv;
  }
}

/** The same squares for a picture with `fewer` times fewer points each way. */
export const coarser = (t: Tiles, fewer: number): Tiles => (fewer === 1 ? t : { ...t, px: t.px / fewer, rim: t.rim / fewer });
