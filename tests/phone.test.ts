import { describe, expect, it } from 'vitest';
import { gesture } from '../src/ui/gestures';
import { startLight } from '../src/world/crash';
import { counts, decimals } from '../src/world/thrift';

describe('riding with a finger', () => {
  it('tells a tap from the swipes', () => {
    expect(gesture(2, -3, 90)).toBe('tap');
    expect(gesture(160, 20, 220)).toBe('right');
    expect(gesture(-10, -150, 250)).toBe('up');
    expect(gesture(12, 150, 250)).toBe('down');
  });
  it('does nothing when it is unclear', () => {
    expect(gesture(0, 0, 900)).toBeNull(); // a finger resting on the glass
    expect(gesture(25, 5, 100)).toBeNull(); // slipped
    expect(gesture(100, 95, 200)).toBeNull(); // in between
    expect(gesture(-160, 10, 200)).toBeNull(); // left has no meaning
    expect(gesture(200, 0, 3000)).toBeNull(); // pushed about slowly
  });
});

describe('a phone that closed the page', () => {
  const kept = () => { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };
  const DAY = 86_400_000;
  it('gets everything the first time, and again after leaving in the usual way', () => {
    const s = kept();
    expect(startLight(s, 1000 * DAY)).toBe(false);
    s.removeItem('valakampiai-open'); // what keepNote does when the page is left
    expect(startLight(s, 1000 * DAY + 5000)).toBe(false);
  });
  it('gets the light version after it was closed from outside, for a week', () => {
    const s = kept();
    startLight(s, 1000 * DAY);
    expect(startLight(s, 1000 * DAY + 20_000)).toBe(true);
    s.removeItem('valakampiai-open');
    expect(startLight(s, 1006 * DAY)).toBe(true);
    s.removeItem('valakampiai-open');
    expect(startLight(s, 1008 * DAY)).toBe(false);
  });
  it('rides on where nothing can be kept', () => {
    const no = () => { throw new Error('denied'); };
    expect(startLight({ getItem: no, setItem: no, removeItem: no }, 0)).toBe(false);
  });
});

describe('the lists the shapes are made of', () => {
  it('hold the same numbers as ordinary ones, however long they get', () => {
    const a = decimals(), b: number[] = [], c = counts();
    for (let i = 0; i < 5000; i++) { a.push(i / 3, -i, 0.1); b.push(i / 3, -i, 0.1); c.push(i, i + 1, i + 2, i, i + 2, i + 3); }
    expect(a.length).toBe(15000);
    expect(a.all).toEqual(new Float32Array(b));
    expect(c.all.length).toBe(30000);
    expect([...c.all.slice(-6)]).toEqual([4999, 5000, 5001, 4999, 5001, 5002]);
  });
});
