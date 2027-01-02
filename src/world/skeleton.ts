/** The figure's proportions and its bones: where everything is while riding. All parts hang on one flat skeleton. */
import * as THREE from 'three';

export type V3 = THREE.Vector3;
export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** A point given as forward, up, right. */
export const F = (f: number, y: number, x = 0) => new THREE.Vector3(x, y, -f);
export const { clamp, lerp } = THREE.MathUtils;
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const PI = Math.PI;
/** Closes a share of the gap that does not depend on the frame rate. */
export const ease = (from: number, to: number, amount: number) => from + (to - from) * (1 - Math.exp(-amount));

// ───────────────────────────────────────────────────────────── dimensions

export const WHEEL_R = 0.34;
export const REAR = F(-0.495, WHEEL_R), FRONT = F(0.495, WHEEL_R);
export const BB = F(-0.091, 0.27);
export const CRANK = 0.1725;
export const PEDAL_X = 0.128;
export const HEAD_TOP = F(0.297, 0.826), HEAD_LOW = F(0.341, 0.692);
export const STEER_AXIS = HEAD_TOP.clone().sub(HEAD_LOW).normalize();
export const THIGH = 0.44, SHANK = 0.43, UPPER_ARM = 0.302, FOREARM = 0.262;
export const HIP = F(-0.285, 1.062, 0.09), SHOULDER = F(0.104, 1.392, 0.176), WRIST = F(0.414, 0.96, 0.222);
/** Ankle joint seen from the pedal axle, foot level. */
export const ANKLE = F(-0.125, 0.115, -0.005);
export const PELVIS = F(-0.27, 1.06), SPINE = F(-0.165, 1.2), CHEST = F(-0.03, 1.32), NECK = F(0.15, 1.462);

/** How bodies differ. Factors, unless said otherwise. */
export interface Build {
  shoulders: number; waist: number; hips: number; arms: number; legs: number; neck: number;
  /** Metres taken off the muscles. */
  lean: number;
  /** A woman's chest and face, and hair tied at the back, below the helmet. */
  woman: boolean; tail: boolean;
  /** Bare hands instead of gloves, 0..1 how dark the beard is, and a watch on the left wrist. */
  bare: boolean; beard: number; watch: boolean;
  /** Sleeves down to the wrists. */
  long?: boolean;
  /** Salt and pepper hair and beard. */
  grey?: boolean;
}
export const MAN: Build = { shoulders: 1, waist: 1, hips: 1, arms: 1, legs: 1, neck: 1, lean: 0, woman: false, tail: false, bare: false, beard: 1, watch: false };
export const WOMAN: Build = { shoulders: 0.9, waist: 0.86, hips: 1.02, arms: 0.84, legs: 0.93, neck: 0.86, lean: 0.004, woman: true, tail: true, bare: false, beard: 0, watch: false };
/** The rider: tall and slim, clean-shaven, no gloves, a white watch. */
export const ME: Build = { ...MAN, shoulders: 0.975, waist: 0.92, hips: 0.965, arms: 0.93, legs: 0.955, neck: 0.95, lean: 0.0015, bare: true, beard: 0, watch: true };
/** Two of the author's friends: one build with a short beard and a watch, one in long sleeves. */
export const BEARDED: Build = { ...MAN, waist: 0.97, bare: true, beard: 2.1, watch: true };
export const LONG: Build = { ...MAN, shoulders: 0.985, waist: 0.95, bare: true, beard: 0.25, long: true };

/** Bones from R on are the right side; the left ones follow in the same order. */
export const B = { frame: 0, steer: 1, wheelF: 2, wheelR: 3, crank: 4, pelvis: 5, spine: 6, chest: 7, head: 8, uarm: 9, farm: 10, thigh: 11, shank: 12, foot: 13 } as const;
export const RIGHT = 9, SIDE = 5;
/** Both hands can let go of the bars. Bones for the left one, its wrist, the turned end of the forearm, the shoulder, and three for each digit; the right hand and three for each of its digits. */
export const HAND = 19, CUFF = 20, TWIST = 21, CAP = 22, DIGIT = 23, HAND_R = DIGIT + 15, DIGIT_R = HAND_R + 1, BONES = DIGIT_R + 15;

