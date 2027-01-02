import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

type Look = Record<string, unknown>;
const NUMBERS = ['storeys', 'storeyHeight', 'pitch', 'parapet', 'over'], COLOURS = ['roofColour', 'colour', 'frames', 'plinth'];
const number = (v: unknown) => typeof v === 'number' && Number.isFinite(v);

/** A word where a number belongs gives walls at no place at all: they vanish, and nobody is told. */
describe.each(['ruda', 'bezdonys', 'ruda-plus'])('the houses of %s', (loop) => {
  const notes = JSON.parse(readFileSync(`tools/${loop}/notes.json`, 'utf8')) as { houses: Look[] }, built = JSON.parse(readFileSync(`public/data/${loop}/world.json`, 'utf8')) as { buildings: { p: number[][]; h: number; z: number; fact?: Look }[] };
  const wrong = (q: Look) => [...NUMBERS.filter((k) => k in q && !number(q[k])), ...COLOURS.filter((k) => k in q && !/^#[0-9a-f]{6}$/i.test(String(q[k]))), ...('door' in q && q.door !== false && !(Array.isArray(q.door) && q.door.length === 2 && q.door.every(number)) ? ['door'] : [])];
  it('are noted with numbers where numbers belong, and colours where colours do', () => {
    const bad = notes.houses.flatMap((h) => [h, ...((h.parts ?? []) as [unknown, Look][]).map((q) => q[1])].flatMap((q) => wrong(q).map((k) => `${k} of ${JSON.stringify(h.at)}`)));
    expect(bad).toEqual([]);
  });
  it('have a place and a height in the game', () => {
    expect(built.buildings.filter((b) => !number(b.h) || !number(b.z) || !b.p.flat().every(number) || wrong(b.fact ?? {}).length).map((b) => b.p[0])).toEqual([]);
  });
});
