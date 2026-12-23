import { describe, expect, it } from 'vitest';
import { BIRDS, song, whichBird } from '../src/sound/birds';
import { bicycle, doppler, heard, loudness, motor, WILD, wild } from '../src/sound/levels';

const dice = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

describe('what the ears get', () => {
  const north = { x: 0, z: 0, fx: 0, fz: -1 };
  it('hears things on the side where they are', () => {
    expect(heard(north, 5, 0, 5).pan).toBeGreaterThan(0.7);
    expect(heard(north, -5, 0, 5).pan).toBeLessThan(-0.7);
    expect(Math.abs(heard(north, 0, -20, 5).pan)).toBeLessThan(0.01);
    // Facing south, east is on the left.
    expect(heard({ ...north, fz: 1 }, 5, 0, 5).pan).toBeLessThan(-0.7);
  });
  it('is quieter and duller farther away', () => {
    const near = heard(north, 0, -5, 5), far = heard(north, 0, -100, 5);
    expect(near.gain).toBeGreaterThan(far.gain * 5);
    expect(near.top).toBeGreaterThan(far.top * 2);
    expect(near.gain).toBeLessThanOrEqual(1);
  });
  it('raises the pitch of what comes closer and lowers what drives away', () => {
    expect(doppler(20, 19.3, 0.05)).toBeGreaterThan(1.03);
    expect(doppler(19.3, 20, 0.05)).toBeLessThan(0.97);
    expect(doppler(5, 90, 0.05)).toBe(1);
    expect(doppler(5, 5, 0)).toBe(1);
  });
});

describe('the bike', () => {
  it('is silent at a stand', () => {
    const b = bicycle(0, 0, 0);
    expect(b.road.gain + b.wind.gain + b.chain.gain + b.ratchet.gain).toBe(0);
  });
  it('has more wind and road when faster, and less wind behind somebody', () => {
    const slow = bicycle(5, 85, 120), fast = bicycle(12, 90, 260);
    expect(fast.wind.gain).toBeGreaterThan(slow.wind.gain * 4);
    expect(fast.road.gain).toBeGreaterThan(slow.road.gain * 2);
    expect(bicycle(12, 90, 260, 0.4).wind.gain).toBeLessThan(fast.wind.gain * 0.8);
  });
  it('ticks only while it rolls without pedalling', () => {
    expect(bicycle(9, 88, 200).ratchet.gain).toBe(0);
    expect(bicycle(9, 0, 0).ratchet.gain).toBeGreaterThan(0);
    expect(bicycle(9, 0, 0).chain.gain).toBe(0);
    expect(bicycle(9, 0, 0).ratchet.hz).toBeGreaterThan(bicycle(4, 0, 0).ratchet.hz);
  });
  it('never gets loud', () => {
    for (let v = 0; v < 25; v += 0.5) { const b = bicycle(v, 100, 600); expect(b.road.gain + b.wind.gain).toBeLessThan(0.3); }
  });
});

describe('cars and the bus', () => {
  it('idles without tyre noise', () => {
    for (const kind of ['car', 'bus'] as const) { const m = motor(kind, 0, 0); expect(m.road.gain).toBe(0); expect(m.engine.gain).toBeGreaterThan(0); expect(m.engine.hz).toBeLessThan(40); }
  });
  it('stays within the range of a real engine at every speed', () => {
    for (const kind of ['car', 'bus'] as const) for (let v = 0; v < 25; v += 0.25) { const { engine } = motor(kind, v, 1); expect(engine.hz).toBeGreaterThan(25); expect(engine.hz).toBeLessThan(90); }
  });
});

describe('the wild places', () => {
  it('leaves most of the loop to the road', () => {
    const all = Array.from({ length: 5268 }, (_, s) => wild(s));
    expect(all.filter((w) => w > 0).length / all.length).toBeLessThan(0.3);
    expect(wild(2680)).toBe(0); expect(wild(0)).toBe(0); expect(wild(5268)).toBe(0);
  });
  it('comes and goes softly', () => {
    for (const [from, to] of WILD) expect(wild((from + to) / 2)).toBe(1);
    for (let s = 1; s < 5268; s++) expect(Math.abs(wild(s) - wild(s - 1))).toBeLessThan(0.02);
  });
});

describe('birds', () => {
  it.each(BIRDS)('%s sings a short song in its own range', (bird) => {
    for (let seed = 1; seed < 40; seed++) {
      const notes = song(bird, dice(seed * 7919)), last = notes.at(-1)!;
      expect(notes.length).toBeGreaterThan(3);
      expect(last.t + last.dur).toBeLessThan(12);
      notes.forEach((n, i) => {
        expect(n.gain).toBeGreaterThan(0); expect(n.gain).toBeLessThanOrEqual(1); expect(n.dur).toBeGreaterThan(0.01);
        for (const f of n.hz) { expect(f).toBeGreaterThan(400); expect(f).toBeLessThan(8000); }
        if (i) expect(n.t).toBeGreaterThanOrEqual(notes[i - 1]!.t + notes[i - 1]!.dur - 1e-9);
      });
    }
  });
  it('lets the common ones sing more often', () => {
    const count = new Map<string, number>(), r = dice(5);
    for (let i = 0; i < 2000; i++) { const b = whichBird(r); count.set(b, (count.get(b) ?? 0) + 1); }
    expect(count.size).toBe(BIRDS.length);
    expect(count.get('chaffinch')!).toBeGreaterThan(count.get('cuckoo')! * 3);
  });
});

it('the slider goes from nothing to everything', () => { expect(loudness(0)).toBe(0); expect(loudness(1)).toBe(1); expect(loudness(0.5)).toBeCloseTo(0.25); });
