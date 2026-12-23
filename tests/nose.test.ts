import { expect, it } from 'vitest';
import { BLOW, Nose } from '../src/ride/nose';

it("a Farmer's Blow flies once and is over in time, at any frame rate", () => {
  for (const dt of [1 / 144, 1 / 60, 1 / 20, 0.5, 1]) {
    const nose = new Nose();
    expect(nose.step(dt)).toBe(false);
    expect(nose.blow()).toBe(true);
    let flew = 0, t = 0;
    while (nose.busy) { if (nose.step(dt)) flew++; t += dt; expect(t).toBeLessThan(10); }
    expect(flew).toBe(1);
    expect(t).toBeGreaterThan(BLOW - 0.01); expect(t).toBeLessThan(BLOW + dt + 0.01);
  }
});

it('asking again while it is under way changes nothing', () => {
  const nose = new Nose();
  nose.blow(); nose.step(1);
  const at = nose.at;
  expect(nose.blow()).toBe(false); expect(nose.at).toBe(at);
  nose.reset(); expect(nose.busy).toBe(false); expect(nose.step(0.1)).toBe(false);
});
