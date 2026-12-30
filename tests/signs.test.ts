/** The faces of the road signs share one picture, which cannot grow on every phone. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { countrySigns, namePlates, signSize } from '../src/world/country-signs';

/** The faces that Valakampiai has too lie higher up in the picture: signAtlas in props.ts draws them. */
const USUAL = readFileSync('src/world/props.ts', 'utf8');

describe.each(['ruda', 'bezdonys', 'treniruociu'])('the picture of the signs beside the country road: %s', (map) => {
  const info = JSON.parse(readFileSync(`public/data/${map}/streets.json`, 'utf8')) as { signs: [number, number, number, number, string[]][]; corners: [number, number, [number, number, string][]][] }, HIGH = 4096;
  const world = JSON.parse(readFileSync(`public/data/${map}/world.json`, 'utf8')) as { stops: [number, number, string][] };
  it('has room for every face, and none lies over another', () => {
    const nothing: unknown = new Proxy(() => undefined, { get: (_, key) => (key === 'measureText' ? () => ({ width: 0 }) : nothing), set: () => true, apply: () => nothing });
    const keys = info.signs.flatMap((s) => s[4]), cells = new Map<string, [number, number, number, number]>();
    const names = new Set([...info.corners.flatMap((c) => c[2].map((b) => b[2])), ...world.stops.map((q) => q[2])]).size;
    const size = signSize(keys, names, 2048, HIGH), end = countrySigns(nothing as CanvasRenderingContext2D, (key, x, y, w, h) => void cells.set(key, [x, y, w, h]), keys, 2048, size);
    expect(size).toBeGreaterThan(0.7);
    expect(end + namePlates(names).below).toBeLessThanOrEqual(HIGH);
    for (const [x, y, w, h] of cells.values()) { expect(x + w).toBeLessThanOrEqual(2048); expect(y + h).toBeLessThanOrEqual(end); }
    const all = [...cells.values()];
    all.forEach((a, i) => all.slice(0, i).forEach((b) => expect(a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3]).toBe(false)));
    // Every face that some sign asks for is drawn, or is one of those that every road has.
    for (const key of keys) if (key !== 'black' && !USUAL.includes(`'${key}'`)) expect(cells.has(key), key).toBe(true);
    for (const key of ['no overtaking', 'end all', '10 t', 'end:Jūrė']) if (keys.includes(key)) expect(cells.has(key), key).toBe(true);
  });
});
