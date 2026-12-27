/**
 * The city buses, generated in code: a twelve-metre low-floor Solaris in the red of Vilnius (ride/traffic.ts decides where).
 *
 * The body is one surface P(l, h). l runs in metres from the middle of the front round one side to the middle of the back,
 * h is the height; both sides share the shape. What is flush on a real bus (glass, black band, seams, lettering) is painted
 * into one picture laid over (l, h), see `livery`. What stands out or moves is built: doors, lamps, mirrors, wheels, roof
 * units and, close by, everything inside.
 *
 * Bus axes: x = forward, y = up, z = right, in metres, origin on the ground midway between the bumpers. Wheels, doors, lamps
 * and passengers are moved, lit or left out in the vertex shader: `aHub` tells it what a corner belongs to.
 */
import * as THREE from 'three';
import type { Vehicle } from '../ride/road-users';
import { blob, curve, iblWithTrees, lathe, leanMaps, Out, rounded, shade, type Mat, type P2, type V3 } from './cars';
import { small } from './textures';
import type { WorldContext, WorldPart } from './types';

/** `front` and `rear` are where the axles stand, metres ahead of the middle. */
export const BUS = { length: 12, width: 2.55, front: 3.3, rear: -2.6 } as const;

const { clamp, lerp } = THREE.MathUtils;
const PI = Math.PI;
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
type Side = 1 | -1;

// ---------------------------------------------------------------- the body surface

/** Bottom of the skirts, start of the bend into the roof, and the end of it. */
const LOW = 0.3, EAVE = 2.78, TOP = 3.06;
const WIDE = curve([[0.3, 1.252], [0.42, 1.272], [0.7, 1.275], [1, 1.275], [1.9, 1.264], [2.78, 1.238]]);
const NOSE = curve([[0.3, 5.9], [0.44, 5.975], [0.62, 6], [0.95, 5.99], [1.1, 5.972], [1.8, 5.908], [2.4, 5.84], [2.78, 5.782]]);
const TAIL = curve([[0.3, 5.9], [0.48, 5.985], [0.8, 6], [1.5, 6], [2.1, 5.968], [2.78, 5.9]]);
/** Half of the flat front, its corner, the side from x to x, the rear corner and half of the back. */
const FACE = 0.93, RF = 0.345, SX = 5.6, SY = -5.73, RR = 0.17, L1 = FACE + 0.52, L2 = L1 + SX - SY, L3 = L2 + 0.27, L4 = L3 + 1.105, BOW = 0.075;
/** Along the side, l for a place x metres ahead of the middle. */
const lx = (x: number) => L1 + SX - x;

function point(l: number, h: number, side: Side): V3 {
  if (l < 0) { const p = point(-l, h, side); p[2] *= -1; return p; }
  if (l > L4) { const p = point(2 * L4 - l, h, side); p[2] *= -1; return p; }
  const g = Math.min(h, EAVE), bend = (clamp((h - EAVE) / (TOP - EAVE), 0, 1) * PI) / 2, inset = 0.17 * (1 - Math.cos(bend)), y = g + 0.15 * Math.sin(bend);
  const b = WIDE(g) - inset, nose = NOSE(g) - inset, tail = -(TAIL(g) - inset);
  let x: number, z: number;
  if (l < FACE) { const t = l / FACE; z = t * (b - RF); x = nose - BOW * t * t; }
  else if (l < L1) { const a = ((l - FACE) / (L1 - FACE)) * PI / 2; x = SX + (nose - BOW - SX) * Math.cos(a); z = b - RF + RF * Math.sin(a); }
  else if (l < L2) { x = SX - (l - L1); z = b; }
  else if (l < L3) { const a = ((l - L2) / (L3 - L2)) * PI / 2; x = SY + (tail - SY) * Math.sin(a); z = b - RR + RR * Math.cos(a); }
  else { x = tail; z = (1 - (l - L3) / (L4 - L3)) * (b - RR); }
  return [x, y, z * side];
}
function normal(l: number, h: number, side: Side): V3 {
  const e = 0.006, a = point(l - e, h, side), b = point(l + e, h, side), c = point(l, Math.max(LOW, h - e), side), d = point(l, Math.min(TOP, h + e), side);
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as V3, v = [d[0] - c[0], d[1] - c[1], d[2] - c[2]] as V3;
  const n: V3 = [v[1] * u[2] - v[2] * u[1], v[2] * u[0] - v[0] * u[2], v[0] * u[1] - v[1] * u[0]], k = side / (Math.hypot(...n) || 1);
  return [n[0] * k, n[1] * k, n[2] * k];
}

// ---------------------------------------------------------------- what is where

const WHEEL = 0.478, ARCH = 0.535, TYRE = 0.275;
/** Each double door from x to x, all on the right, and how high it reaches. */
const DOORS: P2[] = [[5.4, 4.18], [0.46, -0.8], [-3.42, -4.66]], SILL = 0.345, LINTEL = 2.47;
/** Lower and upper edge of the dark band, and of the panes in it. */
const BAND: P2 = [0.98, 2.53], PANE: P2 = [1.05, 2.44];
const PANES: Record<Side, P2[]> = {
  [1]: [[3.98, 2.32], [2.27, 0.6], [-0.95, -2.12], [-2.17, -3.28], [-4.82, -5.62]],
  [-1]: [[4.22, 2.72], [2.67, 1.12], [1.07, -0.48], [-0.53, -2.08], [-2.13, -3.68]],
};

/** What a corner belongs to. From RIDER on: one passenger each, who may be missing. */
const FRONT = 1, REAR = 2, BEAM = 3, STOP = 4, TAIL_LAMP = 5, BLINK_R = 6, BLINK_L = 7, LEAF_A = 8, LEAF_B = 9, RIDER = 20;
/** The kind of surface, carried by `aFin.w`: plain, painted with the livery, a dot display, inside the bus. */
const PLAIN = 0, SKIN = 1, SIGN = 2, INSIDE = 3;

const M = {
  skin: { c: [1, 1, 1], rough: 0.25, metal: 0, coat: 1 },
  gloss: { c: [0.007, 0.007, 0.008], rough: 0.14, metal: 0, coat: 0.9 },
  black: { c: [0.013, 0.013, 0.014], rough: 0.55, metal: 0, coat: 0 },
  rubber: { c: [0.011, 0.011, 0.011], rough: 0.8, metal: 0, coat: 0 },
  under: { c: [0.008, 0.008, 0.0075], rough: 1, metal: 0, coat: 0 },
  red: { c: [0.305, 0.003, 0.007], rough: 0.3, metal: 0, coat: 1 },
  roof: { c: [0.5, 0.51, 0.52], rough: 0.5, metal: 0, coat: 0 },
  unit: { c: [0.34, 0.345, 0.35], rough: 0.55, metal: 0, coat: 0 },
  slat: { c: [0.03, 0.03, 0.031], rough: 0.7, metal: 0, coat: 0 },
  tyre: { c: [0.0105, 0.0105, 0.011], rough: 0.9, metal: 0, coat: 0 },
  steel: { c: [0.3, 0.305, 0.31], rough: 0.42, metal: 0.75, coat: 0 },
  steelDark: { c: [0.07, 0.07, 0.072], rough: 0.6, metal: 0.6, coat: 0 },
  nut: { c: [0.42, 0.42, 0.42], rough: 0.35, metal: 0.9, coat: 0 },
  mirror: { c: [0.5, 0.52, 0.54], rough: 0.03, metal: 1, coat: 0 },
  bowl: { c: [0.55, 0.56, 0.57], rough: 0.12, metal: 1, coat: 0 },
  beam: { c: [0.8, 0.8, 0.78], rough: 0.15, metal: 0, coat: 0.8, glow: BEAM },
  strip: { c: [0.7, 0.7, 0.69], rough: 0.25, metal: 0, coat: 0.6, glow: BEAM },
  stop: { c: [0.17, 0.003, 0.005], rough: 0.2, metal: 0, coat: 1, glow: STOP },
  tail: { c: [0.17, 0.003, 0.005], rough: 0.2, metal: 0, coat: 1, glow: TAIL_LAMP },
  amberR: { c: [0.42, 0.12, 0.004], rough: 0.2, metal: 0, coat: 1, glow: BLINK_R },
  amberL: { c: [0.42, 0.12, 0.004], rough: 0.2, metal: 0, coat: 1, glow: BLINK_L },
  clear: { c: [0.4, 0.41, 0.42], rough: 0.15, metal: 0, coat: 1 },
  ring: { c: [0.2, 0.2, 0.205], rough: 0.35, metal: 0.6, coat: 0 },
  sign: { c: [0.005, 0.005, 0.0055], rough: 1, metal: 0, coat: 0 },
  frame: { c: [0.2, 0.205, 0.21], rough: 0.4, metal: 0.4, coat: 0 },
  // Inside.
  floor: { c: [0.06, 0.063, 0.068], rough: 0.85, metal: 0, coat: 0 },
  wall: { c: [0.3, 0.305, 0.31], rough: 0.8, metal: 0, coat: 0 },
  ceiling: { c: [0.48, 0.48, 0.47], rough: 0.8, metal: 0, coat: 0 },
  pole: { c: [0.72, 0.42, 0.008], rough: 0.35, metal: 0, coat: 0.5 },
  shell: { c: [0.045, 0.05, 0.06], rough: 0.5, metal: 0, coat: 0 },
  cloth: { c: [0.02, 0.05, 0.15], rough: 0.95, metal: 0, coat: 0 },
  dash: { c: [0.012, 0.012, 0.013], rough: 0.75, metal: 0, coat: 0 },
  skinTone: { c: [0.42, 0.24, 0.165], rough: 0.65, metal: 0, coat: 0 },
  hair: { c: [0.035, 0.022, 0.014], rough: 0.8, metal: 0, coat: 0 },
  fair: { c: [0.3, 0.2, 0.1], rough: 0.8, metal: 0, coat: 0 },
  grey: { c: [0.3, 0.29, 0.28], rough: 0.85, metal: 0, coat: 0 },
  shirt: { c: [0.16, 0.22, 0.32], rough: 0.95, metal: 0, coat: 0 },
} satisfies Record<string, Mat>;
const CLOTHES: Mat[] = (['#7c2f33', '#e4ddd0', '#2f5d50', '#d7a73c', '#46536b', '#b8b4ad', '#26262a', '#a9553a', '#6b86a6', '#8c5b7d', '#d3d7da', '#3c4a34'] as const)
  .map((c) => { const k = new THREE.Color(c); return { c: [k.r, k.g, k.b], rough: 0.95, metal: 0, coat: 0 }; });

// ---------------------------------------------------------------- the livery