/** A foot or a hand away from the bike. */
export interface Limb {
  /** 0 = on its pedal or hood, 1 = at `at`. */
  k: number;
  /** Ankle or wrist. */
  at: V3;
  /** Which way the knee points, or the place of the elbow. */
  bend: V3;
  /** Feet: toes down and turned out. Hands: bent at the wrist and turned about the forearm. Radians. */
  pitch: number; out: number;
  /** Hands: 1 = closed round the bar as on the hood, only nose up by `pitch`, wherever the forearm comes from. */
  grip: number;
}
/** A posture other than riding, seen from the road under the middle of the bike, or from under the person once they are off it. Limbs: right, left. */
export interface Stance {
  hips: V3;
  /** How far hips and shoulders lean back from the riding position, and the shoulders' turn to the left. */
  low: number; high: number; turn: number;
  /** The head on top of that: nodding up, turning left, tipping to the left. */
  nod: number; look: number; tip: number;
  feet: [Limb, Limb]; hands: [Limb, Limb];
}

/** Everything that decides where the bones are. Angles in radians; cranks: 0 = top, a quarter turn = forward. */
export interface Drive {
  right: number; left: number; level: number; steer: number; wheel: number;
  roll: number; yaw: number; sway: number; chestRoll: number; chestSway: number; dip: number;
  headRoll: number; headYaw: number; headPitch: number; breath: number;
  /** The greeting: how far the arm is up, the trunk's answer to it, the hand's sway, and whether the rider's own eyes are looking. */
  wave: number; rise: number; turn: number; swing: number; own: number;
  /** Before a corner: that arm is not raised but held out to the left, and how far the other one is held out to the right. */
  aside: boolean; out: number;
  /** Before a change of places: how far the left elbow is out, and how far the four fingers of both hands are off the bars. */
  elbow: number; fingers: number;
  /** Before something in the way: how far the right hand is behind the back, and where on its sweep from right, 1, to left, -1. */
  sweep: number; brush: number;
  /** The other posture, how much of it, and the right hand on its way to the nose. */
  stance: Stance | null; k: number; nose: number;
  /** Where the bike and the person are when they are not simply on the road, or null. */
  bike: THREE.Matrix4 | null; body: THREE.Matrix4 | null;
}
export const REST: Drive = { right: PI / 2, left: PI / 2, level: 0, steer: 0, wheel: 0, roll: 0, yaw: 0, sway: 0, chestRoll: 0, chestSway: 0, dip: 0, headRoll: 0, headYaw: 0, headPitch: 0, breath: 0, wave: 0, rise: 0, turn: 0, swing: 0, own: 0, aside: false, out: 0, elbow: 0, fingers: 0, sweep: 0, brush: 0, stance: null, k: 0, nose: 0, bike: null, body: null };

/** Toe-down angle through the stroke: heel lowest on the downstroke, highest coming back up. */
export const anklePitch = (a: number, level: number) => lerp(0.30 - 0.17 * Math.sin(a) - 0.075 * Math.cos(a), 0.1, level);

export const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);
export const t1 = V(0, 0, 0), t2 = V(0, 0, 0), t3 = V(0, 0, 0), t4 = V(0, 0, 0), root = V(0, 0, 0), tip = V(0, 0, 0);
export const h1 = V(0, 0, 0), h2 = V(0, 0, 0), h3 = V(0, 0, 0), h4 = V(0, 0, 0);
export const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), q4 = new THREE.Quaternion(), m1 = new THREE.Matrix4();
export const KNEE_POLE = V(0, 0.12, -1), ELBOW_POLE = V(0.42, -0.8, 0.42);

// ───────────────────────────────────────────────────────────── the hand

