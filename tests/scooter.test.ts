import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Runner } from '../src/ride/dog';
import { BEHIND, CRUISE, GONE, Scooter, TOP } from '../src/ride/scooter';
import { BEATS, BPM, LONG, polka } from '../src/sound/polka';
import { whine } from '../src/sound/levels';
import { chain, MOWER, rides, sling } from '../src/world/scooterman';
import { Figure, LADS, surface } from '../src/world/party';

const LOOP = 49_360, PATH = [{ from: 42_576, to: 46_826 }], DT = 1 / 30;
/** Rides along until he is gone, or for so many seconds. */
function ride(o: { v?: number; from?: number; dir?: 1 | -1; x?: number; chance?: number; others?: (s: number, t: number) => Runner[]; seconds?: number; man?: Scooter }) {
  const dir = o.dir ?? 1, man = o.man ?? new Scooter(LOOP, PATH, () => 1.25, () => o.chance ?? 0.5), seen: { t: number; gap: number; x: number; v: number; s: number; others: Runner[] }[] = [];
  let s = o.from ?? (dir > 0 ? 42_300 : 47_100), times = 0, was = false;
  for (let t = 0; t < (o.seconds ?? 700); t += DT) {
    const v = o.v ?? 9, me: Runner = { s, x: o.x ?? 0.35 * dir, v, dir }, others = o.others?.(s, t) ?? [];
    man.step(DT, man.pick([me]), others); s += dir * v * DT;
    if (man.here && !was) times++;
    was = man.here;
    if (man.here) seen.push({ t, gap: (man.s - s) * dir, x: man.x * dir, v: man.v, s: man.s, others });
  }
  return { seen, times, man };
}

describe('the man on the electric scooter', () => {
  it('comes up from behind, goes past once and is gone', () => {
    for (const dir of [1, -1] as const) for (const v of [5, 8, 11]) {
      const { seen, times } = ride({ v, dir, seconds: 3400 / v });
      expect(times).toBe(1); expect(seen[0]!.gap).toBeLessThan(-BEHIND + 5); expect(seen.at(-1)!.gap).toBeGreaterThan(GONE - 5);
      for (let i = 1; i < seen.length; i++) expect(seen[i]!.gap).toBeGreaterThanOrEqual(seen[i - 1]!.gap - 1e-6);
    }
  });
  it('does 50 to 60 km/h on a free path', () => {
    for (const v of [4, 9, 13]) for (const q of ride({ v, seconds: 3400 / v }).seen) { expect(q.v).toBeGreaterThan(CRUISE - 0.01); expect(q.v).toBeLessThan(TOP + 0.01); }
  });
  it('leaves room beside the rider and never leaves the path', () => {
    for (const x of [0.2, 0.45]) for (const dir of [1, -1] as const) {
      const { seen } = ride({ x: x * dir, dir }), beside = seen.filter((q) => Math.abs(q.gap) < 1.9);
      expect(beside.length).toBeGreaterThan(3);
      for (const q of beside) expect(x - q.x).toBeGreaterThan(0.8);
      for (const q of seen) expect(Math.abs(q.x)).toBeLessThan(1.25 - 0.25);
    }
  });
  it('waits behind the rider while somebody comes towards them', () => {
    // One after another they meet the rider just when he would go past.
    const { seen } = ride({ v: 7, others: (s, t) => [{ s: 45_000 - 7 * (t % 400), x: -0.6, v: 7, dir: -1 }, { s: s + 30 - ((t * 14) % 90), x: -0.6, v: 7, dir: -1 }] });
    let met = 0;
    for (const q of seen) for (const o of q.others) if (Math.abs(o.s - q.s) < 1.2) { met++; expect(q.x + 0.6).toBeGreaterThan(0.72); }
    expect(met).toBeGreaterThan(0); expect(seen.at(-1)!.gap).toBeGreaterThan(0);
  });
  it('stays away where there is no path, too near its end, and from whoever stands', () => {
    expect(ride({ from: 10_000, seconds: 300 }).times).toBe(0); expect(ride({ from: 45_700, seconds: 200 }).times).toBe(0); expect(ride({ from: 43_500, v: 0, seconds: 200 }).times).toBe(0);
  });
  it('comes again in the next ride, and at the same place for friends', () => {
    const { man } = ride({}); man.reset(); expect(ride({ man }).times).toBe(1);
    const place = (chance: number) => { const m = new Scooter(LOOP, PATH, () => 1.25, () => chance); m.dice = (id) => (id === '' ? 0.3 : 0.9); return ride({ man: m }).seen[0]!.s; };
    expect(place(0.1)).toBeCloseTo(place(0.8), 6);
    const m = new Scooter(LOOP, PATH), a: Runner = { id: 'b', s: 43_000, x: 0, v: 9, dir: 1 }, b: Runner = { ...a, id: 'a', s: 42_990 };
    expect(m.pick([a, b])).toBe(b); expect(m.pick([b, a])).toBe(b); expect(m.pick([{ ...b, s: 20_000 }, a])).toBe(a); expect(m.pick([])).toBeNull();
  });

  it('stays away once he has come in this ride, also on the other map after a change of road', () => {
    const { man } = ride({}); expect(man.done).toBe(true); man.reset(); man.done = true; expect(ride({ man }).times).toBe(0);
  });
});