/** Size of the picture, one half of the bus above the other, and the heights it covers. */
const TW = 4096, TH = 1024, HB = 0.28, HS = 2.82;
const skinUv = (l: number, h: number, side: Side): P2 => [clamp(l / L4, 0.0003, 0.9997), (side > 0 ? 0 : 0.5) + 0.5 * (1 - (h - HB) / HS)];
/** Fleet number and plate are invented. */
const NUMBER = '4726', PLATE = ['LMV', '583'];

/** Colour with see-through panes, and next to it how rough and how varnished everything is. */
function livery(): { skin: THREE.DataTexture; finish: THREE.DataTexture } {
  const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d', { willReadFrequently: true })!; };
  const col = canvas(TW, TH), fin = canvas(TW, TH), both = [col, fin], X = TW / L4, Y = TH / 2 / HS;
  interface Ink { c: string; rough?: number; coat?: number; see?: number }
  /** `see`: 1 = solid, less = a pane, the smaller the clearer. */
  const ink = (k: Ink) => { col.fillStyle = col.strokeStyle = k.c; fin.fillStyle = fin.strokeStyle = `rgb(${Math.round((k.rough ?? 0.28) * 255)},${Math.round((k.coat ?? 1) * 255)},${Math.round((k.see ?? 1) * 255)})`; };
  const RED: Ink = { c: '#960a14' }, BLACK: Ink = { c: '#0c0d0f', rough: 0.1 }, MATT: Ink = { c: '#0f0f11', rough: 0.95, coat: 0 }, GAP: Ink = { c: '#1a0506', rough: 0.8, coat: 0.1 }, WHITE: Ink = { c: '#eceae5', rough: 0.4, coat: 0.6 };
  const GREY: Ink = { c: '#7d8286', rough: 0.4, coat: 0.2 }, SEAL: Ink = { c: '#060607', rough: 1, coat: 0 };
  const path = (pts: P2[], close = true) => { for (const g of both) { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); if (close) g.closePath(); } };
  const poly = (pts: P2[], k: Ink, r = 0) => { ink(k); path(r ? rounded(pts, r) : pts); for (const g of both) g.fill(); };
  const rect = (a: number, b: number, h0: number, h1: number, k: Ink, r = 0) => poly([[a, h0], [b, h0], [b, h1], [a, h1]], k, r);
  const line = (pts: P2[], w: number, k: Ink) => { ink(k); path(pts, false); for (const g of both) { g.lineWidth = w; g.lineJoin = g.lineCap = 'round'; g.stroke(); } };
  const disc = (x: number, h: number, r: number, k: Ink) => { ink(k); for (const g of both) { g.beginPath(); g.arc(x, h, r, 0, 7); g.fill(); } };
  /** -1 where the drawing's x runs from right to left for whoever stands before it. */
  let flip = 1;
  const text = (s: string, x: number, h: number, size: number, k: Ink, align: CanvasTextAlign = 'center', font = 'bold', stretch = 1) => {
    ink(k);
    for (const g of both) { g.save(); g.translate(x, h); g.scale((size / 100) * stretch * flip, -size / 100); g.font = `${font} 100px Arial, "Liberation Sans", sans-serif`; g.textAlign = align; g.textBaseline = 'alphabetic'; g.fillText(s, 0, 0); g.restore(); }
  };
  /** Draws in metres on one half; `turn` maps the drawing's own x, as seen from outside, onto l. */
  const on = (side: Side, turn: [scale: number, shift: number], draw: () => void) => {
    const y0 = side > 0 ? 0 : TH / 2;
    for (const g of both) { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.beginPath(); g.rect(0, y0, TW, TH / 2); g.clip(); g.setTransform(X * turn[0], 0, 0, -Y, X * turn[1], y0 + (HB + HS) * Y); }
    draw();
    for (const g of both) g.restore();
  };

  for (const side of [1, -1] as const) {
    on(side, [1, 0], () => {
      rect(0, L4, HB, HB + HS, RED);
      // Road dirt and shade along the skirts.
      rect(0, L4, HB, 0.335, MATT);
      // The dark band, a little deeper at the front corner, and its slanted end at the back.
      poly([[L1 - 0.5, BAND[0] + 0.13], [L1 - 0.1, BAND[0]], [L2 - 0.02, BAND[0]], [L3 + 0.13, 1.5], [L3 + 0.13, BAND[1]], [L1 - 0.5, BAND[1]]], BLACK);
      line([[L1 - 0.1, BAND[0] - 0.012], [L2 - 0.02, BAND[0] - 0.012]], 0.009, GAP);
    });
    // Along the side x is metres ahead of the middle, so l runs the other way.
    flip = side;
    on(side, [-1, L1 + SX], () => {
      for (const [a, b] of PANES[side]) {
        rect(a, b, PANE[0] - 0.02, PANE[1] + 0.02, SEAL, 0.07);
        rect(a - 0.018, b + 0.018, PANE[0], PANE[1], { c: '#0b0e10', rough: 0.04, see: 0.4 }, 0.06);
        // The upper third tilts open.
        if (Math.abs(a - b) > 1.3) { rect(a - 0.02, b + 0.02, 2.055, 2.09, SEAL); line([[(a + b) / 2 - 0.05, 2.12], [(a + b) / 2 + 0.05, 2.12]], 0.018, GREY); }
      }
      // Seams of the roof edge and of the panels below the band.
      line([[SX, EAVE - 0.16], [SY, EAVE - 0.16]], 0.007, GAP);
      const cuts = side > 0 ? [2.5, 1.5, -1.6, -3.35, -4.76, -5.5] : [4.1, 2.5, 1.35, 0.1, -1.1, -1.85, -3.4, -4.5, -5.55];
      for (const x of cuts) line([[x, 0.34], [x, BAND[0] - 0.02]], 0.007, GAP);
      line([[4.05, 0.62], [SX, 0.62]], 0.005, GAP);
      line([[2.52, 0.6], [side > 0 ? 0.6 : -1.82, 0.6]], 0.005, GAP);
      for (const x of side > 0 ? [2.05, 0.95, -1.2, -5.1] : [4.7, 2.1, 0.7, -0.6, -1.5, -4, -5.1]) disc(x, 0.44, 0.013, MATT);
      // Side reflectors and markers.
      for (const x of [2.3, 0.75, -1.35, -5.3]) { rect(x + 0.05, x - 0.05, 0.665, 0.7, { c: '#e07a12', rough: 0.3 }, 0.008); }
      if (side < 0) {
        // The engine tower at the back, with a grille for its cooling air.
        rect(-3.78, -5.62, PANE[0], PANE[1], { c: '#0a0b0c', rough: 0.22 }, 0.05);
        for (let h = 1.16; h < 1.92; h += 0.036) rect(-4.3, -5.5, h, h + 0.014, SEAL);
        for (let h = 0.44; h < 0.88; h += 0.034) rect(-4.6, -5.45, h, h + 0.013, MATT);
        // Fuel flap, and the driver's window, which reaches lower than the others.
        line([[1.25, 0.66], [0.95, 0.66], [0.95, 0.9], [1.25, 0.9], [1.25, 0.66]], 0.006, GAP);
        rect(5.52, 4.28, 0.9, PANE[1] + 0.02, SEAL, 0.07);
        rect(5.5, 4.3, 0.92, PANE[1], { c: '#0b0e10', rough: 0.04, see: 0.27 }, 0.06);
        rect(4.92, 4.89, 0.92, PANE[1], SEAL);
      } else {
        DOORS.forEach(([a, b], i) => {
          rect(a + 0.02, b - 0.02, SILL - 0.07, LINTEL + 0.03, SEAL, 0.02);
          const mid = (a + b) / 2;
          for (const [p, q] of [[a - 0.004, mid + 0.012], [mid - 0.012, b + 0.004]] as P2[]) {
            rect(p, q, SILL + 0.005, LINTEL - 0.005, GREY, 0.035);
            rect(p - 0.046, q + 0.046, SILL + 0.1, LINTEL - 0.05, SEAL, 0.05);
            rect(p - 0.058, q + 0.058, SILL + 0.113, LINTEL - 0.062, { c: '#0b0f10', rough: 0.04, see: 0.27 }, 0.045);
          }
          rect(mid + 0.012, mid - 0.012, SILL, LINTEL, SEAL);
          // Push button and round blue signs.
          if (i) { disc(b - 0.09, 1.27, 0.034, { c: '#cfd2d4', rough: 0.4, coat: 0.3 }); disc(b - 0.09, 1.27, 0.022, { c: '#1f7a3a', rough: 0.4 }); }
        });
        pictogram(-0.93 + 0.98, 1.62, 'chair'); pictogram(-0.93 + 0.98, 1.4, 'pram');
        pictogram(5.23, 1.62, 'card');
        tower(4.79, 2.555, 0.17);
      }
      // Red stripes slanting from the roof into the dark band behind the front door.
      [1.02, 1.42, 1.86].forEach((to, i) => { const x = 3.93 - i * 0.235, lean = 0.36, w = 0.135; poly([[x, BAND[1] + 0.01], [x - w, BAND[1] + 0.01], [x - w - lean * (BAND[1] - to) - 0.03, to], [x - lean * (BAND[1] - to), to + 0.05]], RED, 0.012); });
      text('vvt.lt', side > 0 ? 1.45 : -2.9, 2.62, 0.095, WHITE, 'center', 'bold');
    });
    flip = 1;
    // The front: x to the right as you stand before it, which is the driver's left.
    on(side, side > 0 ? [-1, 0] : [1, 0], () => {
      const flap = (x: number) => 1.0 + 0.17 * Math.min(1, Math.abs(x) / 0.95);
      const low: P2[] = [-1.46, -0.95, 0, 0.95, 1.46].map((x) => [x, Math.abs(x) > 1.2 ? BAND[0] + 0.02 : flap(x)]);
      poly([...low, [1.46, 2.735], [-1.46, 2.735]], BLACK);
      for (const s of [-1, 1]) {
        const glass: P2[] = [[s * 0.012, flap(0) + 0.055], [s * 0.95, flap(0.95) + 0.05], [s * 1.2, flap(0.95) + 0.07], [s * 1.235, 1.5], [s * 1.19, 2.41], [s * 0.012, 2.41]];
        poly(glass, { c: '#0b0f11', rough: 0.03, see: 0.2 }, 0.05);
      }
      rect(-0.011, 0.011, 1.05, 2.42, SEAL);
      // Sun blind on the driver's side.
      rect(0.16, 1.17, 2.13, 2.405, { c: '#050506', rough: 0.05, see: 0.45 });
      rect(-1.2, 1.2, 2.43, 2.725, { c: '#08090a', rough: 0.06 }, 0.03);
      line(low.map(([x, h]): P2 => [x, h - 0.012]), 0.01, GAP);
      // A crease in the flap, the seam to the bumper, and its intake.
      line([[-1.12, 0.98], [-0.62, 0.9], [0, 0.845], [0.62, 0.9], [1.12, 0.98]], 0.006, { c: '#690610', rough: 0.35 });
      line([[-1.45, 0.585], [-0.6, 0.6], [0.6, 0.6], [1.45, 0.585]], 0.011, GAP);
      poly([[-0.62, 0.345], [0.62, 0.345], [0.55, 0.435], [-0.55, 0.435]], MATT, 0.02);
      for (const s of [-1, 1]) {
        // Lamp clusters lean up and outwards.
        poly([[s * 0.62, 0.655], [s * 1.02, 0.635], [s * 1.36, 0.75], [s * 1.44, 0.955], [s * 1.12, 0.9], [s * 0.7, 0.8]], { c: '#0a0a0b', rough: 0.12 }, 0.05);
        poly([[s * 0.86, 0.385], [s * 1.16, 0.4], [s * 1.16, 0.5], [s * 0.86, 0.485]], MATT, 0.03);
      }
      plate(0, 0.507);
      // The maker's place in the middle: a white oval.
      ink(WHITE);
      for (const g of both) { g.beginPath(); g.ellipse(0, 0.945, 0.125, 0.052, 0, 0, 7); g.fill(); }
      ink({ c: '#1d5c3a', rough: 0.4 });
      for (const g of both) { g.beginPath(); g.ellipse(0, 0.945, 0.104, 0.036, 0, 0, 7); g.lineWidth = 0.007; g.stroke(); }
      line([[-0.07, 0.937], [-0.03, 0.955], [0.005, 0.938], [0.04, 0.955], [0.072, 0.94]], 0.011, { c: '#1d5c3a', rough: 0.4 });
      text(NUMBER, -0.5, 0.79, 0.085, WHITE); text('VVT', -0.5, 0.69, 0.06, WHITE);
      dachshund(0.47, 0.775);
    });
    // The back: x to the right as you stand behind it, which is the bus's right.
    on(side, side > 0 ? [-1, L4] : [1, L4], () => {
      for (const s of [-1, 1]) {
        poly([[s * 1.4, 1.0], [s * 1.17, 1.02], [s * 0.86, 1.86], [s * 0.86, 2.53], [s * 1.4, 2.53]], BLACK, 0.03);
        rect(s * 1.155, s * 0.985, 0.8, 1.8, { c: '#54585b', rough: 0.4, coat: 0.3 }, 0.07);
      }
      rect(-0.86, 1.0, 1.84, 2.53, BLACK, 0.03);
      rect(-0.14, 0.92, 1.9, 2.36, { c: '#0b0d0f', rough: 0.05 }, 0.05);
      rect(-0.86, -0.2, 1.92, 2.34, SEAL, 0.03);
      line([[-0.98, 0.62], [-0.98, 1.72], [0.98, 1.72], [0.98, 0.62]], 0.009, GAP);
      line([[-1.35, 0.6], [1.35, 0.6]], 0.012, GAP);
      for (let h = 0.98; h < 1.36; h += 0.036) rect(-0.8, 0.1, h, h + 0.014, MATT);
      plate(0, 0.78);
      rect(-0.32, 0.32, 0.7, 0.86, { c: '#000', rough: 0.4, coat: 0 }); plate(0, 0.78);
      text(NUMBER, -0.72, 0.68, 0.1, WHITE); text('VVT', 0.72, 0.68, 0.07, WHITE);
      for (const s of [-1, 1]) rect(s * 1.14, s * 0.98, 0.4, 0.44, { c: '#7a0a0f', rough: 0.3 });
    });
  }
  function plate(x: number, h: number) {
    rect(x - 0.268, x + 0.268, h - 0.062, h + 0.062, MATT, 0.01);
    rect(x - 0.26, x + 0.26, h - 0.055, h + 0.055, { c: '#e9e8e3', rough: 0.45, coat: 0.3 }, 0.01);
    rect(x - 0.26, x - 0.218, h - 0.055, h + 0.055, { c: '#1c3f9e', rough: 0.45, coat: 0.3 });
    text('LT', x - 0.239, h - 0.042, 0.03, WHITE);
    text(PLATE[0]!, x - 0.115, h - 0.037, 0.1, { c: '#161616', rough: 0.5, coat: 0.2 }, 'center', 'bold', 0.86);
    text(PLATE[1]!, x + 0.13, h - 0.037, 0.1, { c: '#161616', rough: 0.5, coat: 0.2 }, 'center', 'bold', 0.95);
  }
  /** Signs beside the doors. x runs forward here, so they are drawn the other way round. */
  function pictogram(x: number, h: number, what: 'chair' | 'pram' | 'card') {
    disc(x, h, 0.083, WHITE); disc(x, h, 0.076, { c: '#1657b0', rough: 0.4 });
    const p = (pts: P2[], w = 0.012) => line(pts.map(([a, b]): P2 => [x + a, h + b]), w, WHITE), ring = (a: number, b: number, r: number) => p(Array.from({ length: 13 }, (_, i): P2 => [a + r * Math.cos((i * PI) / 6), b + r * Math.sin((i * PI) / 6)]), 0.008);
    if (what === 'chair') { disc(x - 0.006, h + 0.048, 0.011, WHITE); p([[-0.006, 0.03], [0, -0.008], [0.028, -0.008], [0.038, -0.044]]); ring(0.002, -0.022, 0.03); }
    if (what === 'pram') { p([[-0.04, 0.012], [0.03, 0.012], [0.02, -0.018], [-0.03, -0.018], [-0.04, 0.012]]); p([[0.03, 0.012], [0.048, 0.04]], 0.007); ring(-0.022, -0.036, 0.011); ring(0.014, -0.036, 0.011); }
    if (what === 'card') { rect(x - 0.045, x + 0.045, h - 0.028, h + 0.028, WHITE, 0.006); rect(x - 0.045, x + 0.045, h + 0.006, h + 0.016, { c: '#1657b0', rough: 0.4 }); }
  }
  /** The round tower on the castle hill, in white. */
  function tower(x: number, h: number, s: number) {
    const p = (pts: P2[]) => poly(pts.map(([a, b]): P2 => [x + a * s, h + b * s]), WHITE);
    p([[-0.36, 0], [0.36, 0], [0.3, 0.34], [-0.3, 0.34]]); p([[-0.27, 0.36], [0.27, 0.36], [0.23, 0.66], [-0.23, 0.66]]);
    p([[-0.27, 0.68], [0.27, 0.68], [0.27, 0.86], [0.17, 0.86], [0.17, 0.78], [0.06, 0.78], [0.06, 0.86], [-0.06, 0.86], [-0.06, 0.78], [-0.17, 0.78], [-0.17, 0.86], [-0.27, 0.86]]);
    p([[-0.012, 0.86], [0.012, 0.86], [0.012, 1.16], [-0.012, 1.16]]); p([[0.0, 1.0], [-0.24, 1.02], [-0.24, 1.15], [0, 1.16]]);
    for (const [a, b] of [[-0.13, 0.12], [0.13, 0.12], [0, 0.46]] as P2[]) rect(x + (a - 0.045) * s, x + (a + 0.045) * s, h + b * s, h + (b + 0.13) * s, RED);
  }
  function dachshund(x: number, h: number) {
    const k: Ink = { c: '#3f9a4a', rough: 0.4 };
    line([[x - 0.1, h], [x + 0.075, h]], 0.036, k); line([[x + 0.085, h + 0.012], [x + 0.1, h + 0.035]], 0.026, k); line([[x + 0.1, h + 0.035], [x + 0.133, h + 0.026]], 0.017, k);
    line([[x + 0.09, h + 0.038], [x + 0.082, h + 0.012]], 0.013, { c: '#2c7738', rough: 0.4 }); line([[x - 0.112, h + 0.008], [x - 0.14, h + 0.036]], 0.009, k);
    for (const a of [-0.1, -0.082, 0.055, 0.073]) line([[x + a, h - 0.014], [x + a, h - 0.036]], 0.011, k);
  }

  // A phone takes both at half the size.
  const fewer = small() ? 2 : 1, W = TW / fewer, H = TH / fewer;
  if (fewer > 1) for (const g of both) { const s = canvas(W, H); s.drawImage(g.canvas, 0, 0, W, H); g.canvas.width = W; g.canvas.height = H; g.drawImage(s.canvas, 0, 0); }
  const skin = col.getImageData(0, 0, W, H).data, solid = fin.getImageData(0, 0, W, H).data;
  for (let i = 0; i < skin.length; i += 4) skin[i + 3] = solid[i + 2]!;
  const less = canvas(W / 2, H / 2);
  less.drawImage(fin.canvas, 0, 0, W / 2, H / 2);
  const texture = (d: Uint8ClampedArray, w: number, h: number, color: boolean) => {
    const t = new THREE.DataTexture(new Uint8Array(d.buffer), w, h);
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
    return t;
  };
  return { skin: texture(skin, W, H, true), finish: texture(less.getImageData(0, 0, W / 2, H / 2).data, W / 2, H / 2, false) };
}

