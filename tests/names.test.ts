/** What stands beside the loop from Kazlų Rūda: writing, carved figures, heaps, stacks of wood, the furniture works. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Buf, Frame } from '../src/world/buildings';
import { noticeBoards } from '../src/world/extras';
import { frontItems, KINDS as FENCES } from '../src/world/front';
import { ENDS, heapHeight, LOOSE, mound, stack, STACKED, type Loose, type Stacked } from '../src/world/heaps';
import { EMBLEMS, nameSign, paint, picture, room, type Look, type NameSign } from '../src/world/names';
import { woodenPole } from '../src/world/poles';
import { EXAMPLES, KINDS, meant, sculpture } from '../src/world/sculptures';
import { plant, WORKS } from '../src/world/works';

/** A canvas that only counts what is written on it. */
const written: string[] = [], g = new Proxy({} as Record<string, unknown>, { get: (o, k: string) => o[k] ?? (k === 'measureText' ? (s: string) => ({ width: s.length * 10, actualBoundingBoxAscent: 14, actualBoundingBoxDescent: 3 }) : k === 'getImageData' ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : /Gradient/.test(k) ? () => ({ addColorStop() {} }) : (s: unknown) => { if (/Text$/.test(k)) written.push(String(s)); }), set: (o, k: string, v) => { o[k] = v; return true; } });
beforeAll(() => { vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => g }) }); });
afterAll(() => { vi.unstubAllGlobals(); });

const flat = () => 0, here = () => Frame.facing(100, 50, 0, 0, 1);
/** Every corner is a number, stands where it should, and every triangle names corners there are. */
function sound(bufs: Buf[], reach = 40): number {
  let n = 0;
  for (const b of bufs) { const p = b.pos.all, i = b.idx.all, many = b.pos.length / 3; for (let k = 0; k < b.pos.length; k += 3) if (!(Math.abs(p[k]! - 100) < reach && Math.abs(p[k + 1]!) < 45 && Math.abs(p[k + 2]! + 50) < reach)) throw new Error(`a corner at ${p[k]}, ${p[k + 1]}, ${p[k + 2]}`); for (let k = 0; k < b.idx.length; k++) if (i[k]! >= many) throw new Error('a corner that is not there'); n += b.triangles; }
  return n;
}

describe('notice boards', () => {
  const at = (e: number, n: number) => [e, n, 0, 'board'] as const, sorts = (list: ReturnType<typeof at>[]) => new Map(noticeBoards(list).map((b) => [`${b[0]} ${b[1]}`, b[7].sort]));
  it('show the same wherever they come in the list, so that two maps with the same road look alike', () => {
    const all = [at(4607, 3045), at(-483, -6874), at(6511, -4699), at(485, 7075), at(5047, -156), at(5017, 501)], some = sorts(all.filter((_, i) => i !== 1 && i !== 2));
    expect(some.size).toBe(4); for (const [place, sort] of some) expect(sorts(all).get(place)).toBe(sort);
  });
  it('are not alike where two stand side by side', () => { const [a, b] = [...sorts([at(-4481, 1256), at(-4487, 1254)]).values()]; expect(a).not.toBe(b); });
});

describe('names', () => {
  const LOOKS: Look['kind'][] = ['letters', 'board', 'totem', 'post', 'banner'];
  it.each(LOOKS)('writes %s', (kind) => {
    const look: Look = { kind, lines: [['ŽĄSŲ ŠĖRYKLA', '#ffffff', 1], ['ąčęėįšųūž', '#ffe680', 0.6]], bg: '#2c6b3f', stripe: ['#ffffff', 'left', 0.1] }, pots = { boards: new Buf(), letters: new Buf(), paint: new Buf(), metal: new Buf() };
    written.length = 0; paint(g as unknown as CanvasRenderingContext2D, 400, 100, 8, look); expect(written.join('')).toContain('ŽĄSŲ ŠĖRYKLA');
    nameSign(pots, [100, 50, kind === 'totem' ? 0 : 2, 4, 1.2, 180, 10, look], [0, 0, 1, 1], flat, () => null);
    expect(sound(Object.values(pots))).toBeGreaterThan(1); expect(pots.boards.triangles + pots.letters.triangles).toBeGreaterThan(1);
  });
  it('draws every emblem', () => { for (const logo of [...Object.keys(EMBLEMS), 'one nobody knows']) paint(g as unknown as CanvasRenderingContext2D, 300, 90, 8, { kind: 'board', logo, lines: [['A', '#000000']] }); });
  it('prints both sides of a totem, or one if the other was noted by itself', () => {
    const faces = (one?: 1) => { const boards = new Buf(); nameSign({ boards, letters: new Buf(), paint: new Buf(), metal: new Buf() }, [100, 50, 0, 1, 4, 0, 5, { kind: 'totem', lines: [['A', '#000000']], one }], [0, 0, 1, 1], flat, () => null); return boards.triangles; };
    expect(faces()).toBe(2 * faces(1));
  });
  it.each([[false, 4096, 45], [true, 2048, 22]] as const)('has room for 150 of them, light: %s', (half, most, crisp) => {
    const signs = Array.from({ length: 150 }, (_, k): [number, number, number] => [0.8 + (k % 13) * 0.8, 0.4 + (k % 7) * 0.35, 4 + (k % 11) * 5]), { cells, W, H } = room(signs, half);
    expect(cells).toHaveLength(150); expect(W).toBeLessThanOrEqual(most); expect(H).toBeLessThanOrEqual(most);
    cells.forEach((a, i) => {
      expect(a.x >= 0 && a.y >= 0 && a.x + a.w <= W && a.y + a.h <= H).toBe(true);
      for (const b of cells.slice(i + 1)) expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
    });
    expect(Math.max(...cells.map((c, i) => c.w / signs[i]![0]))).toBeGreaterThan(crisp);
  });
  it('hangs under the slab of a flat roof instead of going through it', () => {
    const top = (up: number, slab: boolean) => { const letters = new Buf(); nameSign({ boards: new Buf(), letters, paint: new Buf(), metal: new Buf() }, [100, 50, up, 3, 0.8, 180, 10, { kind: 'letters', lines: [['A', '#d8262c']], wall: 1 }], [0, 0, 1, 1], flat, () => ({ top: 3.1, slab })); let y = -Infinity; for (let k = 1; k < letters.pos.length; k += 3) y = Math.max(y, letters.pos.all[k]!); return y; };
    expect(top(2.6, true)).toBeCloseTo(2.98, 5); expect(top(1.9, true)).toBeCloseTo(2.7, 5); expect(top(3.2, true)).toBeCloseTo(4, 5); expect(top(2.6, false)).toBeCloseTo(3.4, 5);
  });
  it('gives each its own piece of the picture', () => {
    const signs = Array.from({ length: 20 }, (_, k): NameSign => [k, 0, 2, 3, 1, 0, 8, { kind: 'board', lines: [[`Nr. ${k}`, '#000000']] }]), art = picture(signs, true);
    expect(new Set(signs.map((_, k) => art.uv(k).join())).size).toBe(20);
  });
});