/** Right hand on the hood, forward, up, right: knuckle, two joints and tip of each finger from the first to the little one, then the thumb. */
export const DIGITS: { path: [number, number, number][]; r: number }[] = [
  { path: [[0.531, 0.9385, 0.2325], [0.566, 0.916, 0.2375], [0.5845, 0.894, 0.2305], [0.5845, 0.874, 0.2175]], r: 0.0094 },
  { path: [[0.518, 0.932, 0.2455], [0.54, 0.898, 0.2525], [0.545, 0.8735, 0.2425], [0.54, 0.8625, 0.2235]], r: 0.0096 },
  { path: [[0.5, 0.922, 0.2505], [0.517, 0.8875, 0.2545], [0.5205, 0.8655, 0.2415], [0.516, 0.858, 0.2215]], r: 0.0091 },
  { path: [[0.481, 0.912, 0.25], [0.492, 0.882, 0.2525], [0.4945, 0.8635, 0.2405], [0.491, 0.857, 0.2235]], r: 0.0081 },
  { path: [[0.452, 0.95, 0.2065], [0.486, 0.9365, 0.188], [0.514, 0.9195, 0.1805], [0.537, 0.9075, 0.1835]], r: 0.0102 }];
export const WRIST_IN = F(0.424, 0.956, 0.2205);
/** The same joints on the left, seen from the wrist. */
export const JOINTS = DIGITS.map((d) => d.path.map(([f, y, x]) => F(f, y, -x).sub(V(-WRIST.x, WRIST.y, WRIST.z))));
/** Axes of the left hand on the bars: along the middle finger, towards the thumb, out of the palm. */
export const ALONG = F(...DIGITS[1]!.path[0]!).sub(WRIST_IN).normalize(), ACROSS = F(...DIGITS[0]!.path[0]!).sub(F(...DIGITS[3]!.path[0]!));
ACROSS.addScaledVector(ALONG, -ACROSS.dot(ALONG)).normalize();
ALONG.x *= -1; ACROSS.x *= -1;
export const PALM = ALONG.clone().cross(ACROSS);
/** Open hand: degrees each joint fans towards the thumb and bends towards the palm, how far the knuckle shifts [towards the thumb, along the hand], and how much longer the finger is than on the bars. */
export const OPEN: { fan: number[]; bend: number[]; shift: [number, number]; long: number }[] = [
  { fan: [10, 9, 8], bend: [2, 7, 12], shift: [0.0045, -0.012], long: 1.08 }, { fan: [2, 1.5, 1], bend: [1, 6, 11], shift: [0.0015, 0], long: 1.2 },
  { fan: [-6, -5, -4], bend: [2, 7, 12], shift: [-0.003, 0.003], long: 1.22 }, { fan: [-16, -14, -12], bend: [4, 9, 14], shift: [-0.007, 0.006], long: 1.18 },
  { fan: [42, 46, 38], bend: [16, 12, 10], shift: [0.003, 0], long: 1.06 }];
