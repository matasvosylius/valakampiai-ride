import { describe, expect, it } from 'vitest';
import { parseWorkout, workoutAt } from '../src/workouts/parse';

const zwo = `<?xml version="1.0"?><workout_file><name><![CDATA[Sweet & Spot]]></name><workout>
<Warmup Duration="600" PowerLow="0.45" PowerHigh="0.75" Cadence="85"/>
<IntervalsT Repeat="3" OnDuration="480" OffDuration="120" OnPower="0.9" OffPower="0.5"/>
<SteadyState Duration="300" Power="0.65"><textevent timeoffset="10" message="Hold it"/></SteadyState>
<FreeRide Duration="60" FlatRoad="1"/>
<Cooldown Duration="300" PowerLow="0.4" PowerHigh="0.6"/>
</workout></workout_file>`;

describe('workouts', () => {
  it('reads a .zwo export', () => {
    const w = parseWorkout('a.ZWO', zwo, 250);
    expect(w.name).toBe('Sweet & Spot');
    expect(w.duration).toBe(600 + 3 * 600 + 300 + 60 + 300);
    expect(w.segments.length).toBe(1 + 6 + 1 + 1 + 1);
    expect(w.segments[1]).toEqual({ duration: 480, from: 225, to: 225 });
    expect(w.segments[8]!.from).toBeNull();
    expect(w.segments[9]).toEqual({ duration: 300, from: 150, to: 100 }); // always downwards
  });
  it('reads .erg in watts and .mrc in percent', () => {
    const file = (unit: string, a: number, b: number) =>
      `[COURSE HEADER]\nVERSION = 2\nDESCRIPTION = Test\nMINUTES ${unit}\n[END COURSE HEADER]\n[COURSE DATA]\n0.00\t${a}\n10.00\t${b}\n10.00\t${b}\n12.50\t${b}\n[END COURSE DATA]`;
    const erg = parseWorkout('x.erg', file('WATTS', 100, 200), 250);
    const mrc = parseWorkout('x.mrc', file('PERCENT', 40, 80), 250);
    expect(erg.segments).toEqual([{ duration: 600, from: 100, to: 200 }, { duration: 150, from: 200, to: 200 }]);
    expect(mrc.segments).toEqual(erg.segments);
    expect(erg.name).toBe('Test');
  });
  it('gives the right target at any moment', () => {
    const w = parseWorkout('a.zwo', zwo, 200);
    expect(workoutAt(w, 300).target).toBeCloseTo(120, 5); // halfway up the warm-up
    expect(workoutAt(w, 600).target).toBe(180);
    expect(workoutAt(w, 1080).target).toBe(100);
    expect(workoutAt(w, w.duration - 330).target).toBeNull();
    expect(workoutAt(w, w.duration + 1).done).toBe(true);
  });
  it('explains files it cannot use', () => {
    expect(() => parseWorkout('a.fit', '', 200)).toThrow(/zwo/);
    expect(() => parseWorkout('a.zwo', '<x/>', 200)).toThrow(/no workout/);
  });
});
