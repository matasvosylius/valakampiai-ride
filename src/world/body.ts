/** The body, its clothes, helmet and glasses, generated in code in the riding position. */
import * as THREE from 'three';
import { clothUV, turnOf } from './cloth';
import { ANKLE, B, CUFF, DIGIT, DIGITS, DIGIT_R, ELBOW_POLE, F, FOREARM, HAND, HAND_R, PI, RIGHT, Rig, SIDE, THIGH, TWIST, V, WRIST, WRIST_IN, X, Y, clamp, lerp, q1, smooth, t1, t4, type Build, type V3 } from './skeleton';
import { Bucket, Loft, both, cone, cut, ellipsoid, fieldNormals, flipped, from, moved, place, skinOf, smax, smin, st, tube, type Bind, type Field, type Mesh, type Station, type Tint } from './solid';

export const SKIN: [number, number, number] = [0.41, 0.2, 0.122];

/** Where the parts of a body go: clothes of the trunk and the rest, bare limbs and fingers, gloves and watch, face, and hair. */
export interface Body { torso: Bucket; cloth: Bucket; skin: Bucket; gloves: Bucket; face: Bucket; hair: Bucket }

/** The head: looking down the road, tipped slightly. */
const HC = F(0.232, 1.592), tilt = new THREE.Quaternion().setFromAxisAngle(X, -0.1);
const H = (f: number, y: number, x = 0) => F(f, y, x).applyQuaternion(tilt).add(HC);
const hEll = (f: number, y: number, x: number, rx: number, ry: number, rf: number, pitch = 0) => ellipsoid(H(f, y, x), rx, ry, rf, tilt.clone().multiply(new THREE.Quaternion().setFromAxisAngle(X, pitch)));
type P3 = [number, number, number];

