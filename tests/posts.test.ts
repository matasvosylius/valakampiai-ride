/** On the way from Verkiai most junctions come from the open map, and nobody planned what stands beside them. So: nothing stands in a street. */
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { Route, type RouteData } from '../src/ride/route';
import type { StreetData } from '../src/world/paving';

const file = (f: string) => readFileSync(new URL(`../public/data/treniruociu/${f}`, import.meta.url)), read = <T>(f: string) => JSON.parse(file(f).toString('utf8')) as T;
type At = [number, number, ...unknown[]];
const streets = read<StreetData>('streets.json') as unknown as { step: number; range: number; paved?: { k: number; o: [number, number]; p: number[][] }[]; signs: At[]; corners: At[]; lamps: At[]; rails: number[][][]; kerbs: [number, number][][]; front: { fences: [string, number, string, number, number[][]][]; hedges: [string, number, number, number[][]][] }; tiles: { x0: number; n1: number; size: number; cols: number; px: number; rim: number; across: number; at: number[] } };
const route = new Route(read<RouteData>('route.json'));
/** Where the road of the Bezdonys loop begins. What stands there was looked at one by one. */
const SHARED = 32_065;

/** The points of a picture with 8 bits a colour, and how many colours it has. */
function picture(png: Buffer) {
  const w = png.readUInt32BE(16), h = png.readUInt32BE(20), colours = { 0: 1, 2: 3, 4: 2, 6: 4 }[png[25]!]!, parts: Buffer[] = [];
  for (let at = 8; at < png.length;) { const long = png.readUInt32BE(at); if (png.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(png.subarray(at + 8, at + 8 + long)); at += long + 12; }
  const raw = inflateSync(Buffer.concat(parts)), row = w * colours, out = new Uint8Array(row * h);
  for (let y = 0; y < h; y++) {
    const kind = raw[y * (row + 1)]!;
    for (let x = 0; x < row; x++) {
      const left = x >= colours ? out[y * row + x - colours]! : 0, up = y ? out[(y - 1) * row + x]! : 0, both = x >= colours && y ? out[(y - 1) * row + x - colours]! : 0;
      const p = left + up - both, a = Math.abs(p - left), b = Math.abs(p - up), c = Math.abs(p - both);
      out[y * row + x] = raw[y * (row + 1) + 1 + x]! + [0, left, up, (left + up) >> 1, a <= b && a <= c ? left : b <= c ? up : both][kind]!;
    }
  }
  return { out, row, colours };
}
const { out, row, colours } = picture(file('streets.png')), { tiles: t } = streets, where = new Map(t.at.map((k, i) => [k, i])), full = t.px + 2 * t.rim;
/** Metres inside the asphalt of any road, at most 4; negative beside it. */
function inside(e: number, n: number) {
  const c = Math.floor((e - t.x0) / t.size), r = Math.floor((t.n1 - n) / t.size), i = where.get(r * t.cols + c);
  if (i === undefined) return -4;
  const x = Math.floor((e - t.x0 - c * t.size) / streets.step + t.rim) + (i % t.across) * full, y = Math.floor((t.n1 - n - r * t.size) / streets.step + t.rim) + Math.floor(i / t.across) * full;
  return (out[y * row + x * colours]! / 255 - 0.5) * 2 * streets.range;
}
/** Metres along the way of the point of it that is nearest. */
function along(e: number, n: number) {
  let best = Infinity, at = 0;
  const { x, n: north, ds } = route.data as unknown as { x: number[]; n: number[]; ds: number };
  for (let i = 0; i < x.length; i++) { const d = Math.hypot(x[i]! - e, north[i]! - n); if (d < best) { best = d; at = i * ds; } }
  return { s: at, off: best };
}

describe('beside the way from Verkiai', () => {
  it('the picture of the streets is read right: the road is asphalt, 30 m from it mostly is not', () => {
    const { x, n } = route.data as unknown as { x: number[]; n: number[] }, step = Math.floor(x.length / 400);
    let beside = 0, all = 0;
    for (let i = 1; i < x.length - 1; i += step) { const d = Math.hypot(x[i + 1]! - x[i - 1]!, n[i + 1]! - n[i - 1]!); expect(inside(x[i]!, n[i]!)).toBeGreaterThan(1); all++; if (inside(x[i]! - ((n[i + 1]! - n[i - 1]!) / d) * 30, n[i]! + ((x[i + 1]! - x[i - 1]!) / d) * 30) > 0) beside++; }
    expect(beside / all).toBeLessThan(0.15);
  });
  it('no sign, street name or lamp stands on the asphalt, but for the signs of an island', () => {
    /** On one of the stones that the islands are laid with, or right beside one. */
    const onStone = (e: number, n: number) => (streets.paved ?? []).some(({ k, o, p }) => k === 3 && p.some((ring) => { for (let v = 0; v < ring.length; v += 2) if (Math.hypot(o[0] + ring[v]! / 100 - e, o[1] + ring[v + 1]! / 100 - n) < 1.1) return true; return false; }));
    for (const what of ['signs', 'corners', 'lamps'] as const) expect(streets[what].filter(([e, n, , , keys]) => inside(e, n) > 0 && !onStone(e, n) && !(Array.isArray(keys) && (keys.includes('keep right') || keys.includes('pass both')))).map(([e, n]) => `${what} at ${along(e, n).s.toFixed(0)}`)).toEqual([]);
  });
  it('no guard rail, fence or hedge runs across a street that joins', () => {
    const bad: string[] = [];
    const look = (what: string, line: number[][], most: number) => {
      for (let i = 1; i < line.length; i++) {
        const [a, b] = [line[i - 1]!, line[i]!], long = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!);
        for (let k = 0; k <= long; k += 0.5) { const e = a[0]! + ((b[0]! - a[0]!) * k) / long, n = a[1]! + ((b[1]! - a[1]!) * k) / long; if (inside(e, n) > most) { const { s, off } = along(e, n); if (s < SHARED && off < 15) { bad.push(`${what} at ${s.toFixed(0)}`); return; } } }
      }
    };
    // Where a path runs right beside the road, the rail between them stands half a metre from the grass.
    for (const r of streets.rails) look('rail', r, 1);
    for (const f of streets.front.fences) look(f[0], f[4], 0.5);
    for (const f of streets.front.hedges) look(f[0], f[3], 0.5);
    expect(bad).toEqual([]);
  });
  it('no kerb lies on the asphalt, across the mouth of a street', () => {
    const bad = new Map<string, number>();
    for (const line of streets.kerbs) for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1]!, line[i]!], long = Math.hypot(b[0] - a[0], b[1] - a[1]), x = (b[0] - a[0]) / long, y = (b[1] - a[1]) / long;
      for (let k = 0.2; k < long; k += 0.8) {
        const e = a[0] + x * k, n = a[1] + y * k;
        if (inside(e - y * 0.7, n + x * 0.7) > 0.12 && inside(e + y * 0.7, n - x * 0.7) > 0.12) { const { s, off } = along(e, n), at = `kerb at ${(Math.round(s / 10) * 10).toFixed(0)}`; if (off < 15) bad.set(at, (bad.get(at) ?? 0) + 1); }
      }
    }
    // The very tip of an island or of a sharp corner may be as thin as that.
    expect([...bad].filter(([, points]) => points > 3)).toEqual([]);
  });
  it('no street runs through a house', () => {
    const { buildings } = read<{ buildings: { p: [number, number][] }[] }>('world.json'), bad: string[] = [];
    for (const { p } of buildings) {
      const e = p.reduce((a, q) => a + q[0], 0) / p.length, n = p.reduce((a, q) => a + q[1], 0) / p.length;
      if (inside(e, n) > 0.5) { const { s, off } = along(e, n); if (off < 90) bad.push(`house at ${s.toFixed(0)}, ${off.toFixed(0)} m away`); }
    }
    expect(bad).toEqual([]);
  });
});
