import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dice, facts, route } from './traffic-ride';
import { Traffic } from '../src/ride/traffic';
import { gesture } from '../src/ui/gestures';
import { closedBefore, closedNow } from '../src/world/crash';
import { handheld } from '../src/world/device';
import * as THREE from 'three';
import { usePictures } from '../src/world/textures';
import { bytes, counts, decimals, halves, shorts, slim } from '../src/world/thrift';

describe('riding with a finger', () => {
  it('tells a tap from the swipes', () => {
    expect(gesture(2, -3, 90)).toBe('tap');
    expect(gesture(160, 20, 220)).toBe('right');
    expect(gesture(-160, 10, 200)).toBe('left');
    expect(gesture(-10, -150, 250)).toBe('up');
    expect(gesture(12, 150, 250)).toBe('down');
  });
  it('does nothing when it is unclear', () => {
    expect(gesture(0, 0, 900)).toBeNull(); // a finger resting on the glass
    expect(gesture(25, 5, 100)).toBeNull(); // slipped
    expect(gesture(100, 95, 200)).toBeNull(); // in between
    expect(gesture(200, 0, 3000)).toBeNull(); // pushed about slowly
  });
});

describe('a phone that closed the page', () => {
  const kept = () => { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };
  const DAY = 86_400_000;
  it('is not blamed the first time, nor after leaving in the usual way', () => {
    const s = kept();
    expect(closedNow(s, 1000 * DAY)).toBe(false);
    s.setItem('valakampiai-running', '1'); s.removeItem('valakampiai-running'); // what keepNote does when the page opens and is left
    expect(closedNow(s, 1000 * DAY + 5000)).toBe(false);
    expect(closedBefore(s, 1000 * DAY + 5000)).toBe(false);
  });
  it('is asked once, and may then try again', () => {
    const s = kept();
    s.setItem('valakampiai-running', '1');
    expect(closedNow(s, 1000 * DAY)).toBe(true);
    expect(closedNow(s, 1000 * DAY + 5000)).toBe(false);
    expect(closedBefore(s, 1006 * DAY)).toBe(true);
    expect(closedBefore(s, 1008 * DAY)).toBe(false);
  });
  it('rides on where nothing can be kept', () => {
    const no = () => { throw new Error('denied'); };
    expect(closedNow({ getItem: no, setItem: no, removeItem: no }, 0)).toBe(false);
  });
});

describe('the lists the shapes are made of', () => {
  it('hold the same numbers as ordinary ones, however long they get', () => {
    const a = decimals(), b: number[] = [], c = counts();
    for (let i = 0; i < 5000; i++) { a.push(i / 3, -i, 0.1); b.push(i / 3, -i, 0.1); c.push(i, i + 1, i + 2, i, i + 2, i + 3); }
    expect(a.length).toBe(15000);
    expect(a.take()).toEqual(new Float32Array(b));
    const corners = c.take();
    expect(corners.length).toBe(30000);
    expect([...corners.slice(-6)]).toEqual([4999, 5000, 5001, 4999, 5001, 5002]);
  });
  it('go on over many sheets, whatever comes at a time, can be changed anywhere, and are empty once taken', () => {
    const a = decimals(), b: number[] = [];
    for (let i = 0; i < 40_000; i++) {
      if (i % 3) { a.push(i, i + 0.5); b.push(i, i + 0.5); } else { a.push(i); b.push(i); }
      if (i % 7 === 0) { a.push(1, 2, 3, 4, i); b.push(1, 2, 3, 4, i); }
    }
    for (const i of [0, 255, 256, 32_767, 32_768, 65_535, 65_536, b.length - 1]) { a.put(i, -i); b[i] = -i; }
    expect(a.length).toBe(b.length);
    expect(a.take()).toEqual(new Float32Array(b));
    expect([a.length, a.take().length]).toEqual([0, 0]);
    a.push(5, 6); expect([...a.take()]).toEqual([5, 6]);
  });
});