export function buildBody(build: Build, rig: Rig, { torso: torsoCloth, cloth, skin, gloves, face, hair: tailHair }: Body) {
  const joint = (b: number) => rig.bones[b]!.position.clone();
  const hip = joint(B.thigh), knee = joint(B.shank), foot = rig.bones[B.foot]!, ankle = ANKLE.clone().applyQuaternion(foot.quaternion).add(foot.position);
  const shoulder = joint(B.uarm), elbow = joint(B.farm), wrist = WRIST.clone();
  const dir = (a: V3, b: V3) => b.clone().sub(a).normalize();
  const thighDir = dir(hip, knee), shankDir = dir(knee, ankle), uarmDir = dir(shoulder, elbow), farmDir = dir(elbow, wrist);
  const front = (d: V3) => X.clone().addScaledVector(d, -X.dot(d)).normalize().cross(d);
  const thighQ = rig.bones[B.thigh]!.quaternion, shankQ = rig.bones[B.shank]!.quaternion, farmQ = rig.bones[B.farm]!.quaternion, uarmQ = rig.bones[B.uarm]!.quaternion;

  // Legs: a profile measured along the bones plus the muscles that show. x is outwards, front is the shin and quad side.
  const on = (a: V3, b: V3, t: number, shift: number, o: number, i: number, f: number, k: number): Station => { const d = dir(a, b); return st(a.clone().lerp(b, t).addScaledVector(front(d), shift), o, f, i, k); };
  const legProfile = [
    on(hip, knee, -0.02, 0, 0.061, 0.072, 0.078, 0.094), on(hip, knee, 0.2, 0.002, 0.071, 0.076, 0.082, 0.088), on(hip, knee, 0.45, 0.004, 0.0745, 0.071, 0.08, 0.078), on(hip, knee, 0.7, 0.003, 0.0665, 0.061, 0.069, 0.063),
    on(hip, knee, 0.88, 0, 0.0565, 0.0545, 0.056, 0.052), st(knee.clone().addScaledVector(front(dir(hip, ankle)), 0.002), 0.0525, 0.05, 0.0525, 0.049),
    on(knee, ankle, 0.1, 0, 0.0515, 0.0515, 0.0475, 0.053), on(knee, ankle, 0.22, 0, 0.0525, 0.0535, 0.0435, 0.066), on(knee, ankle, 0.34, 0, 0.052, 0.054, 0.0415, 0.0705), on(knee, ankle, 0.48, 0, 0.0475, 0.048, 0.0395, 0.061),
    on(knee, ankle, 0.64, 0, 0.038, 0.038, 0.0365, 0.046), on(knee, ankle, 0.8, 0, 0.0305, 0.03, 0.033, 0.0385), on(knee, ankle, 0.93, 0, 0.0305, 0.03, 0.0325, 0.0365),
    st(F(-0.127, 0.07, -0.004).applyQuaternion(foot.quaternion).add(foot.position), 0.0285, 0.034, 0.0285, 0.033)];
  const scaled = (list: Station[], k: number) => list.map((q) => ({ ...q, o: q.o * k, i: (q.i ?? q.o) * k, a: q.a * k, b: (q.b ?? q.a) * k }));
  const leg = new Loft(scaled(legProfile, build.legs), 34);
  const near = (a: V3, b: V3, t: number, x: number, f: number) => { const d = dir(a, b); return a.clone().lerp(b, t).addScaledVector(front(d), f).add(V(x, 0, 0)); };
  const kneeFront = front(dir(hip, ankle));
  const muscles: [Field, number][] = [
    [ellipsoid(near(hip, knee, 0.55, 0.047, 0.03), 0.026, 0.125, 0.036, thighQ), 0.03],
    [ellipsoid(near(hip, knee, 0.8, -0.034, 0.024), 0.022, 0.05, 0.028, thighQ), 0.022],
    [ellipsoid(near(hip, knee, 0.79, 0.034, 0.028), 0.018, 0.055, 0.024, thighQ), 0.022],
    [ellipsoid(near(hip, knee, 0.5, 0.0, 0.056), 0.03, 0.14, 0.028, thighQ), 0.03],
    [ellipsoid(near(hip, knee, 0.55, 0.02, -0.05), 0.028, 0.13, 0.03, thighQ), 0.03],
    [ellipsoid(knee.clone().addScaledVector(kneeFront, 0.0385), 0.0215, 0.026, 0.0155, thighQ.clone().slerp(shankQ, 0.5)), 0.016],
    [ellipsoid(near(knee, ankle, 0.115, 0, 0.0405), 0.012, 0.022, 0.009, shankQ), 0.014],
    [ellipsoid(near(knee, ankle, 0.31, -0.021, -0.034), 0.0285, 0.084, 0.0345, shankQ), 0.014],
    [ellipsoid(near(knee, ankle, 0.27, 0.0225, -0.032), 0.0275, 0.074, 0.0325, shankQ), 0.014],
    [ellipsoid(near(knee, ankle, 0.36, 0.022, 0.018), 0.0225, 0.11, 0.0215, shankQ), 0.02],
    [ellipsoid(near(knee, ankle, 0.975, 0.0295, -0.004), 0.0095, 0.013, 0.012, shankQ), 0.012],
    [ellipsoid(near(knee, ankle, 0.96, -0.0295, 0.002), 0.0095, 0.013, 0.012, shankQ), 0.012]];
  const legField: Field = (x, y, z) => muscles.reduce((d, [m, k]) => smin(d, m(x, y, z) + build.lean, k), leg.sd(x, y, z));

  // Arms.
  const armRoll = -0.62;
  const arm = new Loft(scaled([
    on(shoulder, elbow, -0.05, 0, 0.05, 0.05, 0.052, 0.05), on(shoulder, elbow, 0.2, 0, 0.0475, 0.045, 0.051, 0.05), on(shoulder, elbow, 0.5, 0, 0.043, 0.0415, 0.0475, 0.0475), on(shoulder, elbow, 0.82, 0, 0.0405, 0.0395, 0.039, 0.0385),
    st(elbow.clone(), 0.0415, 0.0365, 0.0415, 0.0375, -0.1), { ...on(elbow, wrist, 0.18, 0, 0.0435, 0.0425, 0.0405, 0.0385), roll: -0.2 }, { ...on(elbow, wrist, 0.38, 0, 0.041, 0.04, 0.037, 0.0365), roll: -0.35 }, { ...on(elbow, wrist, 0.65, 0, 0.0335, 0.033, 0.029, 0.0285), roll: armRoll * 0.85 },
    { ...on(elbow, wrist, 0.9, 0, 0.0285, 0.028, 0.0215, 0.021), roll: armRoll }, { ...on(elbow, wrist, 1.02, 0, 0.0285, 0.028, 0.0205, 0.0205), roll: armRoll }], build.arms), 26);
  const armMuscles: [Field, number][] = [
    [ellipsoid(near(shoulder, elbow, 0.55, 0, 0.022), 0.028, 0.085, 0.031, uarmQ), 0.02],
    [ellipsoid(near(shoulder, elbow, 0.5, 0.012, -0.025), 0.028, 0.09, 0.027, uarmQ), 0.02],
    [ellipsoid(near(elbow, wrist, 0.2, 0.017, 0.013), 0.0245, 0.075, 0.0245, farmQ), 0.018],
    [ellipsoid(elbow.clone().add(ELBOW_POLE.clone().setX(0.42).normalize().multiplyScalar(0.033)), 0.014, 0.017, 0.012, uarmQ), 0.016]];
  const armField: Field = (x, y, z) => armMuscles.reduce((d, [m, k]) => smin(d, m(x, y, z) + build.lean * 1.4, k), arm.sd(x, y, z));

  // Torso, from the hips along the curved back to the collar. front = the back of the rider here, as the loft runs upwards.
  const wide = [build.hips, build.hips, (build.hips + build.waist) / 2, build.waist, lerp(build.waist, build.shoulders, 0.45), build.shoulders, build.shoulders, build.shoulders, build.neck, build.neck];
  const torso = new Loft([
    st(F(-0.302, 1.02), 0.135, 0.095, 0.135, 0.065), st(F(-0.283, 1.062), 0.145, 0.1, 0.145, 0.085), st(F(-0.236, 1.126), 0.145, 0.094, 0.145, 0.1), st(F(-0.166, 1.203), 0.141, 0.087, 0.141, 0.098), st(F(-0.085, 1.277), 0.146, 0.091, 0.146, 0.104),
    st(F(0.0, 1.338), 0.161, 0.096, 0.161, 0.113), st(F(0.074, 1.385), 0.162, 0.088, 0.16, 0.102), st(F(0.124, 1.426), 0.118, 0.066, 0.118, 0.078), st(F(0.158, 1.468), 0.068, 0.056, 0.068, 0.062), st(F(0.186, 1.51), 0.0575, 0.056, 0.0575, 0.056)].map((q, j) => ({ ...q, o: q.o * wide[j]!, i: (q.i ?? q.o) * wide[j]!, a: q.a * lerp(1, wide[j]!, 0.5), b: (q.b ?? q.a) * lerp(1, wide[j]!, 0.5) })), 26, X, false, 2.15);
  const cap = ellipsoid(shoulder.clone().addScaledVector(uarmDir, 0.022).add(V(0.008, 0.004, 0)), 0.0555, 0.085, 0.059, uarmQ);
  const S = build.shoulders;
  const trap = cone(F(0.142, 1.465, 0.034), F(0.092, 1.432, 0.142 * S), 0.032 - build.lean, 0.036 - build.lean);
  const blade = ellipsoid(F(0.012, 1.395, 0.092 * S), 0.05, 0.022, 0.08, new THREE.Quaternion().setFromEuler(new THREE.Euler(0.6, -0.1, -0.22)));
  const lat = ellipsoid(F(-0.02, 1.335, 0.128 * S), 0.034 - build.lean, 0.055, 0.105, new THREE.Quaternion().setFromEuler(new THREE.Euler(0.68, 0, 0)));
  const pec = ellipsoid(F(0.095, 1.322, 0.078), 0.075, 0.032, 0.062, new THREE.Quaternion().setFromEuler(new THREE.Euler(0.75, 0, 0)));
  const bust = build.woman ? ellipsoid(F(0.062, 1.268, 0.064), 0.057, 0.05, 0.057) : null;
  const body: Field = (x, y, z) => {
    let d = torso.sd(x, y, z);
    if (bust) d = smin(d, bust(x, y, z), 0.035);
    d = smin(d, trap(x, y, z), 0.05); d = smin(d, blade(x, y, z), 0.045); d = smin(d, lat(x, y, z), 0.05); d = smin(d, pec(x, y, z), 0.05);
    // A shallow furrow down the spine.
    const s = torso.s, spine = torso.v > 0 ? Math.exp(-Math.pow(x / 0.022, 2)) * smooth(0.12, 0.3, s) * smooth(0.86, 0.7, s) * 0.006 : 0;
    return d + spine;
  };
  const upperArm: Field = (x, y, z) => smin(armField(x, y, z), cap(x, y, z) + build.lean * 1.5, 0.03);
  const neckLoft = new Loft(scaled([st(F(0.118, 1.43), 0.066, 0.056, 0.066, 0.056), st(F(0.158, 1.478), 0.0575, 0.052, 0.0575, 0.055), st(F(0.192, 1.53), 0.0555, 0.05, 0.0555, 0.05), st(F(0.212, 1.575), 0.056, 0.05, 0.056, 0.045)], build.neck), 8);
  // Two rounded halves over the back of the saddle, with the body's weight flattened onto it.
  const glute = ellipsoid(F(-0.316, 1.076, 0.068), 0.0655, 0.08, 0.084, new THREE.Quaternion().setFromEuler(new THREE.Euler(0.5, 0, 0.12)));
  const seatBone = ellipsoid(F(-0.31, 1.014, 0.068), 0.054, 0.034, 0.066);
  const pelvis: Field = (x, y, z) => smax(smin(smin(torso.sd(x, y, z), glute(x, y, z), 0.045), seatBone(x, y, z), 0.035), 0.981 + 0.02 * smooth(-0.3, -0.18, -z) - 1.2 * Math.max(0, Math.abs(x) - 0.075) - y, 0.02);
  const hemN = F(0.2, 0.98).normalize(), hemAt = F(-0.385, 1.088);
  const hem: Field = (_x, y, z) => (y - hemAt.y) * hemN.y + (z - hemAt.z) * hemN.z + 0.1 * Math.max(0, -z - 0.24);
  // The shorts carry on under the jersey, tucked in a little so they never show through it.
  const shorts = both((x, y, z) => {
    const h = hem(x, y, z), under = smooth(-0.01, 0.009, h) * (0.012 + 0.03 * smooth(-0.24, -0.16, -z)), d = smin(pelvis(x, y, z), legField(x, y, z) + 0.07 * smooth(0.0, 0.03, h), 0.045);
    return d - 0.0024 + under;
  }, 0.005);
  const seatOnly: Field = (x, y, z) => smin(pelvis(x, y, z), legField(x, y, z) + 0.05 * smooth(-0.27, -0.17, -z), 0.045);
  const drape: Field = (x, y, z) => { const b = body(x, y, z); return y < 1.24 ? smin(b, seatOnly(Math.sqrt(x * x + 0.0009), y, z) - 0.002 * smooth(1.24, 1.16, y) + 0.05 * smooth(1.16, 1.24, y), 0.02) : b; };
  const jerseyHalf: Field = (x, y, z) => smin(smin(drape(x, y, z), upperArm(x, y, z), 0.042), neckLoft.sd(x, y, z) + 0.0005, 0.014) - 0.0038;
  const jersey = both(jerseyHalf, 0.006);

  const hCone = (a: [number, number, number], b: [number, number, number], ra: number, rb: number) => cone(H(...a), H(...b), ra, rb);
  const faceParts: [Field, number][] = [
    [hEll(0.032, -0.045, 0, 0.0565, 0.072, 0.06), 0.03], [hCone([-0.004, -0.058, 0.05], [0.066, -0.1, 0.012], 0.0195, 0.0175), 0.025], [hEll(0.071, -0.103, 0, 0.0205, 0.0165, 0.0195), 0.022],
    [hCone([0.082, 0.024, 0], [0.074, 0.02, 0.038], 0.0135, 0.0125), 0.018], [hEll(0.053, -0.024, 0.042, 0.0195, 0.0165, 0.0235), 0.022],
    [hCone([0.088, 0.008, 0], [0.111, -0.0305, 0], 0.0075, 0.0105), 0.014], [hEll(0.1, -0.035, 0.0105, 0.0078, 0.0068, 0.0095), 0.007],
    [hCone([0.0915, -0.0605, 0], [0.083, -0.0625, 0.021], 0.0062, 0.0038), 0.008], [hCone([0.0885, -0.0725, 0], [0.081, -0.0705, 0.0185], 0.0072, 0.004), 0.008],
    [hEll(-0.004, -0.014, 0.0765, 0.0065, 0.0305, 0.0175, 0.2), 0.008]];
  const skull = hEll(-0.014, 0.018, 0, 0.0765, 0.0905, 0.0985);
  // A softer jaw, brow and nose, fuller lips.
  const soften = build.woman ? [0.0035, 0.0045, 0.003, 0.0035, 0.0005, 0.0018, 0.0014, -0.0014, -0.0018, 0.001] : null;
  const headHalf: Field = (x, y, z) => smin(faceParts.reduce((d, [m, k], i) => smin(d, m(x, y, z) + (soften ? soften[i]! : 0), k), skull(x, y, z)), neckLoft.sd(x, y, z), 0.028);
  const headField = both(headHalf, 0.0035);

  // Darkening where parts of the body shade each other.
  const legs = both(legField), arms = both(armField);
  const all: Field = (x, y, z) => { let d = jersey(x, y, z); d = Math.min(d, shorts(x, y, z)); d = Math.min(d, legs(x, y, z)); d = Math.min(d, arms(x, y, z)); return y > 1.4 ? Math.min(d, headField(x, y, z)) : d; };
  const shade = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => {
    let o = 0;
    for (const [d, w] of [[0.018, 1.0], [0.05, 0.62], [0.11, 0.36]] as const) o += Math.max(0, d - Math.max(-0.01, all(x + nx * d, y + ny * d, z + nz * d))) / d * w;
    return clamp(1 - o * 0.44, 0.3, 1);
  };
  const clothTint: Tint = (x, y, z, nx, ny, nz) => { const a = shade(x, y, z, nx, ny, nz); return [a, a, a]; };
  const skinTint: Tint = (x, y, z, nx, ny, nz) => {
    const a = shade(x, y, z, nx, ny, nz), ax = Math.abs(x);
    // Blood nearer the surface at the joints; light that enters skin comes back red in the creases.
    const p = t4.set(ax, y, z), red = 0.55 * Math.max(smooth(0.075, 0.02, p.distanceTo(knee) - 0.02), smooth(0.065, 0.02, p.distanceTo(elbow) - 0.012)) + 0.1 * Math.sin(x * 47 + y * 31) * Math.sin(z * 39 - y * 23);
    return [SKIN[0] * lerp(0.45, 1, a) * (1 + red * 0.03), SKIN[1] * lerp(0.2, 1, a) * (1 - red * 0.13), SKIN[2] * lerp(0.12, 1, a) * (1 - red * 0.16)];
  };

  // Which bones pull on a point.
  const past = (p: V3, j: V3, d: V3) => (p.x - j.x) * d.x + (p.y - j.y) * d.y + (p.z - j.z) * d.z;
  const kneeAxis = thighDir.clone().add(shankDir).normalize(), elbowAxis = uarmDir.clone().add(farmDir).normalize(), ankleAxis = V(0, -1, 0);
  const P = V(0, 0, 0);
  const legBind: Bind = (x, y, z) => {
    P.set(Math.abs(x), y, z);
    const k = smooth(-0.06, 0.06, past(P, knee, kneeAxis)), a = smooth(-0.03, 0.028, past(P, ankle, ankleAxis)) * k;
    return [[B.thigh, 1 - k], [B.shank, k - a], [B.foot, a]];
  };
  const armBind: Bind = (x, y, z) => { P.set(Math.abs(x), y, z); const k = smooth(-0.045, 0.045, past(P, elbow, elbowAxis)); return [[B.uarm, 1 - k], [B.farm, k]]; };
  /** The left forearm can turn along its length; what the glove covers goes with the glove. */
  const armBindLeft: Bind = (x, y, z) => { P.set(Math.abs(x), y, z); const k = smooth(-0.045, 0.045, past(P, elbow, elbowAxis)), t = smooth(0.1, 0.95, past(P, elbow, farmDir) / FOREARM), g = smooth(-0.05, -0.02, past(P, wrist, farmDir)); return [[B.uarm + SIDE, 1 - k], [B.farm + SIDE, k * (1 - t)], [TWIST, k * t * (1 - g)], [CUFF, k * t * g]]; };
  const sided = (w: [number, number][], left: boolean): [number, number][] => w.map(([b, q]) => [left && b >= RIGHT ? b + SIDE : b, q]);
  const spineBind = (x: number, y: number, z: number): [number, number][] => { torso.locate(Math.abs(x), y, z); const lo = 1 - smooth(0.16, 0.42, torso.s), hi = smooth(0.42, 0.68, torso.s); return [[B.pelvis, lo], [B.spine, 1 - lo - hi], [B.chest, hi]]; };
  const jerseyBind = (x: number, y: number, z: number): [number, number][] => {
    const ax = Math.abs(x), d = torso.sd(ax, y, z) - upperArm(ax, y, z);
    P.set(ax, y, z);
    const a = smooth(-0.03, 0.05, d) * smooth(-0.06, 0.055, past(P, shoulder, uarmDir));
    return sided([...spineBind(x, y, z).map(([b, q]) => [b, q * (1 - a)] as [number, number]), [B.uarm, a]], x < 0);
  };
  const shortsBind: Bind = (x, y, z) => {
    P.set(Math.abs(x), y, z);
    const a = smooth(-0.07, 0.1, past(P, hip, thighDir)) * smooth(0.0, 0.04, P.x) * (1 - smooth(-0.025, 0.012, hem(x, y, z)));
    return sided([[B.pelvis, 1 - a], [B.thigh, a]], x < 0);
  };
  const neckBind = (_x: number, y: number, z: number): [number, number][] => { const h = smooth(1.462, 1.545, y + (z + 0.17) * -0.35); return [[B.chest, 1 - h], [B.head, h]]; };


  // Jersey.
  const cuff = build.long ? 0.8 : 0.76, cuffAt = shoulder.clone().lerp(elbow, cuff);
  const collarN = F(0.42, 0.9).normalize(), collarAt = F(0.172, 1.505);
  let shirt = skinOf(jersey, V(0, 1.0, -0.33), V(0.31, 1.58, 0.42), 0.0177, true);
  [shirt] = cut(shirt, hem, jersey, 0.004);
  [shirt] = cut(shirt, (_x, y, z) => -((y - collarAt.y) * collarN.y + (z - collarAt.z) * collarN.z), jersey, 0.004);
  [shirt] = cut(shirt, (x, y, z) => { P.set(Math.abs(x), y, z); const ax = P.x; return past(P, cuffAt, uarmDir) < 0 || body(ax, y, z) < upperArm(ax, y, z) ? Math.max(-past(P, cuffAt, uarmDir), body(ax, y, z) < upperArm(ax, y, z) ? 0.01 : -1) : -past(P, cuffAt, uarmDir); }, jersey, 0.004);
  const armhole: Field = (x, y, z) => { const ax = Math.abs(x); return upperArm(ax, y, z) - body(ax, y, z); };
  const [body2, sleeves] = cut(shirt, armhole, jersey);
  const [collar, trunk] = cut(body2, (_x, y, z) => (y - collarAt.y) * collarN.y + (z - collarAt.z) * collarN.z + 0.03, jersey);
  const torsoUV = (x: number, y: number, z: number): [number, number] => { torso.locate(x, y, z); return clothUV('torso', 0.5 + Math.atan2(torso.u, torso.v) / (2 * PI), clamp(torso.s / 0.9, 0, 1)); };
  torsoCloth.add(fieldNormals(trunk, jersey), { bone: jerseyBind, uv: torsoUV, turn: turnOf('torso'), tint: clothTint });
  const [rightSleeve, leftSleeve] = cut(sleeves, (x) => x);
  for (const [mesh, area] of [[rightSleeve, 'sleeve'], [leftSleeve, 'sleeveL']] as const) torsoCloth.add(fieldNormals(mesh, jersey), {
    bone: jerseyBind, turn: turnOf(area), tint: clothTint, uv: (x, y, z) => { arm.locate(Math.abs(x), y, z); return clothUV(area, 0.5 + Math.atan2(arm.u, -arm.v) / (2 * PI), clamp(arm.s / (arm.at[4]! * cuff * 1.04), 0, 1)); } });
  // It begins as a part of the jersey, or a crack would open round the neck.
  const collarBind = (x: number, y: number, z: number): [number, number][] => { const t = smooth(0, 0.022, (y - collarAt.y) * collarN.y + (z - collarAt.z) * collarN.z + 0.03); return [...jerseyBind(x, y, z).map(([b, q]): [number, number] => [b, q * (1 - t)]), ...neckBind(x, y, z).map(([b, q]): [number, number] => [b, q * t])]; };
  torsoCloth.add(fieldNormals(collar, jersey), { bone: collarBind, uv: () => clothUV('collar', 0.5, 0.5), tint: clothTint });

  // Rear pockets: one panel standing off the back, bulging where things are carried, open at the top.
  const pocket: Mesh = { p: [], i: [] }, PU = 36, PV = 9, puv: [number, number][] = [];
  for (let j = 0; j <= PV; j++) for (let i = 0; i <= PU; i++) {
    const u = (i / PU) * 2 - 1, v = Math.min(1, j / (PV - 1)), q = torso.frame(lerp(0.17, 0.36, v)), a = u * 1.12, c = Math.cos(a), s = Math.sin(a);
    let r = 0.13;
    const dx = q.l.x * s + q.n.x * c, dy = q.l.y * s + q.n.y * c, dz = q.l.z * s + q.n.z * c;
    for (let n = 0; n < 16; n++) r -= jersey(q.c.x + dx * r, q.c.y + dy * r, q.c.z + dz * r) * 0.85;
    const w = (u * 1.5 + 1.5) % 1, inside = Math.pow(Math.sin(PI * clamp(w, 0, 1)), 0.6), load = [0.011, 0.007, 0.0125][Math.min(2, Math.floor((u + 1) * 1.5))]!;
    const edge = smooth(1, 0.94, Math.abs(u)) * smooth(-0.02, 0.1, v), drop = j === PV ? 0.0035 : 0;
    r += lerp(0.0012, 0.0032, edge) + load * inside * edge * (0.25 + 0.75 * Math.sin(PI * clamp(v * 0.78 + 0.08, 0, 1))) - drop - (j === PV ? 0.001 : 0);
    const down = drop * 1.2;
    pocket.p.push(q.c.x + dx * r - q.t.x * down, q.c.y + dy * r - q.t.y * down, q.c.z + dz * r - q.t.z * down);
    puv.push([(u + 1) / 2, v]);
    if (i < PU && j < PV) { const k = j * (PU + 1) + i; pocket.i.push(k, k + 1, k + PU + 2, k, k + PU + 2, k + PU + 1); }
  }
  let pk = 0;
  torsoCloth.add(pocket, { bone: jerseyBind, uv: () => { const [u, v] = puv[pk++]!; return clothUV('pocket', clamp(u, 0.01, 0.99), v); }, tint: clothTint });

  // Shorts, bare legs, socks.
  const legHem = 0.66, hemPoint = hip.clone().lerp(knee, legHem);
  let bibs = skinOf(shorts, V(0, 0.8, -0.13), V(0.21, 1.2, 0.46), 0.0175, true);
  [bibs] = cut(bibs, (x, y, z) => { P.set(Math.abs(x), y, z); return -past(P, hemPoint, thighDir); }, shorts, 0.004);
  [bibs] = cut(bibs, (x, y, z) => 0.028 + 0.08 * smooth(-0.27, -0.17, -z) - hem(x, y, z));
  const along = (x: number, y: number, z: number) => { P.set(Math.abs(x), y, z); return past(P, hip, thighDir) / THIGH; };
  const [rightLeg, leftLeg] = cut(bibs, (x) => x);
  for (const [mesh, area] of [[rightLeg, 'shorts'], [leftLeg, 'shortsL']] as const) cloth.add(fieldNormals(mesh, shorts), { bone: shortsBind, turn: turnOf(area), tint: clothTint, uv: (x, y, z) => {
    const t = along(x, y, z), d = P.clone().sub(hip).addScaledVector(thighDir, -t * THIGH), n = front(thighDir);
    return clothUV(area, 0.5 + Math.atan2(d.x, -d.dot(n)) / (2 * PI), (t + 0.35) / (legHem + 0.35));
  } });
  const sockTop = lerp(leg.at[9]!, leg.at[10]!, 0.35);
  let bare = skinOf(legField, V(0.01, 0.42, -0.24), V(0.19, 1.1, 0.24), 0.0165);
  [bare] = cut(bare, (x, y, z) => { P.set(x, y, z); return past(P, hemPoint, thighDir) + 0.018; });
  [bare] = cut(bare, (x, y, z) => { leg.locate(x, y, z); return (sockTop - leg.s) * leg.length + 0.006; });
  fieldNormals(bare, legField, 0.002);
  skin.add(bare, { bone: legBind, mirror: true, uv: () => [0, 0], tint: skinTint });
  const sock = fieldNormals(tube(leg, { segs: 18, rings: [sockTop - 0.0005, ...Array.from({ length: 12 }, (_, i) => lerp(sockTop, 0.985, i / 11))], grow: 0.0016, onto: legField, wave: () => 0 }), legField, 0.002);
  cloth.add(sock, { bone: legBind, mirror: true, turn: turnOf('sock'), tint: clothTint, uv: (x, y, z) => { leg.locate(x, y, z); return clothUV('sock', 0.5 + Math.atan2(leg.u, -leg.v) / (2 * PI), clamp((leg.s - sockTop) / (1 - sockTop), 0, 1)); } });

  // Bare arms from inside the sleeve to inside the glove.
  const cuffS = arm.at[4]! * cuff;
  // A long sleeve goes on below the seam, in small folds where the arm bends.
  if (build.long) cloth.add(fieldNormals(tube(arm, { segs: 18, from: cuffS * 0.86, to: arm.at[8]!, rings: 26, grow: 0.0052, capA: 0.001, capB: 0.001, onto: armField, wave: (s) => 0.0011 * Math.sin(s * 95) * smooth(0.25, 0.1, Math.abs(s - arm.at[4]! - 0.02)) }), armField, 0.003), { bone: armBind, left: armBindLeft, mirror: true, turn: turnOf('sock'), tint: clothTint, uv: (x, y, z) => { arm.locate(Math.abs(x), y, z); return clothUV('sock', 0.5 + Math.atan2(arm.u, -arm.v) / (2 * PI), clamp(0.2 + 0.5 * (arm.s - cuffS * 0.86) / (arm.at[8]! - cuffS * 0.86), 0.2, 0.7)); } });
  skin.add(fieldNormals(tube(arm, { segs: 18, from: build.long ? arm.at[7]! : cuffS - 0.05, to: arm.at[8]! + 0.05, rings: 15, onto: armField }), armField, 0.002), { bone: armBind, left: armBindLeft, mirror: true, uv: () => [0, 0], tint: skinTint });

  // Hands on the hoods. Fingers go round the outside, the thumb round the inside, the first finger rests on the lever.
  const thin = build.bare ? 1 : 0;
  const pt = (p: P3) => F(p[0], p[1], p[2]);
  const fingers = DIGITS.slice(0, 4), thumb = DIGITS[4]!, wristIn = WRIST_IN;
  const palmParts: Field[] = [], stubs: Field[] = [];
  for (const [i, f] of fingers.entries()) {
    const knuckle = pt(f.path[0]!), next = pt(f.path[1]!), base = wristIn.clone().add(V(lerp(-0.007, 0.007, i / 3), lerp(0.003, -0.005, i / 3), 0));
    palmParts.push(cone(base, knuckle, 0.0175 - 0.001 * thin, 0.0128 - 0.0012 * thin));
    stubs.push(cone(knuckle, knuckle.clone().lerp(next, 0.45), f.r + 0.0033 - 0.0022 * thin, f.r + 0.0019 - 0.0018 * thin));
  }
  const thumbBase = cone(wristIn.clone().add(V(-0.006, 0, 0)), pt(thumb.path[1]!), 0.0165, 0.0132), thumbStub = cone(pt(thumb.path[1]!), pt(thumb.path[1]!).lerp(pt(thumb.path[2]!), 0.55), 0.0122, 0.0118);
  const heel = ellipsoid(F(0.448, 0.937, 0.236), 0.0165, 0.0155, 0.028), wristband = new Loft([{ ...on(elbow, wrist, 0.82, 0, 0.0325 - 0.003 * thin, 0.032 - 0.003 * thin, 0.0265 - 0.0035 * thin, 0.026 - 0.0035 * thin), roll: armRoll }, { ...on(elbow, wrist, 1.04, 0, 0.0295 - 0.0015 * thin, 0.029 - 0.0015 * thin, 0.0225 - 0.0015 * thin, 0.022 - 0.0015 * thin), roll: armRoll }], 4);
  const glove: Field = (x, y, z) => {
    let d = palmParts.reduce((a, f) => smin(a, f(x, y, z), 0.012), 1);
    d = smin(d, smin(thumbBase(x, y, z), heel(x, y, z), 0.014), 0.014);
    let s = 1;
    for (const f of stubs) s = smin(s, f(x, y, z), 0.0025);
    d = smin(d, s, 0.009); d = smin(d, thumbStub(x, y, z), 0.009);
    return smin(d, wristband.sd(x, y, z), 0.012);
  };
  let mitt = skinOf(glove, V(0.155, 0.845, -0.575), V(0.29, 1.03, -0.35), 0.0076);
  const handTint: Tint = (x, y, z, nx, ny, nz) => { const k = 0.0075, a = clamp(0.35 + 0.65 * Math.min(1, Math.max(0, glove(x + nx * k, y + ny * k, z + nz * k)) / k), 0.35, 1); return [a, a, a]; };
  const cuffEnd = elbow.clone().lerp(wrist, 0.86);
  [mitt] = cut(mitt, (x, y, z) => past(P.set(x, y, z), cuffEnd, farmDir), glove, 0.003);
  // On the left the palm bends at the wrist, and each finger's stub goes with its finger.
  const nearWrist = wrist.clone().addScaledVector(farmDir, -0.004);
  const mittBind = (x: number, y: number, z: number): [number, number][] => {
    P.set(x, y, z);
    const w = smooth(0.016, -0.014, past(P, nearWrist, farmDir));
    let best = 0.012, who = -1;
    for (const [i, f] of stubs.entries()) { const q = f(x, y, z); if (q < best) { best = q; who = i; } }
    const out: [number, number][] = [];
    if (who >= 0) {
      const k0 = pt(fingers[who]!.path[0]!), k = smooth(-0.02, 0.006, past(P, k0, dir(k0, pt(fingers[who]!.path[1]!))));
      out.push([DIGIT + who * 3, k], [HAND, 1 - k]);
    } else {
      const k0 = pt(thumb.path[0]!), k1 = pt(thumb.path[1]!), t = Math.min(thumbBase(x, y, z), thumbStub(x, y, z)), palm = palmParts.reduce((a, f) => Math.min(a, f(x, y, z)), 1);
      const k = smooth(-0.002, 0.016, past(P, k0, dir(k0, k1))) * smooth(-0.004, 0.006, palm - t), tipward = smooth(-0.006, 0.006, past(P, k1, dir(k1, pt(thumb.path[2]!)))) * k;
      out.push([DIGIT + 12, k - tipward], [DIGIT + 13, tipward], [HAND, 1 - k]);
    }
    return [...out.map(([b, q]) => [b, q * (1 - w)] as [number, number]), [CUFF, w]];
  };
  /** The right hand bends in the same places, but it has no wrist of its own: what lies round the wrist stays with the forearm. */
  const onRight = (left: (x: number, y: number, z: number) => [number, number][]): Bind => (x, y, z) => left(x, y, z).map(([b, w]) => [b >= DIGIT ? b - DIGIT + DIGIT_R : b === CUFF ? B.farm : HAND_R, w]);
  const palmTint: Tint = (x, y, z, nx, ny, nz) => { const a = handTint(x, y, z, nx, ny, nz)[0]; return [SKIN[0] * lerp(0.5, 1, a), SKIN[1] * lerp(0.28, 1, a) * 0.97, SKIN[2] * lerp(0.2, 1, a) * 0.95]; };
  (build.bare ? skin : gloves).add(fieldNormals(mitt, glove, 0.0015), build.bare ? { bone: onRight(mittBind), left: mittBind, mirror: true, uv: () => [0, 0], tint: palmTint } : { bone: onRight(mittBind), left: mittBind, paint: 'glove', mirror: true, tint: handTint });
  const fingerTint: Tint = (x, y, z, nx, ny, nz) => { const k = 0.006, a = clamp(0.3 + 0.7 * Math.min(1, Math.max(0, glove(x + nx * k, y + ny * k, z + nz * k)) / k), 0.3, 1) * clamp(0.8 + ny * 0.3, 0.5, 1); return [SKIN[0] * a * 1.02, SKIN[1] * a * 0.94, SKIN[2] * a * 0.92]; };
  for (const [who, f] of DIGITS.entries()) {
    const digitBind = (x: number, y: number, z: number): [number, number][] => {
      P.set(x, y, z);
      const c = f.path.map(pt), at = (j: number) => smooth(-0.006, 0.006, past(P, c[j]!, dir(c[j - 1]!, c[j]!).add(dir(c[j]!, c[j + 1]!)).normalize()));
      const k1 = at(1), k2 = at(2) * k1;
      return [[DIGIT + who * 3, 1 - k1], [DIGIT + who * 3 + 1, k1 - k2], [DIGIT + who * 3 + 2, k2]];
    };
    const p = f.path.map(pt), r = f.r, [k0, k1, k2, k3] = [p[0]!, p[1]!, p[2]!, p[3]!], mid = (u: V3, v: V3, e = 0.5) => u.clone().lerp(v, e);
    // Thicker at the joints, thinner between them.
    const beads: [V3, number][] = f === thumb ? [[mid(k1, k2, 0.1), 1], [k2, 1.04], [mid(k2, k3), 0.96], [k3, 0.84]]
      : [[mid(k0, k1, 0.25), 1], [mid(k0, k1, 0.65), 0.95], [k1, 1.05], [mid(k1, k2), 0.93], [k2, 0.97], [mid(k2, k3), 0.92], [k3, 0.82]];
    const l = new Loft(beads.map(([at, e]) => st(at, r * e, r * e)), 14, X, true);
    if (!build.bare) gloves.add(tube(l, { segs: 8, rings: 2, from: 0.06, to: f === thumb ? 0.24 : 0.34, grow: 0.0024 }), { bone: onRight(digitBind), left: digitBind, paint: 'glove', mirror: true });
    skin.add(tube(l, { segs: 8, rings: 9, capB: r * 0.95 }), { bone: onRight(digitBind), left: digitBind, mirror: true, uv: () => [0, 0], tint: fingerTint });
  }

  if (build.watch) {
    // On the left wrist, so it is made on the right and mirrored away: a strap round the arm and a flat case on the back of it.
    const at = 0.93, band = new Loft([{ ...on(elbow, wrist, at - 0.03, 0, 0.0302, 0.0298, 0.0232, 0.0228), roll: armRoll }, { ...on(elbow, wrist, at + 0.03, 0, 0.0302, 0.0298, 0.0232, 0.0228), roll: armRoll }], 2);
    const back = V(0.55, 0.8, 0.1), c = elbow.clone().lerp(wrist, at), n = back.addScaledVector(farmDir, -back.dot(farmDir)).normalize();
    const turnTo = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(n.clone().cross(farmDir).negate(), n, farmDir.clone().negate()));
    const left = (bucket: Bucket, mesh: Mesh, o: { paint: 'watch' | 'screen'; matrix?: THREE.Matrix4 }) => bucket.add(flipped(o.matrix ? moved(mesh, o.matrix) : mesh), { bone: CUFF, paint: o.paint });
    left(gloves, tube(band, { segs: 18, rings: 1, capA: 0.001, capB: 0.001, grow: 0.0008 }), { paint: 'watch' });
    left(gloves, from(new THREE.CylinderGeometry(0.0195, 0.021, 0.008, 20), new THREE.Matrix4()), { paint: 'watch', matrix: place(c.clone().addScaledVector(n, 0.0262), turnTo) });
    left(gloves, from(new THREE.CylinderGeometry(0.0168, 0.0168, 0.0012, 20), new THREE.Matrix4()), { paint: 'screen', matrix: place(c.clone().addScaledVector(n, 0.0306), turnTo) });
  }

  // Face and neck.
  const hair: Tint = (x, y, z, nx, ny, nz) => {
    const c = skinTint(x, y, z, nx, ny, nz), p = t1.set(x, y, z).sub(HC).applyQuaternion(q1.copy(tilt).invert()), f = -p.z, h = p.y;
    const k = smooth(0.012, -0.012, f + 0.02 * Math.sin(h * 60)) * smooth(-0.082, -0.058, h - 0.1 * Math.max(0, f + 0.05)) * (Math.abs(x) > 0.074 && f > -0.03 ? 0 : 1);
    const beard = build.beard * 0.32 * smooth(-0.045, -0.07, h) * smooth(-0.02, 0.02, f) * smooth(-0.135, -0.11, h);
    const lip = smooth(0.012, 0.004, Math.hypot((h + 0.066) * 1.1, Math.max(0, Math.abs(x) - 0.017))) * smooth(0.07, 0.085, f);
    // More than 1 is a short full beard, brown and a little uneven.
    const full = Math.max(0, build.beard - 1) * 0.86 * smooth(0.02, 0.16, beard) * (0.88 + 0.12 * Math.sin(x * 700) * Math.sin(y * 610 + z * 400)) * (1 - lip);
    if (full > 0) for (let e = 0; e < 3; e++) c[e] = lerp(c[e]!, [0.04, 0.024, 0.016][e]! * (0.5 + c[1] / SKIN[1] * 0.5), Math.min(0.92, full));
    return [lerp(lerp(c[0], c[0] * 0.7, beard), 0.05, k) * (1 - lip * 0.12), lerp(lerp(c[1], c[1] * 0.68, beard), 0.032, k) * (1 - lip * 0.3), lerp(lerp(c[2], c[2] * 0.72, beard), 0.022, k) * (1 - lip * 0.24)];
  };
  let headMesh = skinOf(headField, V(0, 1.4, -0.38), V(0.1, 1.72, -0.06), 0.0104, true);
  // Nothing under the helmet is ever seen.
  [headMesh] = cut(headMesh, (x, y, z) => { const p = t1.set(x, y, z).sub(HC).applyQuaternion(q1.copy(tilt).invert()); return 0.052 + 0.25 * Math.max(0, -p.z - 0.04) - p.y; });
  face.add(fieldNormals(headMesh, headField, 0.0016), { bone: neckBind, uv: () => [0, 0], tint: hair });

  if (build.tail) {
    const tail = new Loft([st(H(-0.1, -0.03), 0.017, 0.012), st(F(0.098, 1.556), 0.016, 0.0135), st(F(0.05, 1.55), 0.0215, 0.017), st(F(-0.005, 1.508), 0.0225, 0.0165), st(F(-0.048, 1.452), 0.0165, 0.0115), st(F(-0.074, 1.414), 0.005, 0.004)], 16);
    const strands: Tint = (_x, _y, z, nx, ny) => { const a = (0.72 + 0.28 * Math.sin(Math.atan2(nx, ny) * 9 + z * 40)) * clamp(0.75 + ny * 0.3, 0.45, 1); return [a, a, a]; };
    tailHair.add(tube(tail, { segs: 14, rings: 14, capA: 0.006, capB: 0.006, wave: (q) => 0.0012 * Math.sin(q * 26) }), { bone: (_x: number, _y: number, z: number) => { const k = 0.6 * smooth(-0.08, 0.06, z); return [[B.head, 1 - k], [B.chest, k]]; }, paint: 'hair', tint: strands });
  }
}

