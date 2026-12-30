import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CARS, DIESEL, sizeOf, Traffic } from '../src/ride/traffic';
import { mirrored, mirroredFacts } from '../src/ride/turning';
import { diesel, motor } from '../src/sound/levels';
import { Smoke } from '../src/world/smoke';
import { bmw, dice, facts, goTo, ride, route, safe } from './traffic-ride';

bmw(true);

describe.each([['Valakampiai', ''], ['Kazlų Rūda', 'ruda/'], ['Bezdonys', 'bezdonys/'], ['Verkiai', 'treniruociu/']] as const)('the black BMW on the loop of %s', (_, folder) => {
  it('floors it past the rider and still leaves room', () => {
    goTo(folder);
    let met = 0, hardest = 0, others = 0;
    for (const seed of [2, 3, 5, 7]) {
      const was = new Map<object, number>();
      let near = Infinity;
      safe(ride(seed, 25, () => 8.6, null, (2000 + seed * 5000) % (route.open ? route.open[1] - 13_000 : route.length), undefined, (what, _gap, _t, tr) => {
        if (what !== 'edge') return;
        for (const c of tr.cars) {
          const pull = (c.v - (was.get(c) ?? c.v)) * 30, off = c.s - tr.at;
          if (c.diesel) { if (!was.has(c)) met++; hardest = Math.max(hardest, pull); if (c.dir > 0 && Math.abs(off) < sizeOf(c).len / 2 + 0.9) near = Math.min(near, tr.rider.x - c.x - sizeOf(c).wide / 2); } else others = Math.max(others, pull);
          was.set(c, c.v);
        }
      }), 101);
      expect(near).toBeGreaterThan(0.9);
    }
    expect(met).toBeGreaterThan(3);
    expect(hardest).toBeGreaterThan(others + 1);
  }, 90_000);
  it('is about one car in eight, whichever way round the rider goes', () => {
    goTo(folder);
    for (const [r, f] of [[route, facts], [mirrored(route), mirroredFacts(facts, route.length)]] as const) {
      // Three rides: with the hundred cars of one of them it is still a matter of luck.
      const seen = new Set<object>(), black = new Set<object>();
      for (const seed of [8, 9, 10]) for (let k = 0, t = new Traffic(r, f, dice(seed)); k < 45_000; k++) { t.update(1 / 10, r.wrap(k * 0.9), 9, []); for (const c of t.cars) { seen.add(c); if (c.diesel) black.add(c); } expect(t.cars.length).toBeLessThanOrEqual(CARS + 1); }
      expect(black.size / seen.size).toBeGreaterThan(DIESEL.share * 0.5); expect(black.size / seen.size).toBeLessThan(DIESEL.share * 1.7);
    }
  }, 90_000);
});

describe('its engine', () => {
  it('growls deeper and louder than a petrol car, most of all when it pulls', () => {
    for (let v = 0; v < 32; v += 0.5) for (const pulls of [-5, 0, 2, 5]) {
      const d = diesel(v, pulls);
      expect(d.engine.gain).toBeGreaterThan(motor('car', v, pulls).engine.gain);
      expect(d.engine.hz).toBeGreaterThan(25); expect(d.engine.hz).toBeLessThan(170);
      expect(diesel(v, 4).knock.gain).toBeGreaterThan(diesel(v, 0).knock.gain);
      if (pulls <= 0) expect(d.turbo.gain).toBe(0);
    }
  });
});

describe('its smoke', () => {
  const pipes = [new THREE.Vector3(0, 0.25, 0.5), new THREE.Vector3(0, 0.25, -0.5)], way = new THREE.Vector3(1, 0, 0);
  it('hangs behind the car, rises, and is gone after a few seconds', () => {
    const smoke = new Smoke(dice(2)), at = smoke.object.geometry.getAttribute('aAt').array, look = smoke.object.geometry.getAttribute('aLook').array;
    let x = 0;
    for (let k = 0; k < 45; k++) { x += 15 / 30; for (const p of pipes) p.x = x; smoke.blow(1 / 30, pipes, way, 15, 1); smoke.step(1 / 30); }
    expect(smoke.puffing).toBeGreaterThan(90); expect(smoke.object.visible).toBe(true);
    for (let i = 0; i < look.length / 4; i++) if (look[i * 4 + 1]! > 0) { expect(at[i * 3]!).toBeLessThan(x + 0.6); expect(at[i * 3 + 1]!).toBeGreaterThan(0.1); expect(at[i * 3 + 1]!).toBeLessThan(5); expect(look[i * 4 + 1]!).toBeLessThanOrEqual(1); }
    expect([...at, ...look].every(Number.isFinite)).toBe(true);
    for (let k = 0; k < 120; k++) smoke.step(1 / 30);
    expect(smoke.puffing).toBe(0); expect(smoke.object.visible).toBe(false);
  });
  it('is not there while it only rolls along', () => { const smoke = new Smoke(dice(2)); smoke.blow(1, pipes, way, 15, 0); smoke.step(1 / 30); expect(smoke.object.visible).toBe(false); });
});