const straight = (i: number, j: number, fan: number, bend: number) => {
  const a = (fan * PI) / 180, b = (bend * PI) / 180;
  const to = ALONG.clone().multiplyScalar(Math.cos(a)).addScaledVector(ACROSS, Math.sin(a)).multiplyScalar(Math.cos(b)).addScaledVector(PALM, Math.sin(b));
  return new THREE.Quaternion().setFromUnitVectors(JOINTS[i]![j + 1]!.clone().sub(JOINTS[i]![j]!).normalize(), to.normalize());
};
export const OPENED = OPEN.map((o, i) => o.fan.map((fan, j) => straight(i, j, fan, o.bend[j]!)));
/** A flat hand with its fingers side by side. */
const FLAT = [[4, 3, 2], [1, 0.5, 0], [-2, -2, -2], [-6, -5, -4], [30, 24, 16]].map((fan, i) => fan.map((f, j) => straight(i, j, f, i < 4 ? 3 + 2 * j : 12)));
/** The four fingers off the bars and spread away from them, while the thumb holds on. */
const SPREAD = [13, 4, -6, -17].map((fan, i) => [-22, -31, -35].map((bend, j) => straight(i, j, fan, bend)));
/** The same for the other hand. */
const flipped = (q: THREE.Quaternion) => new THREE.Quaternion(q.x, -q.y, -q.z, q.w), across = (v: V3) => V(-v.x, v.y, v.z);
const RIGHT_HAND = { joints: JOINTS.map((d) => d.map(across)), along: across(ALONG), across: across(ACROSS), spread: SPREAD.map((f) => f.map(flipped)), opened: OPENED.map((f) => f.map(flipped)), flat: FLAT.map((f) => f.map(flipped)) };
/** Turns the left hand from the bars so that its fingers point along `along` and the palm faces `palm`. */
export function handTurn(along: V3, palm: V3): THREE.Quaternion {
  const a = along.clone().normalize(), n = palm.clone().addScaledVector(a, -palm.dot(a)).normalize();
  const from = new THREE.Matrix4().makeBasis(ALONG, ACROSS, PALM), to = new THREE.Matrix4().makeBasis(a, n.clone().cross(a), n);
  return new THREE.Quaternion().setFromRotationMatrix(to.multiply(from.transpose()));
}
/** Where the wrist goes and how the hand stands: as others see it, and nearer the middle of the picture for the rider's own eyes. */
export const GREETING = {
  seen: { wrist: F(0.28, 1.765, -0.52), hand: handTurn(F(-0.02, 1, -0.2), F(1, 0, 0.12)), pole: V(-0.5, -0.8, 0.3) },
  own: { wrist: F(0.44, 1.345, -0.3), hand: handTurn(F(0.3, 1, 0.2), F(1, -0.3, 0.1)), pole: V(-0.42, -0.9, 0.02) },
};
/** The same for the left arm held out before a corner, at the height of the shoulder, the palm to the front and a little down. */
const ASIDE = {
  seen: { wrist: F(0.19, 1.4, -0.712), hand: handTurn(F(0.1, 0.02, -1), F(0.8, -0.6, 0)), pole: V(-0.25, -0.85, 0.45) },
  own: { wrist: F(0.46, 1.23, -0.43), hand: handTurn(F(0.5, 0.08, -1), F(0.6, -0.8, 0)), pole: V(-0.35, -0.9, 0.1) },
};
/** And for the other arm. */
const ASIDE_R = { seen: { wrist: across(ASIDE.seen.wrist), hand: flipped(ASIDE.seen.hand), pole: across(ASIDE.seen.pole) }, own: { wrist: across(ASIDE.own.wrist), hand: flipped(ASIDE.own.hand), pole: across(ASIDE.own.pole) } };
/** Right wrist and hand behind the small of the back, fingers to the left and the palm out, all of it in the riding position. */
export const SWEEP = { wrist: F(-0.335, 1.255, 0.13), hand: flipped(handTurn(across(F(-0.12, -0.05, -1)), across(F(-0.8, 0.6, 0)))), out: F(-0.8, 0.6, 0), pole: V(0.85, 0.02, 0.4) };
/** Right wrist while a finger of that hand closes the nose, seen in the riding position. */
const AT_NOSE = F(0.37, 1.475, 0.075);
export const OWN_SHOULDER = F(-0.17, -0.1, -0.05);

export class Rig {
  readonly bones: THREE.Bone[] = [];
  /** How the left forearm stands on the bars. */
  private farm0?: THREE.Quaternion;
  private farmR?: THREE.Quaternion;
  private seen = new THREE.Matrix4();
  private seenTurn = new THREE.Quaternion();
  private shoulder = SHOULDER.clone();

  constructor(build: Build = MAN) {
    this.shoulder.x *= build.shoulders;
    for (let i = 0; i < BONES; i++) this.bones.push(new THREE.Bone());
    this.solve(REST);
    this.farm0 = this.bones[B.farm + SIDE]!.quaternion.clone();
    this.farmR = this.bones[B.farm]!.quaternion.clone();
  }

  /** Two bones from root to tip, bending towards pole. Bones point down their own -y with x as the hinge. */
  private limb(la: number, lb: number, pole: V3, upper: THREE.Bone, lower: THREE.Bone) {
    const dir = t1.subVectors(tip, root);
    const d = Math.min(dir.length(), la + lb - 1e-5);
    dir.normalize();
    const side = t2.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize();
    const a = (la * la - lb * lb + d * d) / (2 * d), h = Math.sqrt(Math.max(0, la * la - a * a));
    const mid = t3.copy(root).addScaledVector(dir, a).addScaledVector(side, h);
    const hinge = t4.crossVectors(dir, side).normalize();
    upper.position.copy(root);
    lower.position.copy(mid);
    this.aim(upper, root, mid, hinge);
    this.aim(lower, mid, tip, hinge);
  }