/** Long vents, fewer and wider ones, only a few large ones in front, or the smooth shell of a time trialist with a visor. */
export type Lid = 'vents' | 'open' | 'smooth' | 'aero';
/** Helmet, straps and glasses. */
export function buildHelmet(kind: Lid, head: Bucket) {
  if (kind === 'aero') return aeroHelmet(head);
  // Helmet: a shell with long vents cut through to a dark liner.
  const shellC: P3 = [-0.018, 0.034, 0], RX = 0.0985, RY = 0.1015, RF = 0.137;
  const outer = hEll(...shellC, RX, RY, RF), tail = hEll(-0.105, 0.018, 0, 0.062, 0.05, 0.058, 0.2);
  const cutLine: Field = (x, y, z) => { const p = t1.set(x, y, z).sub(HC).applyQuaternion(q1.copy(tilt).invert()), f = -p.z; return p.y - (0.026 + 0.012 * smooth(0.0, 0.09, f) - 0.05 * smooth(-0.045, -0.12, f) + 0.004 * Math.cos(f * 40)); };
  const solid: Field = (x, y, z) => smin(outer(x, y, z), tail(x, y, z), 0.03);
  // [offset from the middle, how far it closes in at the back, half width, openings from brow (0) over the top (90) to the nape (180)]
  const VENTS: [number, number, number, [number, number][]][] = kind === 'open' ? [
    [0, 0, 0.0115, [[24, 88], [106, 160]]], [0.036, 0.005, 0.0115, [[20, 84], [102, 158]]], [0.0675, 0.012, 0.0082, [[30, 92], [108, 150]]], [0.0862, 0.014, 0.003, [[70, 71]]]] : kind === 'smooth' ? [
    [0, 0, 0.0165, [[14, 62]]], [0.0465, 0.004, 0.0125, [[16, 82], [124, 150]]], [0.0745, 0.012, 0.005, [[24, 66]]], [0.0885, 0.014, 0.002, [[70, 71]]]] : [
    [0, 0, 0.0088, [[26, 78], [96, 140], [148, 170]]], [0.0305, 0.0045, 0.0092, [[22, 82], [93, 143], [151, 173]]],
    [0.0595, 0.011, 0.0086, [[28, 86], [97, 146], [154, 172]]], [0.0835, 0.014, 0.0056, [[52, 102], [112, 142]]]];
  const shell: Mesh = { p: [], i: [] }, ROWS = 52, centre = H(...shellC);
  // Columns run front to back and follow the edges of the vents, so those stay crisp.
  const column = (j: number, across: number) => (deg: number): [number, number] => {
    const [x0, close, w0, open] = VENTS[Math.abs(j)]!, sign = j < 0 ? -1 : 1;
    let o = 0;
    for (const [a, b] of open) o = Math.max(o, Math.min(smooth(a, a + 9, deg), smooth(b, b - 9, deg)));
    const wide = w0 * (0.35 + 0.65 * Math.sqrt(o)) * (deg > 90 ? 1.12 : 1), k = Math.abs(across);
    return [sign * (x0 - close * smooth(100, 170, deg)) + across * wide, k > 0.99 ? 0 : o * (k > 0.6 ? 0.8 : 1)];
  };
  const cols: ((deg: number) => [number, number])[] = [];
  const rib = (a: number, b: number) => (deg: number): [number, number] => [(column(a, 1)(deg)[0] + column(b, -1)(deg)[0]) / 2, 0];
  const rimX = (sign: number, f: number) => (deg: number): [number, number] => { const e = column(3 * sign, sign)(deg)[0]; return [lerp(e, sign * RX * 0.9995, f), 0]; };
  cols.push(rimX(-1, 1), rimX(-1, 0.6));
  for (let j = -3; j <= 3; j++) { for (const a of [-1, -0.78, 0, 0.78, 1]) cols.push(column(j, a)); if (j < 3) cols.push(rib(j, j + 1)); }
  cols.push(rimX(1, 0.6), rimX(1, 1));
  for (let i = 0; i <= ROWS; i++) for (const c of cols) {
    const deg = lerp(-8, 226, i / ROWS), [x, open] = c(deg), a = (deg * PI) / 180, k = Math.sqrt(Math.max(0, 1 - (x / RX) ** 2));
    const q = H(shellC[0] + Math.cos(a) * RF * k, shellC[1] + Math.sin(a) * RY * k, x), d = q.clone().sub(centre).normalize();
    for (let n = 0; n < 8; n++) q.addScaledVector(d, -solid(Math.abs(q.x), q.y, q.z) * 0.9);
    q.addScaledVector(d, -0.015 * open);
    shell.p.push(q.x, q.y, q.z);
  }
  for (let i = 0; i < ROWS; i++) for (let j = 0; j < cols.length - 1; j++) { const k = i * cols.length + j, l = k + cols.length; shell.i.push(k, l + 1, k + 1, k, l, l + 1); }
  const ventTint = (x: number, y: number, z: number): [number, number, number] => { const o = clamp(solid(Math.abs(x), y, z) / -0.0125, 0, 1), t = lerp(1, 0.035, smooth(0.1, 0.85, o)); return [t, t, t]; };
  const [above] = cut(shell, cutLine);
  // The lower rim is a separate dark trim.
  const [upperShell, trim] = cut(above, (x, y, z) => cutLine(x, y, z) - 0.011);
  // Those with many vents may have their sides in another colour, from the brow to behind the ears.
  const sides: Field = (x, y, z) => { const p = t1.set(x, y, z).sub(HC).applyQuaternion(q1.copy(tilt).invert()); return Math.min(Math.abs(p.x) - 0.0215 - 0.22 * Math.max(0, p.z + 0.06), 0.062 - p.z - 0.5 * (p.y - 0.06)); };
  const [flanks, crest] = kind === 'vents' ? cut(upperShell, sides) : [null, upperShell];
  if (flanks) head.add(flanks, { bone: B.head, paint: 'helmet2', tint: ventTint });
  head.add(crest, { bone: B.head, paint: 'helmet', tint: ventTint });
  head.add(trim, { bone: B.head, paint: kind === 'open' ? 'helmet' : 'satin' });
  straps(head);
  glasses(head);
}

