import { describe, expect, it } from 'vitest';
import { Aim } from '../src/ui/gauge';

describe('the arrow beside the watts', () => {
  it('points up below the watts to hold and down above them, and a little off is fine', () => {
    const at = (watts: number, goal: number | null = 200) => new Aim().tell(0, watts, goal);
    expect([150, 183, 185, 200, 223, 225, 300].map((w) => at(w))).toEqual(['more', 'more', '', '', '', 'less', 'less']);
    expect(at(150, null)).toBe('');
    // Easy riding is not a matter of three watts.
    expect([at(73, 80), at(91, 80)]).toEqual(['', '']);
  });
  it('stays until they are nearly there, so that it does not flicker', () => {
    const aim = new Aim(), seen = [180, 186, 182, 188, 193, 186, 190, 230, 220, 214].map((w, i) => aim.tell(i * 250, w, 200));
    expect(seen).toEqual(['more', 'more', 'more', 'more', '', '', '', 'less', 'less', '']);
  });
  it('gives the trainer time to get there by itself', () => {
    const aim = new Aim(), seen: string[] = [];
    // From 120 to 245 W in five seconds, then the legs give in.
    for (let t = 0; t <= 20; t++) seen.push(aim.tell(t * 1000, t < 5 ? 120 + 25 * t : t < 10 ? 245 : 170, 245, true));
    expect(seen.slice(0, 16)).toEqual(Array(16).fill(''));
    expect(seen.slice(16)).toEqual(Array(5).fill('more'));
  });
});
