/**
 * The rider and their bike, generated in code. Usually that is the author, after a photo of them with their white Trek Madone, or else whichever
 * of the friends in people.ts has been chosen.
 *
 * Everything is authored in the riding position with both cranks level and forward, in metres, x = right, y = up, z = back,
 * with the origin on the road midway between the wheels. Bodies are blended distance fields turned into meshes; all parts hang
 * on one flat skeleton, so the whole bike is one draw call and the clothes another.
 */
import * as THREE from 'three';
import { buildBike, type Bike } from './bike';
import type { Who } from '../ride/road-users';
import { buildBody, buildHelmet, SKIN, type Lid } from './body';
import { blurTexture, chainTexture, clothTextures, contactTexture } from './cloth';
import { drawKit, ownKit } from './kits';
import { FRIENDS, lookOf, palette, type Person } from './people';
import { B, F, NECK, PI, REST, Rig, V, WHEEL_R, Y, clamp, ease, lerp, smooth, type Build, type Drive } from './skeleton';
import { Bucket, cogRadius, OWN, paletteTextures } from './solid';
import { AERO, blank, CLIMB, LEFT_RESTS, LOW, mix, onFoot, over, REST_CRANK, REST_LEAN, RESTS, SPRINT, STAND } from './stances';
import type { Away } from '../ride/stop';
import { breathe } from './thrift';
import type { WorldContext } from './types';

export interface RiderPose {
  /** m/s */
  speed: number;
  /** rpm, 0 = coasting */
  cadence: number;
  /** watts */
  power: number;
  /** Road gradient as a fraction. The rider pitches the bike by this, so the caller only sets position and heading. */
  grade: number;
  /** Radians, + = right. */
  lean: number;
  /** 0 = left hand on the bars, 1 = raised with an open palm. A steady climb from 0 to 1 already starts and ends softly. */
  wave?: number;
  /** Shows before a corner where they turn: the left arm held out to the side at -1, the right one at 1, both hands on the bars at 0. */
  arm?: number;
  /** Where the head turns: -1 far to the rider's own left, 1 far to the right. */
  gaze?: number;
  /** 0..1: how far they have come to rest with a foot on the ground, in which of the three ways (see stances.ts), and with which foot. */
  rest?: number;
  way?: 0 | 1 | 2;
  left?: boolean;
  /** 0..1: how low they ride, on the aero bars if there are any. */
  aero?: number;
  /** 0..1: how far out of the saddle, and how much of that is a sprint, low and in the drops (see ride/saddle.ts). */
  up?: number;
  low?: number;
  /** Clears the nose: rises from 0 to 1 while it lasts. */
  blow?: number;
  /** Tells those behind that they are about to change places: how far the left elbow is out, and how far the fingers are off the bars (see ride/cue.ts). */
  elbow?: number;
  fingers?: number;
  /** Warns them of something in the way: how far the right hand is behind the back, and where it is on its sweep from 1, right, to -1, left. */
  sweep?: number;
  brush?: number;
  /** Off the bike, and the height of the ground there against the road under the bike, metres right and forward of it. */
  away?: Away | null;
  ground?: (right: number, forward: number) => number;
}

/** `hard` is the bike with gloves and watch, `head` the helmet with glasses and hair. */
export type Part = 'hard' | 'head' | 'cloth' | 'torso' | 'skin' | 'face' | 'spokes' | 'blur' | 'chain' | 'screen';
export interface Look { build: Build; bike: Bike; lid: Lid; /** Bottles on the bike, if it isn't the usual number. */ bottles?: number }
export interface Figure { parts: Record<Part, THREE.BufferGeometry>; inverses: THREE.Matrix4[] }
/** Everything of the rider that is not the same whoever they ride as. */
interface Costume extends Figure {
  person: Person;
  palette: ReturnType<typeof paletteTextures>;
  cloth: ReturnType<typeof clothTextures>;
}
export interface Model extends Costume {
  ghost: THREE.BufferGeometry;
  chain: THREE.Texture;
  blur: THREE.Texture;
  contact: THREE.Texture;
}