describe('sculptures', () => {
  it.each(KINDS)('carves: %s', (kind) => {
    expect(meant(EXAMPLES[kind])).toBe(kind);
    const w = { carved: new Buf(), stone: new Buf(), metal: new Buf() }; expect(sculpture(w, here(), EXAMPLES[kind], 2, null, 2)).toBe(kind);
    const n = sound(Object.values(w), 4), top = Math.max(...Object.values(w).flatMap((b) => Array.from(b.pos.all.subarray(0, b.pos.length)).filter((_, k) => k % 3 === 1)));
    expect(n).toBeGreaterThan(kind === 'desk' ? 80 : 200); expect(n).toBeLessThan(14_000); expect(top).toBeGreaterThan(1.6); expect(top).toBeLessThan(2.7);
  });
  it('makes something of words it does not know', () => { const w = { carved: new Buf(), stone: new Buf(), metal: new Buf() }; sculpture(w, here(), 'thing nobody has seen before', 0, null, 2); expect(sound(Object.values(w), 4)).toBeGreaterThan(50); });
});

describe('heaps and stacks', () => {
  it.each(Object.keys(LOOSE) as Loose[])('heaps up %s', (kind) => {
    const heap = new Buf(), walls = new Buf(), m = [100, 50, 30, 12, 6, 2.5, kind, null] as const; mound(heap, walls, [...m], flat, 1); expect(sound([heap, walls], 12)).toBeGreaterThan(60);
    const at = (i: number) => heap.pos.all.subarray(heap.idx.all[i]! * 3, heap.idx.all[i]! * 3 + 3); // its outside looks up, or one would see into it
    for (let i = 0; i < heap.idx.length; i += 3) { const [a, b, c] = [at(i), at(i + 1), at(i + 2)] as const; expect((b[2]! - a[2]!) * (c[0]! - a[0]!) - (b[0]! - a[0]!) * (c[2]! - a[2]!)).toBeGreaterThan(0); }
    const high = heapHeight([...m]); expect(high(0, 0)).toBeGreaterThan(1); expect(high(0, 0)).toBeLessThan(3.4); expect(high(7, 0)).toBeLessThanOrEqual(0.05);
  });
  it.each(Object.keys(STACKED) as Stacked[])('stacks %s', (kind) => { const b = new Buf(); stack(b, [kind, 2.5, null, [[92, 50], [100, 50.5], [108, 50]]], flat, 1); expect(sound([b], 16)).toBeGreaterThan(20); });
  it('lets no two logs share a place', () => ENDS.forEach((a, i) => { for (const b of ENDS.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan((a.r + b.r) * 0.8); }));
});

describe('the furniture works, poles and fences', () => {
  it.each(WORKS)('builds: %s', (what) => { const b = { tall: new Buf(), walls: new Buf(), paint: new Buf() }; expect(plant(b, here(), what)).toBe(true); expect(sound(Object.values(b), 60)).toBeGreaterThan(100); });
  it('leaves other things to the others', () => expect(plant({ tall: new Buf(), walls: new Buf(), paint: new Buf() }, here(), 'bench')).toBe(false));
  it.each([[{ stub: true }, 2], [{ stub: false }, 4], [{ stub: true, legs: 2 as const, lamp: 1.2 }, 4], [{ stub: false, strut: [103, 0, -50] as [number, number, number] }, 1]] as const)('sets up a wooden pole %j', (o, count) => { const b = new Buf(), ends = woodenPole(b, here(), { high: 8.5, seed: 3, count, ...o }); expect(ends).toHaveLength(count); expect(sound([b], 8)).toBeGreaterThan(40); });
  it.each([...FENCES.map((kind) => [kind, '#c8a355'] as const), ['wall', 'field stone'], ['churchyard', 'field stone']] as const)('puts up a fence: %s, %s', (kind, second) => {
    const pots = new Map<string, Buf>(), buf = (k: string) => { if (!pots.has(k)) pots.set(k, new Buf()); return pots.get(k)!; };
    for (const i of frontItems({ fences: [[kind, 1.4, '#6f5442', 3, [[96, 50], [104, 50]], second]], gates: [], hedges: [], drives: [], plants: [] } as never)) i.make(buf, flat);
    expect(sound([...pots.values()], 12)).toBeGreaterThan(8);
  });
});
