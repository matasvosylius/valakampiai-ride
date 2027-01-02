import { existsSync, readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { StreetData } from '../src/world/paving';
import type { Tiles } from '../src/world/tiles';

/** The loops whose streets have been made since paint is cut off at the edge of the asphalt. The older ones follow when they are made again. */
const LOOPS = ['ruda', 'ruda-plus'];
const file = (loop: string, name: string) => new URL(`../public/data/${loop}/${name}`, import.meta.url);

/** A picture of 8 bits to a colour, as its bytes row by row. */
function picture(from: Buffer): { w: number; h: number; n: number; px: Uint8Array } {
  const w = from.readUInt32BE(16), h = from.readUInt32BE(20), n = { 0: 1, 2: 3, 4: 2, 6: 4 }[from[25]!]!, data: Buffer[] = [];
  for (let o = 8; o < from.length; ) { const long = from.readUInt32BE(o); if (from.toString('latin1', o + 4, o + 8) === 'IDAT') data.push(from.subarray(o + 8, o + 8 + long)); o += long + 12; }
  const raw = inflateSync(Buffer.concat(data)), row = w * n, px = new Uint8Array(row * h);
  for (let y = 0; y < h; y++) {
    const kind = raw[y * (row + 1)]!, at = y * row;
    for (let x = 0; x < row; x++) {
      const a = x >= n ? px[at + x - n]! : 0, b = y ? px[at + x - row]! : 0, c = x >= n && y ? px[at + x - row - n]! : 0, p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      px[at + x] = raw[y * (row + 1) + 1 + x]! + (kind === 0 ? 0 : kind === 1 ? a : kind === 2 ? b : kind === 3 ? (a + b) >> 1 : pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
    }
  }
  return { w, h, n, px };
}

/** Metres inside the asphalt, outside below nought, as the game reads it from its picture of the streets. Null far from the road. */
function asphalt(loop: string, streets: StreetData): (e: number, n: number) => number | null {
  const { px, w, n: size } = picture(readFileSync(file(loop, 'streets.png'))), t = streets.tiles as Tiles, at = new Map(t.at.map((k, i) => [k, i])), full = t.px + 2 * t.rim;
  return (e, n) => {
    const c = Math.floor((e - t.x0) / t.size), r = Math.floor((t.n1 - n) / t.size), i = at.get(r * t.cols + c); if (i === undefined) return null;
    const x = (e - t.x0 - c * t.size) / streets.step + t.rim - 0.5, y = (t.n1 - n - r * t.size) / streets.step + t.rim - 0.5, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const one = (u: number, v: number) => px[((Math.floor(i / t.across) * full + v) * w + (i % t.across) * full + u) * size]!;
    return (((one(x0, y0) * (1 - fx) + one(x0 + 1, y0) * fx) * (1 - fy) + (one(x0, y0 + 1) * (1 - fx) + one(x0 + 1, y0 + 1) * fx) * fy) / 255 - 0.5) * 2 * streets.range;
  };
}

describe.each(LOOPS.filter((loop) => existsSync(file(loop, 'streets.png'))))('paint and trees along %s', (loop) => {
  const streets = JSON.parse(readFileSync(file(loop, 'streets.json'), 'utf8')) as StreetData, inside = asphalt(loop, streets);
  it('has no painted line beside the asphalt', () => {
    const off: string[] = [];
    for (const [e0, n0, e1, n1] of streets.lines) for (const k of [0, 0.25, 0.5, 0.75, 1]) { const e = e0 + (e1 - e0) * k, n = n0 + (n1 - n0) * k, d = inside(e, n); if (d !== null && d < -0.12) { off.push(`${e.toFixed(1)}, ${n.toFixed(1)}: ${d.toFixed(2)} m`); break; } }
    expect(off).toEqual([]);
  });
  it('paints bends without corners', () => {
    // Two pieces of one line that meet turn by no more than a few degrees (the rings of small emblems do), unless it is a corner that was meant.
    const ends = new Map<string, number[]>(); let kinks = 0;
    streets.lines.forEach(([e0, n0, e1, n1, w, tone = 0]) => { if (w > 0.2 || w < 0.1) return; const a = Math.atan2(n1 - n0, e1 - e0); (ends.get(`${e0} ${n0} ${tone}`) ?? []).forEach((b) => { const d = Math.abs(((a - b + 3 * Math.PI) % (2 * Math.PI)) - Math.PI); if (d > 0.21 && d < 0.8) kinks++; }); ends.set(`${e1} ${n1} ${tone}`, [...(ends.get(`${e1} ${n1} ${tone}`) ?? []), a]); });
    expect(kinks).toBeLessThan(5);
  });
  it('has no tree on a street', () => {
    const b = readFileSync(file(loop, 'trees.bin')), per = (JSON.parse(readFileSync(file(loop, 'world.json'), 'utf8')) as { per?: number }).per ?? 5, off: string[] = [];
    for (let o = 0; o < b.length; o += 10) { const e = b.readInt16LE(o) / per, n = b.readInt16LE(o + 2) / per, d = inside(e, n); if (d !== null && d > (b[o + 9]! > 0 ? -0.5 : -0.8)) off.push(`${e}, ${n}: ${d.toFixed(2)} m`); } // one that was seen may stand in the narrow strip before a pavement
    expect(off).toEqual([]);
  });
});

it('draws the road the other loop rides on also on the shorter map, as far as it can be seen from the fork', () => {
  const inside = asphalt('ruda', JSON.parse(readFileSync(file('ruda', 'streets.json'), 'utf8')) as StreetData), way = JSON.parse(readFileSync(file('ruda-plus', 'route.json'), 'utf8')) as { ds: number; x: number[]; n: number[] }, gone: number[] = [];
  for (const [from, to] of [[21_184, 21_384], [48_275, 48_475]] as const) for (let s = from; s < to; s += 5) { const i = Math.round(s / way.ds); if ((inside(way.x[i]!, way.n[i]!) ?? -9) < 1) gone.push(s); }
  expect(gone).toEqual([]);
});