// ---------------------------------------------------------------- the model

/** How much is modelled: 0 close by, 1 nearer than a street's length, 2 far away. */
type Level = 0 | 1 | 2;
interface Model { body: Out; glass: Out }

const run = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));

function buildBus(level: Level): Model {
  const body = new Out(), glass = new Out(), near = level === 0, open = level < 2;
  const at = (l: number, h: number, side: Side, lift: number): [V3, V3] => { const p = point(l, h, side), n = normal(l, h, side); return [[p[0] + n[0] * lift, p[1] + n[1] * lift, p[2] + n[2] * lift], n]; };
  /** A piece of the surface, carrying the livery unless another material is given. */
  const patch = (out: Out, ls: number[], hs: number[], side: Side, o: { lift?: number; m?: Mat; skip?: (l: number, h: number) => boolean; back?: boolean; hub?: [number, number, number, number] } = {}) => {
    const base = out.count, w = ls.length, turned = (side > 0) !== !!o.back;
    for (const h of hs) for (const l of ls) {
      const [p, n] = at(l, h, side, o.lift ?? 0), uv = skinUv(l, h, side);
      out.vert(p, o.back ? [-n[0], -n[1], -n[2]] : n, o.m ?? M.skin, uv[0], uv[1], o.m ? PLAIN : SKIN);
      if (o.hub) out.hub.splice(-4, 4, ...o.hub);
    }
    for (let j = 0; j < hs.length - 1; j++) for (let i = 0; i < w - 1; i++) {
      if (o.skip?.((ls[i]! + ls[i + 1]!) / 2, (hs[j]! + hs[j + 1]!) / 2)) continue;
      const a = base + j * w + i, b = a + 1, d = a + w, c = d + 1;
      if (turned) out.idx.push(a, d, c, a, c, b); else out.idx.push(a, b, c, a, c, d);
    }
  };
  /** A ribbon on the surface along a path of (l, h), used for wipers, seams that stand out and light strips. */
  const ribbon = (out: Out, pts: P2[], side: Side, wide: number, lift: number, m: Mat) => {
    const row = pts.map(([l, h], i) => {
      const a = pts[Math.max(0, i - 1)]!, b = pts[Math.min(pts.length - 1, i + 1)]!, tl = b[0] - a[0], th = b[1] - a[1], k = wide / 2 / (Math.hypot(tl, th) || 1);
      return [at(l - th * k, h + tl * k, side, lift), at(l + th * k, h - tl * k, side, lift), at(l - th * k, h + tl * k, side, -0.004), at(l + th * k, h - tl * k, side, -0.004)] as const;
    });
    const quad = (a: V3, b: V3, c: V3, d: V3, n: V3) => { const i = out.count; for (const p of [a, b, c, d]) out.vert(p, n, m); const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], s = (e[1]! * f[2]! - e[2]! * f[1]!) * n[0] + (e[2]! * f[0]! - e[0]! * f[2]!) * n[1] + (e[0]! * f[1]! - e[1]! * f[0]!) * n[2]; if (s > 0) out.idx.push(i, i + 1, i + 2, i, i + 2, i + 3); else out.idx.push(i, i + 2, i + 1, i, i + 3, i + 2); };
    for (let i = 0; i < row.length - 1; i++) {
      const p = row[i]!, q = row[i + 1]!, n = p[0][1], across = p[0][0].map((v, k) => v - p[1][0][k]!) as V3, l = Math.hypot(...across) || 1, side1 = across.map((v) => v / l) as V3;
      quad(p[0][0], q[0][0], q[1][0], p[1][0], n);
      if (near) { quad(p[0][0], p[2][0], q[2][0], q[0][0], side1); quad(p[1][0], q[1][0], q[3][0], p[3][0], side1.map((v) => -v) as V3); }
    }
  };
  /** Axes on the surface: x along it, y up, z out of it. */
  const frame = (l: number, h: number, side: Side, lift = 0) => {
    const [p, n] = at(l, h, side, lift), z = new THREE.Vector3(...n), x = new THREE.Vector3(0, 1, 0).cross(z).normalize(), y = z.clone().cross(x);
    return new THREE.Matrix4().makeBasis(x, y, z).setPosition(...p);
  };
  const tube = (out: Out, a: V3, b: V3, r: number, m: Mat, n = near ? 7 : 4, layer: number = PLAIN) => {
    const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), u = new THREE.Vector3(Math.abs(d.y) > Math.abs(d.x) ? 1 : 0, Math.abs(d.y) > Math.abs(d.x) ? 0 : 1, 0).cross(d).normalize(), w = d.clone().cross(u).normalize(), base = out.count;
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * PI * 2, nn: V3 = [u.x * Math.cos(t) + w.x * Math.sin(t), u.y * Math.cos(t) + w.y * Math.sin(t), u.z * Math.cos(t) + w.z * Math.sin(t)];
      for (const e of [a, b]) out.vert([e[0] + nn[0] * r, e[1] + nn[1] * r, e[2] + nn[2] * r], nn, m, 0.5, 0.5, layer);
      if (i) { const k = base + i * 2; out.idx.push(k - 2, k, k - 1, k - 1, k, k + 1); }
    }
  };
  /** Marks everything added since `from` as belonging to the inside of the bus. */
  const inside = (from: number) => { for (let i = from; i < body.count; i++) body.fin[i * 4 + 3] = INSIDE / 255; };

  // ---- the shell, with holes for wheels and doors
  const arches: P2[] = [BUS.front, BUS.rear].map((x) => [lx(x) - 0.72, lx(x) + 0.72]), archTop = 1.16;
  const hs = near ? [LOW, 0.36, 0.44, 0.52, 0.62, 0.8, BAND[0], archTop, 1.45, 1.8, 2.15, LINTEL, BAND[1], 2.65, EAVE, 2.85, 2.92, 2.99, TOP] : level === 1 ? [LOW, 0.44, 0.62, BAND[0], archTop, 1.8, LINTEL, EAVE, 2.92, TOP] : [LOW, 0.5, archTop, 2, EAVE, 2.94, TOP];
  for (const side of [1, -1] as const) {
    const stops = side > 0 ? DOORS.flatMap(([a, b]) => [lx(a), lx(b)]) : [lx(4.3), lx(0.5), lx(-4)];
    const ls = [...run(0, FACE, near ? 6 : 3).slice(0, -1), ...run(FACE, L1, near ? 10 : 4), ...arches.flat(), ...stops, ...run(L2, L3, near ? 6 : 2), ...run(L3, L4, near ? 3 : 1).slice(1)].sort((a, b) => a - b).filter((v, i, a) => !i || v - a[i - 1]! > 1e-6);
    const hole = (l: number, h: number) => (h < archTop && arches.some(([a, b]) => l > a && l < b)) || (open && side > 0 && h < LINTEL && DOORS.some(([a, b]) => l > lx(a) && l < lx(b)));
    patch(body, ls, hs, side, { skip: hole });
    if (open) patch(glass, ls, near ? [0.9, 1.17, 1.45, 1.8, 2.15, LINTEL] : [0.9, 1.8, LINTEL], side, { skip: (l) => (side > 0 && DOORS.some(([a, b]) => l > lx(a) && l < lx(b))) || l > L2 || (side < 0 && l > lx(-3.7)) });
    // Round the wheels: a fan between the arch and the square left open for it.
    for (const ax of [BUS.front, BUS.rear]) {
      const corner = Math.atan2(archTop - WHEEL, 0.72), n = near ? 9 : 4, turns = [...run(0, corner, near ? 3 : 1), ...run(corner, PI - corner, n), ...run(PI - corner, PI, near ? 3 : 1)].filter((v, i, a) => !i || v - a[i - 1]! > 1e-6);
      const rim: P2[] = [[ARCH, LOW], ...turns.map((a): P2 => [Math.cos(a) * ARCH, WHEEL + Math.sin(a) * ARCH]), [-ARCH, LOW]];
      const edge: P2[] = [[0.72, LOW], ...turns.map((a): P2 => { const k = Math.min(0.72 / Math.max(1e-6, Math.abs(Math.cos(a))), (archTop - WHEEL) / Math.max(1e-6, Math.sin(a))); return [Math.cos(a) * k, WHEEL + Math.sin(a) * k]; }), [-0.72, LOW]];
      const base = body.count;
      rim.forEach((r, i) => { for (const [x, h] of [r, edge[i]!]) { const l = lx(ax + x), [p, nn] = at(l, h, side, 0), uv = skinUv(l, h, side); body.vert(p, nn, M.skin, uv[0], uv[1], SKIN); } });
      for (let i = 0; i < rim.length - 1; i++) { const a = base + i * 2; if (side > 0) body.idx.push(a, a + 1, a + 3, a, a + 3, a + 2); else body.idx.push(a, a + 3, a + 1, a, a + 2, a + 3); }
      // A black lip, then the well behind it.
      const strip = (from: (p: P2) => V3, to: (p: P2) => V3, m: Mat, flat: V3 | null) => {
        const b0 = body.count;
        rim.forEach((r, i) => { const a = clamp(Math.atan2(r[1] - WHEEL, r[0]), 0, PI), inward: V3 = flat ?? [-Math.cos(a), -Math.sin(a), 0]; body.vert(from(r), inward, m); body.vert(to(r), inward, m); if (i) { const k = b0 + i * 2; const order = [k - 2, k - 1, k, k - 1, k + 1, k]; body.idx.push(...(side < 0 ? order : [order[0]!, order[2]!, order[1]!, order[3]!, order[5]!, order[4]!])); } });
      };
      const z = WIDE(0.7) * side, shrink = (r: P2, d: number): P2 => { const k = 1 - d / ARCH; return [r[0] * k, r[1] === LOW ? LOW : WHEEL + (r[1] - WHEEL) * k]; };
      strip((r) => [ax + r[0], r[1], z], (r) => { const q = shrink(r, 0.032); return [ax + q[0], q[1], z + 0.012 * side]; }, M.black, [0, 0, side]);
      strip((r) => { const q = shrink(r, 0.032); return [ax + q[0], q[1], z + 0.012 * side]; }, (r) => { const q = shrink(r, 0.032); return [ax + q[0], q[1], 0.7 * side]; }, M.under, null);
      const back = ([[ARCH, LOW], [ARCH, WHEEL + ARCH], [-ARCH, WHEEL + ARCH], [-ARCH, LOW]] as P2[]).map(([x, y]): V3 => [ax + x, y, 0.7 * side]);
      body.face(side > 0 ? back : back.reverse(), M.under);
    }
  }

  // ---- roof and floor
  {
    const n = near ? 8 : 4, ls = [...run(0, FACE, 3), ...run(FACE, L1, near ? 8 : 4).slice(1), ...run(L1, L2, 4).slice(1), ...run(L2, L3, near ? 4 : 2).slice(1), ...run(L3, L4, 2).slice(1)];
    for (const side of [1, -1] as const) for (const [m, inner, outer] of [[M.red, 0.86, 1], [M.roof, 0, 0.86]] as [Mat, number, number][]) {
      const base = body.count, rows = inner ? 1 : n / 2;
      for (let j = 0; j <= rows; j++) for (const l of ls) {
        const p = point(l, TOP, side), k = lerp(outer, inner, j / rows), kx = lerp(1, k, 0.25);
        body.vert([p[0] * kx, p[1] + 0.045 * (1 - k * k), p[2] * k], [0, 1, 0.08 * k * side], m);
      }
      for (let j = 0; j < rows; j++) for (let i = 0; i < ls.length - 1; i++) { const a = base + j * ls.length + i, b = a + 1, d = a + ls.length, c = d + 1; if (side > 0) body.idx.push(a, d, c, a, c, b); else body.idx.push(a, b, c, a, c, d); }
    }
    // Cooling unit, hatches and a low cover at the front.
    const unit = (x: number, len: number, wide: number, high: number, m: Mat) => blob(body, [x, 2.95 + high * 0.42, 0], [len / 2, high * 0.62, wide / 2], 0.22, m, near ? 28 : 12, near ? 10 : 6);
    unit(1.15, 2.5, 1.66, 0.3, M.unit); unit(-3.1, 1.7, 1.5, 0.22, M.unit); unit(4.35, 1.5, 1.95, 0.16, M.red);
    // Fans on the cooling unit.
    if (near) for (const x of [0.4, 1.15, 1.9]) { const fan = new Out(); lathe(fan, [[0.0001, 0.012], [0.05, 0.016], [0.06, 0.004], [0.215, 0.004], [0.225, 0.022], [0.25, 0.022], [0.255, 0]], 20, [M.unit, M.unit, M.slat, M.slat, M.unit, M.unit, M.unit]); body.add(fan, new THREE.Matrix4().makeRotationX(-PI / 2).setPosition(x, 3.258, 0)); }
    body.box(-1.25, -0.65, 2.93, 2.99, -0.32, 0.32, M.unit);
    const u = 0.31;
    body.face([[5.85, u, 1.15], [5.85, u, -1.15], [-5.85, u, -1.15], [-5.85, u, 1.15]], M.under);
  }

  // ---- doors
  if (open) for (const [a, b] of DOORS) {
    const mid = (a + b) / 2, low = SILL, z = WIDE(1.5), rows = near ? [low, 1, 1.8, LINTEL] : [low, LINTEL];
    ([[a, mid, LEAF_A], [mid, b, LEAF_B]] as const).forEach(([p, q, code]) => {
      const pivot = code === LEAF_A ? p : q, hub: [number, number, number, number] = [pivot, 0, z - 0.05, code], ls = [lx(p) + 0.003, lx(q) - 0.003];
      patch(body, ls, rows, 1, { lift: -0.022, hub }); patch(body, ls, rows, 1, { lift: -0.05, back: true, hub });
      patch(glass, ls, rows, 1, { lift: -0.024, hub });
      if (near) { const g = new Out(), x = code === LEAF_A ? p - 0.09 : q + 0.09; tube(g, [x, 0.95, z - 0.1], [x, 1.75, z - 0.1], 0.014, M.pole); body.add(g, undefined, false, hub); }
    });
    // The frame round the opening.
    const d = 0.16, zi = z - d;
    for (const [x, s] of [[a, -1], [b, 1]] as const) body.face(s < 0 ? [[x, low, zi], [x, low, z], [x, LINTEL, z], [x, LINTEL, zi]] : [[x, low, z], [x, low, zi], [x, LINTEL, zi], [x, LINTEL, z]], M.frame);
    body.face([[a, LINTEL, zi], [a, LINTEL, z], [b, LINTEL, z], [b, LINTEL, zi]], M.black);
    body.face([[a, low, z + 0.004], [a, low, zi - 0.2], [b, low, zi - 0.2], [b, low, z + 0.004]], M.frame);
    body.face([[a, LOW, z], [a, low, z + 0.004], [b, low, z + 0.004], [b, LOW, z]], M.pole);
  }

  // ---- lamps
  const lamp = (l: number, h: number, side: Side, r: number, m: Mat, dome = 0.02, ring: Mat | null = M.ring) => {
    const o = new Out(), n = near ? 18 : 8;
    if (ring) lathe(o, [[r * 1.22, 0], [r * 1.18, 0.01], [r * 1.02, 0.012], [r, 0.004]].map((p): P2 => [p[0]!, p[1]!]).reverse(), n, ring);
    lathe(o, near ? [[0.0001, dome], [r * 0.5, dome * 0.78], [r * 0.85, dome * 0.3], [r, 0]] : [[0.0001, dome], [r, 0]], n, m);
    body.add(o, frame(l, h, side, 0.002));
  };
  if (open) for (const side of [1, -1] as const) {
    const amber = side > 0 ? M.amberR : M.amberL;
    lamp(0.87, 0.728, side, 0.062, M.beam); lamp(1.06, 0.762, side, 0.062, M.beam); lamp(1.24, 0.83, side, 0.043, amber, 0.016);
    ribbon(body, run(0.68, 1.33, near ? 8 : 3).map((l): P2 => [l, 0.615 + 0.075 * smooth(0.95, 1.4, l)]), side, 0.022, 0.006, M.strip);
    // Repeaters on the sides, then the round lamps at the back from the top: brake, indicator, tail, reverse.
    lamp(lx(2.42), 0.86, side, 0.03, amber, 0.02, null);
    const lb = L4 - 1.07;
    [[1.68, M.stop], [1.49, amber], [1.3, M.tail], [1.11, M.clear], [0.92, M.stop]].forEach(([h, m]) => lamp(lb, h as number, side, 0.062, m as Mat, 0.024, near ? M.black : null));
    ribbon(body, [[L4 - 0.97, 2.6], [L4 - 0.8, 2.6]], side, 0.045, 0.012, M.stop);
    if (near) for (const x of [4.6, 1.6, -1.4, -5]) lamp(lx(x), 2.71, side, 0.014, x === -5 ? M.stop : amber, 0.01, null);
  } else for (const side of [1, -1] as const) {
    // From afar the lamps are patches of the right colour.
    ribbon(body, [[0.8, 0.74], [1.12, 0.78]], side, 0.11, 0.01, M.beam);
    ribbon(body, [[L4 - 1.07, 1.24], [L4 - 1.07, 1.74]], side, 0.11, 0.01, M.stop);
    ribbon(body, [[1.18, 0.8], [1.3, 0.86]], side, 0.08, 0.012, side > 0 ? M.amberR : M.amberL);
    ribbon(body, [[L4 - 1.07, 1.42], [L4 - 1.07, 1.56]], side, 0.115, 0.014, side > 0 ? M.amberR : M.amberL);
  }

  // ---- displays: the dots of the sign are counted from the left as you read them
  const display = (l0: number, l1: number, h0: number, h1: number, side: Side, dots: [number, number, number, number], across = false) => {
    const n = across ? 8 : 1, base = body.count;
    for (let i = 0; i <= n; i++) {
      const l = lerp(l0, l1, i / n), s: Side = across && l < 0 ? (-side as Side) : side;
      for (const j of [0, 1]) { const [p, nn] = at(Math.abs(l), j ? h1 : h0, s, 0.004); body.vert(p, nn, M.sign, dots[0] + (dots[2] * i) / n, dots[1] + dots[3] * (1 - j), SIGN); }
      if (i) { const k = base + i * 2; body.idx.push(k - 2, k, k + 1, k - 2, k + 1, k - 1); }
    }
  };
  // Seen from the front the display begins at the bus's right.
  display(-0.87, 0.87, 2.455, 2.7, -1, [0, 0, 160, 24], true);
  if (open) display(lx(2.2), lx(1.4), 2.22, 2.38, 1, [0, 24, 96, 20]);
  display(L4 - 0.82, L4 - 0.26, 1.96, 2.3, -1, [0, 44, 32, 20]);

  // ---- mirrors on long arms, wipers
  for (const side of [1, -1] as const) {
    const z = side * 1.3, box = (c: V3, r: V3, m: Mat, turn: number) => blob(body, c, r, 0.35, m, near ? 14 : 7, near ? 9 : 5, turn);
    if (open) { const arm: V3[] = [[5.66, 2.74, side * 1.12], [5.98, 2.76, side * 1.24], [6.17, 2.62, z], [6.2, 2.36, z]]; for (let i = 0; i < 3; i++) tube(body, arm[i]!, arm[i + 1]!, 0.032 - i * 0.003, M.black, near ? 8 : 5); }
    box([6.2, 2.12, z], [0.072, 0.27, 0.12], M.black, 0.05);
    if (near) body.face(([[6.124, 1.89, -0.1], [6.124, 1.89, 0.1], [6.137, 2.35, 0.1], [6.137, 2.35, -0.1]] as V3[]).map(([x, y, w]): V3 => [x, y, z + w]), M.mirror);
  }
  if (open) {
    for (const [side, from, to] of [[1, [0.72, 1.16], [0.13, 1.9]], [-1, [0.1, 1.07], [0.86, 1.62]]] as const) {
      const a = from as unknown as P2, b = to as unknown as P2;
      ribbon(body, run(0, 1, 6).map((t): P2 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)]), side as Side, 0.02, 0.03, M.black);
      const d: P2 = [(b[0] - a[0]) * 0.12, (b[1] - a[1]) * 0.12];
      ribbon(body, run(0.18, 1.12, 6).map((t): P2 => [lerp(a[0], b[0], t) + d[1] * 0.4, lerp(a[1], b[1], t) - d[0] * 0.4]), side as Side, 0.014, 0.018, M.rubber);
      if (near) lamp(a[0], a[1], side as Side, 0.03, M.black, 0.035, null);
    }
  }

  // ---- wheels
  for (const [ax, code] of [[BUS.front, FRONT], [BUS.rear, REAR]] as const) {
    const w = new Out(), n = near ? 40 : level === 1 ? 18 : 10, R = WHEEL, rim = 0.288, zo = TYRE / 2;
    lathe(w, near ? [[rim, -zo], [R - 0.05, -zo], [R, -zo + 0.05], [R, zo - 0.045], [R - 0.012, zo - 0.018], [R - 0.05, zo], [rim + 0.05, zo + 0.006], [rim + 0.012, zo - 0.012]].reverse().map((p): P2 => [p[0]!, p[1]!]) : [[rim, zo], [R - 0.03, zo], [R, zo - 0.04], [R, -zo]].map((p): P2 => [p[0]!, p[1]!]), n, M.tyre);
    // Steering wheels bulge outwards, the driven ones are deep dishes.
    const disc: P2[] = code === FRONT ? [[0.0001, zo + 0.045], [0.07, zo + 0.045], [0.085, zo + 0.02], [0.1, zo - 0.012], [0.205, zo - 0.012], [0.225, zo - 0.03], [0.243, zo - 0.075], [rim - 0.012, zo - 0.08], [rim, zo - 0.01], [rim + 0.014, zo]] : [[0.0001, zo + 0.0], [0.085, zo + 0.0], [0.1, zo - 0.02], [0.105, zo - 0.13], [0.21, zo - 0.13], [0.235, zo - 0.115], [0.262, zo - 0.04], [rim - 0.012, zo - 0.015], [rim, zo - 0.004], [rim + 0.014, zo]];
    lathe(w, disc, n, disc.map(([r]) => (r > 0.23 && r < rim - 0.02 ? M.steelDark : M.steel)));
    if (near) for (let i = 0; i < 10; i++) {
      const a = (i / 10) * PI * 2, z = code === FRONT ? zo - 0.012 : zo - 0.13, nut = new Out();
      lathe(nut, [[0.0001, 0.034], [0.012, 0.032], [0.0165, 0.022], [0.0165, 0]], 6, M.nut);
      w.add(nut, new THREE.Matrix4().makeTranslation(Math.cos(a) * 0.1675, Math.sin(a) * 0.1675, z));
      const hole = new Out(); lathe(hole, [[0.0001, 0.001], [0.021, 0.001]], 8, M.under);
      if (code === FRONT) w.add(hole, new THREE.Matrix4().makeTranslation(Math.cos(a + 0.314) * 0.2, Math.sin(a + 0.314) * 0.2, zo - 0.011));
    } else if (level === 1) for (let i = 0; i < 10; i++) { const a = (i / 10) * PI * 2, z = (code === FRONT ? zo - 0.012 : zo - 0.13) + 0.02, c = Math.cos(a) * 0.1675, s = Math.sin(a) * 0.1675; w.face([[c - 0.016, s - 0.016, z], [c + 0.016, s - 0.016, z], [c + 0.016, s + 0.016, z], [c - 0.016, s + 0.016, z]], M.nut); }
    const zc = 1.2 - zo, move = new THREE.Matrix4().makeTranslation(ax, WHEEL, zc);
    body.add(w, move, false, [ax, WHEEL, zc, code]); body.add(w, move, true, [ax, WHEEL, -zc, code]);
  }

  if (open) { const from = body.count; cabin(body, near, tube); inside(from); }
  return { body, glass };
}

