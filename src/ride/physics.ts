/** Cycling physics: power, weight, gradient, drag and rolling resistance to speed. */
export interface RiderParams {
  riderKg: number;
  /** Bike plus bottles, shoes and clothing. */
  bikeKg: number;
  /** Drag area in m². A tenth less than the July laps alone would say: that was a slow evening, and most other laps with a power meter went quicker. See tests/physics.test.ts. */
  cda: number;
  crr: number;
  /** Air density in kg/m³. */
  rho: number;
  /** Share of measured power that reaches the road. */
  efficiency: number;
  /**
   * How much quicker than on the scales the speed picks up when the pedals push harder; 1 is the road to the letter. Trainers tell of a
   * push a little late, and by the letter it feels as if nothing happens. The speed that is reached in the end, and how it is lost again, stay the same.
   */
  pickup: number;
}

export const DEFAULT_RIDER: RiderParams = {
  riderKg: 75,
  bikeKg: 9,
  cda: 0.335,
  crr: 0.0045,
  rho: 1.19,
  efficiency: 0.975,
  pickup: 1.5,
};

/** Bigger riders push more air aside, though less than their weight suggests: drag area grows with body mass to the power 0.31 (Heil 2001). */
export const riderOf = (riderKg: number, bikeKg: number): RiderParams => ({ ...DEFAULT_RIDER, riderKg, bikeKg, cda: DEFAULT_RIDER.cda * (riderKg / DEFAULT_RIDER.riderKg) ** 0.31 });

const G = 9.81;
/** Wheels store spin energy, which acts like a little extra mass. */
const WHEEL_KG = 1.2;
const MAX_STEP = 0.05;

/** Force resisting motion at speed v (m/s) on a gradient (fraction). Negative when gravity wins. */
export function resistance(v: number, grade: number, p: RiderParams): number {
  const m = p.riderKg + p.bikeKg;
  const c = 1 / Math.sqrt(1 + grade * grade);
  return m * G * (grade * c + p.crr * c) + 0.5 * p.rho * p.cda * v * v;
}

/**
 * What there is to spare for getting faster, by the pedals and by the hill, as a slope: on the road the rider pushes their own weight and the
 * bike up to speed, and feels it in the pedals as if the road went up by this much. Never less than nothing.
 */
export function gathering(v: number, watts: number, grade: number, p: RiderParams): number {
  return Math.max(0, (Math.max(0, watts) * p.efficiency) / Math.max(v, 1.2) - resistance(v, grade, p)) / ((p.riderKg + p.bikeKg) * G);
}

/** Speed after dt seconds of constant power. */
export function stepSpeed(v: number, watts: number, grade: number, dt: number, p: RiderParams): number {
  const m = p.riderKg + p.bikeKg + WHEEL_KG;
  let left = dt;
  while (left > 1e-9) {
    const h = Math.min(MAX_STEP, left);
    left -= h;
    // Below walking pace the pedals can only push so hard, so cap the drive force.
    const drive = (Math.max(0, watts) * p.efficiency) / Math.max(v, 1.2);
    // Only what the pedals have to spare is worth more, never the hill.
    const net = drive - resistance(v, grade, p), spare = Math.min(drive, Math.max(0, net));
    v = Math.max(0, v + ((net + (p.pickup - 1) * spare) / m) * h);
  }
  return v;
}

/** Steady speed for a power and gradient, by bisection. */
export function steadySpeed(watts: number, grade: number, p: RiderParams): number {
  let lo = 0;
  let hi = 40;
  for (let i = 0; i < 60; i++) {
    const v = (lo + hi) / 2;
    if (resistance(v, grade, p) * v > watts * p.efficiency) hi = v;
    else lo = v;
  }
  return (lo + hi) / 2;
}
