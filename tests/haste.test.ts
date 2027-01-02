import { describe, expect, it } from 'vitest';
import { hurry, spare, unfinished } from '../src/world/haste';

describe('making what comes into sight', () => {
  it('takes a moment of each picture while somebody rides, and far more before anybody looks', () => {
    const left = () => spare(1.5) - performance.now();
    expect(left()).toBeLessThan(2);
    let then = 0;
    hurry(() => { then = left(); });
    expect(then).toBeGreaterThan(100);
    expect(left()).toBeLessThan(2);
  });
  it('tells whether something is left to be made, each time anew', () => {
    expect(hurry(() => unfinished())).toBe(true);
    expect(hurry(() => {})).toBe(false);
  });
  it('is in no haste any more after something went wrong', () => {
    expect(() => hurry(() => { throw new Error('broken'); })).toThrow('broken');
    expect(spare(1) - performance.now()).toBeLessThan(2);
  });
});