describe('his music', () => {
  const RATE = 32000, all = new Float32Array(Math.round(LONG * RATE)); polka(all, RATE, 0, all.length);
  it('is loud, never too loud, and starts over without a click', () => {
    expect(BEATS % 4).toBe(0); expect(LONG).toBeCloseTo((BEATS * 60) / BPM);
    let most = 0, jump = 0; for (let i = 0; i < all.length; i++) { most = Math.max(most, Math.abs(all[i]!)); if (i) jump = Math.max(jump, Math.abs(all[i]! - all[i - 1]!)); }
    expect(Number.isFinite(most)).toBe(true); expect(most).toBeGreaterThan(0.5); expect(most).toBeLessThan(1); expect(Math.abs(all[0]! - all.at(-1)!)).toBeLessThan(jump);
  });
  it('is the same made at once or piece by piece', () => {
    const pieces = new Float32Array(120_000); for (let from = 0; from < pieces.length; from += 4000) polka(pieces, RATE, from, from + 4000);
    let off = 0; for (let i = 0; i < pieces.length; i++) off = Math.max(off, Math.abs(all[i]! - pieces[i]!)); expect(off).toBeLessThan(1e-4);
  });
  it('comes with a motor that sings higher the faster he goes', () => { expect(whine(16).motor.hz).toBeGreaterThan(whine(13).motor.hz); expect(whine(15).motor.hz).toBeGreaterThan(200); expect(whine(15).motor.hz).toBeLessThan(400); expect(whine(0).road.gain).toBe(0); });
});

describe('how he looks', () => {
  const far = (g: THREE.BufferGeometry) => { const f = surface(MOWER), p = g.getAttribute('position'); let low = 9, high = -9; for (let i = 0; i < p.count; i++) { const d = f(p.getX(i), p.getY(i), p.getZ(i)); low = Math.min(low, d); high = Math.max(high, d); } return { low, high }; };
  it('is somebody else than the two lads by the flats', () => { for (const l of LADS) { expect(MOWER.hair).not.toBe(l.hair); expect(MOWER.cloth).not.toBe(l.cloth); expect(l.vest).toBeUndefined(); } expect(MOWER.vest).toBeDefined(); });
  it('wears the chain and the strap on him, not in him or in the air', () => {
    const c = far(chain(MOWER)), s = far(sling(MOWER));
    expect(c.low).toBeGreaterThan(-0.012); expect(c.high).toBeLessThan(0.045); expect(s.low).toBeGreaterThan(-0.012); expect(s.high).toBeLessThan(0.05);
  });
  it('stands on the board with both hands on the grips', () => {
    const plain = new THREE.MeshBasicMaterial(), f = new Figure(MOWER, 0.05, plain, plain, null), at = new THREE.Vector3();
    for (const sway of [-1, 0, 1]) for (const gaze of [-1.2, 0, 1.2]) for (const beat of [0, 0.5]) {
      f.strike(rides(beat, gaze, sway, 0)); f.object.updateMatrixWorld(true);
      const y = (b: THREE.Object3D) => b.getWorldPosition(at).clone();
      for (const [b, x] of [[f.bones.handR, 0.222], [f.bones.handL, -0.222]] as const) { const p = y(b); expect(p.x).toBeCloseTo(x, 1); expect(p.y).toBeCloseTo(1.188, 1); }
      expect(y(f.bones.footR).y).toBeGreaterThan(0.2); expect(y(f.bones.head).y).toBeGreaterThan(1.6);
    }
  });
});