const t0 = new THREE.Matrix4(), t1 = V(0, 0, 0), t2 = V(0, 0, 0), q1 = new THREE.Quaternion(), euler = new THREE.Euler(), ONE = V(1, 1, 1);
/** Where the right wrist is that holds the saddle, and the left foot once both stand beside the bike. */
const SADDLE = F(-0.33, 1.045, -0.06), LAST = STAND.feet[1].at;

/** Built once and shared by every rider on the page. */
let shared: { model: Model; users: number } | undefined;

type Buckets = Record<Part, Bucket>;
const buckets = <K extends string>(...names: K[]) => Object.fromEntries(names.map((n) => [n, new Bucket()])) as Record<K, Bucket>;
function makeBody(build: Build) {
  const rig = new Rig(build), inverses = rig.bones.map((b) => { b.updateMatrix(); return b.matrix.clone().invert(); });
  const parts = buckets('torso', 'cloth', 'skin', 'gloves', 'face', 'hair');
  buildBody(build, rig, parts);
  return { parts, inverses, foot: rig.bones[B.foot]!.matrix };
}
/** Bodies take longest, and several people share one, so they are kept until the crowd is ready. */
const bodies = new Map<Build, ReturnType<typeof makeBody>>();
function buildParts({ build, bike, lid, bottles }: Look): { b: Buckets; inverses: THREE.Matrix4[] } {
  let body = bodies.get(build);
  if (!body) bodies.set(build, (body = makeBody(build)));
  const { torso, cloth, skin, gloves, face, hair } = body.parts, frame = buckets('hard', 'spokes', 'blur', 'chain', 'screen'), head = new Bucket();
  buildBike(bike, frame, body.foot, bottles);
  buildHelmet(lid, head);
  frame.hard.join(gloves);
  return { b: { ...frame, head: head.join(hair), torso, cloth, skin, face }, inverses: body.inverses };
}
/** Lets go of what was kept to make figures. */
export const forgetBodies = () => bodies.clear();
const geometries = (b: Buckets) => Object.fromEntries((Object.keys(b) as Part[]).map((k) => [k, b[k].geometry()])) as Figure['parts'];


/** In steps, so that a phone can clear up in between. */
function* buildModel(): Generator<void, Model> {
  const { b, inverses } = buildParts(lookOf(FRIENDS.own));
  yield;
  // The ghost is one mesh in shades of near-white.
  const g = new Bucket();
  for (const k of ['hard', 'head', 'cloth', 'torso', 'skin', 'face', 'spokes', 'chain'] as const) g.join(b[k]);
  const parts = geometries(b), ghost = g.geometry(g.pale);
  yield;
  const cloth = clothTextures(ownKit);
  yield;
  return { person: FRIENDS.own, parts, ghost, inverses, palette: paletteTextures(OWN), cloth, chain: chainTexture(), blur: blurTexture(), contact: contactTexture() };
}

/** Makes what all riders share ahead of the first of them. */
export async function prepareRider() {
  if (shared) return;
  const steps = buildModel();
  for (let s = steps.next(); ; s = steps.next()) { if (s.done) { shared ??= { model: s.value, users: 0 }; return; } await breathe(); }
}
function atOnce(): Model { const steps = buildModel(); for (;;) { const s = steps.next(); if (s.done) return s.value; } }

/** For riding as one of the friends: their clothes and their bike as finely made as the author's. Null for the author, who is there already. */
export async function costume(who: Who): Promise<Costume | null> {
  if (who === 'own') return null;
  const person = FRIENDS[who], { b, inverses } = buildParts(lookOf(person));
  bodies.clear();
  await breathe();
  const parts = geometries(b);
  await breathe();
  const cloth = clothTextures((canvas) => drawKit(canvas, person.kit)), shine = paletteTextures(person.finish);
  await breathe();
  shine.color.dispose();
  return { person, parts, inverses, cloth, palette: { ...shine, color: palette(person) } };
}
function discard({ parts, palette, cloth }: Costume) {
  for (const g of Object.values(parts)) g.dispose();
  for (const t of [palette.color, palette.orm, palette.glow, cloth.map, cloth.normal]) t.dispose();
}

/** Somebody else with their bike, part by part. */
export function buildFigure(look: Look): Figure {
  const { b, inverses } = buildParts(look);
  return { parts: geometries(b), inverses };
}