/** A cloth cap with a curved peak. */
export function runningCap(head: Bucket) {
  const crown = new THREE.SphereGeometry(1, 24, 10, 0, 2 * PI, 0, PI / 2);
  crown.scale(0.083, 0.083, 0.108);
  head.add(from(crown, place(H(-0.012, 0.034), tilt)), { bone: B.head, paint: 'helmet' });
  const peak = new THREE.SphereGeometry(1, 20, 8).scale(0.078, 0.004, 0.062);
  const p = peak.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) - 2.6 * p.getX(i) ** 2);
  peak.computeVertexNormals();
  head.add(from(peak, place(H(0.09, 0.046), tilt)), { bone: B.head, paint: 'helmet2' });
  glasses(head);
}

function glasses(head: Bucket) {
  const lens: Mesh = { p: [], i: [] }, LU = 26, LV = 7;
  for (let j = 0; j <= LV; j++) for (let i = 0; i <= LU; i++) {
    const u = (i / LU) * 2 - 1, a = u * 1.2, v = j / LV, au = Math.abs(u), nose = Math.exp(-Math.pow(u / 0.115, 2)) * 0.017;
    const lo = -0.034 + nose + 0.016 * Math.pow(au, 3), hi = 0.024 - 0.012 * Math.pow(au, 4), y = lerp(lo, hi, v), bulge = 0.004 * Math.sin(PI * v);
    lens.p.push(...H(0.012 + (0.093 + bulge) * Math.cos(a) - 0.0035 * (1 - v), y, 0.081 * Math.sin(a) * (1 + bulge)).toArray());
    if (i < LU && j < LV) { const k = j * (LU + 1) + i; lens.i.push(k, k + LU + 2, k + 1, k, k + LU + 1, k + LU + 2); }
  }
  head.add(lens, { bone: B.head, paint: 'lens' });
  const rimPts = Array.from({ length: 9 }, (_, i): Station => { const a = (i / 8) * 1.21; return st(H(0.0125 + 0.0935 * Math.cos(a), 0.0245 - 0.012 * Math.pow(i / 8, 4), 0.0788 * Math.sin(a)), 0.0022, 0.0026); });
  head.add(tube(new Loft([...rimPts, st(H(0.015, 0.008, 0.081), 0.0016, 0.004), st(H(-0.02, 0.0, 0.082), 0.0014, 0.0032)], 20, Y, true), { segs: 6, rings: 18 }), { bone: B.head, paint: 'glasses', mirror: true });
}