/** Floor, ceiling, seats, yellow rails, the driver and whoever rides along. */
function cabin(body: Out, near: boolean, tube: (out: Out, a: V3, b: V3, r: number, m: Mat, n?: number, layer?: number) => void) {
  const STEP = -1.35, low = 0.35, high = 0.6, wall = 1.2;
  const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, m: Mat) => body.box(Math.min(x0, x1), Math.max(x0, x1), y0, y1, z0, z1, m);
  body.face([[STEP, low, wall], [5.7, low, wall], [5.7, low, -wall], [STEP, low, -wall]], M.floor);
  body.face([[-5.6, high, wall], [STEP, high, wall], [STEP, high, -wall], [-5.6, high, -wall]], M.floor);
  body.face([[STEP, low, -wall], [STEP, high, -wall], [STEP, high, wall], [STEP, low, wall]].reverse() as V3[], M.floor);
  body.face([[-5.7, 2.5, -wall], [5.55, 2.5, -wall], [5.55, 2.5, wall], [-5.7, 2.5, wall]], M.ceiling);
  body.face([[-5.7, high, -wall], [-5.7, 2.5, -wall], [-5.7, 2.5, wall], [-5.7, high, wall]].reverse() as V3[], M.wall);
  // Inner walls below the windows, left whole and right between the doors, and the ducts above them.
  const panel = (x0: number, x1: number, z: number, y0: number, y1: number) => body.face((z < 0 ? [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]] : [[x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z]]) as V3[], M.wall);
  panel(-5.7, 5.5, -wall, low, 1); panel(-5.7, 5.5, -1.17, 2.33, 2.5); panel(-5.7, 5.5, 1.12, 2.45, 2.5);
  for (const [a, b] of [[-5.7, -4.68], [-3.4, -0.82], [0.48, 4.16]] as P2[]) panel(a, b, wall, low, 1);
  // Boxes over the wheels, and the engine tower.
  for (const x of [BUS.front, BUS.rear]) for (const s of [-1, 1]) {
    // Open towards the wheel, or it would stand in the wheel's way.
    const a = x - 0.6, b = x + 0.6, y = 1.06, z0 = 0.68 * s, z1 = wall * s, turn = (p: V3[]) => (s > 0 ? p : p.reverse());
    body.face(turn([[a, y, z1], [b, y, z1], [b, y, z0], [a, y, z0]]), M.wall); body.face(turn([[b, low, z0], [a, low, z0], [a, y, z0], [b, y, z0]]), M.wall);
    body.face(turn([[b, low, z1], [b, low, z0], [b, y, z0], [b, y, z1]]), M.wall); body.face(turn([[a, low, z0], [a, low, z1], [a, y, z1], [a, y, z0]]), M.wall);
  }
  box(-5.7, -3.75, high, 2.48, -wall, -0.45, M.wall);

  // ---- the driver's place, on the left
  box(5.35, 5.8, 0.6, 1.08, -1.16, 1.1, M.dash); box(5.28, 5.6, 1.0, 1.14, -1.14, -0.3, M.dash);
  box(4.18, 4.24, low, 2.3, -wall, -0.28, M.shell);
  box(4.24, 5.3, low, 1.15, -0.32, -0.28, M.shell);
  tube(body, [5.28, 0.95, -0.72], [5.1, 1.12, -0.72], 0.03, M.dash);
  { const c = new THREE.Vector3(5.08, 1.13, -0.72), n = 14, u = new THREE.Vector3(0.6, 0.8, 0).normalize(); let last: V3 | null = null; for (let i = 0; i <= n; i++) { const a = (i / n) * PI * 2, p: V3 = [c.x + u.x * Math.cos(a) * 0.23, c.y + u.y * Math.cos(a) * 0.23 * 0.55, c.z + Math.sin(a) * 0.23]; if (last) tube(body, last, p, 0.015, M.dash, 4); last = p; } }

  /** A seated or standing person looking forward (or, with `turn`, elsewhere). */
  const person = (x: number, y: number, z: number, top: Mat, hair: Mat, o: { stand?: boolean; long?: boolean; turn?: number; reach?: V3[]; size?: number } = {}) => {
    const g = new Out(), nu = near ? 10 : 6, nv = near ? 7 : 4, k = o.size ?? 1, h = o.stand ? 0.78 : 0, dark = CLOTHES[6]!;
    blob(g, [0, h + 0.27, 0], [0.125, 0.3, 0.205], 0.72, top, nu, nv); // chest
    blob(g, [0, h + 0.5, 0], [0.09, 0.09, 0.19], 0.85, top, nu, nv); // shoulders
    blob(g, [0.01, h + 0.6, 0], [0.05, 0.08, 0.05], 1, M.skinTone, 8, 5);
    blob(g, [0.025, h + 0.74, 0], [0.098, 0.125, 0.078], 0.92, M.skinTone, nu, nv);
    blob(g, [-0.012, h + 0.775, 0], [0.108, 0.115, 0.09], 0.95, hair, nu, nv);
    if (near) { blob(g, [0.122, h + 0.725, 0], [0.018, 0.022, 0.013], 1, M.skinTone, 6, 4); for (const s of [-1, 1]) { blob(g, [0.109, h + 0.752, s * 0.03], [0.008, 0.007, 0.012], 1, M.hair, 6, 4); blob(g, [0.02, h + 0.735, s * 0.08], [0.018, 0.028, 0.01], 1, M.skinTone, 6, 4); } }
    if (o.long) blob(g, [-0.065, h + 0.62, 0], [0.055, 0.16, 0.085], 0.8, hair, 8, 6);
    for (const s of [-1, 1]) {
      if (o.stand) tube(g, [0, 0.8, s * 0.08], [0, 0.02, s * 0.09], 0.075, dark, near ? 8 : 5); else { tube(g, [0, 0.07, s * 0.095], [0.44, 0.08, s * 0.1], 0.078, dark, near ? 8 : 5); tube(g, [0.43, 0.08, s * 0.1], [0.42, -0.42, s * 0.1], 0.06, dark, near ? 7 : 4); }
      const a: V3 = [0, h + 0.5, s * 0.2], b: V3 = o.reach ? o.reach[0]! : [0.08, h + 0.22, s * 0.235], c: V3 = o.reach ? o.reach[1]! : o.stand ? [0.12, h + 0.0, s * 0.2] : [0.3, h + 0.13, s * 0.1], m: (p: V3) => V3 = o.reach ? (p) => [p[0], p[1], p[2] * s] : (p) => p;
      tube(g, a, m(b), 0.05, top, near ? 7 : 4); tube(g, m(b), m(c), 0.042, o.reach || s > 0 ? M.skinTone : top, near ? 7 : 4); blob(g, m(c), [0.05, 0.04, 0.035], 1, M.skinTone, 7, 5);
    }
    return { g, m: new THREE.Matrix4().makeRotationY(o.turn ?? 0).scale(new THREE.Vector3(k, k, k)).setPosition(x, y, z) };
  };
  const seat = (x: number, y: number, z: number, wide = 0.42) => {
    if (near) { blob(body, [x + 0.02, y, z], [0.225, 0.05, wide / 2], 0.4, M.cloth, 10, 4); blob(body, [x - 0.22, y + 0.33, z], [0.04, 0.36, wide / 2], 0.4, M.cloth, 10, 6, 0.12); blob(body, [x - 0.245, y + 0.33, z], [0.035, 0.38, wide / 2 + 0.012], 0.4, M.shell, 8, 5, 0.12); tube(body, [x - 0.29, y + 0.72, z - wide * 0.36], [x - 0.29, y + 0.72, z + wide * 0.36], 0.014, M.pole, 6); }
    else { box(x - 0.2, x + 0.24, y - 0.05, y + 0.05, z - wide / 2, z + wide / 2, M.cloth); box(x - 0.29, x - 0.2, y - 0.02, y + 0.7, z - wide / 2, z + wide / 2, M.cloth); }
  };
  seat(4.72, 0.9, -0.72, 0.5);
  { const { g, m } = person(4.72, 0.93, -0.72, M.shirt, M.hair, { reach: [[0.19, 0.27, 0.27], [0.38, 0.27, 0.19]] }); body.add(g, m); }

  // ---- seats, by [x, height of the cushion, z], and who may sit there
  const left = [2.05, 1.3, 0.55, -0.2, -0.95].map((x): V3 => [x, 0.79, -0.95]), right = [2.05, 1.3].map((x): V3 => [x, 0.79, 0.95]), up: V3[] = [[3.45, 1.13, -0.93], [3.3, 1.13, 0.93], [-1.85, 1.02, -0.95], [-2.6, 1.13, -0.95], [-3.35, 1.02, -0.95], [-1.85, 1.02, 0.95], [-2.6, 1.13, 0.95], [-5.3, 1.02, 0.95], [-5.3, 1.02, 0.45], [-5.3, 1.02, -0.05]];
  const seats = [...left, ...right, ...up];
  for (const [x, y, z] of seats) { seat(x, y, z); if (near || Math.abs(z) > 0.9) seat(x, y, z - Math.sign(z) * (Math.abs(z) > 0.9 && x > -5 ? 0.46 : 0), 0.42); }
  const taken: [number, number][] = [[0, 0], [2, 1], [4, 2], [5, 3], [7, 4], [9, 5], [10, 7], [12, 8], [13, 9], [14, 10], [16, 11]];
  taken.forEach(([i, c], k) => { const [x, y, z] = seats[i]!, { g, m } = person(x - 0.06, y + 0.03, z, CLOTHES[c]!, [M.hair, M.fair, M.grey][k % 3]!, { long: k % 2 === 1, turn: (k % 4 === 3 ? 0.35 : 0) * -Math.sign(z), size: 0.93 + (k % 3) * 0.04 }); body.add(g, m, false, [x, y, z, RIDER + k]); });
  ([[0.95, 0.42, 3, 2.7], [-0.95 + 0.15, -0.3, 6, 1.4], [2.6, 0.2, 11, 3.1]] as const).forEach(([x, z, c, turn], i) => { const { g, m } = person(x, low, z, CLOTHES[c]!, [M.fair, M.hair, M.grey][i]!, { stand: true, long: i === 0, turn }); body.add(g, m, false, [x, low, z, RIDER + taken.length + i]); });

  // ---- yellow rails
  const pole = (x: number, z: number, y0 = low, y1 = 2.5) => tube(body, [x, y0, z], [x, y1, z], 0.017, M.pole, near ? 8 : 4);
  for (const [a, b] of DOORS) { const y = b < STEP ? high : low; pole(a + 0.06, 0.92, y); pole(b - 0.06, 0.92, y); }
  for (const [x, z] of [[2.6, -0.32], [1.0, -0.32], [1.7, 0.3], [-0.55, -0.32], [-0.15, 0.1], [-2.2, 0.3], [-2.2, -0.3], [-3.7, 0.25]] as P2[]) pole(x, z, x < STEP ? high : low);
  for (const s of [-1, 1]) tube(body, [4.1, 1.98, s * 0.42], [-5.2, 1.98, s * 0.42], 0.016, M.pole, near ? 7 : 4);
}