/** Somebody else: their body, and what draws it. `mesh` hangs a part on their skeleton. */
export interface Other { build: Build; /** On a time trial bike: `aero` is down on its long bars, on a road bike a low back and bent elbows. */ tt: boolean; figure: Pick<Figure, 'inverses'>; dress(mesh: (g: THREE.BufferGeometry, mat: THREE.Material, shadow?: boolean) => THREE.SkinnedMesh, own: Model): void }

/** The same points, but only those triangles that remain when all points within `cell` metres become one. */
export function coarse(g: THREE.BufferGeometry, cell: number): THREE.BufferGeometry {
  const at = g.getAttribute('position'), first = new Map<string, number>(), to = new Uint32Array(at.count), idx: number[] = [], seen = new Set<string>(), from = g.index!;
  for (let i = 0; i < at.count; i++) {
    const k = `${Math.floor(at.getX(i) / cell)},${Math.floor(at.getY(i) / cell)},${Math.floor(at.getZ(i) / cell)}`, old = first.get(k);
    if (old === undefined) first.set(k, i);
    to[i] = old ?? i;
  }
  for (let t = 0; t < from.count; t += 3) {
    const [a, b, c] = [to[from.getX(t)]!, to[from.getX(t + 1)]!, to[from.getX(t + 2)]!], key = [a, b, c].sort((p, q) => p - q).join();
    if (a === b || b === c || c === a || seen.has(key)) continue;
    seen.add(key);
    idx.push(a, b, c);
  }
  const out = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(g.attributes)) out.setAttribute(name, attribute);
  out.setIndex(idx);
  out.boundingSphere = g.boundingSphere;
  out.boundingBox = g.boundingBox;
  return out;
}

export class Rider {
  /** Point on the road midway between the wheels, facing -z, +x to the rider's right. Set its position and heading only. */
  readonly object = new THREE.Group();
  readonly eye = new THREE.Object3D();
  private racing: typeof LOW;
  /** Right crank angle in radians, 0 = top, growing forwards. */
  crank = PI / 2;

  private tilt = new THREE.Group();
  private rig: Rig;
  private drive: Drive = { ...REST };
  private model: Model;
  /** What the rider wears if it isn't the author's own. */
  private worn: Costume | null;
  private materials: THREE.Material[] = [];
  private hidden = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  private swaps: { mesh: THREE.Mesh; shown: THREE.Material }[] = [];
  private skins: THREE.SkinnedMesh[] = [];
  private spokes?: THREE.Mesh;
  private blur?: THREE.Mesh;
  private spokeMat?: THREE.MeshStandardMaterial;
  private blurMat?: THREE.MeshStandardMaterial;
  private chainTex?: THREE.Texture;
  private screen?: { ctx: CanvasRenderingContext2D; tex: THREE.Texture; next: number };
  private skeleton: THREE.Skeleton;
  private ground?: THREE.Mesh;
  private turning = 0;
  private effort = 0;
  private time = 0;
  private coasting = 0;
  private waving = 0;
  private ghostly = false;
  private stance = blank();
  /** How much of each way to rest there is just now. */
  private ways = [0, 0, 1];
  private bikeAt = new THREE.Matrix4();
  private bodyAt = new THREE.Matrix4();

  constructor(ctx: WorldContext, options: { ghost?: boolean; other?: Other; as?: Costume | null } = {}) {
    shared ??= { model: atOnce(), users: 0 };
    shared.users++;
    const m = (this.model = shared.model);
    const { other } = options;
    this.racing = other?.tt ? AERO : LOW;
    this.worn = options.as ?? null;
    this.rig = new Rig(other?.build ?? lookOf((this.worn ?? m).person).build);
    if (this.worn) this.object.scale.setScalar(this.worn.person.size);
    this.object.name = options.ghost ? 'ghost-rider' : other ? 'cyclist' : 'rider';
    this.object.add(this.tilt);
    for (const b of this.rig.bones) this.tilt.add(b);
    this.skeleton = new THREE.Skeleton(this.rig.bones, (other?.figure ?? this.worn ?? m).inverses);
    // Set back from the face, so the bars and hands stay in view at the bottom of a normal lens.
    this.eye.position.copy(F(0.0, 1.47));
    this.eye.rotation.x = -0.3;
    this.tilt.add(this.eye);
    this.ghostly = !!options.ghost;
    if (options.ghost) this.dressGhost(ctx);
    else {
      if (other) other.dress((g, mat, shadow) => this.mesh(g, mat, shadow), m); else this.dress(ctx);
      this.layContact();
    }
    this.update({ speed: 0, cadence: 0, power: 0, grade: 0, lean: 0 }, 0);
  }