  /** The left arm between the bars and the greeting: the fingers open, the hand lifts off and swings out and up. */
  private greet(d: Drive, chest: THREE.Bone) {
    const w = d.wave, go = smooth(0.05, 1, w), g = 1 - go, { seen, own } = d.aside ? ASIDE : GREETING;
    const goal = h1.lerpVectors(seen.wrist, own.wrist, d.own);
    // The body rises and turns under the arm.
    goal.x += (chest.position.x - CHEST.x) + d.swing * 0.2; goal.y += (chest.position.y - CHEST.y) - Math.abs(d.swing) * 0.03;
    // Up and off the hood first, then outwards, clear of the bars and the face.
    const b = g * g * g, c = 3 * g * g * go, e = 3 * g * go * go, f = go * go * go;
    const x = tip.x, y = tip.y, z = tip.z;
    if (d.aside) this.swingOut(goal, go, -1);
    else tip.set(b * x + c * (x - 0.05) + e * (goal.x - 0.07) + f * goal.x, b * y + c * (y + 0.13) + e * (goal.y - 0.2) + f * goal.y, b * z + c * (z + 0.03) + e * (goal.z - 0.03) + f * goal.z);
    h2.copy(ELBOW_POLE).lerp(h3.lerpVectors(seen.pole, own.pole, d.own), go);
    q3.copy(seen.hand).slerp(own.hand, d.own).premultiply(q1.setFromAxisAngle(Z, -d.swing * 1.3));
    return h2;
  }

  /** Brings the wrist from the bars out to the side, `k` of the way to `goal`. `m`: 1 for the right arm, -1 for the left one. */
  private swingOut(goal: V3, k: number, m: number) {
    const g = 1 - k, b = g * g * g, c = 3 * g * g * k, e = 3 * g * k * k, f = k * k * k, { x, y, z } = tip;
    tip.set((b + c) * x + (e + f) * goal.x + m * (0.1 * c - 0.1 * e), (b + c) * y + (e + f) * goal.y + 0.09 * c - 0.12 * e, (b + c) * z + (e + f) * goal.z - 0.035 * c - 0.16 * e);
  }

  /** Puts the bones of the left hand at the end of its arm; `turn` is how the hand stands. */
  private pose(d: Drive, turn: THREE.Quaternion, wrist: V3) {
    const b = this.bones, farm = b[B.farm + SIDE]!, uarm = b[B.uarm + SIDE]!, hand = b[HAND]!, cuff = b[CUFF]!, twist = b[TWIST]!, cap = b[CAP]!;
    const on = Math.max(smooth(0, 0.12, d.wave), d.elbow), open = smooth(0, 0.5, d.wave);
    hand.position.copy(wrist); hand.quaternion.copy(turn);
    cuff.position.copy(wrist); cuff.quaternion.copy(turn);
    twist.position.copy(farm.position); twist.quaternion.copy(farm.quaternion);
    cap.position.copy(uarm.position); cap.quaternion.copy(uarm.quaternion);
    if (on > 0 && this.farm0) {
      // The far end of the forearm turns with the hand, the near end with the elbow.
      q1.copy(farm.quaternion).invert().multiply(turn).multiply(this.farm0);
      const roll = 2 * Math.atan2(q1.y, q1.w), t = roll > PI ? roll - 2 * PI : roll < -PI ? roll + 2 * PI : roll;
      twist.quaternion.multiply(q1.setFromAxisAngle(Y, t * on));
      q1.copy(twist.quaternion).multiply(q2.copy(this.farm0).invert());
      cuff.quaternion.slerp(q1, 0.5 * on);
    }
    if (open > 0 || !d.fingers) this.digits(DIGIT, JOINTS, ALONG, ACROSS, d.aside ? FLAT : OPENED, turn, wrist, open, 5); else this.digits(DIGIT, JOINTS, ALONG, ACROSS, SPREAD, turn, wrist, d.fingers, 4);
  }