/** A plain box with open windows, for the sun only. */
function shadowShape(): THREE.BufferGeometry {
  const o = new Out(), k = 0.05, x1 = 5.9, x0 = -5.93, z = 1.262 - k;
  const slab = (a: number, b: number, y0: number, y1: number, z0: number, z1: number) => o.box(a, b, y0, y1, z0, z1, M.under);
  slab(x0 + 0.2, 5.6, 2.5, 2.86, -z + 0.1, z - 0.1);
  for (const s of [-1, 1]) {
    const [a, b] = s > 0 ? [z - 0.05, z] : [-z, -z + 0.05];
    slab(x0 + 0.1, BUS.rear - 0.45, 0.32, 1, a, b); slab(BUS.rear + 0.45, BUS.front - 0.45, 0.32, 1, a, b); slab(BUS.front + 0.45, 5.6, 0.32, 1, a, b);
    for (const ax of [BUS.front, BUS.rear]) slab(ax - 0.55, ax + 0.55, 0.88, 1.05, a, b);
    for (const x of [5.5, 4.1, 2.3, 0.53, -0.88, -2.14, -3.36, -4.74]) slab(x - 0.05, x + 0.05, 1, 2.5, a, b);
    for (const ax of [BUS.front, BUS.rear]) { const w = new Out(); lathe(w, [[0.0001, 0.12], [WHEEL - 0.01, 0.12], [WHEEL - 0.01, -0.1]], 14, M.under); o.add(w, new THREE.Matrix4().makeTranslation(ax, WHEEL, 1.05), s < 0); }
  }
  slab(x0 + 0.05, x0 + 0.1, 0.4, 2.5, -1.1, 1.1); slab(x1 - 0.15, x1 - 0.1, 0.4, 1.05, -0.95, 0.95); slab(x0 + 0.1, 5.6, 0.32, 0.36, -z, z);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3));
  g.setIndex(new THREE.Uint32BufferAttribute(o.idx, 1));
  return g;
}