  private mesh(g: THREE.BufferGeometry, mat: THREE.Material, shadow = true): THREE.SkinnedMesh {
    const s = new THREE.SkinnedMesh(g, mat);
    s.bind(this.skeleton, new THREE.Matrix4());
    s.boundingSphere = g.boundingSphere!.clone();
    this.skins.push(s);
    s.castShadow = s.receiveShadow = shadow;
    this.tilt.add(s);
    return s;
  }

  private dress(ctx: WorldContext) {
    const m = { ...this.model, ...this.worn }, lit = <M extends THREE.Material>(x: M): M => { this.materials.push(x); return ctx.patch(x); };
    const hard = lit(new THREE.MeshPhysicalMaterial({ map: m.palette.color, roughnessMap: m.palette.orm, metalnessMap: m.palette.orm, clearcoatMap: m.palette.orm, specularIntensityMap: m.palette.orm, emissiveMap: m.palette.glow, emissive: 0xffffff, emissiveIntensity: 0.22, roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: 0.05, vertexColors: true, shadowSide: THREE.DoubleSide }));
    const cloth = lit(new THREE.MeshPhysicalMaterial({ map: m.cloth.map, normalMap: m.cloth.normal, roughness: 0.82, specularIntensity: 0.45, sheen: 0.12, sheenRoughness: 0.4, sheenColor: new THREE.Color(0.5, 0.46, 0.42), vertexColors: true, shadowSide: THREE.DoubleSide }));
    const skin = lit(new THREE.MeshPhysicalMaterial({ roughness: 0.56, specularIntensity: 0.7, sheen: 0.12, sheenRoughness: 0.45, sheenColor: new THREE.Color(0.75, 0.3, 0.18), vertexColors: true }));
    // The shading in the points has the author's tone in it already.
    skin.color.setRGB(...(m.person.skin.map((v, i) => v / SKIN[i]!) as Person['skin']));
    this.mesh(m.parts.hard, hard); this.mesh(m.parts.cloth, cloth); this.mesh(m.parts.skin, skin);
    for (const [g, mat] of [[m.parts.torso, cloth], [m.parts.head, hard], [m.parts.face, skin]] as const) this.swaps.push({ mesh: this.mesh(g, mat), shown: mat });
    this.chainTex = m.chain.clone();
    this.mesh(m.parts.chain, lit(new THREE.MeshStandardMaterial({ map: this.chainTex, roughness: 0.4, metalness: 0.85 })));
    this.spokeMat = lit(new THREE.MeshStandardMaterial({ color: 0x1b1c1e, roughness: 0.45, metalness: 0.3, transparent: true }));
    this.spokes = this.mesh(m.parts.spokes, this.spokeMat);
    this.blurMat = lit(new THREE.MeshStandardMaterial({ map: m.blur, roughness: 0.55, transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0 }));
    this.blur = this.mesh(m.parts.blur, this.blurMat, false);
    this.blur.receiveShadow = true;
    const c = document.createElement('canvas');
    c.width = 160; c.height = 260;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace; tex.userData.live = true;
    this.screen = { ctx: c.getContext('2d')!, tex, next: 0 };
    this.mesh(m.parts.screen, lit(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.3, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.12 })), false);
  }

  /** Lies on the road: follows its slope but not the lean. */
  private layContact() {
    const mat = new THREE.MeshBasicMaterial({ map: this.model.contact, color: 0x000000, transparent: true, depthWrite: false, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
    this.materials.push(mat);
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 2).rotateX(-PI / 2).translate(0, 0.012, 0), mat);
    this.ground.renderOrder = -1;
    this.object.add(this.ground);
  }

  /** First the depth, then one pale layer, so you never see the far leg through the near one. */
  private dressGhost(ctx: WorldContext) {
    const depth = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true });
    const pale = ctx.patch(new THREE.MeshStandardMaterial({ color: 0xe9ecec, roughness: 0.95, metalness: 0, vertexColors: true, transparent: true, opacity: 0.46, depthWrite: false }));
    this.materials.push(depth, pale);
    // From farther away with a fifth of the triangles: nobody can tell.
    const near = this.model.ghost, far = coarse(near, 0.035), pairs = [near, far].map((g) => [this.mesh(g, depth, false), this.mesh(g, pale, false)] as const), at = new THREE.Vector3();
    for (const [a, b] of pairs) { a.renderOrder = 20; b.renderOrder = 21; b.receiveShadow = true; }
    this.look = (camera) => {
      const d = this.object.getWorldPosition(at).distanceTo(camera.position) * (camera.fov / 54);
      pairs.forEach((pair, i) => { for (const m of pair) m.visible = d < 620 && (d > 25) === (i === 1); });
    };
  }
  /** Picks the shape that suits the distance to the camera. */
  look: (camera: THREE.PerspectiveCamera) => void = () => {};

  /** Where legs, wheels and breath are just now, for the same rider on another page. */
  get moves(): number[] { return [this.crank, this.turning, this.effort, this.coasting, this.time, this.drive.wheel]; }
  set moves(m: readonly number[]) {
    [this.crank = this.crank, this.turning = 0, this.effort = 0, this.coasting = 0, this.time = 0, this.drive.wheel = 0] = m;
    if (this.screen) this.screen.next = 0;
  }

  setFirstPerson(on: boolean) {
    // The hidden parts still cast their shadow on the road.
    for (const s of this.swaps) s.mesh.material = on ? this.hidden : s.shown;
    this.drive.own = on ? 1 : 0;
  }

  update(pose: RiderPose, dt: number) {
    const d = this.drive;
    // On foot they are metres away from the bike, and from where three.js would look for them.
    for (const s of this.skins) s.frustumCulled = !pose.away;
    this.time += dt;
    const rate = (Math.max(0, pose.cadence) / 60) * 2 * PI, pedalling = pose.cadence > 3;
    this.turning = ease(this.turning, rate, 6 * dt);
    this.coasting = ease(this.coasting, pedalling ? 0 : 1, 5 * dt);
    const rest = clamp(pose.rest ?? 0, 0, 1);
    if (rest > 0.2) {
      // Resting, one pedal comes up under the foot that stays on it; the freewheel lets it.
      const goal = REST_CRANK + (pose.left ? 0 : PI), off = ((((goal - this.crank) % (2 * PI)) + 3 * PI) % (2 * PI)) - PI;
      this.crank += clamp(off, -2.6 * dt, 2.6 * dt);
      if (this.crank < 0) this.crank += 2 * PI;
    } else if (pedalling || this.turning > 2.2) this.crank += this.turning * dt;
    else {
      // Roll on to the next level position and rest there.
      const level = Math.ceil((this.crank - PI / 2) / PI - 0.02) * PI + PI / 2;
      this.crank += Math.min(Math.max(0, level - this.crank), Math.max(0.6, (level - this.crank) * 5) * dt);
    }
    if (this.crank > 200 * PI) this.crank -= 200 * PI;
    this.effort = ease(this.effort, clamp(pose.power / 320, 0, 1.4) * (1 - this.coasting), 3 * dt);

    const e = this.effort, a = this.crank, t = this.time, push = Math.sin(a), work = Math.min(1, this.turning / 3);
    d.right = a; d.left = a + PI; d.level = this.coasting;
    d.wheel = (d.wheel + (pose.speed / WHEEL_R) * dt) % (2 * PI);
    const wander = Math.sin(t * 0.9) * 0.6 + Math.sin(t * 2.3 + 1) * 0.4;
    d.steer = (0.004 * wander - 0.0035 * push * e) * Math.min(1, pose.speed / 3) - clamp(pose.lean, -0.5, 0.5) * 0.05;
    d.roll = -(0.011 + 0.022 * e) * push * work;
    d.yaw = (0.006 + 0.014 * e) * push * work;
    d.sway = -(0.001 + 0.004 * e) * push * work;
    d.chestRoll = (0.004 + 0.017 * e) * push * work;
    d.chestSway = (0.002 + 0.007 * e) * Math.sin(a - 0.35) * work;
    d.dip = -(0.0008 + 0.0028 * e) * Math.cos(2 * a) * work;
    d.breath = 0.0012 * (0.6 + e) * Math.sin(t * (1.6 + 2.2 * e));
    d.headRoll = -d.chestRoll * 0.2 + 0.008 * wander + pose.lean * 0.3;
    d.headYaw = 0.025 * Math.sin(t * 0.37) + 0.012 * Math.sin(t * 0.83 + 2);
    d.headPitch = 0.01 * Math.sin(t * 0.61) - 0.006 * e * Math.cos(2 * a - 0.6);
    const arm = this.ghostly || pose.away ? 0 : clamp(pose.arm ?? 0, -1, 1);
    d.aside = arm < 0; d.out = Math.max(0, arm);
    d.wave = this.ghostly ? 0 : d.aside ? -arm : clamp(pose.wave ?? 0, 0, 1);
    d.rise = d.turn = d.swing = 0;
    if (d.wave > 0) {
      // One hand carries the trunk now: it comes up a little, opens towards the raised arm and settles over the other hand.
      const up = smooth(0, 1, d.wave);
      d.chestRoll -= 0.075 * up; d.chestSway += 0.014 * up; d.dip += 0.018 * up; d.rise = 0.05 * up; d.turn = 0.1 * up;
      d.sway += 0.005 * up;
      if (!d.aside) d.swing = 0.085 * Math.sin((this.waving += dt * 6.4)) * smooth(0.6, 1, d.wave);
    } else this.waving = 0;
    // With an arm in the air there is no hand left for it.
    const free = this.ghostly || d.wave > 0 || d.out > 0 || pose.away ? 0 : 1;
    // The rider's own eyes see no upper arm, so there the elbow stays lower.
    d.elbow = free * clamp(pose.elbow ?? 0, 0, 1) * (d.own ? 0.3 : 1); d.fingers = free * clamp(pose.fingers ?? 0, 0, 1);
    d.sweep = pose.away ? 0 : clamp(pose.sweep ?? 0, 0, 1) * (1 - smooth(0, 0.3, d.wave + d.out)); d.brush = pose.brush ?? 0;
    if (d.out > 0) { const up = smooth(0, 1, d.out); d.chestRoll += 0.055 * up; d.chestSway -= 0.012 * up; d.dip += 0.014 * up; d.rise = 0.04 * up; d.turn -= 0.1 * up; d.sway -= 0.005 * up; }
    // That shoulder goes back with the arm.
    if (d.sweep > 0) { d.turn -= 0.13 * d.sweep; d.chestRoll += 0.05 * d.sweep; d.chestSway -= 0.01 * d.sweep; }
    // The shoulder gives way, or the arm would be too straight for the elbow to go anywhere.
    if (d.elbow > 0) { d.dip -= 0.03 * d.elbow; d.chestRoll += 0.05 * d.elbow; d.chestSway -= 0.012 * d.elbow; }
    if (pose.gaze) d.headYaw -= clamp(pose.gaze, -1, 1) * 0.72;
    this.posture(pose, rest, dt);
    this.rig.solve(d);
    const seat = this.rig.bones[B.head]!.position;
    this.eye.position.set(seat.x, 1.47 + seat.y - NECK.y, seat.z - NECK.z);
    // The road tilts the bike; lean turns it about the line where the tyres touch. On foot the ground itself counts.
    this.tilt.rotation.set(Math.atan(pose.grade) * (pose.away ? 1 - smooth(0, 1, pose.away.over) : 1), 0, -pose.lean);
    if (this.ground) {
      const { away } = pose;
      this.ground.rotation.set(this.tilt.rotation.x, away ? -away.bike.turn : 0, 0, 'YXZ');
      this.ground.position.set(away?.bike.right ?? 0, away && pose.ground ? pose.ground(away.bike.right, away.bike.along) : 0, -(away?.bike.along ?? 0));
      this.ground.visible = !away || away.bike.roll < 0.15;
    }

    const v = Math.abs(pose.speed), fast = smooth(1.6, 5, v);
    if (this.spokeMat && this.blurMat && this.spokes && this.blur) {
      this.spokeMat.opacity = 1 - fast;
      this.spokes.visible = fast < 0.99;
      this.blurMat.opacity = fast;
      this.blur.visible = fast > 0.01;
    }
    if (this.chainTex) this.chainTex.offset.x = (this.chainTex.offset.x + (this.turning * cogRadius(52) * dt) / 0.0254) % 1;
    if (this.screen && t >= this.screen.next) { this.screen.next = t + 0.5; this.draw(pose); }
  }

  /** Everything they do other than riding on the hoods. */
  private posture(pose: RiderPose, rest: number, dt: number) {
    const d = this.drive, { away } = pose, s = this.stance;
    d.stance = null; d.k = 0; d.bike = d.body = null;
    const blow = pose.blow ?? 0;
    d.nose = smooth(0, 0.24, blow) * smooth(0.98, 0.74, blow);
    if (d.nose > 0) {
      // Head to the verge, chin down, and one short push.
      d.headYaw -= 0.62 * d.nose; d.headRoll -= 0.2 * d.nose; d.headPitch -= (0.1 + 0.22 * smooth(0.44, 0.52, blow) * smooth(0.7, 0.56, blow)) * d.nose;
    }
    if (away) {
      const { bike, body } = away, k = smooth(0, 1, away.over), up = pose.ground ?? (() => 0), level = pose.ground ? k : 0;
      const pitch = Math.atan(up(bike.right + Math.sin(bike.turn) * 0.5, bike.along + Math.cos(bike.turn) * 0.5) - up(bike.right - Math.sin(bike.turn) * 0.5, bike.along - Math.cos(bike.turn) * 0.5)) * level;
      this.bikeAt.compose(t1.set(bike.right, up(bike.right, bike.along) * level, -bike.along), q1.setFromEuler(euler.set(pitch, -bike.turn, bike.roll, 'YXZ')), ONE);
      this.bodyAt.compose(t1.set(body.right, up(body.right, body.along) * level, -body.along), q1.setFromAxisAngle(Y, -body.turn), ONE);
      d.bike = this.bikeAt; d.body = this.bodyAt; d.k = 1; d.stance = s;
      onFoot(s, away);
      this.toBody.copy(this.bodyAt).invert().multiply(this.bikeAt);
      if (away.over < 1) {
        mix(s, RESTS[2]!, s, k);
        const [right, left] = s.feet, lift = smooth(0.72, 1, away.over), high = Math.sin(PI * k);
        // Weight on the left leg, the right one goes over the back wheel, and then the left one steps after it.
        over(right.at, away.over).applyMatrix4(this.toBody); right.pitch = 0.5 * high; right.out = 0.3 * high; right.bend.set(0.5 * high, 0.12, -1);
        left.at.copy(RESTS[2]!.feet[1].at).lerp(t2.copy(LAST).applyMatrix4(t0.copy(this.toBody).invert()), lift).applyMatrix4(this.toBody); left.at.y += 0.05 * Math.sin(PI * lift);
        s.low -= 0.42 * high; s.high -= 0.6 * high; s.hips.x -= 0.05 * high;
      }
      if (away.hold > 0) {
        const hand = s.hands[0];
        t2.copy(SADDLE).applyMatrix4(this.toBody);
        if (hand.k < 1) hand.at.copy(t2); else hand.at.lerp(t2, away.hold);
        hand.k = lerp(hand.k, 1, away.hold); hand.pitch = lerp(hand.pitch, 0.2, away.hold);
        // Down on their knees they bend to reach it.
        s.low -= 0.45 * away.squat * away.hold; s.high -= 0.62 * away.squat * away.hold; s.tip -= 0.1 * away.squat;
      }
      // Uneven ground under each foot.
      if (pose.ground) for (const f of s.feet) { t2.copy(f.at).applyMatrix4(this.bodyAt); f.at.y += (up(t2.x, -t2.z) - up(body.right, body.along)) * level; }
      return;
    }
    // Only what they do now counts, and it changes softly from one to the other.
    const way = pose.way ?? 2, now = rest < 0.02;
    for (let i = 0; i < 3; i++) this.ways[i] = now ? (i === way ? 1 : 0) : clamp(this.ways[i]! + clamp((i === way ? 1 : 0) - this.ways[i]!, -dt / 1.1, dt / 1.1), 0, 1);
    if (rest > 0) {
      const list = pose.left ? LEFT_RESTS : RESTS, [a, b, c] = this.ways as [number, number, number], ab = smooth(0, 1, b / Math.max(1e-6, a + b)), abc = smooth(0, 1, c / Math.max(1e-6, a + b + c));
      mix(s, list[0]!, list[1]!, ab); mix(s, s, list[2]!, abc);
      const lean = lerp(lerp(REST_LEAN[0], REST_LEAN[1], ab), REST_LEAN[2], abc) * (pose.left ? 1 : -1) * smooth(0, 1, rest);
      d.stance = s; d.k = smooth(0, 1, rest);
      d.bike = this.bikeAt.makeRotationZ(lean);
      s.look += Math.sin(this.time * 0.31) * 0.12;
    } else {
      // Tired of standing, a sprinter sits down but stays low.
      const down = Math.max(pose.aero ?? 0, pose.low ?? 0), up = smooth(0, 1, pose.up ?? 0);
      if (down) { d.stance = mix(s, this.racing, this.racing, 0); d.k = smooth(0, 1, down); d.sway *= 0.4; }
      if (up) this.rock(up, smooth(0, 1, pose.low ?? 0));
    }
  }
  private toBody = new THREE.Matrix4();
  private standing = blank();

  /** Out of the saddle the whole weight goes from pedal to pedal, and the arms throw the bike the other way under it. */
  private rock(up: number, low: number) {
    const d = this.drive, s = this.stance, a = this.crank, work = Math.min(1, this.turning / 4), hard = Math.min(1, this.effort / 1.2), g = mix(this.standing, CLIMB, SPRINT, low);
    const push = Math.sin(a - 0.12), roll = lerp(0.075, 0.125 + 0.035 * hard, low) * push * work * up;
    d.bike = this.bikeAt.makeRotationZ(roll);
    // Highest while one leg is straight at the bottom, and a little over to that side.
    g.hips.x += lerp(0.022, 0.016, low) * push * work; g.hips.y += (0.012 * Math.cos(2 * a) - 0.006) * work; g.hips.z -= 0.01 * Math.sin(2 * a) * work;
    g.turn += 0.05 * push * work * low;
    for (const h of g.hands) if (h.k) { h.at.applyMatrix4(this.bikeAt); h.bend.x += roll * 0.4; }
    if (d.stance) mix(s, s, g, up); else d.stance = mix(s, g, g, 0);
    d.k = lerp(d.k, 1, up);
    d.roll *= 1 - 0.3 * up; d.steer -= 0.012 * push * work * up;
    d.chestRoll = lerp(d.chestRoll, -0.35 * roll, up);
    d.headRoll -= d.chestRoll * 0.2;
  }

  private draw(pose: RiderPose) {
    const { ctx: g, tex } = this.screen!;
    g.fillStyle = '#c9cec6'; g.fillRect(0, 0, 160, 260);
    g.fillStyle = '#10130f'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const row = (label: string, value: number, y: number, digits = 0) => {
      g.font = '500 15px system-ui, sans-serif'; g.fillText(label, 80, y - 28);
      g.font = '600 48px system-ui, sans-serif'; g.fillText(value.toFixed(digits), 80, y + 6);
    };
    row('km/h', pose.speed * 3.6, 44, 1); row('W', Math.round(pose.power), 130); row('rpm', Math.round(pose.cadence), 216);
    g.fillRect(8, 86, 144, 2); g.fillRect(8, 172, 144, 2);
    tex.needsUpdate = true;
  }

  dispose() {
    this.object.removeFromParent();
    this.skeleton.dispose();
    for (const m of this.materials) m.dispose();
    this.hidden.dispose();
    this.ground?.geometry.dispose();
    this.chainTex?.dispose();
    this.screen?.tex.dispose();
    if (this.worn) discard(this.worn);
    if (shared && --shared.users === 0) {
      const { ghost, chain, blur, contact } = shared.model;
      discard(shared.model);
      for (const t of [ghost, chain, blur, contact]) t.dispose();
      shared = undefined;
    }
  }
}
