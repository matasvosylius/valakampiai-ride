/** The faces of the road signs share one picture, which cannot grow on every phone. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { countrySigns } from '../src/world/country-signs';

describe('the picture of the signs beside the country road', () => {
  const info = JSON.parse(readFileSync('public/data/ruda/streets.json', 'utf8')) as { signs: [number, number, number, number, string[]][]; corners: [number, number, [number, number, string][]][] }, HIGH = 4096;
  it('has room for every face, and none lies over another', () => {
    const nothing: unknown = new Proxy(() => undefined, { get: (_, key) => (key === 'measureText' ? () => ({ width: 0 }) : nothing), set: () => true, apply: () => nothing });
    const keys = info.signs.flatMap((s) => s[4]), cells = new Map<string, [number, number, number, number]>();
    const end = countrySigns(nothing as CanvasRenderingContext2D, (key, x, y, w, h) => void cells.set(key, [x, y, w, h]), keys, 2048);
    const names = new Set(info.corners.flatMap((c) => c[2].map((b) => b[2]))).size; // five rows of four fit higher up
    expect(end + Math.ceil(Math.max(0, names - 20) / 4) * 102).toBeLessThanOrEqual(HIGH);
    for (const [x, y, w, h] of cells.values()) { expect(x + w).toBeLessThanOrEqual(2048); expect(y + h).toBeLessThanOrEqual(end); }
    const all = [...cells.values()];
    all.forEach((a, i) => all.slice(0, i).forEach((b) => expect(a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3]).toBe(false)));
    for (const key of ['no overtaking', 'end all', '10 t', 'end:Jūrė']) if (keys.includes(key)) expect(cells.has(key), key).toBe(true);
  });
});
