import { describe, expect, it } from 'vitest';
import { cueing, cueShape, give, NOTICE, type Cue, type Cueing } from '../src/ride/cue';
import { pedal } from './traffic-ride';
import type { Cyclist } from '../src/ride/road-users';

/** The whole cue, looked at a hundred times a second. */
const play = (how: Cue) => { const who: Cueing = { cue: 0, how }, seen: ReturnType<typeof cueShape>[] = []; give(who, how); while (who.cue > 0) { seen.push(cueShape(who)); cueing(who, 0.01); } return seen; };
const peaks = (y: number[]) => y.filter((v, i) => i && i < y.length - 1 && v > y[i - 1]! && v >= y[i + 1]! && v > 0.5).length;

describe('a cue before changing places', () => {
  it('is one flick of the elbow, or three waves of the fingers, and over in time', () => {
    const elbow = play('elbow'), fingers = play('fingers');
    expect(peaks(elbow.map((s) => s.elbow))).toBe(1);
    expect(Math.max(...elbow.map((s) => s.fingers))).toBe(0);
    expect(peaks(fingers.map((s) => s.fingers))).toBeGreaterThanOrEqual(3);
    expect(Math.max(...fingers.map((s) => s.elbow))).toBe(0);
    for (const seen of [elbow, fingers]) { expect(seen.length / 100).toBeLessThan(NOTICE + 0.3); expect(seen.length / 100).toBeGreaterThan(0.8); }
  });
  it('starts and ends softly', () => {
    for (const how of ['elbow', 'fingers'] as const) { const y = play(how).map((s) => s.elbow + s.fingers); expect(y[0]).toBeLessThan(0.02); expect(y.at(-1)).toBeLessThan(0.05); for (let i = 1; i < y.length; i++) expect(Math.abs(y[i]! - y[i - 1]!)).toBeLessThan(0.12); }
  });
  it('comes from whoever leaves the front, the rider too, shortly before every turn', () => {
    interface Inner { bunch: { packs: { packs: { mode: string; mates: Cyclist[]; form: { shape: string; step: number; order: (Cyclist | null)[] } }[] } } }
    let before: (Cyclist | null)[] | null = null, was = '', steps = 0, mine = 0, theirs = 0, silent = 0, cued: { who: Cyclist | null; at: number } | null = null;
    const ways = new Set<Cue>(), last = new Map<Cyclist | null, number>();
    pedal(3, 900, (t) => t.training?.need ?? 160, (t, _off, time) => {
      const p = (t as unknown as Inner).bunch.packs.packs.find((q) => q.mode === 'with');
      if (!p) return;
      const all: [Cyclist | null, Cueing][] = [[null, t.cue], ...p.mates.map((m): [Cyclist, Cueing] => [m, m])];
      for (const [who, c] of all) { const old = last.get(who) ?? 0; if (c.cue > 0 && old === 0) { cued = { who, at: time }; ways.add(c.how); if (who) theirs++; else mine++; expect(p.form.order[0] ?? null).toBe(who); } last.set(who, c.cue); }
      const { order, shape, step } = p.form, turned = before && shape === was && shape === 'line' && order.length > 1 && order.at(-1) === before[0] && order[0] === before[1] && order.every((o, i) => o === before![(i + 1) % order.length]);
      const rolled = shape === 'pairs' && steps === 0 && step === 1;
      if (turned || rolled) { if (cued && cued.who === before![0] && time - cued.at < NOTICE + 1.5) cued = null; else silent++; }
      before = [...order]; was = shape; steps = step;
    });
    expect(mine).toBeGreaterThan(1); expect(theirs).toBeGreaterThan(1); expect(silent).toBeLessThanOrEqual(1);
    expect(ways.size).toBe(2);
  });
});