function straps(head: Bucket) {
  const strap = (pts: P3[]) => head.add(tube(new Loft(pts.map((p) => st(H(...p), 0.0009, 0.0062)), 10, X), { segs: 6, rings: 9 }), { bone: B.head, paint: 'strap', mirror: true });
  strap([[0.03, 0.032, 0.083], [0.018, -0.02, 0.0785], [0.012, -0.05, 0.073], [0.022, -0.088, 0.0555], [0.042, -0.118, 0.026], [0.05, -0.1235, 0]]);
  strap([[-0.055, 0.018, 0.0815], [-0.026, -0.022, 0.0805], [0.006, -0.05, 0.0745]]);
}

/** Smooth from brow to tail, down over the ears, with a wide dark visor in place of glasses. */
function aeroHelmet(head: Bucket) {
  const dome = hEll(-0.016, 0.036, 0, 0.1, 0.101, 0.137), back = hEll(-0.12, 0.012, 0, 0.066, 0.062, 0.086, 0.28), tip = hEll(-0.185, -0.02, 0, 0.03, 0.03, 0.05, 0.4), ear = hEll(-0.018, -0.022, 0.064, 0.03, 0.062, 0.062);
  const shell = both((x, y, z) => smin(smin(smin(dome(x, y, z), back(x, y, z), 0.05), tip(x, y, z), 0.06), ear(x, y, z), 0.05), 0.006);
  const local = (x: number, y: number, z: number) => t1.set(x, y, z).sub(HC).applyQuaternion(q1.copy(tilt).invert());
  // The lower edge: over the brow, down in front of the ear, and up to the nape.
  const edge: Field = (x, y, z) => { const p = local(x, y, z), f = -p.z; return p.y - (0.046 * smooth(0.02, 0.085, f) - 0.062 * smooth(0.035, -0.015, f) + 0.03 * smooth(-0.08, -0.16, f)); };
  const [kept] = cut(skinOf(shell, V(0, 1.45, -0.42), V(0.13, 1.78, 0.03), 0.0118, true), edge, shell, 0.006);
  head.add(fieldNormals(kept, shell), { bone: B.head, paint: 'helmet' });
  const visor: Mesh = { p: [], i: [] }, U = 28, W = 8;
  for (let j = 0; j <= W; j++) for (let i = 0; i <= U; i++) {
    const u = (i / U) * 2 - 1, a = u * 1.32, v = j / W, nose = Math.exp(-Math.pow(u / 0.12, 2)) * 0.02, lo = -0.046 + nose + 0.02 * Math.pow(Math.abs(u), 3), hi = 0.062 - 0.03 * Math.pow(Math.abs(u), 3), y = lerp(lo, hi, v);
    visor.p.push(...H(0.004 + 0.112 * Math.cos(a) - 0.012 * v * v - 0.004 * (1 - v), y, 0.0985 * Math.sin(a)).toArray());
    if (i < U && j < W) { const k = j * (U + 1) + i; visor.i.push(k, k + U + 2, k + 1, k, k + U + 1, k + U + 2); }
  }
  head.add(visor, { bone: B.head, paint: 'lens' });
  straps(head);
}
