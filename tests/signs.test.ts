/** The faces of the road signs share one picture, which cannot grow on every phone. */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { countrySigns, signSize } from '../src/world/country-signs';

const nothing: unknown = new Proxy(() => undefined, { get: (_, key) => (key === 'measureText' ? () => ({ width: 0 }) : nothing), set: () => true, apply: () => nothing });
/** Words without a face: one of them would stop the game. The usual ones are drawn in props.ts; the last are the colour of a post, and what is built instead of painted. */
const USUAL = new Set([...readFileSync('src/world/props.ts', 'utf8').matchAll(/\b(?:slot|limit|small|warn|slim)\('([^']+)'/g)].map((m) => m[1]!));
const faceless = (keys: string[], cells: { has: (key: string) => boolean }) => [...new Set(keys)].filter((key) => !cells.has(key) && !USUAL.has(key) && !/^(black$|rail lights|st andrew)/.test(key));

/** The notes are written before the loop is built, so a new word is found here first. */
it.each(['ruda', 'bezdonys', 'ruda-plus'])('every sign in the notes of %s has a face', (map) => {
  type Signs = { signs?: unknown[][] }; const read = <T>(name: string, none: T): T => { const file = `tools/${map}/${name}.json`; return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) as T : none; };
  const shared = read<{ notes?: Signs; junctions?: Signs[] }>('shared', {}), all = [read<Signs>('notes', {}), ...read<Signs[]>('junctions', []), shared.notes ?? {}, ...(shared.junctions ?? [])];
  const keys = all.flatMap((q) => (q.signs ?? []).flatMap((s) => s.at(-1) as string[])), cells = new Set<string>();
  countrySigns(nothing as CanvasRenderingContext2D, (key) => void cells.add(key), keys, 0);
  expect(keys.length).toBeGreaterThan(50); expect(faceless(keys, cells)).toEqual([]);
});

describe.each(['ruda', 'bezdonys', 'ruda-plus'])('the picture of the signs beside the country road: %s', (map) => {
  const info = JSON.parse(readFileSync(`public/data/${map}/streets.json`, 'utf8')) as { signs: [number, number, number, number, string[]][]; corners: [number, number, [number, number, string][]][] }, HIGH = 4096;
  const world = JSON.parse(readFileSync(`public/data/${map}/world.json`, 'utf8')) as { stops: [number, number, string][] };
  it('has room for every face, and none lies over another', () => {
    const keys = info.signs.flatMap((s) => s[4]), cells = new Map<string, [number, number, number, number]>();
    const names = new Set([...info.corners.flatMap((c) => c[2].map((b) => b[2])), ...world.stops.map((q) => q[2])]).size, more = Math.max(0, names - 20); // five rows of four fit higher up
    const size = signSize(keys, more, 2048, HIGH), end = countrySigns(nothing as CanvasRenderingContext2D, (key, x, y, w, h) => void cells.set(key, [x, y, w, h]), keys, 2048, size);
    expect(size).toBeGreaterThan(0.7);
    expect(end + Math.ceil(more / 4) * 102).toBeLessThanOrEqual(HIGH);
    for (const [x, y, w, h] of cells.values()) { expect(x + w).toBeLessThanOrEqual(2048); expect(y + h).toBeLessThanOrEqual(end); }
    const all = [...cells.values()];
    all.forEach((a, i) => all.slice(0, i).forEach((b) => expect(a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3]).toBe(false)));
    expect(faceless(keys, cells)).toEqual([]);
    for (const key of ['no overtaking', 'end all', '10 t', 'end:Jūrė']) if (keys.includes(key)) expect(cells.has(key), key).toBe(true);
  });
});