/** The dimness under the bus, laid on the road around it. */
function contactTexture(): THREE.DataTexture {
  const W = 64, H = 256, d = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const px = Math.abs((x + 0.5) / W - 0.5) * CONTACT[1], pz = Math.abs((y + 0.5) / H - 0.5) * CONTACT[0], out = Math.hypot(Math.max(0, px - 1.02), Math.max(0, pz - 5.75)), core = 1 - smooth(0, 0.62, out);
    d[(y * W + x) * 4 + 3] = 255 * core * core * 0.82;
  }
  const t = new THREE.DataTexture(d, W, H);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
/** Length and width of that patch, metres. */
const CONTACT: P2 = [13.4, 3.7];

// ---------------------------------------------------------------- materials

const PARS_V = /* glsl */ `#include <common>
attribute vec4 aTint, aFin, aHub; attribute vec2 aInk; attribute vec4 iMove, iMore;
varying vec4 vTint, vFin; varying vec3 vInk, vGlow; varying vec2 vDirt;
/** iMove: how far the wheels have rolled, steering (+ = left), brake lamps, doors. iMore: right and left indicator, look, which display. */
vec3 partTurn(vec3 p) {
  if (aHub.w < 2.5) {
    float c = cos(iMove.x), s = sin(iMove.x);
    p = vec3(c * p.x + s * p.y, c * p.y - s * p.x, p.z);
    if (aHub.w > 1.5) return p;
    c = cos(iMove.y); s = sin(iMove.y);
    return vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x);
  }
  // Doors swing inwards.
  float a = iMove.w * 1.42 * (aHub.w < 8.5 ? 1.0 : -1.0), c = cos(a), s = sin(a);
  return vec3(c * p.x - s * p.z, p.y, s * p.x + c * p.z);
}`;
const NORMAL_V = /* glsl */ `#include <beginnormal_vertex>
  bool turns = (aHub.w > 0.5 && aHub.w < 2.5) || (aHub.w > 7.5 && aHub.w < 9.5);
  if (turns) objectNormal = partTurn(objectNormal);`;