  /** The fingers of one hand, the first `many` of them as far on the way from the bars to `to` as `open` says. */
  private digits(first: number, joints: V3[][], along: V3, across: V3, to: THREE.Quaternion[][], turn: THREE.Quaternion, wrist: V3, much: number, many: number) {
    for (let i = 0; i < 5; i++) {
      const open = i < many ? much : 0, p = joints[i]!, o = OPEN[i]!, stretch = 1 + (o.long - 1) * open;
      const at = h1.copy(p[0]!).addScaledVector(across, o.shift[0] * open).addScaledVector(along, o.shift[1] * open).applyQuaternion(turn).add(wrist);
      for (let j = 0; j < 3; j++) {
        const bone = this.bones[first + i * 3 + j]!;
        bone.position.copy(at);
        bone.quaternion.copy(turn);
        if (open > 0) bone.quaternion.multiply(q1.identity().slerp(to[i]![j]!, open));
        at.add(h2.subVectors(p[j + 1]!, p[j]!).multiplyScalar(stretch).applyQuaternion(bone.quaternion));
      }
    }
  }

  private aim(bone: THREE.Bone, from: V3, to: V3, hinge: V3) {
    const y = t1.subVectors(from, to).normalize();
    const z = t2.crossVectors(hinge, y).normalize();
    m1.makeBasis(hinge, y, z);
    bone.quaternion.setFromRotationMatrix(m1);
  }

