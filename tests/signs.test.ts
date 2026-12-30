/** The faces of the road signs share one picture, which cannot grow on every phone. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { countrySigns, signSize } from '../src/world/country-signs';

describe.each(['ruda', 'bezdonys', 'ruda-plus'])('the picture of the signs beside the country road: %s', (map) => {
  const info = JSON.parse(readFileSync(`public/data/${map}/streets.json`, 'utf8')) as { signs: [number, number, number, number, string[]][]; corners: [number, number, [number, number, string][]][] }, HIGH = 4096;
  const world = JSON.parse(readFileSync(`public/data/${map}/world.json`, 'utf8')) as { stops: [number, number, string][] };
  it('has room for every face, and none lies over another', () => {
    const nothing: unknown = new Proxy(() => undefined, { get: (_, key) => (key === 'measureText' ? () => ({ width: 0 }) : nothing), set: () => true, apply: () => nothing });
    const keys = info.signs.flatMap((s) => s[4]), cells = new Map<string, [number, number, number, number]>();
    const names = new Set([...info.corners.flatMap((c) => c[2].map((b) => b[2])), ...world.stops.map((q) => q[2])]).size, more = Math.max(0, names - 20); // five rows of four fit higher up
    const size = signSize(keys, more, 2048, HIGH), end = countrySigns(nothing as CanvasRenderingContext2D, (key, x, y, w, h) => void cells.set(key, [x, y, w, h]), keys, 2048, size);
    expect(size).toBeGreaterThan(0.7);
    expect(end + Math.ceil(more / 4) * 102).toBeLessThanOrEqual(HIGH);
    for (const [x, y, w, h] of cells.values()) { expect(x + w).toBeLessThanOrEqual(2048); expect(y + h).toBeLessThanOrEqual(end); }
    const all = [...cells.values()];
    all.forEach((a, i) => all.slice(0, i).forEach((b) => expect(a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3]).toBe(false)));
    // One without a face would stop the game. The usual ones are drawn in props.ts.
    const usual = new Set([...readFileSync('src/world/props.ts', 'utf8').matchAll(/\b(?:slot|limit|small|warn|slim)\('([^']+)'/g)].map((m) => m[1]!));
    expect([...new Set(keys)].filter((key) => !cells.has(key) && !usual.has(key) && !/^(black$|rail lights|st andrew)/.test(key))).toEqual([]); // the colour of a post, and what is built instead of painted
    for (const key of ['no overtaking', 'end all', '10 t', 'end:Jūrė']) if (keys.includes(key)) expect(cells.has(key), key).toBe(true);
  });
});
