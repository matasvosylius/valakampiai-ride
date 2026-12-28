import { describe, expect, it } from 'vitest';
import { Packs } from '../src/ride/packs';
import { Passing } from '../src/ride/passing';
import { WHO, type Cyclist, type Who } from '../src/ride/road-users';
import { sizeOf, Traffic } from '../src/ride/traffic';
import { dice, facts, route } from './traffic-ride';

/** A clear road with room for any of the possible encounters. */
function encounter(who: Who, roll: number) {
  const packs = new Packs(route, () => roll, () => true, () => []);
  packs.rideAs = who;
  packs.come(61, 3100, 8, []);
  return packs;
}

describe('the men on Pinarellos', () => {
  it.each(WHO)('draws a rival more often for the woman in teal (%s)', (who) => {
    const draws = Array.from({ length: 100 }, (_, i) => encounter(who, (i + 0.5) / 100).riders);
    expect(draws.filter((riders) => riders[0]?.solo === 'rival')).toHaveLength(who === 'teal' ? 60 : 15);
  });

  it('waits behind while the rider passes a vehicle, then comes by on the left', () => {
    const packs = encounter('own', 0.9), rider = { id: 0, dir: 1 as const, s: 3100, v: 8, x: 1.25, blind: true };
    const passing = new Passing(), rival = packs.riders[0]!;
    expect(packs.riders).toHaveLength(1);
    expect(rival).toMatchObject({ dir: 1, solo: 'rival', team: null });
    rival.s = rider.s - 9;
    rival.v = rider.v;
    let side = 0;
    const ride = (seconds: number) => {
      for (let k = 0; k < seconds * 30; k++) {
        const behind = rival.s < rider.s;
        rider.s += rider.v / 30;
        packs.move(1 / 30, rider.s, rider, [], sizeOf, new Map(), passing);
        if (behind && rival.s >= rider.s) side = rider.x - rival.x;
      }
    };
    passing.claim = { from: rider.s, to: rider.s + 150, id: 1 };
    ride(12);
    expect(rival.s).toBeLessThan(rider.s - 2);
    passing.claim = null;
    ride(15);
    expect(rival.s).toBeGreaterThan(rider.s);
    expect(side).toBeGreaterThan(0.75);
    expect(packs.offer(rider.s)).toBeNull();
    expect(packs.accept(rider.s)).toBe(false);
  });

  it('matches a changing pace and overtakes again after the rider passes him back', () => {
    const traffic = new Traffic(route, facts, dice(4));
    traffic.rideAs = 'teal';
    let s = 3100, rival: Cyclist | undefined, ahead = false, passes = 0, wheel = 0, clearance = Infinity;
    for (let k = 0; k < 260 * 30; k++) {
      const v = 8 + 6 * Math.sin(k / 150);
      s += v / 30;
      traffic.update(1 / 30, route.wrap(s), v, [{ s: route.wrap(s), v, x: traffic.rider.x }]);
      rival ??= traffic.cyclists.find((c) => c.solo === 'rival');
      if (!rival || !traffic.cyclists.includes(rival)) continue;
      const off = rival.s - traffic.at;
      if (off < -4 && off > -9 && Math.abs(rival.v - v) < 0.4) wheel += 1 / 30;
      if (Math.abs(off) < 1.88) clearance = Math.min(clearance, Math.abs(rival.x - traffic.rider.x));
      if (!ahead && off > 2) { passes++; ahead = true; }
      if (off < -2) ahead = false;
    }
    expect(wheel).toBeGreaterThan(5);
    expect(passes).toBeGreaterThanOrEqual(2);
    expect(clearance).toBeGreaterThan(0.75);
  });
});