const BODY_V = /* glsl */ `#include <begin_vertex>
  if (turns) transformed = partTurn(transformed - aHub.xyz) + aHub.xyz;
  if (aHub.w > 19.5 && fract(sin(iMore.z * 91.7 + aHub.w * 12.9898) * 43758.5453) > 0.18 + 0.4 * fract(iMore.z * 7.0)) transformed = vec3(0.0, 1.0, 0.0); // nobody there
  vGlow = aHub.w < 2.5 || aHub.w > 7.5 ? vec3(0.0) : aHub.w < 3.5 ? vec3(2.6, 2.5, 2.35) : aHub.w < 4.5 ? vec3(1.0, 0.010, 0.005) * (0.03 + 0.36 * iMove.z) : aHub.w < 5.5 ? vec3(0.10, 0.001, 0.0005) : vec3(2.6, 0.72, 0.02) * (aHub.w < 6.5 ? iMore.x : iMore.y);
  vTint = vec4(aTint.rgb * aTint.rgb, 0.0);
  vFin = vec4(aFin.xyz, floor(aFin.w * 255.0 + 0.5));
  vInk = vec3(aInk, iMore.w);
  vDirt = vec2(position.y, iMore.z);`;

interface Pictures { skin: THREE.Texture; finish: THREE.Texture; sign: THREE.Texture }
/** `near`: panes are left out here and drawn by the glass. */
function bodyMaterial(ctx: WorldContext, t: Pictures, near: boolean) {
  const m = new THREE.MeshPhysicalMaterial({ roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: 0.045 });
  return shade(m, ctx, `prop-bus-body-${near ? 'near' : 'far'}`, (s) => {
    Object.assign(s.uniforms, { uSkin: { value: t.skin }, uFinish: { value: t.finish }, uSign: { value: t.sign } });
    s.vertexShader = s.vertexShader.replace('#include <common>', PARS_V).replace('#include <beginnormal_vertex>', NORMAL_V).replace('#include <begin_vertex>', BODY_V);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        uniform sampler2D uSkin, uFinish; uniform sampler2DArray uSign; varying vec4 vTint, vFin; varying vec3 vInk, vGlow; varying vec2 vDirt;
        vec4 fin; vec3 shine;`)
      .replace('#include <envmap_physical_pars_fragment>', iblWithTrees())
      .replace('#include <color_fragment>', /* glsl */ `
        vec4 paint = texture2D(uSkin, vInk.xy), how = texture2D(uFinish, vInk.xy);
        fin = vec4(vFin.xyz, 0.0); shine = vGlow; diffuseColor.rgb = vTint.rgb;
        if (vFin.w > 0.5 && vFin.w < 1.5) {
          ${near ? 'if (paint.a < 0.55) discard;' : ''}
          diffuseColor.rgb = paint.rgb; fin.x = how.r; fin.y = 0.0; fin.z = how.g;
          ${near ? '' : 'if (paint.a < 0.55) { fin.x = 0.05; fin.z = 1.0; }'}
        } else if (vFin.w > 1.5 && vFin.w < 2.5) {
          // Rows of white dots; from farther off they melt together.
          float w = max(fwidth(vInk.x), fwidth(vInk.y)), lit = mix(texelFetch(uSign, ivec3(vInk.xy, int(vInk.z + 0.5)), 0).r, texture(uSign, vec3(vInk.xy / vec2(160.0, 64.0), vInk.z)).r, smoothstep(0.45, 0.9, w));
          float dotted = mix(smoothstep(0.47, 0.36, length(fract(vInk.xy) - 0.5)), 0.55, smoothstep(0.25, 0.6, w));
          shine = vec3(1.0, 0.97, 0.88) * lit * dotted * 1.5;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.018), dotted);
        }
        // Dust along the sills.
        float dust = vFin.w > 2.5 ? 0.0 : smoothstep(0.95, 0.25, vDirt.x) * (0.35 + 0.5 * fract(vDirt.y * 5.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.17, 0.15, 0.125), dust * 0.26);`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += shine;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(fin.x + dust * 0.25, 0.0, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = fin.y * (1.0 - dust * 0.5);')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        material.specularColor *= mix(1.0, 0.3, smoothstep(0.45, 0.85, fin.x) * (1.0 - fin.y));
        material.clearcoat = fin.z * (1.0 - 0.5 * dust);
        material.clearcoatRoughness = min(1.0, material.clearcoatRoughness + dust * 0.16);`)
      .replace('#include <lights_fragment_maps>', leanMaps().replace(/vFin/g, 'fin'))
      .replace('#include <aomap_fragment>', /* glsl */ `
        // Little daylight gets in.
        if (vFin.w > 2.5) { reflectedLight.indirectDiffuse *= 0.42; reflectedLight.indirectSpecular *= 0.25; reflectedLight.directDiffuse *= 0.8; }
        ${'uSunMap' in s.uniforms ? /* glsl */ `{
          // The shared forest light does not know about the varnish.
          vec2 suv = vec2(vWorld.x, vWorld.z) / (2.0 * uInner) + 0.5, baked = texture2D(uSunMap, suv).rg;
          clearcoatSpecularIndirect *= mix(baked.g, 1.0, 0.35);
          clearcoatSpecularDirect *= mix(1.0, baked.r, smoothstep(36.0, 47.5, distance(vWorld.xz, uFocus.xz)));
        }` : ''}`);
  });
}

