import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Album, type Shot } from '../src/record/picture';
import { pose, stretch, withNames, worth, type Spot } from '../src/record/together';
import { Route, type RouteData } from '../src/ride/route';

const route = new Route(JSON.parse(readFileSync('public/data/route.json', 'utf8')) as RouteData);
/** Where feet and helmets are in the picture, from -1 to 1. */
function seen(all: Spot[], aspect: number) {
  const p = pose(route, all, aspect);
  if (!p) return null;
  const camera = new THREE.PerspectiveCamera(p.fov, aspect, 0.1, 500);
  camera.position.copy(p.from); camera.lookAt(p.to); camera.updateMatrixWorld(); camera.updateProjectionMatrix();
  const at = (s: Spot, up: number) => { const q = route.at(s.s); return new THREE.Vector3(q.x + q.dn * s.x, q.z + up, -(q.n - q.dx * s.x)).project(camera); };
  return all.map((s) => ({ foot: at(s, 0), head: at(s, 1.75) }));
}
const groups: [string, (s: number) => Spot[]][] = [
  ['on the wheel', (s) => [{ s, x: 1.5 }, { s: s - 2.2, x: 1.5 }]],
  ['behind a friend', (s) => [{ s, x: 1.5 }, { s: s + 3, x: 1.4 }]],
  ['side by side', (s) => [{ s, x: 1.9 }, { s: s + 0.3, x: 0.9 }]],
  ['four of them', (s) => [{ s, x: 1.5 }, { s: s - 2.3, x: 1.5 }, { s: s + 2.4, x: 1.5 }, { s: s + 4.8, x: 1.4 }]],
  ['far behind', (s) => [{ s, x: 1.5 }, { s: s - 22, x: 1.5 }]],
];

describe('a picture with friends', () => {
  it('has everybody in it from head to foot, nobody hidden, on a wide screen and on a phone', () => {
    for (const [name, group] of groups) for (const aspect of [16 / 9, 1.2, 9 / 19]) {
      let taken = 0;
      for (let s = 20; s < route.length; s += 60) {
        const all = seen(group(s), aspect);
        if (!all) continue;
        taken++;
        for (const { foot, head } of all) for (const v of [foot, head]) { expect(Math.max(Math.abs(v.x), Math.abs(v.y)), `${name} at ${s}`).toBeLessThan(0.97); expect(v.z).toBeLessThan(1); }
        // As wide as somebody seen from ahead, more or less, by their height.
        const across = [...all].sort((a, b) => a.head.x - b.head.x);
        for (let i = 1; i < across.length; i++) expect((across[i]!.head.x - across[i - 1]!.head.x) * aspect, `${name} at ${s}`).toBeGreaterThan(0.16 * (across[i]!.head.y - across[i]!.foot.y));
      }
      // Only bends are in the way.
      expect(taken, name).toBeGreaterThan(name === 'far behind' ? 30 : 60);
    }
  });

  it('is worth more with more friends, and when they are close', () => {
    const [wheel, , , four, far] = groups.map(([, g]) => worth(g(100)));
    expect(four).toBeGreaterThan(wheel!); expect(wheel).toBeGreaterThan(far!); expect(far).toBeGreaterThan(1);
    const [from, to] = stretch(groups[0]![1](100));
    expect(from).toBeLessThan(97.8); expect(to).toBeGreaterThan(106);
  });

  it('says who is on it', () => {
    expect([withNames(['Jonas']), withNames(['Jonas', 'Ona']), withNames(['Jonas', 'Ona', 'Rūta', 'Tomas'])]).toEqual(['With Jonas', 'With Jonas and Ona', 'With Jonas, Ona and 2 more']);
  });
});

describe('the album', () => {
  const drawn = { width: 800, height: 600 } as HTMLCanvasElement, display = { el: {} as Element, width: 800, height: 600 };
  /** `score` at each second, or null while nobody is near. Returns when pictures were taken, and what is left of them. */
  async function ride(seconds: number, score: (t: number) => number | null) {
    const a = new Album(async (_, w) => `${w}` as unknown as Blob), taken: number[] = [];
    for (let t = 0; t <= seconds; t++) {
      const w = score(t);
      if (w !== null && a.wantsFriends({ elapsed: t, speed: 9 }, w)) { taken.push(t); a.withFriends(drawn, t, w, `at ${t}`, display); await Promise.resolve(); await Promise.resolve(); }
    }
    return { a, taken, shots: a.shots.shots.filter((s) => s.reason === 'friends') as (Shot & { score: number })[] };
  }

  it('gets the first one as soon as a friend is near, and three in all', async () => {
    const { taken, shots, a } = await ride(250, (t) => (t > 30 ? 1.9 : null));
    expect(taken).toEqual([31, 121, 211]);
    expect(shots.map((s) => s.label)).toEqual(['at 31', 'at 121', 'at 211']);
    // With friends first, and the one without numbers is one of them.
    expect(a.shots.shots[0]!.reason).toBe('friends');
    expect(a.shots.plain!.reason).toBe('friends');
  });
  it('keeps the best, and a few from the whole of a long ride', async () => {
    const { shots } = await ride(700, (t) => (t < 100 ? 1.2 : t > 600 ? 3.9 : 1.9));
    expect(shots.map((s) => s.score)).toHaveLength(3);
    expect(shots.some((s) => s.score === 1.2)).toBe(false);
    expect(shots.some((s) => s.score === 3.9)).toBe(true);
    const long = await ride(3600, () => 1.9);
    expect(long.shots).toHaveLength(3); expect(long.taken.length).toBeLessThan(12);
    expect(long.shots[2]!.at - long.shots[0]!.at).toBeGreaterThan(1200);
  });
  it('takes a better one soon after when they come closer', async () => {
    const { taken, shots } = await ride(80, (t) => (t < 30 ? 1.1 : 1.9));
    expect(taken).toHaveLength(2);
    expect(taken[1]).toBe(30);
    expect(shots.map((s) => s.score)).toEqual([1.9]);
    // Hardly better is not worth it.
    expect((await ride(80, (t) => (t < 30 ? 1.6 : 1.8))).taken).toHaveLength(1);
  });
  it('takes none at a standstill, and none of the ride before', async () => {
    const a = new Album(async () => 'x' as unknown as Blob);
    expect([a.wantsFriends({ elapsed: 60, speed: 1 }, 2), a.wantsFriends({ elapsed: 2, speed: 9 }, 2), a.wantsFriends({ elapsed: 60, speed: 9 }, 2)]).toEqual([false, false, true]);
    a.withFriends(drawn, 60, 2, 'With Jonas', display); a.reset(); await Promise.resolve(); await Promise.resolve();
    expect(a.shots.shots).toEqual([]);
    expect(a.wantsFriends({ elapsed: 10, speed: 9 }, 2)).toBe(true);
  });
});
