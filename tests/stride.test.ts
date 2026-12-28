import { expect, it } from 'vitest';
import { B, F, HAND, HAND_R, REST, Rig, SHANK, SIDE, WOMAN } from '../src/world/skeleton';
import { blank, run } from '../src/world/stances';

it('keeps each toe planted through push-off and lifts both feet between steps', () => {
  const rig = new Rig(WOMAN), stance = blank();
  const toe = (side: number) => {
    const shoe = rig.bones[B.foot + side * SIDE]!;
    return F(0.085, 0.01).applyQuaternion(shoe.quaternion).add(shoe.position);
  };
  for (const side of [0, 1] as const) {
    const start = side * 1.3;
    for (let i = 0; i < 50; i++) {
      const metres = start + i * 0.026;
      rig.solve({ ...REST, stance: run(stance, metres), k: 1 });
      const knee = rig.bones[B.shank + side * SIDE]!, foot = toe(side);
      expect(knee.position.distanceTo(stance.feet[side].at)).toBeCloseTo(SHANK);
      if (i <= 30) {
        expect(metres - foot.z).toBeCloseTo(start + 0.4);
        expect(foot.y).toBeCloseTo(0);
      } else {
        expect(foot.y).toBeGreaterThan(0);
        expect(toe(1 - side).y).toBeGreaterThan(0);
      }
    }
  }
});

it('swings the opposite hand forward with the leading knee', () => {
  const rig = new Rig(WOMAN);
  for (const metres of [0.8, 2.1]) {
    rig.solve({ ...REST, stance: run(blank(), metres), k: 1 });
    const z = (bone: number) => rig.bones[bone]!.position.z;
    expect((z(HAND_R) - z(HAND)) * (z(B.shank) - z(B.shank + SIDE))).toBeLessThan(0);
  }
});