  solve(d: Drive) {
    const b = this.bones, { stance } = d, k = stance ? d.k : 0;
    const steer = b[B.steer]!, wf = b[B.wheelF]!, wr = b[B.wheelR]!, crank = b[B.crank]!;
    steer.position.copy(HEAD_TOP);
    steer.quaternion.setFromAxisAngle(STEER_AXIS, d.steer);
    wf.position.copy(FRONT).sub(HEAD_TOP).applyQuaternion(steer.quaternion).add(HEAD_TOP);
    wf.quaternion.copy(steer.quaternion).multiply(q1.setFromAxisAngle(X, -d.wheel));
    wr.position.copy(REAR);
    wr.quaternion.setFromAxisAngle(X, -d.wheel);
    crank.position.copy(BB);
    crank.quaternion.setFromAxisAngle(X, PI / 2 - d.right);
    // The bike as the person sees it: they only part when the person gets off or the bike leans on its own.
    const apart = !!(d.bike || d.body);
    this.seen.identity();
    if (d.body) this.seen.copy(d.body).invert();
    if (d.bike) this.seen.multiply(d.bike);
    this.seenTurn.setFromRotationMatrix(this.seen);

    const pelvis = b[B.pelvis]!, spine = b[B.spine]!, chest = b[B.chest]!, head = b[B.head]!;
    pelvis.position.copy(PELVIS);
    pelvis.position.x += d.sway;
    pelvis.quaternion.setFromAxisAngle(Z, d.roll).multiply(q1.setFromAxisAngle(Y, d.yaw));
    chest.position.copy(CHEST);
    chest.position.x += d.chestSway;
    chest.position.y += d.dip + d.breath * 0.6;
    chest.quaternion.setFromAxisAngle(Z, d.chestRoll).multiply(q1.setFromAxisAngle(X, d.breath * 1.5 + d.rise));
    if (d.turn) chest.quaternion.multiply(q1.setFromAxisAngle(Y, d.turn));
    spine.position.copy(SPINE);
    spine.position.x += (d.sway + d.chestSway) / 2;
    spine.position.y += d.dip * 0.4 + d.breath;
    if (stance && k > 0) {
      // Up the back from the hips, each part turned a little further than the one below.
      const { low, high } = stance, mid = (low + high) / 2;
      h1.copy(stance.hips); h1.y += d.dip * 0.5;
      h2.subVectors(SPINE, PELVIS).applyAxisAngle(X, (low + mid) / 2).add(h1); h2.y += d.breath;
      h3.subVectors(CHEST, SPINE).applyAxisAngle(X, (mid + high) / 2).applyAxisAngle(Y, stance.turn / 2).add(h2);
      pelvis.position.lerp(h1, k); spine.position.lerp(h2, k); chest.position.lerp(h3, k);
      pelvis.quaternion.slerp(q1.setFromAxisAngle(X, low).multiply(q2.setFromAxisAngle(Z, d.roll)), k);
      chest.quaternion.slerp(q1.setFromAxisAngle(Y, stance.turn).multiply(q2.setFromAxisAngle(X, high + d.breath * 1.5 + d.rise)).multiply(q2.setFromAxisAngle(Z, d.chestRoll)), k);
    }
    spine.quaternion.copy(pelvis.quaternion).slerp(chest.quaternion, 0.5);
    head.position.copy(NECK).sub(CHEST).applyQuaternion(chest.quaternion).add(chest.position);
    // The head stays level while the shoulders move under it.
    const nod = stance ? stance.nod * k : 0, look = stance ? stance.look * k : 0, tip0 = stance ? stance.tip * k : 0;
    head.quaternion.setFromAxisAngle(Y, d.headYaw + look).multiply(q1.setFromAxisAngle(X, d.headPitch + nod)).multiply(q2.setFromAxisAngle(Z, d.headRoll + tip0));

    for (let side = 0; side < 2; side++) {
      const o = side * SIDE, m = side ? -1 : 1, angle = side ? d.left : d.right;
      const foot = b[B.foot + o]!, step = stance?.feet[side], free = step ? step.k * k : 0;
      const pitch = anklePitch(angle, d.level);
      foot.position.set(m * PEDAL_X, BB.y + CRANK * Math.cos(angle), BB.z - CRANK * Math.sin(angle));
      foot.quaternion.setFromAxisAngle(X, -pitch);
      if (apart) { foot.position.applyMatrix4(this.seen); foot.quaternion.premultiply(this.seenTurn); }
      tip.copy(ANKLE); tip.x *= m;
      tip.applyQuaternion(foot.quaternion).add(foot.position);
      let knee = KNEE_POLE;
      if (step && free > 0) {
        tip.lerp(step.at, free);
        foot.quaternion.slerp(q1.setFromAxisAngle(Y, -m * step.out).multiply(q2.setFromAxisAngle(X, -step.pitch)), free);
        foot.position.copy(ANKLE); foot.position.x *= m;
        foot.position.applyQuaternion(foot.quaternion).negate().add(tip);
        knee = h2.copy(KNEE_POLE).lerp(step.bend, free);
      }
      root.copy(HIP); root.x *= m;
      root.sub(PELVIS).applyQuaternion(pelvis.quaternion).add(pelvis.position);
      this.limb(THIGH, SHANK, knee, b[B.thigh + o]!, b[B.shank + o]!);

      const hold = stance?.hands[side], off = Math.max(hold ? hold.k * k : 0, side ? 0 : Math.max(d.nose, d.sweep, smooth(0.05, 0.5, d.out)));
      tip.copy(WRIST); tip.x *= m;
      tip.sub(HEAD_TOP).applyQuaternion(steer.quaternion).add(HEAD_TOP);
      ELBOW_POLE.x = m * Math.abs(ELBOW_POLE.x);
      let pole = ELBOW_POLE;
      q3.copy(steer.quaternion);
      if (apart) { tip.applyMatrix4(this.seen); q3.premultiply(this.seenTurn); }
      root.copy(this.shoulder); root.x *= m;
      root.sub(CHEST).applyQuaternion(chest.quaternion).add(chest.position);
      let bent = 0, rolled = 0, grip = 0;
      if (off > 0) {
        h2.copy(pole);
        if (hold && hold.k * k > 0) {
          const w = hold.k * k;
          tip.lerp(hold.at, w); h2.lerp(h3.subVectors(hold.bend, root).normalize(), w);
          bent = hold.pitch * w; rolled = hold.out * w; grip = hold.grip;
        }
        if (!side && d.sweep > 0) {
          // Off the hood, round the hip, and flat across the back, wherever that is just now.
          const w = d.sweep, round = Math.sin(PI * w);
          h3.copy(SWEEP.wrist); h3.x += 0.055 * d.brush;
          tip.lerp(h3.sub(SPINE).applyQuaternion(spine.quaternion).add(spine.position), w);
          tip.x += 0.15 * round; tip.y -= 0.03 * round;
          h2.lerp(SWEEP.pole, w);
        }
        if (!side && d.out > 0) {
          const { seen, own } = ASIDE_R, go = smooth(0.05, 1, d.out);
          h3.lerpVectors(seen.wrist, own.wrist, d.own);
          h3.x += chest.position.x - CHEST.x; h3.y += chest.position.y - CHEST.y;
          this.swingOut(h3, go, 1);
          h2.copy(ELBOW_POLE).lerp(h3.lerpVectors(seen.pole, own.pole, d.own), go);
        }
        if (!side && d.nose > 0) {
          // The back of a finger against the nose, wherever the head is just now; the elbow stays out of the way.
          h3.copy(AT_NOSE).sub(NECK).applyQuaternion(head.quaternion).add(head.position);
          h4.copy(h3).sub(tip); const w = d.nose;
          tip.addScaledVector(h4, w); tip.x += 0.1 * Math.sin(PI * w);
          h2.lerp(h3.set(0.75, -0.6, 0.1), w);
          bent = lerp(bent, 0.35, w); rolled = lerp(rolled, -0.6, w);
        }
        pole = h2;
      }
      if (side && d.elbow > 0) pole = h2.copy(pole).lerp(h3.set(-1, 0.22, 0.05), d.elbow);
      if (side && d.wave > 0) {
        const turn = smooth(0.1, 0.92, d.wave);
        h4.copy(root);
        pole = this.greet(d, chest);
        root.copy(h4);
        q3.slerpQuaternions(steer.quaternion, q4.copy(q3), turn);
      }
      // The rider's own eyes sit back from the face, so the arm comes from further back too: its hidden sleeve stays outside the picture.
      if (side && d.own) root.addScaledVector(OWN_SHOULDER, d.own * smooth(0, 0.4, d.wave));
      if (!side && d.own && d.out > 0) root.addScaledVector(h3.copy(OWN_SHOULDER).setX(-OWN_SHOULDER.x), d.own * smooth(0, 0.4, d.out));
      const farm = b[B.farm + o]!;
      this.limb(UPPER_ARM, FOREARM, pole, b[B.uarm + o]!, farm);
      const loose = off * (side ? 1 - smooth(0.1, 0.5, d.wave) : 1);
      if (loose > 0 && this.farm0) {
        // Off the bars the hand carries on along the forearm.
        q4.copy(farm.quaternion).multiply(q1.setFromAxisAngle(Y, -m * rolled)).multiply(q2.setFromAxisAngle(X, -bent)).multiply(q1.copy(side ? this.farm0 : this.farmR!).invert());
        if (grip > 0) q4.slerp(q2.copy(q3).multiply(q1.setFromAxisAngle(X, bent)), grip);
        q3.slerp(q4, loose);
      }
      if (!side && d.sweep > 0) q3.slerp(q4.copy(spine.quaternion).multiply(q1.setFromAxisAngle(SWEEP.out, -0.42 * d.brush)).multiply(SWEEP.hand), smooth(0.45, 1, d.sweep));
      if (!side && d.out > 0) q3.slerp(q4.copy(ASIDE_R.seen.hand).slerp(ASIDE_R.own.hand, d.own), smooth(0.1, 0.92, d.out));
      h4.copy(farm.position).addScaledVector(h3.set(0, 1, 0).applyQuaternion(farm.quaternion), -FOREARM);
      if (side) this.pose(d, q3, off > 0 ? h4 : h4.copy(tip));
      else {
        const hand = b[HAND_R]!, r = RIGHT_HAND;
        hand.position.copy(off > 0 ? h4 : tip); hand.quaternion.copy(q3);
        if (d.sweep > 0) this.digits(DIGIT_R, r.joints, r.along, r.across, r.opened, hand.quaternion, hand.position, smooth(0.1, 0.7, d.sweep), 5);
        else if (d.out > 0) this.digits(DIGIT_R, r.joints, r.along, r.across, r.flat, hand.quaternion, hand.position, smooth(0, 0.5, d.out), 5);
        else this.digits(DIGIT_R, r.joints, r.along, r.across, r.spread, hand.quaternion, hand.position, d.fingers, 4);
      }
    }
    const frame = b[B.frame]!;
    frame.position.set(0, 0, 0); frame.quaternion.identity();
    if (d.bike) { q1.setFromRotationMatrix(d.bike); for (let i = 0; i <= B.crank; i++) { b[i]!.position.applyMatrix4(d.bike); b[i]!.quaternion.premultiply(q1); } }
    if (d.body) { q1.setFromRotationMatrix(d.body); for (let i: number = B.pelvis; i < BONES; i++) { b[i]!.position.applyMatrix4(d.body); b[i]!.quaternion.premultiply(q1); } }
  }
}
