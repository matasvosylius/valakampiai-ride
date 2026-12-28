import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { WORDS, type Word } from '../src/ride/lads';
import { MAPS } from '../src/maps';
import { shout } from '../src/sound/shout';
import { BEATS, BPM, LONG, tune } from '../src/sound/tune';
import { boxes, dance, Figure, figure, flexes, floor, LADS, reach, strap, type Pose } from '../src/world/party';

const RATE = 32000, most = (a: Float32Array) => a.reduce((m, v) => Math.max(m, Math.abs(v)), 0), loud = (a: Float32Array) => Math.sqrt(a.reduce((m, v) => m + v * v, 0) / a.length);

describe('the party music', () => {
  const all = new Float32Array(Math.round(LONG * RATE));
  tune(all, RATE, 0, all.length);
  it('is a whole number of bars at the speed of those years', () => { expect(BEATS % 16).toBe(0); expect(BPM).toBeGreaterThan(130); expect(BPM).toBeLessThan(150); expect(LONG).toBeCloseTo((BEATS * 60) / BPM); });
  it('is loud, never too loud, and starts over without a click', () => {
    expect(all.every(Number.isFinite)).toBe(true); expect(most(all)).toBeLessThan(1); expect(most(all)).toBeGreaterThan(0.6);
    // On the beat a drum may start; just before it nothing jumps.
    let jump = 0; for (let i = 1; i < all.length; i++) jump = Math.max(jump, Math.abs(all[i]! - all[i - 1]!));
    expect(Math.abs(all[0]! - all.at(-1)!)).toBeLessThan(jump);
  });
  it('is the same made at once or piece by piece', () => {
    const pieces = new Float32Array(all.length);
    for (let from = 0; from < all.length; from += 40_000) tune(pieces, RATE, from, Math.min(all.length, from + 40_000));
    let off = 0; for (let i = 0; i < all.length; i++) off = Math.max(off, Math.abs(all[i]! - pieces[i]!));
    expect(off).toBeLessThan(1e-4);
  });
});

describe('what they shout', () => {
  for (const word of Object.keys(WORDS) as Word[]) it(`"${WORDS[word].text}" can be heard from both, and each has his own voice`, () => {
    const [a, b] = [shout(word, 0, RATE), shout(word, 1, RATE)];
    for (const v of [a, b]) { expect(v.every(Number.isFinite)).toBe(true); expect(most(v)).toBeLessThan(1); expect(loud(v)).toBeGreaterThan(0.05); expect(v.length / RATE).toBeGreaterThan(WORDS[word].long * 0.75); expect(v.length / RATE).toBeLessThan(WORDS[word].long * 1.25); expect(Math.abs(v.at(-1)!)).toBeLessThan(0.02); }
    let off = 0; for (let i = 0; i < Math.min(a.length, b.length); i++) off = Math.max(off, Math.abs(a[i]! - b[i]!));
    expect(off).toBeGreaterThan(0.1);
  });
});

describe('the two of them', () => {
  it('stand on the ground, as tall as men are, without a hole or a broken number', () => {
    for (const lad of LADS) {
      const g = figure(lad, 0.024); g.computeBoundingBox();
      const { min, max } = g.boundingBox!;
      expect(min.y).toBeGreaterThan(-0.03); expect(min.y).toBeLessThan(0.05); expect(max.y).toBeGreaterThan(1.7); expect(max.y).toBeLessThan(2);
      for (const name of ['position', 'normal']) expect([...g.getAttribute(name).array].every(Number.isFinite), name).toBe(true);
      const idx = g.index!.array, edges = new Map<string, number>();
      for (let i = 0; i < idx.length; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) { const p = idx[i + a]!, q = idx[i + b]!, k = p < q ? `${p} ${q}` : `${q} ${p}`; edges.set(k, (edges.get(k) ?? 0) + (p < q ? 1 : -1)); }
      // Closed all over, but for the neck and the ankles, which end inside of what they stand in.
      const open = [...edges].filter(([, n]) => n !== 0).map(([k]) => g.getAttribute('position').getY(+k.split(' ')[0]!));
      expect(open.filter((y) => !(y > 1.42 && y < 1.68) && y > 0.2 && y < 1).length).toBe(0); expect(open.length / edges.size).toBeLessThan(0.01);
    }
    expect([...strap(LADS[0]).getAttribute('position').array].every(Number.isFinite)).toBe(true);
  });
  it('never stretch an arm longer than it is', () => {
    const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), from = v(0, 1.4, 0);
    for (const far of [0.2, 0.5, 0.9]) { const { mid, end } = reach(from, v(far, 1.4, 0.1), 0.3, 0.27, v(0, -1, 0)); expect(from.distanceTo(mid)).toBeCloseTo(0.3, 3); expect(mid.distanceTo(end)).toBeCloseTo(0.27, 3); }
  });
  it('keep their limbs and the speaker above the ground, whatever they do', () => {
    const plain = new THREE.MeshBasicMaterial(), at = new THREE.Vector3();
    LADS.forEach((lad, i) => {
      const me = i as 0 | 1, f = new Figure(lad, 0.05, plain, plain, null), low = (p: Pose) => { f.strike(p); f.object.updateMatrixWorld(true); return Object.fromEntries([...Object.entries(f.bones), ['bag', f.bag] as const].map(([k, b]) => [k, b.getWorldPosition(at).y])); };
      const fine = (p: Pose, what: string) => { const y = low(p); for (const [k, v] of Object.entries(y)) { expect(Number.isFinite(v), `${what} ${k}`).toBe(true); expect(v, `${what} ${k}`).toBeGreaterThan(k === 'bag' ? 0.085 : /shank/.test(k) ? 0.05 : 0.08); } return y; };
      for (let b = 0; b < 24; b += 0.13) { fine(flexes(me, b, 0.4), `flex ${b}`); fine(boxes(me, b, -0.4), `box ${b}`); }
      for (let d = 0; d <= 1; d += 0.05) fine(floor(me, dance(me, 0.4, 0, 0), d, 0, 0), `down ${d}`);
      // Straight as a board, and the chest just off the slabs.
      const up = fine(floor(me, dance(me, 0, 0, 0), 1, 0, 0), 'up'), down = fine(floor(me, dance(me, 0, 0, 0), 1, 1, 0), 'low');
      expect(up.armR! - down.armR!).toBeGreaterThan(0.25); expect(down.chest).toBeGreaterThan(0.2); expect(up.hips).toBeLessThan(up.chest!); expect(up.hips).toBeGreaterThan(up.footR!);
      for (const y of [up, down]) { expect(y.handR).toBeCloseTo(0.1, 1); expect(y.handL).toBeCloseTo(y.handR!, 3); if (!i) expect(y.bag).toBeLessThan(0.1); }
    });
  });
  it('are only by the road in Kazlų Rūda', () => { expect(MAPS.ruda.party).toBe(true); expect(MAPS.valakampiai.party).toBe(false); });
});
