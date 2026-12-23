import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Stop } from '../src/ride/stop';
import { SimulatedTrainer } from '../src/trainer/simulated';

/** A keyboard rider who presses B, put together the way the game does it. */
async function ride() {
  const t = new SimulatedTrainer(), s = new Stop(), now = { power: 0, cadence: 0, speed: 9 };
  t.onReading = (r) => { now.power = r.power ?? 0; now.cadence = r.cadence ?? 0; };
  s.reset();
  await t.connect();
  const go = (seconds: number, look = () => {}) => {
    for (let k = 0; k < seconds * 20; k++) {
      vi.advanceTimersByTime(50);
      now.speed = s.holds ? 0 : now.power > 4 ? 9 : Math.max(0, now.speed - (s.brake || 0.3) * 0.05);
      s.step(0.05, now.speed, now.power > 4, () => ({ right: 3.6, along: 2.8, grass: 1.2 }), () => true);
      look();
    }
  };
  const b = () => { s.ask(); if (!s.asked) s.heed(); t.resting = s.asked; }, up = () => { t.nudge(10); s.heed(); };
  go(5);
  return { t, s, now, go, b, up };
}

describe('legs at rest during a break', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('shows no watts from the moment they stop until they pedal again, however long that takes', async () => {
    const { s, now, go, b, up, t } = await ride();
    expect(now.power).toBeGreaterThan(170);
    b(); go(1.5);
    expect(now.power).toBe(0); expect(now.cadence).toBe(0);
    let off = 0;
    go(90, () => { expect(now.power).toBe(0); if (s.away) off += 0.05; });
    // They went, came back by themselves, and stand beside the road.
    expect(off).toBeGreaterThan(15); expect(s.away).toBeNull(); expect(s.holds).toBe(true);
    t.nudge(-10); go(2); expect(now.power).toBe(0);
    up(); go(4);
    expect(s.holds).toBe(false); expect(now.power).toBeGreaterThan(165); expect(now.power).toBeLessThan(195);
  });
  it('gets back on the bike and rides off within seconds when they pedal again by the trees', async () => {
    const { s, now, go, b, up } = await ride();
    b();
    for (let k = 0; k < 60 && !(s.away && s.away.flow > 0.9); k++) go(0.5);
    expect(s.away!.flow).toBeGreaterThan(0.9); expect(now.power).toBe(0);
    up(); go(6);
    expect(s.away).toBeNull(); expect(s.holds).toBe(false); expect(now.speed).toBeGreaterThan(1); expect(now.power).toBeGreaterThan(165);
  });
  it('rides on when asked again, whether still rolling or already off the bike', async () => {
    const { s, now, go, b } = await ride();
    b(); go(0.6); b(); go(3);
    expect(s.away).toBeNull(); expect(s.asked).toBe(false); expect(now.power).toBeGreaterThan(160);
    b(); go(12); expect(s.away).not.toBeNull();
    b(); go(8); expect(s.away).toBeNull(); expect(s.holds).toBe(false); expect(now.power).toBeGreaterThan(160);
  });
  it('sprints straight out of a break, and a training’s watts wait too', async () => {
    const { s, now, go, b, t } = await ride();
    t.setTargetPower(230); go(3); expect(now.power).toBeGreaterThan(215);
    b(); go(12); expect(now.power).toBe(0);
    t.sprint(600); s.heed(); go(4); expect(now.power).toBeGreaterThan(500); expect(s.away).toBeNull();
    t.sprint(0); go(4); expect(now.power).toBeGreaterThan(215); expect(now.power).toBeLessThan(245);
  });
});
