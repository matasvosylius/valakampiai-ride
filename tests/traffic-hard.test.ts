import { describe, it } from 'vitest';
import { ride, safe } from './traffic-ride';

const stopAndGo = (t: number) => (t % 70 < 15 ? 0 : Math.min(10, ((t % 70) - 15) * 1.2)), even = (v: number) => () => v, waves = (every: number) => (t: number) => 8 + 6 * Math.sin(t / every);
describe('traffic around a rider who does not keep an even pace', () => {
  it('races', () => safe(ride(4, 90, even(15))));
  it('stops and starts at once', () => safe(ride(5, 90, (t) => (t % 90 < 20 ? 0 : 9), 30)));
  it('speeds up and slows down', () => safe(ride(6, 90, (t) => 9 + 7 * Math.sin(t / 25))));
  // These once went wrong: rider, ghost and two cars close together.
  it.each([[13, null], [17, 40], [41, 20]] as const)('stops and starts, ride %i', (seed, ghost) => safe(ride(seed, 100, stopAndGo, ghost)));
  it.each([[14, 80], [22, 40], [26, 20]] as const)('changes pace, ride %i', (seed, ghost) => safe(ride(seed, 100, waves(15 + seed), ghost)));
});

describe('places that were once too narrow', () => {
  const clock = (k: number) => 6.4 * 3600 + (k * 3571) % 50000;
  it.each([
    ['a car caught on the left beside another one drops back in behind', 35, (t: number) => 8.6 + 0.6 * Math.sin(t / 40), 0, 55],
    ['a car beside a slower bike hurries when the rider comes from behind', 58, waves(73), 60, 12],
    ['two cyclists are not pushed into the rider', 64, even(7), 80, 55],
    ['a bus in front of hurrying cyclists hurries as well', 140, even(11), 0, 76],
    ['a car creeping past a rider who stands still keeps its distance', 181, stopAndGo, 20, 66],
    ['a car does not start to overtake when it is already too close', 29, stopAndGo, 80, 76],
    ['a car keeps an eye on the rider while a cyclist is still beside it', 113, stopAndGo, 60, 16],
    ['a rider who stops at once is not run into', 193, stopAndGo, 60, 78],
  ] as const)('%s', (_what, k, pace, ghost, minutes) => safe(ride(100 + k, minutes, pace, ghost, 2680, clock(k))));
});