function glassMaterial(ctx: WorldContext, t: Pictures) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  // Reflections stay at full strength however clear the glass is.
  Object.assign(m, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  return shade(m, ctx, 'prop-bus-glass', (s) => {
    s.uniforms.uSkin = { value: t.skin };
    s.vertexShader = s.vertexShader.replace('#include <common>', PARS_V).replace('#include <beginnormal_vertex>', NORMAL_V).replace('#include <begin_vertex>', BODY_V);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uSkin; varying vec4 vTint, vFin; varying vec3 vInk, vGlow; varying vec2 vDirt;')
      .replace('#include <envmap_physical_pars_fragment>', iblWithTrees())
      .replace('#include <color_fragment>', /* glsl */ `
        vec4 paint = texture2D(uSkin, vInk.xy);
        if (paint.a > 0.55) discard;
        // Fades to the solid dark glass of the far model before that takes over.
        float see = mix(paint.a * 1.5, 1.0, smoothstep(${(RANGE[1]! * 0.6).toFixed(1)}, ${(RANGE[1]! * 0.92).toFixed(1)}, length(vViewPosition)));
        float graze = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 5.0);
        diffuseColor = vec4(paint.rgb * see, see + (1.0 - see) * graze);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = 0.04;');
  });
}

// ---------------------------------------------------------------- the displays

/** One layer per bus: front in the rows 0-23, side in 24-43, the number for the back in 44-63. */
class Signs {
  readonly texture: THREE.DataArrayTexture;
  private readonly pen: CanvasRenderingContext2D;
  private readonly shown: string[] = [];
  constructor(count: number) {
    const c = document.createElement('canvas');
    c.width = 160; c.height = 64;
    this.pen = c.getContext('2d', { willReadFrequently: true })!;
    this.texture = new THREE.DataArrayTexture(new Uint8Array(160 * 64 * count), 160, 64, count);
    this.texture.userData.live = true;
    Object.assign(this.texture, { format: THREE.RedFormat, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, unpackAlignment: 1, needsUpdate: true });
  }
  show(slot: number, sign: string) {
    if (this.shown[slot] === sign) return;
    this.shown[slot] = sign;
    const g = this.pen, cut = sign.indexOf(' '), line = cut < 0 ? sign : sign.slice(0, cut), to = cut < 0 ? '' : sign.slice(cut + 1);
    g.fillStyle = '#000'; g.fillRect(0, 0, 160, 64); g.fillStyle = '#fff'; g.textBaseline = 'alphabetic';
    const write = (s: string, x: number, y: number, size: number, wide: number, weight = 'bold', middle = false) => {
      g.font = `${weight} ${size}px Arial, "Liberation Sans", sans-serif`;
      const w = g.measureText(s).width;
      g.save(); g.translate(x, y); g.scale(Math.min(1, wide / w), 1); g.fillText(s, middle ? Math.max(0, (wide - w) / 2) : 0, 0); g.restore();
    };
    write(line, 2, 21, 25, 34); write(to, 44, 20, 21, 114, 'bold', true);
    write(line, 1, 41, 20, 24); write(to, 29, 40, 15, 66, 'bold');
    write(line, 1, 62, 22, 30, 'bold', true);
    const px = g.getImageData(0, 0, 160, 64).data, out = this.texture.image.data as Uint8Array, from = slot * 160 * 64;
    // A lamp is either on or off.
    for (let i = 0; i < 160 * 64; i++) out[from + i] = px[i * 4]! > 118 ? 255 : 0;
    this.texture.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- driving them

/** Metres at which each simpler model takes over, and how far away a bus still casts a shadow. */
const RANGE = [17, 48], CAST = 72;

export interface BusesPart extends WorldPart {
  /** Puts the buses where they are now; those not in the list are hidden. Cars in the list are left alone. */
  drive(list: readonly Vehicle[], dt: number): void;
}

export async function buildBuses(ctx: WorldContext, count: number): Promise<BusesPart> {
  const group = new THREE.Group();
  group.name = 'buses';
  if (!count) return { object: group, drive() {} };
  /** Lets the page breathe; unlike a timer this is not slowed down in a hidden tab. */
  const pause = () => new Promise<void>((r) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });
  const signs = new Signs(count), pictures: Pictures = { ...livery(), sign: signs.texture };
  await pause();
  const solid = bodyMaterial(ctx, pictures, false), hollow = bodyMaterial(ctx, pictures, true), pane = glassMaterial(ctx, pictures), stats: number[] = [];
  interface Layer { mesh: THREE.InstancedMesh; move: THREE.InstancedBufferAttribute; more: THREE.InstancedBufferAttribute }
  const layer = (g: THREE.BufferGeometry, m: THREE.Material, name: string): Layer => {
    const mesh = new THREE.InstancedMesh(g, m, count), attr = () => new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage), move = attr(), more = attr();
    g.setAttribute('iMove', move); g.setAttribute('iMore', more);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    Object.assign(mesh, { name, frustumCulled: false, receiveShadow: true, count: 0, visible: false });
    group.add(mesh);
    return { mesh, move, more };
  };
  const levels: { body: Layer; glass: Layer | null }[] = [];
  for (const level of [0, 1, 2] as const) {
    const { body, glass } = buildBus(level);
    stats.push(body.triangles + glass.triangles);
    const b = layer(body.geometry(), level < 2 ? hollow : solid, `buses-body-${level}`), g = level < 2 ? layer(glass.geometry(), pane, `buses-glass-${level}`) : null;
    // Drawn before the rest of the scene: a bus hides a lot of costly ground and leaves.
    b.mesh.renderOrder = -2;
    if (g) g.mesh.renderOrder = 2;
    levels.push({ body: b, glass: g });
    await pause();
  }
  // Seen by the sun only.
  const cast = new THREE.InstancedMesh(shadowShape(), new THREE.MeshBasicMaterial({ name: 'prop-bus-shadow', colorWrite: false, depthWrite: false, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide }), count);
  const contact = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2).rotateY(PI / 2), new THREE.MeshBasicMaterial({ name: 'prop-bus-contact', map: contactTexture(), color: 0x000000, transparent: true, depthWrite: false, opacity: 0.9, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }), count);
  Object.assign(cast, { name: 'buses-shadow', castShadow: true, frustumCulled: false, count: 0 }); Object.assign(contact, { name: 'buses-contact', frustumCulled: false, renderOrder: -1, count: 0 });
  group.add(cast, contact);
  group.userData.stats = { triangles: stats };

  const fleet = Array.from({ length: count }, () => ({ on: false, look: -1, m: new THREE.Matrix4(), p: new THREE.Vector3(), roll: 0, steer: 0, brake: 0, doors: 0, signal: 0 as number, blink: 0 }));
  const F = new THREE.Vector3(), R = new THREE.Vector3(), S = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), flat = new THREE.Matrix4();
  /** A point on the road, `x` metres right of the centre line; the road falls away a little to both sides. */
  const road = (out: THREE.Vector3, s: number, x: number) => { const p = ctx.way.at(s); return out.set(p.x + p.dn * x, p.z - Math.abs(x) * 0.018, -(p.n - p.dx * x)); };
  const drive = (list: readonly Vehicle[], dt: number) => fleet.forEach((f, k) => {
    const c = list.find((o) => o.kind === 'bus' && o.slot === k);
    f.on = !!c;
    if (!c) return;
    if (c.look !== f.look) { f.look = c.look; signs.show(k, c.sign); }
    const slip = c.drift / Math.max(c.v, 4), { front, rear } = BUS;
    // Both axles follow the road, so the long body cuts bends as a real one does.
    road(F, c.s + c.dir * front, c.x + slip * front); road(R, c.s + c.dir * rear, c.x + slip * rear);
    X.subVectors(F, R).normalize();
    road(S, c.s, c.x + 1).sub(road(f.p, c.s, c.x - 1)).normalize();
    if (c.dir < 0) S.negate();
    Y.crossVectors(S, X).normalize();
    Z.crossVectors(X, Y);
    f.p.copy(R).lerp(F, -rear / (front - rear));
    // It kneels a little towards the kerb while the doors are open.
    const ease = c.doors * c.doors * (3 - 2 * c.doors);
    f.m.makeBasis(X, Y, Z).setPosition(f.p).multiply(flat.makeRotationX(0.014 * ease));
    const t = ctx.way.at(c.s + c.dir * (front + 2)), side = t.dx * c.dir * X.z + t.dn * c.dir * X.x - c.dir * slip * 0.8;
    f.roll = (f.roll + Math.min(c.v / WHEEL, 15) * dt) % (PI * 2);
    f.steer = clamp(Math.asin(clamp(side, -1, 1)) * 1.6, -0.6, 0.6);
    f.brake += ((c.braking ? 1 : 0) - f.brake) * (1 - Math.exp(-dt * 22));
    f.doors = ease;
    if (c.signal !== f.signal) { f.signal = c.signal; f.blink = 0; } else f.blink += dt;
  });
  const put = (l: Layer, f: (typeof fleet)[number], k: number) => {
    const i = l.mesh.count++, lit = f.signal && (f.blink * 1.45) % 1 < 0.52 ? 1 : 0;
    l.mesh.setMatrixAt(i, f.m);
    l.move.setXYZW(i, f.roll, f.steer, f.brake, f.doors); l.more.setXYZW(i, f.signal > 0 ? lit : 0, f.signal < 0 ? lit : 0, f.look, k);
  };
  const update = (camera: THREE.PerspectiveCamera) => {
    for (const { body, glass } of levels) { body.mesh.count = 0; if (glass) glass.mesh.count = 0; }
    cast.count = contact.count = 0;
    fleet.forEach((f, k) => {
      if (!f.on) return;
      // Distance to the bus itself, not to its middle: it is long.
      const local = S.copy(camera.position).applyMatrix4(flat.copy(f.m).invert()), d = Math.hypot(Math.max(0, Math.abs(local.x) - 6), local.y - 1.5, Math.max(0, Math.abs(local.z) - 1.3));
      const { body, glass } = levels[d < RANGE[0]! ? 0 : d < RANGE[1]! ? 1 : 2]!;
      put(body, f, k);
      if (glass) put(glass, f, k);
      if (d < CAST) cast.setMatrixAt(cast.count++, f.m);
      contact.setMatrixAt(contact.count++, flat.makeScale(CONTACT[0], 1, CONTACT[1]).setPosition(0, 0.014, 0).premultiply(f.m));
    });
    for (const l of levels.flatMap((v) => (v.glass ? [v.body, v.glass] : [v.body]))) { l.mesh.visible = l.mesh.count > 0; if (l.mesh.visible) l.mesh.instanceMatrix.needsUpdate = l.move.needsUpdate = l.more.needsUpdate = true; }
    cast.visible = cast.count > 0; contact.visible = contact.count > 0;
    cast.instanceMatrix.needsUpdate = contact.instanceMatrix.needsUpdate = true;
  };
  return { object: group, drive, update };
}