describe('a shape the page forgets once it is on the graphics card', () => {
  it('is kept only on the strongest computers', () => {
    try {
      for (const set of ['high', 'medium', 'low'] as const) {
        usePictures(set);
        const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)), at = m.geometry.attributes.position as THREE.BufferAttribute;
        slim(m);
        at.onUploadCallback.call(at);
        expect(at.array === null, set).toBe(set !== 'high');
        expect((m.geometry.attributes.normal as THREE.InterleavedBufferAttribute).data.array.BYTES_PER_ELEMENT, set).toBe(set === 'low' ? 1 : 2);
      }
    } finally { usePictures('high'); }
  });
  it('knows how big it is, with bones or without', () => {
    usePictures('low');
    try {
      for (const Kind of [THREE.Mesh, THREE.SkinnedMesh]) {
        const m = new Kind(new THREE.BoxGeometry(1, 1, 1));
        slim(m);
        for (const a of Object.values(m.geometry.attributes)) { const from = ('data' in a ? a.data : a) as THREE.BufferAttribute; from.onUploadCallback.call(from); }
        expect((m.geometry.attributes.position as THREE.BufferAttribute).array).toBeNull();
        // What three.js does with each of them before drawing: it threw here with the dog, and the loop from Kazlų Rūda didn't start.
        expect(() => { if ((m as THREE.SkinnedMesh).boundingSphere === null) (m as THREE.SkinnedMesh).computeBoundingSphere(); }).not.toThrow();
        expect(((m as THREE.SkinnedMesh).boundingSphere ?? m.geometry.boundingSphere)!.radius).toBeCloseTo(Math.sqrt(3) / 2);
      }
    } finally { usePictures('high'); }
  });
});

describe('the game for phones', () => {
  const nav = (userAgent: string, platform = '', maxTouchPoints = 5) => ({ userAgent, platform, maxTouchPoints });
  it('is for phones and tablets only', () => {
    expect(handheld(nav('Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3 Mobile/15E148 Safari/604.1', 'iPhone'))).toBe(true);
    expect(handheld(nav('Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36', 'Linux armv81'))).toBe(true);
    const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3 Safari/605.1.15';
    expect(handheld(nav(mac, 'MacIntel', 5))).toBe(true); // an iPad
    expect(handheld(nav(mac, 'MacIntel', 0))).toBe(false);
    expect(handheld(nav('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36', 'Win32', 10))).toBe(false); // a laptop with a touch screen
  });
  it('has its own copies of the largest pictures', () => {
    const list = JSON.parse(readFileSync('public/assets/variants.json', 'utf8')) as Record<string, Record<string, string>>, phone = Object.values(list).flatMap((v) => v.phone ?? []);
    expect(phone.length).toBeGreaterThan(3);
    for (const f of phone) expect(existsSync(`public${f}`), f).toBe(true);
  });
  it('has no bus, but everybody else', () => {
    const seen = (buses: boolean) => {
      const t = new Traffic(route, { ...facts, buses }, dice(5)), kinds = new Set<string>();
      t.clear(8 * 3600);
      for (let k = 0, s = 0; k < 30 * 240; k++) { s += 0.3; t.update(1 / 30, route.wrap(s), 9, [{ s: route.wrap(s), v: 9, x: t.rider.x }]); for (const c of t.cars) kinds.add(c.kind); }
      return kinds;
    };
    expect(seen(true)).toContain('bus');
    const without = seen(false);
    expect(without).not.toContain('bus');
    expect(without.size).toBeGreaterThan(0);
  });
  it('keeps directions and colours to within what an eye can see, and leaves bright ones alone', () => {
    const a = bytes([0, 1, 0, 0.6, -0.8, 0, -1, 0, 0], true)!, c = bytes([0.2, 0.5, 1], false)!;
    expect([a.getX(1), a.getY(1), a.getZ(1)].map((v) => Math.round(v * 100) / 100)).toEqual([0.6, -0.8, 0]);
    expect(a.getX(2)).toBeCloseTo(-1, 2);
    expect(c.getY(0)).toBeCloseTo(0.5, 2);
    expect(bytes([0.2, 1.3, 0.4], false)).toBeNull();
  });
  it('keeps them so exactly elsewhere that the picture stays the same', () => {
    const way = [0.6, -0.8, 0, 0.267261, 0.534522, 0.801784], paint = [0.0312, 0.5, 1, 1.86, 0.2145, 0.004], d = shorts(way), c = halves(paint);
    const read = (a: THREE.InterleavedBufferAttribute, decode: (v: number) => number) => [0, 1].flatMap((i) => [0, 1, 2].map((k) => decode(a.data.array[i * 4 + k]!)));
    read(d, (v) => v / 32767).forEach((v, i) => expect(Math.abs(v - way[i]!)).toBeLessThan(0.00002));
    read(c, THREE.DataUtils.fromHalfFloat).forEach((v, i) => expect(Math.abs(v / paint[i]! - 1)).toBeLessThan(0.0006));
    expect(d.normalized).toBe(true);
    expect((c.data as unknown as { isFloat16BufferAttribute: boolean }).isFloat16BufferAttribute).toBe(true); // or three.js would take them for whole numbers
  });
});
