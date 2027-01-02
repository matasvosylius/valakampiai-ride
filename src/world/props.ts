/**
 * Street furniture. Lamps, stops, crossings, streets and fences stand where the map puts them; exact offsets, the
 * lamp model and where the speed signs go are choices made here.
 */
import * as THREE from 'three';
import { Buf, Frame, box, canvas, canvasTexture, hex, mul, procedural, rect, seeded, tube, type RGB } from './buildings';
import { countrySigns, namePlates, signSize, sizeOfPlate } from './country-signs';
import { inValakampiai, MAP } from '../maps';
import { LAMPS_BLACK, LAMPS_LEFT, LAMPS_SEEN, PYLONS, RAILINGS, SEEN, SIGNS_SEEN, type Thing } from './roadside';
import { mappedTrees } from './data';
import { Pieces } from './pieces';
import { bricked } from './skins';
import { halved, small as phone } from './textures';
import { pause } from './thrift';
import type { WorldContext, WorldPart } from './types';

type P2 = [number, number]; // east, north

// From the same OpenStreetMap extract as world.json, which does not carry these details.
/** Named streets joining the loop: distance, side (+1 left), direction in degrees anticlockwise from travel, name. */
const SIDE_STREETS: [number, 1 | -1, number, string][] = inValakampiai([
  [338, 1, 82, 'Meškeriotojų g.'], [430, -1, -90, 'Rukeliškių g.'], [742, -1, -127, 'Maudyklos g.'], [1136, -1, -90, 'Elniakampio g.'],
  [2080, 1, 88, 'Lakštingalų g.'], [2534, 1, 100, 'Žuvėdrų g.'], [2906, -1, -95, 'Rukeliškių g.'], [4611, -1, -87, 'Maudyklos g.'],
], []);
/** Stops tagged with a shelter, a bench, or a bin. */
const SHELTER = inValakampiai([458, 4385], []), BENCH = inValakampiai([3152, 4043, 3870], []), NO_BIN = [398, 1092, 1324, 2048, 2122, 2736, 2778];
/** Stops that stand elsewhere than the map says, and one that is on the turning loop by the beach, see tools/places.json. */
const MOVED: Record<number, number> = inValakampiai<Record<number, number>>({ 5033: 5003 }, {}), ELSEWHERE = inValakampiai([5067], []);
/** Stops beside a raised pavement: no waiting strip of their own. The sign stands at [distance, metres from the asphalt]. */
const ON_PAVEMENT: Record<number, [number, number]> = inValakampiai<Record<number, [number, number]>>({ 2736: [2721.3, 2.65], 2778: [2777, 2.35], 398: [408, 4.4] }, {});
/** Raised crossing seen on the aerial photo; road.ts paints it. */
const RAISED = inValakampiai([1128], []);
/** Speed limits are 30, and 50 between Žuvėdrų g. and Antakalnio g. [distance, side, limit]; side -1 faces the rider. */
const LIMITS: [number, 1 | -1, 30 | 50][] = inValakampiai([
  [60, -1, 30], [770, -1, 30], [1282, -1, 30], [2104, -1, 30], [2548, -1, 50], [3204, -1, 30], [4074, -1, 30], [5150, -1, 30],
  [5092, 1, 30], [3158, 1, 30], [2640, 1, 50], [2520, 1, 30], [1226, 1, 30], [320, 1, 30],
], []);

const mulled = (c: RGB): RGB => [c[0] * 1.25, c[1] * 1.25, c[2] * 1.25];
const lampSide = (s: number) => (LAMPS_LEFT.some(([a, b]) => s >= a && s <= b) ? 1 : -1);
const GALV = hex('#a3a7a8'), GREY = hex('#6f7375'), BLACK = hex('#141414'), WHITE = hex('#e6e6e2'), GRAPHITE = hex('#2c2f31'), WOOD = hex('#80705a', 1.25);

// ---------------------------------------------------------------- sign faces

interface Cell { x: number; y: number; w: number; h: number }
const SIZE = 2048;

/** `country`: signs that only a country road has; they need a picture twice as high. */
function signAtlas(names: string[], stopNames: string[], country: string[]): { map: THREE.Texture; high: number; cell: (key: string) => Cell } {
  const high = country.length ? 2 * SIZE : SIZE, [c, g] = canvas(SIZE, high), cells = new Map<string, Cell>();
  const BLUE = '#06367a', RED = '#a30f15'; // darker than the paint, since low sun washes them out
  g.fillStyle = '#888';
  g.fillRect(0, 0, SIZE, high);
  const slot = (key: string, x: number, y: number, w: number, h: number, draw: () => void) => {
    cells.set(key, { x, y, w, h });
    g.save();
    g.translate(x, y);
    g.beginPath();
    g.rect(0, 0, w, h);
    g.clip();
    draw();
    g.restore();
  };
  const round = (x: number, y: number, w: number, h: number, r: number) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
  const triangle = (cx: number, cy: number, r: number, down: boolean, corner: number) => {
    g.beginPath();
    for (let i = 0; i < 3; i++) {
      const a = (down ? Math.PI / 2 : -Math.PI / 2) + (i * Math.PI * 2) / 3;
      g[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
    g.closePath();
    g.lineJoin = 'round';
    g.lineWidth = corner;
  };

  slot('crossing', 0, 0, 512, 512, () => {
    g.fillStyle = '#eceeee'; g.fillRect(0, 0, 512, 512);
    g.fillStyle = BLUE; round(12, 12, 488, 488, 34); g.fill();
    g.fillStyle = g.strokeStyle = '#f1f2f0';
    triangle(256, 292, 226, false, 26); g.fill(); g.stroke();
    // walking figure on the stripes
    g.fillStyle = g.strokeStyle = '#111';
    g.beginPath(); g.arc(262, 172, 21, 0, 7); g.fill();
    g.lineCap = g.lineJoin = 'round';
    const limb = (w: number, ...p: number[]) => { g.lineWidth = w; g.beginPath(); g.moveTo(p[0]!, p[1]!); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i]!, p[i + 1]!); g.stroke(); };
    limb(38, 258, 218, 252, 268);
    limb(21, 250, 280, 218, 324, 196, 372);
    limb(21, 258, 280, 290, 318, 302, 372);
    limb(14, 246, 214, 214, 246, 200, 278);
    limb(14, 268, 214, 296, 244, 318, 258);
    g.save();
    triangle(256, 292, 226, false, 1); g.clip();
    for (let i = -4; i <= 4; i++) g.fillRect(256 + i * 48 - 13, 384, 26, 14);
    g.restore();
  });
  const limit = (n: string, x: number) => slot(n, x, 0, 512, 512, () => {
    g.fillStyle = RED; g.fillRect(0, 0, 512, 512);
    g.fillStyle = '#f0f0ee'; g.beginPath(); g.arc(256, 256, 194, 0, 7); g.fill();
    g.fillStyle = '#101010'; g.font = 'bold 246px Arial, Helvetica, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.save(); g.translate(256, 344); g.scale(0.92, 1); g.fillText(n, 0, 0); g.restore();
  });
  limit('30', 512);
  limit('50', 1024);
  slot('yield', 1536, 0, 512, 512, () => {
    g.fillStyle = RED; g.fillRect(0, 0, 512, 512);
    g.fillStyle = g.strokeStyle = '#f0f0ee';
    triangle(256, 190, 168, true, 22); g.fill(); g.stroke();
  });
  slot('keep right', 1024, 512, 512, 512, () => {
    g.fillStyle = '#e8eae9'; g.fillRect(0, 0, 512, 512);
    g.fillStyle = BLUE; g.beginPath(); g.arc(256, 256, 238, 0, 7); g.fill();
    g.fillStyle = '#eceeee';
    g.save(); g.translate(256, 256); g.rotate(Math.PI * 0.75); // down to the right
    g.fillRect(-26, -70, 52, 210); g.beginPath(); g.moveTo(-88, -50); g.lineTo(0, -178); g.lineTo(88, -50); g.closePath(); g.fill();
    g.restore();
  });
  slot('no stopping', 1536, 512, 512, 512, () => {
    g.fillStyle = '#e8eae9'; g.fillRect(0, 0, 512, 512);
    g.fillStyle = RED; g.beginPath(); g.arc(256, 256, 246, 0, 7); g.fill();
    g.fillStyle = BLUE; g.beginPath(); g.arc(256, 256, 196, 0, 7); g.fill();
    g.strokeStyle = RED; g.lineWidth = 46;
    for (const k of [-1, 1]) { g.beginPath(); g.moveTo(256 - 140 * k, 116); g.lineTo(256 + 140 * k, 396); g.stroke(); }
  });
  // Which lane goes where: left and right at the end of Lizdeikos g.
  slot('lanes', 0, 1536, 768, 460, () => {
    g.fillStyle = '#eceeee'; g.fillRect(0, 0, 768, 460);
    g.fillStyle = BLUE; round(10, 10, 748, 440, 30); g.fill();
    g.fillStyle = '#eceeee'; g.fillRect(380, 40, 8, 380);
    for (const k of [-1, 1]) {
      g.save(); g.translate(384 + k * 188, 0); g.scale(k, 1);
      g.strokeStyle = '#eceeee'; g.lineWidth = 46; g.lineJoin = 'round';
      g.beginPath(); g.moveTo(-44, 400); g.lineTo(-44, 172); g.lineTo(40, 172); g.stroke();
      g.beginPath(); g.moveTo(34, 88); g.lineTo(140, 172); g.lineTo(34, 256); g.closePath(); g.fill();
      g.restore();
    }
  });
  slot('to town', 768, 1536, 330, 460, () => {
    g.fillStyle = '#15171a'; g.fillRect(0, 0, 330, 460);
    g.strokeStyle = '#e4e5e2'; g.lineWidth = 7; round(12, 12, 306, 436, 18); g.stroke();
    g.fillStyle = '#e4e5e2'; g.font = 'bold 40px Arial'; g.textAlign = 'center';
    for (const [t, y] of [['Centras', 90], ['Žirmūnai', 200], ['Antakalnis', 310]] as const) g.fillText(t, 165, y);
    for (const y of [104, 214, 324]) g.fillRect(60, y + 14, 210, 5);
  });
  slot('children', 1100, 1536, 512, 512, () => {
    g.fillStyle = RED; g.fillRect(0, 0, 512, 512);
    g.fillStyle = g.strokeStyle = '#ecebe4';
    triangle(256, 322, 168, false, 22); g.fill(); g.stroke();
    g.fillStyle = '#16201a';
    for (const [x, k] of [[214, 1], [292, 0.86]] as const) { g.beginPath(); g.arc(x, 262, 19 * k, 0, 7); g.fill(); g.fillRect(x - 14 * k, 284, 28 * k, 74 * k); g.fillRect(x - 24 * k, 350, 14 * k, 50 * k); g.fillRect(x + 8 * k, 350, 14 * k, 50 * k); }
  });
  const small = (key: string, i: number, w: number, h: number, draw: () => void) => slot(key, 1620 + (i % 2) * 212, 1536 + Math.floor(i / 2) * 128 * 1, w, h, draw);
  // Warning triangles share one drawing with a picture of their own.
  const warn = (key: string, i: number, picture: () => void) => slot(key, 878, 516 + i * 168, 140, 164, () => {
    g.fillStyle = RED; g.fillRect(0, 0, 164, 164);
    g.scale(140 / 164, 1);
    g.fillStyle = g.strokeStyle = '#ecebe4';
    triangle(82, 104, 54, false, 7); g.fill(); g.stroke();
    g.fillStyle = g.strokeStyle = '#14171a'; g.lineCap = g.lineJoin = 'round';
    picture();
  });
  warn('warn hump', 0, () => { g.beginPath(); g.ellipse(82, 126, 34, 22, 0, Math.PI, 0); g.fill(); g.fillRect(40, 124, 84, 7); });
  warn('warn walk', 1, () => { g.beginPath(); g.arc(84, 74, 7, 0, 7); g.fill(); g.lineWidth = 9; g.beginPath(); g.moveTo(83, 88); g.lineTo(81, 104); g.stroke(); g.lineWidth = 6; g.beginPath(); g.moveTo(80, 106); g.lineTo(68, 128); g.moveTo(83, 106); g.lineTo(96, 128); g.moveTo(82, 88); g.lineTo(69, 100); g.moveTo(84, 88); g.lineTo(98, 98); g.stroke(); });
  warn('warn bike', 2, () => { g.lineWidth = 4; for (const x of [62, 102]) { g.beginPath(); g.arc(x, 118, 12, 0, 7); g.stroke(); } g.beginPath(); g.moveTo(62, 118); g.lineTo(74, 100); g.lineTo(96, 100); g.lineTo(102, 118); g.moveTo(74, 100); g.lineTo(82, 118); g.lineTo(96, 100); g.lineTo(92, 90); g.stroke(); g.beginPath(); g.arc(84, 74, 6, 0, 7); g.fill(); g.lineWidth = 7; g.beginPath(); g.moveTo(82, 84); g.lineTo(76, 96); g.stroke(); });
  // Four narrow ones share the last row.
  const slim = (key: string, i: number, w: number, h: number, draw: () => void) => slot(key, 1620 + i * 102, 1920, 98, 124, () => { g.scale(98 / w, 124 / h); draw(); });
  slim('no entry', 0, 124, 124, () => { g.fillStyle = '#ecebe4'; g.fillRect(0, 0, 124, 124); g.fillStyle = RED; g.beginPath(); g.arc(62, 62, 58, 0, 7); g.fill(); g.fillStyle = '#ecebe4'; g.fillRect(20, 50, 84, 24); });
  slim('no parking', 1, 124, 124, () => { g.fillStyle = RED; g.fillRect(0, 0, 124, 124); g.fillStyle = BLUE; g.beginPath(); g.arc(62, 62, 47, 0, 7); g.fill(); g.strokeStyle = RED; g.lineWidth = 12; g.beginPath(); g.moveTo(28, 28); g.lineTo(96, 96); g.stroke(); });
  slim('both ways', 2, 70, 120, () => { g.fillStyle = '#e9e9e5'; g.fillRect(0, 0, 70, 120); g.strokeStyle = g.fillStyle = '#141414'; g.lineWidth = 4; g.strokeRect(3, 3, 64, 114); g.fillRect(30, 34, 10, 52); for (const k of [-1, 1]) { g.beginPath(); g.moveTo(35, 60 + 46 * k); g.lineTo(20, 60 + 22 * k); g.lineTo(50, 60 + 22 * k); g.closePath(); g.fill(); } });
  slim('13 m', 3, 240, 100, () => { g.fillStyle = '#e9e9e5'; g.fillRect(0, 0, 240, 100); g.strokeStyle = '#141414'; g.lineWidth = 5; g.strokeRect(5, 5, 230, 90); g.fillStyle = '#141414'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 62px Arial'; g.fillText('13 m', 120, 54); });
  small('priority', 0, 200, 124, () => {
    g.fillStyle = '#e6e6e0'; g.fillRect(0, 0, 200, 124);
    g.fillStyle = '#e8a90c'; g.beginPath(); g.moveTo(100, 18); g.lineTo(171, 62); g.lineTo(100, 106); g.lineTo(29, 62); g.closePath(); g.fill();
  });
  small('stop', 1, 200, 124, () => {
    g.fillStyle = '#e6e6e2'; g.fillRect(0, 0, 200, 124);
    g.fillStyle = RED; g.beginPath(); for (let k = 0; k < 8; k++) { const a = ((k + 0.5) / 8) * Math.PI * 2; g.lineTo(100 + Math.cos(a) * 100, 62 + Math.sin(a) * 62); } g.closePath(); g.fill();
    g.fillStyle = '#f0f0ec'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 50px Arial'; g.save(); g.translate(100, 65); g.scale(1.12, 1); g.fillText('STOP', 0, 0); g.restore();
  });
  small('plan', 2, 200, 124, () => {
    g.fillStyle = '#e9e9e5'; g.fillRect(0, 0, 200, 124); g.strokeStyle = '#141414'; g.lineWidth = 5; g.strokeRect(5, 5, 190, 114);
    g.lineWidth = 17; g.beginPath(); g.moveTo(100, 112); g.lineTo(100, 14); g.stroke(); g.lineWidth = 7; g.beginPath(); g.moveTo(100, 66); g.lineTo(178, 66); g.moveTo(104, 62); g.lineTo(160, 22); g.stroke();
  });
  small('dead end', 3, 200, 124, () => {
    g.fillStyle = '#eceeee'; g.fillRect(0, 0, 200, 124); g.fillStyle = BLUE; g.fillRect(5, 4, 190, 116);
    g.fillStyle = '#eceeee'; g.fillRect(84, 46, 32, 66); g.fillStyle = RED; g.fillRect(46, 22, 108, 24);
  });
  ['10 m', '50 m'].forEach((t, i) => small(t, 4 + i, 200, 84, () => {
    g.fillStyle = '#e9e9e5'; g.fillRect(0, 0, 200, 84); g.strokeStyle = '#141414'; g.lineWidth = 4; g.strokeRect(4, 4, 192, 76);
    g.fillStyle = '#141414'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 54px Arial'; g.fillText(t, 100, 45);
  }));
  slot('bus', 0, 512, 360, 512, () => {
    g.fillStyle = '#eceeee'; g.fillRect(0, 0, 360, 512);
    g.fillStyle = BLUE; round(9, 9, 342, 494, 26); g.fill();
    g.fillStyle = '#f1f2f0'; g.fillRect(48, 96, 264, 316);
    g.fillStyle = '#111';
    round(98, 142, 164, 206, 20); g.fill(); // bus from the front
    g.fillRect(84, 186, 12, 52); g.fillRect(264, 186, 12, 52);
    round(110, 334, 30, 38, 6); g.fill(); round(220, 334, 30, 38, 6); g.fill();
    g.fillStyle = '#f1f2f0'; round(112, 178, 136, 82, 8); g.fill(); g.fillRect(130, 154, 100, 13);
    for (const x of [126, 234]) { g.beginPath(); g.arc(x, 308, 11, 0, 7); g.fill(); }
  });
  slot('times', 512, 512, 360, 512, () => {
    g.fillStyle = '#f3f3ef'; g.fillRect(0, 0, 360, 512);
    g.fillStyle = '#c4161c'; g.fillRect(0, 0, 360, 62);
    g.fillStyle = '#fff'; g.font = 'bold 34px Arial'; g.textAlign = 'left'; g.fillText('Tvarkaraštis', 20, 43);
    g.fillStyle = '#333'; g.font = '13px Arial';
    for (let r = 0; r < 24; r++) { g.fillText(`${String((r + 5) % 24).padStart(2, '0')}`, 20, 90 + r * 17); for (let k = 0; k < 6; k++) g.fillText(String((r * 7 + k * 11) % 60).padStart(2, '0'), 62 + k * 46, 90 + r * 17); }
  });
  const count = names.length + stopNames.length, room = namePlates(count), below = country.length ? countrySigns(g, slot, country, SIZE, signSize(country, count, SIZE, high)) : 0;
  // Some rows of names fit above the lanes; more of them go to the very end.
  const plate = (key: string, i: number, text: string, bg: string, fg: string) => slot(key, (i % room.across) * room.wide, i < room.above ? 1024 + Math.floor(i / room.across) * room.high : below + Math.floor((i - room.above) / room.across) * room.high, room.wide, room.high, () => {
    g.scale(room.wide / 512, room.high / 102);
    g.fillStyle = fg; g.fillRect(0, 0, 512, 102);
    g.fillStyle = bg; round(5, 5, 502, 92, 9); g.fill();
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    let px = 66;
    do g.font = `bold ${px}px Arial, Helvetica, sans-serif`; while (g.measureText(text).width > 462 && --px > 20);
    g.fillText(text, 256, 55);
  });
  names.forEach((n, i) => plate(`street ${n}`, i, n, '#0a2c63', '#dfe0de'));
  stopNames.forEach((n, i) => plate(`stop ${n}`, i + names.length, n.replace(/ st\.$/, ''), '#dcdcd8', '#1b1b1b'));
  // a little weathering
  const rnd = seeded(8);
  for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${rnd() > 0.5 ? '60,55,45' : '235,235,230'},${rnd() * 0.05})`; g.beginPath(); g.ellipse(rnd() * SIZE, rnd() * high, 3 + rnd() * 26, 2 + rnd() * 10, rnd() * 3, 0, 7); g.fill(); }
  return { map: canvasTexture(phone() ? halved(c) : c, true), high, cell: (k) => cells.get(k)! };
}

const OUTLINE = {
  square: rounded([[0, 0], [1, 0], [1, 1], [0, 1]], 0.07),
  plate: rounded([[0, 0], [1, 0], [1, 1], [0, 1]], 0.02),
  diamond: rounded([[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]], 0.05),
  octagon: Array.from({ length: 8 }, (_, i): P2 => [0.5 + Math.cos(((i + 0.5) / 8) * Math.PI * 2) * 0.54, 0.5 + Math.sin(((i + 0.5) / 8) * Math.PI * 2) * 0.54]),
  disc: Array.from({ length: 28 }, (_, i): P2 => [0.5 + Math.cos((i / 28) * Math.PI * 2) * 0.5, 0.5 + Math.sin((i / 28) * Math.PI * 2) * 0.5]),
  left: [[0, 0.5], [0.125, 0], [1, 0], [1, 1], [0.125, 1]] as P2[],
  right: [[1, 0.5], [0.875, 1], [0, 1], [0, 0], [0.875, 0]] as P2[],
  yield: rounded([[0.5, 0.03], [0.985, 0.87], [0.015, 0.87]], 0.06),
  warning: rounded([[0.5, 0.97], [0.015, 0.13], [0.985, 0.13]], 0.06),
};

function rounded(p: P2[], r: number): P2[] {
  return p.flatMap((b, i) => {
    const a = p[(i + p.length - 1) % p.length]!, c = p[(i + 1) % p.length]!;
    const to = (q: P2): P2 => { const l = Math.hypot(q[0] - b[0], q[1] - b[1]); return [b[0] + ((q[0] - b[0]) / l) * r, b[1] + ((q[1] - b[1]) / l) * r]; };
    const s = to(a), e = to(c);
    return [0, 0.25, 0.5, 0.75, 1].map((t): P2 => [(1 - t) ** 2 * s[0] + 2 * t * (1 - t) * b[0] + t * t * e[0], (1 - t) ** 2 * s[1] + 2 * t * (1 - t) * b[1] + t * t * e[1]]);
  });
}

// ---------------------------------------------------------------- where things may stand

class Site {
  private road = new Map<string, number[]>();
  private trees = new Map<string, P2[]>();
  private taken: [number, number, number][] = [];
  private homes: { p: P2[]; b: [number, number, number, number] }[];

  private constructor(readonly ctx: WorldContext) {
    const { route, meta } = ctx;
    route.data.x.forEach((x, i) => {
      const k = `${Math.floor(x / 20)},${Math.floor(route.data.n[i]! / 20)}`;
      this.road.set(k, [...(this.road.get(k) ?? []), i]);
    });
    this.homes = meta.buildings.filter((b) => b.d < 90).map((b) => ({ p: b.p, b: [Math.min(...b.p.map((q) => q[0])) - 1, Math.min(...b.p.map((q) => q[1])) - 1, Math.max(...b.p.map((q) => q[0])) + 1, Math.max(...b.p.map((q) => q[1])) + 1] }));
  }

  static async create(ctx: WorldContext): Promise<Site> {
    const s = new Site(ctx);
    // Real trees and mapped paving, so nothing lands in a trunk or a driveway. Fine to go without if they fail to load.
    await Promise.all([
      mappedTrees().then((t) => {
        for (let i = 0; i < t.length; i += 6) {
          const e = t[i]!, n = t[i + 1]!, k = `${Math.floor(e / 20)},${Math.floor(n / 20)}`;
          if (!s.road.has(k)) continue;
          const l = s.trees.get(k);
          if (l) l.push([e, n]); else s.trees.set(k, [[e, n]]);
        }
      }).catch(() => undefined),
    ]);
    return s;
  }

  /** Metres from the edge of the asphalt; negative on the road. Capped at about 20. */
  gap(e: number, n: number): number {
    const { route, meta } = this.ctx, a = Math.floor(e / 20), b = Math.floor(n / 20);
    let best = 20;
    for (let i = a - 1; i <= a + 1; i++) for (let j = b - 1; j <= b + 1; j++) for (const k of this.road.get(`${i},${j}`) ?? []) {
      const m = route.wrapIndex(k + 1), x = route.data.x[k]!, y = route.data.n[k]!, dx = route.data.x[m]! - x, dy = route.data.n[m]! - y;
      const t = Math.min(1, Math.max(0, ((e - x) * dx + (n - y) * dy) / (dx * dx + dy * dy || 1)));
      const w = dx * (n - y) - dy * (e - x) > 0 ? meta.roadLeft : meta.roadRight;
      best = Math.min(best, Math.hypot(e - x - dx * t, n - y - dy * t) - Math.max(w[k]!, w[m]!));
    }
    return best;
  }

  treeGap(e: number, n: number): number {
    const a = Math.floor(e / 20), b = Math.floor(n / 20);
    let best = 20;
    for (let i = a - 1; i <= a + 1; i++) for (let j = b - 1; j <= b + 1; j++) for (const t of this.trees.get(`${i},${j}`) ?? []) best = Math.min(best, Math.hypot(t[0] - e, t[1] - n));
    return best;
  }

  /** Lower is better; Infinity when it may not stand here at all. */
  cost(e: number, n: number, radius: number, needGap: number): number {
    if (this.gap(e, n) < needGap) return Infinity;
    if (this.homes.some(({ b }) => e > b[0] && e < b[2] && n > b[1] && n < b[3])) return Infinity;
    if (this.taken.some((t) => Math.hypot(t[0] - e, t[1] - n) < t[2] + radius)) return Infinity;
    return Math.max(0, 0.45 - this.ctx.paving.asphaltGap(e, n)) * 20 + Math.max(0, radius + 0.45 - this.treeGap(e, n)) * 12;
  }

  take(e: number, n: number, radius: number): void {
    this.taken.push([e, n, radius]);
  }

  /** Beside the road at distance s: position and travel direction. */
  beside(s: number, side: number, off: number): { e: number; n: number; dx: number; dn: number } {
    const q = this.ctx.route.at(s), d = (this.ctx.roadHalfAt(s, side) + off) * side;
    return { e: q.x - q.dn * d, n: q.n + q.dx * d, dx: q.dx, dn: q.dn };
  }

  /** Best free place near distance s, sliding along the verge and a little outward. */
  find(s: number, side: number, off: number, slide = 7, radius = 0.25): { e: number; n: number; dx: number; dn: number; s: number } | undefined {
    let best = Infinity, out: { e: number; n: number; dx: number; dn: number; s: number } | undefined;
    for (let k = 0; k <= slide * 2; k++) for (const extra of [0, 0.35]) {
      const ds = (k % 2 ? 1 : -1) * Math.ceil(k / 2), q = this.beside(s + ds, side, off + extra);
      const c = this.cost(q.e, q.n, radius, Math.min(off, 0.55) + radius * 0.5) + Math.abs(ds) * 0.12 + extra;
      if (c < best) { best = c; out = { ...q, s: s + ds }; }
    }
    if (!out || best > 6) return undefined;
    this.take(out.e, out.n, radius);
    return out;
  }
}

// ---------------------------------------------------------------- the builder

export async function buildProps(ctx: WorldContext): Promise<WorldPart> {
  const { meta, route, heightAt } = ctx, site = await Site.create(ctx), { info } = ctx.paving;
  /** Small differences go by the place, so that two maps with the same road have the same ones. */
  const diceAt = (e: number, n: number) => seeded(Math.round(e * 13 + n * 7) + 300007);
  const [farm, country] = meta.tiles ? await Promise.all([import('./farmyard'), import('./country')]) : []; // what stands along a country road, only one map has it
  const made = meta.tiles ? await import('./extras').then((m) => m.extras(ctx)) : null;
  const streets = [...new Set(info.corners ? info.corners.flatMap((c) => c[2].map((b) => b[2])) : [...meta.streets.map((s) => s[1]), ...SIDE_STREETS.map((s) => s[3])])];
  const atlas = signAtlas(streets, [...new Set(meta.stops.map((s) => s[2]))].filter(Boolean), info.corners ? info.signs.flatMap((s) => s[4]) : []);
  const metal = new Buf(), paint = new Buf(), faces = new Buf(), wood = new Buf(), glass = new Buf(), pavers = new Buf(), mesh = new Buf(), hedge = new Buf(), walls = new Buf(), cable = new Buf(), tall = new Buf();

  // ================================================================ signs
  /** A printed plate with a grey back and a thin rim, centred on the frame. */
  const plate = (f: Frame, outline: P2[], w: number, h: number, key: string, behind = GREY) => {
    const c = atlas.cell(key), at = (q: P2, d: number) => f.p((q[0] - 0.5) * w, (q[1] - 0.5) * h, d), m = 3;
    const uv = (q: P2): P2 => [(c.x + m + q[0] * (c.w - 2 * m)) / SIZE, 1 - (c.y + m + (1 - q[1]) * (c.h - 2 * m)) / atlas.high];
    faces.poly(outline.map((q) => at(q, 0.012)), f.w, outline.map(uv), [1, 1, 1]);
    const back = [...outline].reverse();
    paint.poly(back.map((q) => at(q, -0.008)), [-f.w[0], -f.w[1], -f.w[2]], back, behind);
    outline.forEach((q, i) => {
      const r = outline[(i + 1) % outline.length]!, nx = (r[1] - q[1]) * h, ny = -(r[0] - q[0]) * w, l = Math.hypot(nx, ny) || 1;
      paint.poly([at(q, -0.008), at(r, -0.008), at(r, 0.012), at(q, 0.012)], [(f.u[0] * nx + f.v[0] * ny) / l, (f.u[1] * nx + f.v[1] * ny) / l, (f.u[2] * nx + f.v[2] * ny) / l], [[0, 0], [1, 0], [1, 1], [0, 1]], behind);
    });
  };
  /** What hangs at a level crossing beside the plates: the white cross with red edges, with half of a second one for more than one track, and the black lamps. `y` is its middle. */
  const atRails = (f: Frame, key: string, y: number): void => {
    const red = hex('#a81c1f'), white = hex('#e6e6e0'), black = hex('#17181a');
    if (key.startsWith('rail lights')) {
      const lamps: P2[] = key.endsWith('3') ? [[-0.2, y - 0.16], [0.2, y - 0.16], [0, y + 0.2]] : [[-0.2, y], [0.2, y]];
      box(metal, f, -0.24, 0.24, y - 0.18, y - 0.14, 0.02, 0.05, GALV);
      for (const [u, v] of lamps) {
        const ring = Array.from({ length: 16 }, (_, k): P2 => [u + Math.cos((k / 16) * Math.PI * 2) * 0.17, v + Math.sin((k / 16) * Math.PI * 2) * 0.17]);
        paint.poly(ring.map((q) => f.p(q[0], q[1], 0.07)), f.w, ring, black); paint.poly([...ring].reverse().map((q) => f.p(q[0], q[1], 0.05)), [-f.w[0], -f.w[1], -f.w[2]], ring, black);
        tube(paint, [f.p(u, v, 0.07), f.p(u, v, 0.2)], 0.085, 10, mul(black, 1.6)); tube(glass, [f.p(u, v, 0.075), f.p(u, v, 0.09)], 0.075, 10, hex('#4a1512'), true);
      }
      return;
    }
    const board = (cx: number, cy: number, turn: number, long: number, w: number): void => {
      const c = Math.cos(turn), s = Math.sin(turn), u: [number, number, number] = [f.u[0] * c + f.v[0] * s, f.u[1] * c + f.v[1] * s, f.u[2] * c + f.v[2] * s], v: [number, number, number] = [f.v[0] * c - f.u[0] * s, f.v[1] * c - f.u[1] * s, f.v[2] * c - f.u[2] * s], b = new Frame(f.p(cx, cy, w), u, v);
      box(paint, b, -long / 2, long / 2, -0.075, 0.075, 0, 0.012, red); box(paint, b, -long / 2 + 0.025, long / 2 - 0.025, -0.05, 0.05, 0.012, 0.016, white, 'b');
    };
    const mid = key.endsWith('double') ? y + 0.16 : y;
    for (const k of [-1, 1]) board(0, mid, k * 0.62, 1.2, k > 0 ? 0.062 : 0.044);
    if (key.endsWith('double')) for (const k of [-1, 1]) board(k * 0.25, mid - 0.42, k * -0.62, 0.62, k > 0 ? 0.062 : 0.044);
  };
  type Plate = { shape: keyof typeof OUTLINE; w: number; h: number; key: string; y: number; both?: boolean; flag?: number };
  /** Galvanised pole with plates. (outE, outN) is where the faces look. */
  const signPost = (e: number, n: number, outE: number, outN: number, height: number, plates: Plate[], tone = GALV) => {
    const rnd = diceAt(e, n), y = heightAt(e, n), f = Frame.facing(e, n, y, outE, outN), lean = (rnd() - 0.5) * 0.02, lean2 = (rnd() - 0.5) * 0.02;
    const up = new Frame(f.o, f.u, [lean, 1, lean2]);
    const wide = Math.max(...plates.map((p) => (MAP.wild && /^(town|end):/.test(p.key) ? 1 : p.w))) > 1.2 ? [-0.45, 0.45] : [0]; // a big one stands on two legs
    for (const u of wide) tube(metal, [up.p(u, -0.3, 0), up.p(u, height, 0)], tone === GALV ? 0.03 : 0.036, 9, tone, true);
    for (const p of plates) {
      if (p.key.startsWith('rail lights') || p.key.startsWith('st andrew')) { atRails(up, p.key, p.y); continue; }
      const flag = p.flag ?? 0;
      plate(up.at(flag, p.y, 0.045), OUTLINE[p.shape], p.w, p.h, p.key, MAP.wild && tone === BLACK ? BLACK : GREY);
      if (p.both) {
        const b = Frame.facing(e, n, y, -outE, -outN);
        plate(new Frame(b.o, b.u, up.v).at(-flag, p.y, 0.045), OUTLINE[p.shape], p.w, p.h, p.key);
      }
      for (const k of [-0.28, 0.28]) box(metal, up, -0.045, 0.045, p.y + k * p.h - 0.012, p.y + k * p.h + 0.012, -0.036, 0.038, tone);
    }
  };

  const SIZES: Record<string, [keyof typeof OUTLINE, number, number]> = { 'st andrew': ['plate', 1.0, 0.75], 'st andrew double': ['plate', 1.0, 1.05], 'rail lights 2': ['plate', 0.8, 0.4], 'rail lights 3': ['plate', 0.8, 0.75], lanes: ['plate', 1.0, 0.6], 'to town': ['plate', 0.55, 0.95], children: ['warning', 0.8, 0.8], yield: ['yield', 0.8, 0.8], crossing: ['square', 0.7, 0.7], priority: ['diamond', 0.85, 0.85], stop: ['octagon', 0.75, 0.75], bus: ['plate', 0.5, 0.71],
    'warn hump': ['warning', 0.75, 0.75], 'warn walk': ['warning', 0.75, 0.75], 'warn bike': ['warning', 0.75, 0.75], 'dead end': ['square', 0.6, 0.6], plan: ['plate', 0.7, 0.45], '10 m': ['plate', 0.6, 0.25], '50 m': ['plate', 0.6, 0.25],
    'no entry': ['disc', 0.7, 0.7], 'no parking': ['disc', 0.7, 0.7], 'no stopping': ['disc', 0.8, 0.8], 'both ways': ['plate', 0.35, 0.6], '13 m': ['plate', 0.6, 0.25] };
  for (const [s, side, off, face, height, keys] of SIGNS_SEEN) {
    const q = site.beside(s, side, off);
    let y = height;
    // The first plate hangs at the top, the next ones below it.
    const plates = keys.map((key): Plate => { const [shape, w, h] = SIZES[key] ?? sizeOfPlate(key), p = { shape, w, h, key, y: y - h / 2 }; y -= h + 0.03; return p; });
    signPost(q.e, q.n, -q.dx * face, -q.dn * face, height, plates);
    site.take(q.e, q.n, 0.3);
  }
  for (const [e, n, deg, height, keys] of ctx.paving.info.signs) {
    let y = height;
    const a = (deg * Math.PI) / 180;
    // 'black' is no plate: it is the colour of the post.
    signPost(e, n, Math.sin(a), Math.cos(a), height, keys.filter((key) => key !== 'black').map((key): Plate => { const [shape, w, h] = SIZES[key] ?? sizeOfPlate(key), p = { shape, w, h, key, y: y - h / 2 }; y -= h + 0.03; return p; }), keys.includes('black') ? BLACK : GALV);
    site.take(e, n, 0.3);
  }
  const drawn = [...meta.crossings, ...RAISED];
  for (const s of drawn) for (const side of [-1, 1]) {
    if (side < 0 && Math.abs(s - 2662) < 3) continue; // that one hangs on the post by the bend, see SIGNS_SEEN
    // One on each side, just before the stripes for the traffic on that side, printed on both faces.
    if (meta.tiles && info.signs.some((p) => p[4].includes('crossing') && Math.hypot(p[0] - route.at(s).x, p[1] - route.at(s).n) < 13)) continue;
    const q = site.find(s + side * 3.4, side, 0.85, 5);
    if (q) signPost(q.e, q.n, q.dx * side, q.dn * side, 2.95, [{ shape: 'square', w: 0.6, h: 0.6, key: 'crossing', y: 2.6, both: true }]);
  }
  for (const [s, side, v] of LIMITS) {
    const q = site.find(s, side, 0.9, 10);
    if (q) signPost(q.e, q.n, q.dx * side - q.dn * 0.06, q.dn * side + q.dx * 0.06, 2.85, [{ shape: 'disc', w: 0.6, h: 0.6, key: String(v), y: 2.5 }]);
  }
  // At the tip of the grass island before the Lizdeikos g. junction.
  if (inValakampiai(true, false)) {
    const q = site.beside(2602, 1, 0.9);
    signPost(q.e, q.n, -q.dx, -q.dn, 1.9, [{ shape: 'disc', w: 0.6, h: 0.6, key: 'keep right', y: 1.5 }]);
    site.take(q.e, q.n, 0.4);
  }
  if (inValakampiai(true, false)) {
    const q = site.beside(4949, 1, 1.8);
    signPost(q.e, q.n, -q.dx, -q.dn, 2.6, [{ shape: 'disc', w: 0.6, h: 0.6, key: 'no stopping', y: 2.2 }]);
  }
  // Turning off the loop onto Antakalnio g., the main road.
  const main = meta.streets.find((s) => s[1] === 'Lizdeikos g.');
  if (main) {
    const q = site.find(main[0] - 26, -1, 0.95, 8);
    if (q) signPost(q.e, q.n, -q.dx, -q.dn, 2.95, [{ shape: 'yield', w: 0.8, h: 0.8, key: 'yield', y: 2.5 }]);
  }

  const cornerPost = (e: number, n: number, blades: { dir: P2; name: string }[]) => {
    const y = heightAt(e, n);
    tube(metal, [[e, y - 0.3, -n], [e, y + 2.85, -n]], 0.03, 9, GALV, true);
    blades.forEach((b, i) => {
      const w = 1, h = 0.2, yy = 2.68 - i * 0.25;
      for (const s of [1, -1]) plate(Frame.facing(e, n, y, -b.dir[1] * s, b.dir[0] * s).at(-s * (w / 2 + 0.05), yy, 0.006), OUTLINE.plate, w, h, `street ${b.name}`);
    });
    site.take(e, n, 0.3);
  };
  const streetAt = (s: number) => { let name = meta.streets[0]?.[1] ?? ''; for (const q of meta.streets) if (q[0] <= s) name = q[1]; return name; };
  /** First place along a line of candidates that is clear. */
  const firstClear = (list: P2[], radius = 0.3): P2 | undefined => {
    let best = 6, out: P2 | undefined;
    for (const q of list) { const c = site.cost(q[0], q[1], radius, 0.7); if (c < best - 0.05) { best = c; out = q; } }
    return out;
  };
  for (const [s, side, deg, name] of SIDE_STREETS) {
    if (name === 'Lakštingalų g.') continue; // its signs were seen where they stand, see tools/places.json
    const j = route.at(s), a = (deg * Math.PI) / 180, v: P2 = [j.dx * Math.cos(a) - j.dn * Math.sin(a), j.dn * Math.cos(a) + j.dx * Math.sin(a)], half = ctx.roadHalfAt(s, side);
    const place = (along: number, out: number): P2 => [j.x + j.dx * along + v[0] * out, j.n + j.dn * along + v[1] * out];
    // Name post on the corner nearest the rider, give-way sign facing the side street.
    const corner = firstClear([4.6, 5.4, 6.4, 7.5].flatMap((k) => [1.4, 2.2].map((o) => place(k * side, half + o))));
    if (corner) cornerPost(corner[0], corner[1], [{ dir: v, name }, { dir: [j.dx, j.dn], name: streetAt(s) }]);
    const back = half + 4;
    const g = firstClear([3.6, 4.3, 5.2].flatMap((k) => [0, 1.5, 3].map((o) => place(-k * side, back + o))));
    if (g) { site.take(g[0], g[1], 0.3); signPost(g[0], g[1], v[0], v[1], 2.85, [{ shape: 'yield', w: 0.8, h: 0.8, key: 'yield', y: 2.42 }]); }
  }
  for (const [e, n, blades] of info.corners ?? []) cornerPost(e, n, blades.map(([a, b, name]) => ({ dir: [a, b], name })));
  if (!info.corners) for (const [s, name] of meta.streets) {
    if (s < 5 || name === 'Lizdeikos g.') continue; // the lap starts midway along Svajonių g.; the other corner has no such post
    const from = route.at(s - 14), to = route.at(s + 14);
    const q = [-1, 1].flatMap((side) => [6, 10, 14, 3].map((d) => ({ side, d }))).map(({ side, d }) => site.beside(s + d, side, 1.3)).find((p) => site.cost(p.e, p.n, 0.3, 0.7) < 4);
    const turn = Math.abs(from.dx * to.dn - from.dn * to.dx);
    if (q) cornerPost(q.e, q.n, [{ dir: turn > 0.35 ? [to.dx, to.dn] : [-to.dn, to.dx], name }]);
  }

  await pause();
  // ================================================================ bus stops
  const seat = (f: Frame, w: number) => {
    for (let k = 0; k < 4; k++) box(wood, f, -w / 2, w / 2, 0.42, 0.455, -0.2 + k * 0.105, -0.2 + k * 0.105 + 0.085, WOOD);
    for (const s of [-1, 1]) box(metal, f, s * (w / 2 - 0.2) - 0.02, s * (w / 2 - 0.2) + 0.02, -0.1, 0.42, -0.18, 0.18, GRAPHITE, 'td');
  };
  const bin = (e: number, n: number) => {
    const y = heightAt(e, n);
    tube(paint, [[e, y - 0.05, -n], [e, y + 0.72, -n], [e, y + 0.74, -n]], [0.17, 0.19, 0.2], 12, hex('#33443a'), true);
    tube(paint, [[e, y + 0.745, -n], [e, y + 0.76, -n]], 0.15, 12, BLACK, true);
  };
  const sheltered = meta.shelters ?? SHELTER, seated = meta.benches ?? BENCH;
  for (const [s, side, name, off] of meta.stops) {
    if (ELSEWHERE.includes(s)) continue;
    const known = off === undefined ? ON_PAVEMENT[s] : [s, off] as const, q = known ? { ...site.beside(known[0], side, known[1]), s: known[0] } : site.find(MOVED[s] ?? s, side, 1.05, 8);
    if (!q) continue;
    signPost(q.e, q.n, q.dx * side, q.dn * side, 3, [
      { shape: 'square', w: 0.45, h: 0.64, key: 'bus', y: 2.62, both: true },
      ...(name ? [{ shape: 'plate' as const, w: 0.7, h: 0.14, key: `stop ${name}`, y: 2.18, both: true }] : []),
      { shape: 'plate', w: 0.28, h: 0.4, key: 'times', y: 1.5 },
    ]);
    // Paved waiting strip, laid over the ground in short lengths so it follows the slope.
    const L = sheltered.includes(s) ? 12 : 8, w0 = 0.6, w1 = 2.5;
    const row = (k: number) => [w0, w1].map((o) => { const p = site.beside(q.s - side * (L / 2 - 1.5) + k, side, o); return { ...p, gap: site.gap(p.e, p.n) }; }) as [ReturnType<Site['beside']> & { gap: number }, ReturnType<Site['beside']> & { gap: number }];
    if (!known) for (let k = -L / 2; k < L / 2; k++) {
      const [a, b] = row(k), [c, d] = row(k + 1);
      if (Math.min(a.gap, b.gap, c.gap, d.gap) < 0.55) continue;
      const v = (p: { e: number; n: number }, h: number): [number, number, number] => [p.e, heightAt(p.e, p.n) + h, -p.n];
      const quad = (p: [number, number, number][], n: [number, number, number], uv: P2[]) => {
        if (side > 0) { p.reverse(); uv.reverse(); }
        pavers.poly(p, n, uv, [1, 1, 1]);
      };
      const T = 0.07;
      quad([v(b, T), v(d, T), v(c, T), v(a, T)], [0, 1, 0], [[w1, k], [w1, k + 1], [w0, k + 1], [w0, k]]);
      if (MOVED[s]) { // a yellow strip of ribbed slabs along the edge
        const at = (p: typeof a, r: typeof b, t: number): [number, number, number] => { const e = p.e + (r.e - p.e) * t, n = p.n + (r.n - p.n) * t; return [e, heightAt(e, n) + T + 0.012, -n]; };
        const strip = [at(a, b, 0.33), at(c, d, 0.33), at(c, d, 0.16), at(a, b, 0.16)];
        if (side < 0) strip.reverse();
        paint.poly(strip, [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], hex('#c79a2c'));
      }
      const nx = -q.dn * side, nn = q.dx * side; // away from the road
      quad([v(a, T), v(c, T), v(c, -0.1), v(a, -0.1)], [-nx, 0, nn], [[0, k], [0, k + 1], [0.17, k + 1], [0.17, k]]);
      quad([v(b, -0.1), v(d, -0.1), v(d, T), v(b, T)], [nx, 0, -nn], [[0, k], [0, k + 1], [0.17, k + 1], [0.17, k]]);
      if (k === -L / 2) quad([v(b, -0.1), v(b, T), v(a, T), v(a, -0.1)], [-q.dx, 0, q.dn], [[0, 0], [0.17, 0], [0.17, 2], [0, 2]]);
      if (k + 1 >= L / 2) quad([v(c, -0.1), v(c, T), v(d, T), v(d, -0.1)], [q.dx, 0, -q.dn], [[0, 0], [0.17, 0], [0.17, 2], [0, 2]]);
    }
    const toRoad: P2 = [q.dn * side, -q.dx * side];
    if (sheltered.includes(s)) {
      // Steel and glass, 3.8 x 1.45 m, open to the road. Slide along until no trunk is inside it.
      let best = Infinity, at = site.beside(q.s, side, 2);
      for (let k = 0; k <= 16; k++) for (const o of [2.05, 2.5, 3]) {
        const ds = (k % 2 ? 1 : -1) * (2.9 + Math.floor(k / 2)), p = site.beside(q.s + ds, side, o);
        let c = Math.abs(ds) * 0.1 + o;
        for (const u of [-1.9, 0, 1.9]) for (const w of [-0.7, 0.7]) {
          const e = p.e + p.dx * u + toRoad[0] * w, n = p.n + p.dn * u + toRoad[1] * w;
          c += site.cost(e, n, 0.1, 0.8);
        }
        if (c < best) { best = c; at = p; }
      }
      if (best < Infinity) {
        const W = 1.9, D = 0.72, H = 2.35;
        const ys = [-1, 1].flatMap((a) => [-1, 1].map((b) => heightAt(at.e + at.dx * a * W + toRoad[0] * b * D, at.n + at.dn * a * W + toRoad[1] * b * D)));
        const f = Frame.facing(at.e, at.n, Math.max(...ys) + 0.07, toRoad[0], toRoad[1]), low = Math.min(...ys) - Math.max(...ys) - 0.2;
        box(pavers, f, -W - 0.15, W + 0.15, low, 0, -D - 0.15, D + 0.1, [1, 1, 1], 'd');
        for (const u of [-W, 0, W]) box(metal, f, u - 0.035, u + 0.035, 0, H, -D - 0.035, -D + 0.035, GRAPHITE, 'td');
        for (const u of [-W, W]) box(metal, f, u - 0.035, u + 0.035, 0, H, D - 0.4, D - 0.33, GRAPHITE, 'td');
        box(metal, f, -W - 0.2, W + 0.2, H, H + 0.13, -D - 0.12, D + 0.3, GRAPHITE);
        for (const y of [0.18, H - 0.06]) {
          box(metal, f, -W, W, y - 0.02, y + 0.02, -D - 0.02, -D + 0.02, GRAPHITE, 'lr');
          for (const u of [-W, W]) box(metal, f, u - 0.02, u + 0.02, y - 0.02, y + 0.02, -D, D - 0.36, GRAPHITE, 'fb');
        }
        for (const [a, b] of [[-W + 0.04, -0.04], [0.04, W - 0.04]] as const) rect(glass, f, a, b, 0.2, H - 0.08, -D, [1, 1, 1]);
        for (const u of [-W, W]) rect(glass, new Frame(f.p(u, 0, 0), f.w, f.v), -D + 0.04, D - 0.4, 0.2, H - 0.08, 0, [1, 1, 1]);
        seat(f.at(0.3, 0, -D + 0.34), 2.2);
        plate(f.at(-W + 0.5, 1.5, -D + 0.03), OUTLINE.plate, 0.55, 0.8, 'times');
        if (name) plate(f.at(0, H + 0.065, D + 0.3), OUTLINE.plate, 0.9, 0.12, `stop ${name}`);
        site.take(at.e, at.n, 2);
      }
    } else if (seated.includes(s)) {
      const p = site.beside(q.s - side * 2.4, side, 2.1), y = heightAt(p.e, p.n) + 0.07;
      if (site.cost(p.e, p.n, 0.5, 0.8) < 8) seat(Frame.facing(p.e, p.n, y, toRoad[0], toRoad[1]), 1.6);
    }
    if (meta.bins ? meta.bins.includes(s) : !NO_BIN.includes(s)) {
      const p = site.beside(q.s - side * 1.1, side, 1.95);
      if (site.cost(p.e, p.n, 0.2, 0.7) < 8) bin(p.e, p.n);
    }
  }

  // ================================================================ marker posts on sharp bends toward the river
  /** White post with a slanted black band and a reflector. */
  const marker = (q: { e: number; n: number; dx: number; dn: number }, side: number) => {
    const y = heightAt(q.e, q.n);
    for (const face of [1, -1]) {
      const f = Frame.facing(q.e, q.n, y, q.dx * face, q.dn * face), h = 1, w = 0.06, d = 0.035, uv: P2[] = [[0, 0], [1, 0], [1, 1], [0, 1]];
      const strip = (l0: number, r0: number, l1: number, r1: number, col: RGB) => paint.poly([f.p(-w, l0, d), f.p(w, r0, d), f.p(w, r1, d), f.p(-w, l1, d)], f.w, uv, col);
      const up = side * face; // the black band slopes down toward the road
      strip(-0.2, -0.2, 0.62 + 0.04 * up, 0.62 - 0.04 * up, WHITE);
      strip(0.62 + 0.04 * up, 0.62 - 0.04 * up, 0.88 + 0.04 * up, 0.88 - 0.04 * up, BLACK);
      strip(0.88 + 0.04 * up, 0.88 - 0.04 * up, h, h, WHITE);
      rect(paint, f, -0.02, 0.02, 0.68, 0.82, d + 0.002, face === -side ? hex('#d8471f', 1.4) : [0.95, 0.95, 0.9]);
      box(paint, f, w - 0.002, w, -0.2, h, -d, d, WHITE, 'fbltd');
      if (face > 0) box(paint, f, -w, w, h - 0.01, h, -d, d, WHITE, 'fblrd');
    }
  };
  const river = meta.river.rings.flat();
  const bend = (s: number) => { const a = route.at(s - 5), b = route.at(s + 5); return Math.asin(THREE.MathUtils.clamp(a.dx * b.dn - a.dn * b.dx, -1, 1)) / 10; };
  for (let s = 0; s < route.length; s += 6) {
    if (s > 2600 && s < 2900) continue; // pavements on both sides, no guide posts
    let k = 0;
    for (let d = -12; d <= 12; d += 3) { const c = bend(s + d); if (Math.abs(c) > Math.abs(k)) k = c; }
    if (Math.abs(k) < 1 / 62) continue;
    const c = route.at(s), side = k > 0 ? -1 : 1; // outside of the bend
    if (!river.some((r) => Math.hypot(r[0] - c.x, r[1] - c.n) < 300)) continue;
    const q = site.beside(s, side, 0.85);
    if (site.cost(q.e, q.n, 0.1, 0.65) > 2) continue;
    site.take(q.e, q.n, 0.2);
    marker(q, side);
  }

  await pause();
  // ================================================================ things noted at the roadside
  type Spot = { s: number; side: 1 | -1; q: { e: number; n: number; dx: number; dn: number }; what: Thing; own?: boolean; colour?: string };
  const spots: Spot[] = [...SEEN.map(([s, side, off, what]): Spot => ({ s, side, q: site.beside(s, side, off), what })),
    ...info.things.map(([e, n, deg, what, side = 1, colour]): Spot => { const a = (deg * Math.PI) / 180, k = side > 0 ? 1 : -1; return { s: e, side: k, q: { e, n, dx: -Math.cos(a) * k, dn: Math.sin(a) * k }, what: what as Thing, own: true, ...(colour && { colour }) }; }),
    ...(info.lamps ?? []).filter((l) => l[3] !== 'steel' && l[3] !== 'black').map(([e, n, deg, kind]): Spot => { const a = (deg * Math.PI) / 180; return { s: e, side: 1, q: { e, n, dx: -Math.cos(a), dn: Math.sin(a) }, what: kind === 'wood' ? 'wood lamp pole' : 'lamp pole', own: true }; })];
  for (const { s, side, q, what, own, colour } of spots) {
    const y = heightAt(q.e, q.n), toRoad: P2 = [q.dn * side, -q.dx * side], f = Frame.facing(q.e, q.n, y, toRoad[0], toRoad[1]);
    if (!own && (site.gap(q.e, q.n) < 0.3 || ctx.paving.gap(q.e, q.n) < 0.12)) continue;
    site.take(q.e, q.n, what === 'boulder' ? 0.8 : 0.3);
    const post = (h: number, r0: number, r1: number, col: RGB, buf = paint) => tube(buf, [[q.e, y - 0.3, -q.n], [q.e, y + h, -q.n]], [r0, r1], 10, col, true);
    if (what === 'marker') marker(q, side);
    else if (own && (made?.plant(f, what, colour, { paint, tall, walls }) || farm?.farmThing({ paint, wood, metal, glass, walls, tall }, f, what, colour))) { /* drawn */ }
    else if (what === 'bench') seat(f, 1.8);
    else if (what === 'carving' || what === 'cross') country?.carving(wood, f, what === 'cross', Math.round(q.e), colour);
    else if (what === 'water tower') country?.waterTower(tall, f, colour);
    else if (what === 'mast') country?.mast(tall, tall, f);
    else if (what === 'bin') bin(q.e, q.n);
    else if (what === 'big bin') {
      const b = f.at(0, 0, 0), dark = hex('#1c2320');
      box(paint, b, -0.24, 0.24, -0.1, 0.98, -0.24, 0.24, dark);
      box(paint, b, -0.27, 0.27, 0.9, 0.96, -0.27, 0.27, dark);
      for (const [y0, y1, r0, r1] of [[0.98, 1.1, 0.27, 0.25], [1.1, 1.18, 0.25, 0.14]] as const) paint.poly([b.p(-r0, y0, r0), b.p(r0, y0, r0), b.p(r1, y1, r1), b.p(-r1, y1, r1)], b.w, [[0, 0], [1, 0], [1, 1], [0, 1]], dark), paint.poly([b.p(r0, y0, -r0), b.p(-r0, y0, -r0), b.p(-r1, y1, -r1), b.p(r1, y1, -r1)], [-b.w[0], 0, -b.w[2]], [[0, 0], [1, 0], [1, 1], [0, 1]], dark), paint.poly([b.p(r0, y0, r0), b.p(r0, y0, -r0), b.p(r1, y1, -r1), b.p(r1, y1, r1)], b.u, [[0, 0], [1, 0], [1, 1], [0, 1]], dark), paint.poly([b.p(-r0, y0, -r0), b.p(-r0, y0, r0), b.p(-r1, y1, r1), b.p(-r1, y1, -r1)], [-b.u[0], 0, -b.u[2]], [[0, 0], [1, 0], [1, 1], [0, 1]], dark);
      box(paint, b, -0.14, 0.14, 1.17, 1.18, -0.14, 0.14, dark);
      box(paint, b, -0.15, 0.15, 0.74, 0.86, 0.241, 0.243, BLACK, 'b'); // the opening
      box(paint, b, -0.1, 0.1, 0.42, 0.56, 0.241, 0.243, hex('#a9adab'), 'b');
    } else if (what === 'kiosk box') {
      box(paint, f, -0.33, 0.33, -0.1, 1.45, -0.2, 0.2, hex('#b9bab4'));
      box(paint, f, -0.36, 0.36, 1.45, 1.5, -0.23, 0.23, hex('#8f918c'));
      box(paint, f, -0.008, 0.008, 0.08, 1.4, 0.2, 0.203, hex('#6b6d69'), 'b');
      box(paint, f, 0.05, 0.08, 0.7, 0.84, 0.2, 0.215, BLACK);
    }
    else if (what === 'lamp pole' || what === 'wood lamp pole') {
      const pole = what === 'lamp pole';
      if (pole) post(8.7, 0.15, 0.1, hex('#a3a098')); else post(8.6, 0.14, 0.1, hex('#4b4038'), wood);
      tube(metal, [f.p(0, 8.3, 0.08), f.p(0, 8.75, 0.35), f.p(0, 8.85, 1.7)], 0.028, 7, GALV);
      box(paint, f, -0.13, 0.13, 8.78, 8.9, 1.6, 2.25, hex('#8a8d8c'));
      for (const h of [8.15, 8.45]) box(metal, f, -0.13, 0.13, h, h + 0.05, -0.13, 0.13, GALV);
    }
    else if (what === 'grey box') {
      box(paint, f, -0.66, 0.66, -0.1, 1.42, -0.45, 0.45, hex('#c3c3bb'));
      box(paint, f, -0.7, 0.7, 1.42, 1.5, -0.49, 0.49, hex('#a7a79f'));
      box(paint, f, -0.01, 0.01, 0.05, 1.38, 0.45, 0.454, hex('#7e7f79'), 'b');
    }
    else if (what === 'concrete pole') post(8.6, 0.15, 0.1, hex('#9a978f'));
    else if (what === 'wooden pole') post(8.2, 0.13, 0.09, WOOD, wood);
    else if (what === 'stub') post(0.45, 0.07, 0.07, WOOD, wood);
    else if (what === 'flag') { post(8, 0.05, 0.03, WHITE); tube(paint, [[q.e, y + 8, -q.n], [q.e, y + 8.08, -q.n]], [0.06, 0.02], 8, GALV, true); }
    else if (what === 'mirror') {
      post(2.3, 0.04, 0.04, GALV, metal);
      tube(paint, [f.p(0, 2.6, 0.05), f.p(0, 2.6, 0.1)], [0.42, 0.42], 20, hex('#d8471f', 1.2), true);
      tube(metal, [f.p(0, 2.6, 0.1), f.p(0, 2.6, 0.115)], [0.36, 0.34], 20, hex('#aebfc8'), true);
    } else if (what === 'board' && made) { // the notice boards of the long loops are in extras.ts
    } else if (what === 'board') {
      for (const u of [-0.62, 0.62]) box(wood, f, u - 0.05, u + 0.05, -0.3, 2.15, -0.05, 0.05, WOOD, 'd');
      box(paint, f, -0.57, 0.57, 0.85, 1.9, -0.02, 0.02, hex('#d9d8d0'));
      box(paint, f, -0.5, 0.5, 1.5, 1.82, 0.021, 0.023, hex('#4d7a56'), 'b');
      for (let k = 0; k < 6; k++) box(paint, f, -0.48, 0.1 + ((k * 37) % 5) * 0.08, 1.4 - k * 0.08, 1.43 - k * 0.08, 0.021, 0.023, hex('#6a6d6c'), 'b');
      box(wood, f, -0.78, 0.78, 2.15, 2.2, -0.2, 0.2, WOOD);
    } else if (what === 'container' || what === 'recycling') {
      const col = colour ? hex(colour) : what === 'container' ? hex('#2f5a3a') : hex('#26282a'), lid = colour ? mulled(col) : what === 'container' ? hex('#27492f') : hex('#23508a');
      box(paint, f, -0.62, 0.62, 0.16, 1.12, -0.4, 0.42, col);
      box(paint, f, -0.66, 0.66, 1.12, 1.24, -0.46, 0.48, lid);
      for (const u of [-0.5, 0.5]) for (const w of [-0.32, 0.32]) box(paint, f, u - 0.07, u + 0.07, 0, 0.16, w - 0.04, w + 0.04, BLACK);
    } else if (what === 'for sale') {
      for (const u of [-0.85, 0.85]) box(paint, f, u - 0.05, u + 0.05, -0.3, 3.4, -0.05, 0.05, GREY, 'd');
      box(paint, f, -1, 1, 2.1, 3.5, 0.05, 0.08, hex('#a3141a'));
      for (const [u, v, h] of [[0.8, 3.05, 0.2], [0.62, 2.7, 0.09], [0.7, 2.35, 0.16]] as const) box(paint, f, -u, u, v, v + h, 0.081, 0.083, WHITE, 'b');
    } else if (what === 'cabinet') {
      box(paint, f, -0.4, 0.4, -0.1, 1.05, -0.18, 0.18, hex('#9a9c98'));
    } else if (what === 'dark containers') { // four sunk containers on a slab of concrete
      const dark = hex('#3b3d3e');
      box(paint, f, -2, 2, -0.4, 0.05, -2, 2, hex('#a5a29a'));
      for (const u of [-0.87, 0.87]) for (const w of [-0.87, 0.87]) {
        box(paint, f, u - 0.8, u + 0.8, 0.05, 1.1, w - 0.8, w + 0.8, dark);
        box(paint, f, u - 0.83, u + 0.83, 1.1, 1.17, w - 0.83, w + 0.83, hex('#4b4d4e'));
        box(paint, f, u - 0.3, u + 0.3, 1.17, 1.34, w - 0.3, w + 0.3, BLACK);
      }
    } else if (what === 'meter') {
      box(paint, f, -0.17, 0.17, -0.1, 1.55, -0.13, 0.13, hex('#4a4f52'));
      box(paint, f, -0.12, 0.12, 0.95, 1.4, 0.13, 0.135, hex('#20262a'), 'b');
      box(paint, f, -0.15, 0.15, 1.55, 1.95, -0.02, 0.02, hex('#1d4f94'));
    } else if (what === 'black lamp') {
      const black = hex('#17181a');
      post(7.9, 0.085, 0.05, black);
      tube(paint, [f.p(0, 7.85, 0), f.p(0, 8.02, 0.3), f.p(0, 8.08, 1)], 0.03, 7, black);
      box(paint, f, -0.13, 0.13, 8.03, 8.12, 0.95, 1.6, black);
    } else if (what === 'two boards') {
      post(3.1, 0.045, 0.045, GREY);
      for (const [v, c] of [[1.55, '#3f7d58'], [2.3, '#28578f']] as const) { box(paint, f, -0.5, 0.5, v, v + 0.68, 0.045, 0.07, hex('#e0dfd8')); box(paint, f, -0.46, 0.46, v + 0.46, v + 0.64, 0.071, 0.073, hex(c), 'b'); for (let k = 0; k < 4; k++) box(paint, f, -0.44, 0.15 + ((k * 13) % 3) * 0.12, v + 0.36 - k * 0.09, v + 0.4 - k * 0.09, 0.071, 0.073, hex('#74777a'), 'b'); }
    } else if (what === 'orange board' || what === 'blue board') {
      const w = what === 'blue board' ? 0.75 : 0.5, h = 2.1;
      for (const u of [-w + 0.04, w - 0.04]) box(paint, f, u - 0.035, u + 0.035, -0.3, h, -0.035, 0.035, GREY, 'd');
      box(paint, f, -w, w, 0.75, h, 0.035, 0.06, what === 'blue board' ? hex('#e4e5e2') : hex('#c8601c'));
      if (what === 'blue board') box(paint, f, -w, w, 1.55, h, 0.061, 0.063, hex('#1f5796'), 'b');
      else for (let k = 0; k < 4; k++) box(paint, f, -0.4, 0.38 - ((k * 7) % 3) * 0.12, 1.85 - k * 0.2, 1.93 - k * 0.2, 0.061, 0.063, hex('#f0e6da'), 'b');
    } else if (what === 'banner') {
      for (const u of [-1.55, 1.55]) box(paint, f, u - 0.03, u + 0.03, -0.3, 1.5, -0.03, 0.03, GREY, 'd');
      ['#c9a21e', '#3d8f5a', '#2b6cae', '#c8463a', '#d9d6cc'].forEach((c, k) => box(paint, f, -1.5 + k * 0.6, -0.9 + k * 0.6, 0.55, 1.45, -0.01, 0.01, hex(c)));
    } else if (what === 'swings') {
      const steel = hex('#7d8387'), h = 2.35;
      for (const u of [-1.9, 1.9]) for (const w of [-0.95, 0.95]) tube(paint, [f.p(u, -0.2, w), f.p(u, h, 0)], 0.045, 7, hex('#b4442c'));
      tube(paint, [f.p(-2, h, 0), f.p(2, h, 0)], 0.045, 7, steel);
      for (const u of [-0.9, 0.9]) { for (const d of [-0.22, 0.22]) tube(paint, [f.p(u + d, h, 0), f.p(u + d, 0.5, 0)], 0.008, 4, steel); box(paint, f, u - 0.24, u + 0.24, 0.47, 0.5, -0.09, 0.09, BLACK); }
    } else if (what === 'climbing frame') {
      for (const u of [-0.7, 0.7]) for (const w of [-0.7, 0.7]) box(wood, f, u - 0.05, u + 0.05, -0.3, 2.7, w - 0.05, w + 0.05, WOOD, 'd');
      box(wood, f, -0.75, 0.75, 1.15, 1.22, -0.75, 0.75, WOOD);
      for (const w of [-0.72, 0.72]) box(paint, f, -0.65, 0.65, 1.3, 1.9, w - 0.015, w + 0.015, hex(w < 0 ? '#2e6fb0' : '#c9a21e'));
      for (const k of [-1, 1]) { const a = f.p(-0.9, 2.65, 0.95 * k), b = f.p(0.9, 2.65, 0.95 * k), c = f.p(0.9, 3.3, 0), d = f.p(-0.9, 3.3, 0), up: [number, number, number] = [f.w[0] * k * 0.56, 0.83, f.w[2] * k * 0.56]; for (const q2 of [k > 0 ? [a, b, c, d] : [b, a, d, c], k > 0 ? [d, c, b, a] : [c, d, a, b]]) paint.poly(q2, up, [[0, 0], [1, 0], [1, 1], [0, 1]], hex('#a83a2c')); }
      box(paint, f, 0.75, 0.8, 0, 1.2, -0.3, 0.3, hex('#c8463a')); tube(paint, [f.p(0.75, 1.2, 0), f.p(1.7, 0.55, 0), f.p(2.5, 0.25, 0), f.p(2.9, 0.22, 0)], 0.16, 8, hex('#c9a21e'));
    } else if (what === 'picnic table') {
      box(wood, f, -0.95, 0.95, 0.7, 0.76, -0.38, 0.38, WOOD);
      for (const w of [-0.72, 0.72]) box(wood, f, -0.95, 0.95, 0.41, 0.46, w - 0.14, w + 0.14, WOOD);
      for (const u of [-0.65, 0.65]) { box(wood, f, u - 0.05, u + 0.05, 0.34, 0.41, -0.8, 0.8, WOOD); for (const k of [-1, 1]) tube(wood, [f.p(u, -0.1, 0.55 * k), f.p(u, 0.7, 0.2 * k)], 0.045, 5, WOOD); }
    } else if (what === 'orange post') {
      tube(paint, [[q.e, y - 0.05, -q.n], [q.e, y + 0.04, -q.n]], [0.1, 0.085], 10, BLACK, true);
      tube(paint, [[q.e, y + 0.04, -q.n], [q.e, y + 0.82, -q.n]], [0.04, 0.036], 10, hex('#e0531a', 1.2), true);
      for (const h of [0.45, 0.64]) tube(paint, [[q.e, y + h, -q.n], [q.e, y + h + 0.09, -q.n]], [0.042, 0.042], 10, WHITE);
    } else if (what === 'wheelie bin') {
      const col = hex(colour ?? '#23452e');
      box(paint, f, -0.27, 0.27, 0.08, 1, -0.32, 0.34, col); box(paint, f, -0.3, 0.3, 1, 1.09, -0.36, 0.39, mulled(col));
      for (const u of [-0.24, 0.24]) box(paint, f, u - 0.03, u + 0.03, 0, 0.2, -0.36, -0.16, BLACK);
    } else if (what === 'apples') { // the fruit on a tree that stands here
      const r2 = seeded(77);
      for (let k = 0; k < 130; k++) { const a = r2() * 6.28, t = r2(), d = (0.75 + r2() * 0.3) * 1.7 * Math.sqrt(1 - (2 * t - 0.8) ** 2 * 0.5), e = q.e + Math.cos(a) * d, n = q.n + Math.sin(a) * d, h = y + 1.3 + t * 3; tube(paint, [[e, h, -n], [e, h + 0.04, -n], [e, h + 0.08, -n]], [0.025, 0.045, 0.02], 6, hex('#a8201c', 1.1), true); }
    } else if (what === 'braced pole') {
      post(8.2, 0.13, 0.09, WOOD, wood);
      tube(wood, [f.p(1.9, -0.3, -0.4), f.p(0.1, 6.2, 0)], [0.11, 0.08], 9, WOOD);
      box(metal, f, -0.6, 0.6, 7.85, 7.93, -0.04, 0.04, GALV);
    } else if (what === 'steel shelter' || what === 'grey shelter' || what === 'panel shelter') {
      // Steel posts and a thin roof that curls over at the front; the back is open or glazed.
      const long = what !== 'grey shelter', walled = what === 'panel shelter', W = walled ? 1.65 : long ? 2.4 : 1.5, D = 0.77, H = 2.4, own = info.corners && colour ? (typeof colour === 'string' ? hex(colour) : colour) : null, col = own ?? (long ? hex('#77716a') : hex('#8d9091')), roof = own ? hex('#a9aaa5') : col;
      const corners = [-1, 1].flatMap((a) => [-1, 1].map((b) => f.p(a * W, 0, b * D))).map((p) => heightAt(p[0], -p[2]) - y), top = Math.max(0, ...corners) + 0.1, g2 = f.at(0, top, 0);
      box(pavers, g2, -W - 0.2, W + 0.2, Math.min(...corners) - top - 0.3, 0, -D - 0.2, D + 0.1, [1, 1, 1], 'd');
      const posts = long && !walled ? [-W, -W / 3, W / 3, W] : [-W, 0, W];
      for (const u of posts) box(metal, g2, u - 0.04, u + 0.04, 0, H, -D - 0.04, -D + 0.04, col, 'td');
      for (const u of [-W, W]) { box(metal, g2, u - 0.04, u + 0.04, 0, H, D - 0.04, D + 0.04, col, 'td'); for (const v of [0.12, H - 0.12]) box(metal, g2, u - 0.02, u + 0.02, v - 0.025, v + 0.025, -D, D, col, 'fb'); }
      for (const v of [0.12, H - 0.1]) box(metal, g2, -W, W, v - 0.025, v + 0.025, -D - 0.02, -D + 0.02, col, 'lr');
      if (walled) { box(paint, g2, -W, W, 0.1, H - 0.05, -D - 0.03, -D + 0.02, col); box(paint, g2, -W - 0.02, -W + 0.03, 0.1, H - 0.05, -D, D, col); }
      else for (let k = 0; k + 1 < posts.length; k++) rect(glass, g2, posts[k]! + 0.05, posts[k + 1]! - 0.05, 0.16, H - 0.14, -D, [1, 1, 1]);
      const curve: P2[] = [[-D - 0.18, H + 0.02], [-0.2, H + 0.13], [D, H + 0.12], [D + 0.28, H + 0.03], [D + 0.36, H - 0.1]];
      for (let k = 0; k + 1 < curve.length; k++) {
        const [w0, v0] = curve[k]!, [w1, v1] = curve[k + 1]!, l = Math.hypot(w1 - w0, v1 - v0), n: [number, number, number] = [(-f.w[0] * (v1 - v0)) / l, (w1 - w0) / l, (-f.w[2] * (v1 - v0)) / l], uv: P2[] = [[0, 0], [1, 0], [1, 1], [0, 1]];
        const pts = [g2.p(-W - 0.3, v1, w1), g2.p(W + 0.3, v1, w1), g2.p(W + 0.3, v0, w0), g2.p(-W - 0.3, v0, w0)];
        paint.poly(pts, n, uv, roof); paint.poly([...pts].reverse().map((p): [number, number, number] => [p[0], p[1] - 0.03, p[2]]), [-n[0], -n[1], -n[2]], uv, hex('#55524e'));
      }
      seat(g2.at(0, 0, -D + 0.42), walled ? 2 : long ? 2.3 : 1.6);
      site.take(q.e, q.n, 2.2);
    } else if (what === 'boulder' || what === 'stone') {
      const big = what === 'boulder' ? 1 : 0.42, r2 = seeded(Math.round(s * 2)), lean = (r2() - 0.5) * 0.2, long = 1 + r2() * 0.3, N = 8;
      const shape = Array.from({ length: N + 1 }, (_, k) => { const a = (k / N) * 1.56; return { h: Math.sin(a) * 0.66 * big - 0.12 * big, r: Math.max(0.01, Math.cos(a) ** 0.8 * 0.6 * big * (0.95 + r2() * 0.1)) * long }; });
      tube(walls, shape.map((k) => [q.e + lean * k.h, y + k.h, -q.n + lean * k.h] as [number, number, number]), shape.map((k) => k.r), MAP.wild ? 9 : 14, hex(MAP.wild ? ['#7d746a', '#8a7a70', '#6f6c68', '#857c6c'][Math.floor(r2() * 4)]! : what === 'stone' ? '#a8a398' : '#8f8a80', 0.85 + r2() * 0.25), !MAP.wild);
    }
  }

  // ================================================================ guard rails, and the high-voltage lines
  for (const line of info.rails ?? []) country?.guardRail(ctx, metal, line);
  for (const line of info.barriers ?? []) country?.barrier(ctx, metal, line);
  for (const line of info.pylons ?? []) country?.powerLine(ctx, tall, tall, cable, line);
  if (PYLONS.length) {
    const at = PYLONS.map(([s, side, off]) => { const q = site.beside(s, side, off); return [q.e, q.n] as P2; }), [a, b] = at as [P2, P2];
    const d: P2 = [b[0] - a[0], b[1] - a[1]], span = Math.hypot(d[0], d[1]), t: P2 = [d[0] / span, d[1] / span];
    // One more on either end, a span further, so that the wires lead somewhere.
    const row: P2[] = [[a[0] - d[0], a[1] - d[1]], a, b, [b[0] + d[0], b[1] + d[1]]], TOP = 27, STEEL = hex('#8b8f90'), arms = [[17.5, 3.6], [21, 4.6], [24.5, 3.2]] as const;
    const hang = row.map((p) => {
      const y = heightAt(p[0], p[1]), f = Frame.facing(p[0], p[1], y, t[0], t[1]), half = (v: number) => (v < 16 ? 2.1 - (v / 16) * 1.45 : 0.65 - ((v - 16) / (TOP - 16)) * 0.5);
      const bar = (u0: number, v0: number, w0: number, u1: number, v1: number, w1: number, r: number) => tube(metal, [f.p(u0, v0, w0), f.p(u1, v1, w1)], r, 4, STEEL);
      const levels = [-0.4, 3.6, 7, 10, 12.7, 15, 17.5, 19.2, 21, 22.8, 24.5, TOP];
      for (let i = 0; i + 1 < levels.length; i++) {
        const v0 = levels[i]!, v1 = levels[i + 1]!, h0 = half(v0), h1 = half(v1);
        for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
          bar(x * h0, v0, z * h0, x * h1, v1, z * h1, 0.07);
          const x2 = -z, z2 = x; // the next corner round
          bar(x * h0, v0, z * h0, x2 * h1, v1, z2 * h1, 0.035);
          bar(x2 * h0, v0, z2 * h0, x * h1, v1, z * h1, 0.035);
          bar(x * h1, v1, z * h1, x2 * h1, v1, z2 * h1, 0.03);
        }
      }
      const tips: [number, number, number][] = [f.p(0, TOP, 0)];
      for (const [v, reach] of arms) for (const k of [-1, 1]) {
        const h = half(v);
        for (const z of [-1, 1]) { bar(k * h, v, z * h, k * reach, v + 0.05, 0, 0.045); bar(k * h, v + 1.5, z * h * 0.9, k * reach, v + 0.05, 0, 0.035); }
        bar(k * reach, v, 0, k * reach, v - 1.5, 0, 0.055); // insulator string
        tips.push(f.p(k * reach, v - 1.5, 0));
      }
      site.take(p[0], p[1], 2.5);
      return tips;
    });
    for (let i = 0; i + 1 < hang.length; i++) hang[i]!.forEach((p, k) => {
      const q = hang[i + 1]![k]!, sag = k ? 5.5 : 3.5, pts = Array.from({ length: 21 }, (_, j): [number, number, number] => { const u = j / 20; return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u - 4 * sag * u * (1 - u), p[2] + (q[2] - p[2]) * u]; });
      tube(cable, pts, k ? 0.022 : 0.014, 4, hex('#2b2d2e'));
    });
  }

  // ================================================================ lamps: galvanised column, short arm, flat LED head
  const lamp = new Buf(), H = 7.2, reach = 1.9;
  {
    const f = new Frame([0, 0, 0], [1, 0, 0], [0, 1, 0]); // the road is toward +z
    tube(lamp, [f.p(0, -0.4, 0), f.p(0, 1.35, 0), f.p(0, 1.4, 0), f.p(0, H - 0.5, 0)], [0.08, 0.08, 0.062, 0.036], 10, GALV);
    box(lamp, f, -0.04, 0.04, 0.55, 1, 0.06, 0.083, hex('#8d9192'), 'b'); // service door
    tube(lamp, [f.p(0, H - 0.5, 0), f.p(0, H - 0.22, 0.05), f.p(0, H - 0.05, 0.22), f.p(0, H + 0.03, 0.55), f.p(0, H + 0.12, reach - 0.45)], 0.028, 7, GALV);
    const head = new Frame(f.p(0, H + 0.11, reach - 0.5), [1, 0, 0], [0, 0.995, -0.0998]);
    box(lamp, head, -0.13, 0.13, 0, 0.055, 0.1, 0.68, GRAPHITE, 'd');
    box(lamp, head, -0.085, 0.085, 0.055, 0.09, 0.16, 0.5, GRAPHITE, 'd');
    box(lamp, head, -0.045, 0.045, -0.02, 0.045, -0.08, 0.12, GRAPHITE);
    lamp.poly([head.p(-0.13, 0, 0.1), head.p(0.13, 0, 0.1), head.p(0.13, 0, 0.68), head.p(-0.13, 0, 0.68)], [0, -0.995, 0.0998], [[0, 0], [1, 0], [1, 1], [0, 1]], GRAPHITE);
    lamp.poly([head.p(-0.1, -0.004, 0.24), head.p(0.1, -0.004, 0.24), head.p(0.1, -0.004, 0.64), head.p(-0.1, -0.004, 0.64)], [0, -0.995, 0.0998], [[0, 0], [1, 0], [1, 1], [0, 1]], hex('#d9d6c4'));
  }
  const lampAt: THREE.Matrix4[] = [], lampTint: THREE.Color[] = [];
  const [from, to, exact] = LAMPS_SEEN;
  const lampList: [number, number, number | null][] = [...meta.lamps.filter((s) => s < from || s > to).map((s): [number, number, null] => [s, lampSide(s), null]), ...exact];
  for (const [s, LAMP_SIDE, off] of lampList) {
    const q = off === null ? site.find(s, LAMP_SIDE, 1.2, 9) : site.beside(s, LAMP_SIDE, off);
    if (!q) continue;
    const rnd = diceAt(q.e, q.n), e = new THREE.Euler((rnd() - 0.5) * 0.018, Math.atan2(q.dn * LAMP_SIDE, q.dx * LAMP_SIDE), (rnd() - 0.5) * 0.018, 'YXZ');
    lampTint.push(s >= LAMPS_BLACK[0] && s <= LAMPS_BLACK[1] ? new THREE.Color(0.05, 0.05, 0.053) : new THREE.Color(1, 1, 1));
    lampAt.push(new THREE.Matrix4().compose(new THREE.Vector3(q.e, heightAt(q.e, q.n), -q.n), new THREE.Quaternion().setFromEuler(e), new THREE.Vector3(1, 1, 1)));
  }
  for (const [e, n, deg, kind] of info.lamps ?? []) if (kind === 'steel' || kind === 'black') {
    const rnd = diceAt(e, n);
    lampTint.push(kind === 'black' ? new THREE.Color(0.05, 0.05, 0.053) : new THREE.Color(1, 1, 1));
    lampAt.push(new THREE.Matrix4().compose(new THREE.Vector3(e, heightAt(e, n), -n), new THREE.Quaternion().setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.018, Math.PI - (deg * Math.PI) / 180, (rnd() - 0.5) * 0.018, 'YXZ')), new THREE.Vector3(1, 1, 1)));
  }

  // ================================================================ tube railings
  for (const [i, line] of RAILINGS.entries()) {
    let pts = line.map(([s, x]): P2 => { const p = route.at(s); return [p.x + p.dn * x, p.n - p.dx * x]; });
    if (i === 1) {
      // Round the corner at the back of the pavement: step along keeping the same distance from the asphalt.
      const end = route.at(2622), goal: P2 = [end.x + end.dn * 6.6, end.n - end.dx * 6.6];
      let [e, n] = pts[pts.length - 1]!;
      for (let k = 0; k < 90 && Math.hypot(goal[0] - e, goal[1] - n) > 1.2; k++) {
        const g = (a: number, b: number) => ctx.paving.asphaltGap(a, b), gx = g(e + 0.6, n) - g(e - 0.6, n), gn = g(e, n + 0.6) - g(e, n - 0.6), l = Math.hypot(gx, gn) || 1;
        let tx = gn / l, tn = -gx / l;
        if (tx * (goal[0] - e) + tn * (goal[1] - n) < 0) { tx = -tx; tn = -tn; }
        const fix = Math.max(-0.4, Math.min(0.4, 2.95 - g(e, n)));
        e += tx + (gx / l) * fix; n += tn + (gn / l) * fix;
        pts.push([e, n]);
      }
    }
    // Even panels of just under three metres.
    const run = [0];
    pts.forEach((q, k) => { if (k) run.push(run[k - 1]! + Math.hypot(q[0] - pts[k - 1]![0], q[1] - pts[k - 1]![1])); });
    const total = run[run.length - 1]!, N = Math.round(total / 2.9), on = (d: number): P2 => { let k = 1; while (k < run.length - 1 && run[k]! < d) k++; const t = (d - run[k - 1]!) / (run[k]! - run[k - 1]! || 1), a = pts[k - 1]!, b = pts[k]!; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
    const TUBE = hex('#8d9294');
    for (let k = 0; k <= N; k++) {
      const a = on((total * k) / N), rnd = diceAt(a[0], a[1]), y = heightAt(a[0], a[1]), lean = (rnd() - 0.5) * 0.05;
      tube(metal, [[a[0], y - 0.3, -a[1]], [a[0] + lean, y + 1.06, -a[1] + lean]], 0.03, 8, TUBE, true);
      if (k === N) continue;
      const b = on((total * (k + 1)) / N), y1 = heightAt(b[0], b[1]), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u: P2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], sag = (rnd() - 0.5) * 0.03;
      const at = (d: number, h: number): [number, number, number] => [a[0] + u[0] * d, y + ((y1 - y) * d) / l + h + sag, -(a[1] + u[1] * d)];
      // A closed frame of bent tube between two posts.
      const h0 = 0.56, h1 = 0.98, m = 0.07, c = 0.06;
      tube(metal, [at(m, h0 + c), at(m, h1 - c), at(m + c, h1), at(l - m - c, h1), at(l - m, h1 - c), at(l - m, h0 + c), at(l - m - c, h0), at(m + c, h0), at(m, h0 + c)], 0.019, 6, TUBE);
      for (const d of [0, l]) for (const h of [h0 + 0.08, h1 - 0.1]) tube(metal, [at(d, h), at(d === 0 ? m : l - m, h)], 0.012, 5, TUBE);
    }
  }

  // ================================================================ fences, hedges and walls
  meta.fences.forEach((fence) => {
    const rnd = diceAt(fence.p[0]![0], fence.p[0]![1]), own = Math.round(fence.p[0]![0] * 3 + fence.p[0]![1] * 5);
    if (fence.k === 'hedge' && info.front) return; // yards.ts draws those along with the noted ones
    // Only the kind is mapped. Fences close to the road get timber pickets, the others welded green mesh.
    const near = fence.p.some((q) => site.gap(q[0], q[1]) < 18);
    for (let i = 0; i + 1 < fence.p.length; i++) {
      const a = fence.p[i]!, b = fence.p[i + 1]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 2.5)), w = L / n;
      if (L < 0.3) continue;
      const dx = (b[0] - a[0]) / L, dn = (b[1] - a[1]) / L;
      for (let k = 0; k <= n; k++) {
        const e0 = a[0] + dx * w * k, n0 = a[1] + dn * w * k, e1 = e0 + dx * w, n1 = n0 + dn * w;
        if (site.gap(e0, n0) < 0.7 || (k < n && site.gap(e1, n1) < 0.7)) continue;
        // Open where a drive, a street or a path passes through.
        const shut = (e: number, q: number) => ctx.paving.gap(e, q) < 0.15 || ctx.paving.dirtGap(e, q) < -0.2;
        if (shut(e0, n0) || (k < n && (shut(e1, n1) || shut((e0 + e1) / 2, (n0 + n1) / 2)))) continue;
        const y0 = heightAt(e0, n0), rise = k < n ? (heightAt(e1, n1) - y0) / w : 0;
        const f = new Frame([e0, y0, -n0], [dx, 0, -dn], [0, 1, 0]), at = (u: number) => y0 + rise * u - f.o[1];
        if (fence.k === 'fence') {
          if (near) box(wood, f, -0.05, 0.05, -0.3, 1.45, -0.05, 0.05, WOOD, 'd');
          else box(paint, f, -0.03, 0.03, -0.3, 1.85, -0.02, 0.02, hex('#1f3d2b'), 'd');
          if (k === n) continue;
          const sheared = (b2: Buf, u0: number, u1: number, v0: number, v1: number, w0: number, w1: number, c: RGB, skip: string) => box(b2, new Frame(f.p(0, 0, 0), [f.u[0], rise, f.u[2]], [0, 1, 0]), u0, u1, v0, v1, w0, w1, c, skip);
          if (near) {
            for (const v of [0.35, 1.1]) sheared(wood, 0.05, w - 0.05, v, v + 0.09, -0.02, 0.02, WOOD, 'lr');
            for (let u = 0.12; u < w - 0.1; u += 0.145) { const t = 0.85 + rnd() * 0.3; box(wood, f, u - 0.045, u + 0.045, at(u) + 0.08, at(u) + 1.38 + (rnd() - 0.5) * 0.02, 0.02, 0.042, [WOOD[0] * t, WOOD[1] * t, WOOD[2] * t], 'd'); }
          } else {
            mesh.poly([f.p(0, 0.05, 0), f.p(w, at(w) + 0.05, 0), f.p(w, at(w) + 1.75, 0), f.p(0, 1.75, 0)], f.w, [[0, 0], [w, 0], [w, 1.7], [0, 1.7]], [1, 1, 1]);
          }
        } else if (k < n && fence.k === 'wall') {
          const top = Math.max(y0, y0 + rise * w) - y0 + (fence.h ?? 1.7);
          box(walls, f, 0, w, -Math.abs(rise) * w - 0.4, top, -0.11, 0.11, hex('#cfc9bd'), 'td' + (k ? 'l' : '') + (k < n - 1 ? 'r' : ''));
          box(paint, f, -0.02, w + 0.02, top, top + 0.06, -0.16, 0.16, GREY);
        } else if (k < n) {
          // Clipped hedge: a lumpy box, finely cut so the outline is uneven.
          const hr = seeded(own * 997 + i * 131 + k), N = Math.ceil(w / 0.25), V = 6, HH = 1.5, D = 0.42;
          const ring = (c: number) => Array.from({ length: V * 2 + 3 }, (_, m): [number, number] => {
            const j = seeded(Math.round((e0 + n0 * 3) * 40) + c * 37 + m)() * 0.09, up = m <= V ? m / V : m <= V + 2 ? 1 : (2 * V + 2 - m) / V;
            return m <= V ? [D + j - up * 0.05, up * HH] : m === V + 1 ? [0, HH + j] : [-D - j + up * 0.05, up * HH];
          });
          const t0 = 0.75 + hr() * 0.3;
          for (let c = 0; c < N; c++) {
            const u0 = (c / N) * w, u1 = ((c + 1) / N) * w, A = ring(c), B = ring(c + 1);
            for (let m = 0; m + 1 < A.length; m++) {
              const [w0, v0] = A[m]!, [w1, v1] = A[m + 1]!, [w2, v2] = B[m + 1]!, [w3, v3] = B[m]!, l = Math.hypot(v1 - v0, w0 - w1) || 1, t = t0 * (0.88 + hr() * 0.24) * (0.7 + 0.3 * Math.min(1, v0 / 0.8));
              const nw = (v1 - v0) / l, nv = (w0 - w1) / l;
              hedge.poly([f.p(u0, at(u0) + v0, w0), f.p(u1, at(u1) + v3, w3), f.p(u1, at(u1) + v2, w2), f.p(u0, at(u0) + v1, w1)], [f.w[0] * nw, nv, f.w[2] * nw], [[u0, v0], [u1, v3], [u1, v2], [u0, v1]], [t, t, t]);
            }
          }
        }
      }
    }
  });

  await pause(); await made?.raise({ paint, metal, walls, wood, glass, mesh }); await pause();

  // ================================================================ materials and meshes
  const std = (o: THREE.MeshStandardMaterialParameters, name: string) => { const m = new THREE.MeshStandardMaterial({ vertexColors: true, ...o }); m.name = `prop-${name}`; return ctx.patch(m); };
  const steel = std({ metalness: 0.7, roughness: 0.42 }, 'metal');
  const pieces = new Pieces('props', ctx.route), { object } = pieces;
  let triangles = 0;
  const add = async (b: Buf, m: THREE.Material, cast = true, reach = 700) => {
    if (!b.idx.length) { m.dispose(); return; }
    const o = new THREE.Mesh(b.geometry(), m);
    o.name = m.name;
    o.castShadow = cast;
    o.receiveShadow = true;
    triangles += b.triangles;
    pieces.add(o, reach);
    await pause();
  };
  await add(metal, steel);
  await add(paint, std({ roughness: 0.5 }, 'paint'));
  await add(faces, std({ map: atlas.map, roughness: 0.42 }, 'signs'), false);
  await add(wood, std({ ...procedural('timber'), roughness: 0.8 }, 'wood'));
  await add(pavers, std({ map: paverTexture(), roughness: 0.92 }, 'pavers'), false, 300);
  await add(walls, std({ roughness: 0.92 }, 'walls'));
  if (hedge.idx.length) await add(hedge, std({ map: leafTexture(), roughness: 0.9 }, 'hedge'));
  await add(cable, std({ roughness: 0.7 }, 'cable'), false, info.pylons ? 1600 : 700);
  await add(tall, std({ roughness: 0.6, metalness: 0.2 }, 'tall'), true, 2600);
  for (const [b, m, name, cast, reach] of made?.skins() ?? []) {
    const look = std(m, name);
    if (name === 'bricks') bricked(look, 2.1); // like the walls of the houses
    await add(b, look, cast, reach);
  }
  await add(glass, std({ color: 0x9fb0ac, transparent: true, opacity: 0.22, roughness: 0.04, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false }, 'glass'), false, 400);
  await add(mesh, std({ map: wireTexture(), transparent: true, roughness: 0.6, side: THREE.DoubleSide, depthWrite: false }, 'wire'), false, 400);
  // A long row of lamps goes in lengths of its own, so that those far away cost nothing.
  const each = info.lamps ? 24 : lampAt.length, column = lamp.geometry();
  for (let k = 0; k < lampAt.length; k += each) {
    const some = lampAt.slice(k, k + each), lamps = new THREE.InstancedMesh(column, steel, some.length);
    some.forEach((m, i) => { lamps.setMatrixAt(i, m); lamps.setColorAt(i, lampTint[k + i]!); });
    lamps.name = 'prop-lamps';
    lamps.castShadow = lamps.receiveShadow = true;
    lamps.computeBoundingSphere();
    triangles += lamp.triangles * some.length;
    pieces.whole(lamps, info.lamps ? 900 : Infinity);
  }
  object.userData.stats = { triangles, draws: object.children.length, lamps: lampAt.length };
  return pieces;
}

function paverTexture(): THREE.Texture {
  const [c, g] = canvas(512, 512), rnd = seeded(3); // 1.6 m, 0.2 x 0.1 m concrete pavers
  g.fillStyle = '#5b5852';
  g.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 16; y++) for (let x = -1; x < 8; x++) {
    const t = 128 + rnd() * 26;
    g.fillStyle = `rgb(${t + 4},${t},${t - 6})`;
    g.fillRect(x * 64 + (y % 2) * 32 + 1.5, y * 32 + 1.5, 61, 29);
    if (x === -1 && y % 2) g.fillRect(7 * 64 + 32 + 1.5, y * 32 + 1.5, 61, 29);
  }
  for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${rnd() > 0.5 ? '255,250,240' : '30,28,24'},${rnd() * 0.12})`; g.fillRect(rnd() * 512, rnd() * 512, 2, 2); }
  return canvasTexture(c, true, 1.6);
}

function leafTexture(): THREE.Texture {
  const [c, g] = canvas(512, 512), rnd = seeded(12); // 0.8 m of clipped hedge
  g.fillStyle = '#141d0b';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 5200; i++) {
    const k = i / 5200, x = rnd() * 512, y = rnd() * 512, a = rnd() * 3.2;
    g.fillStyle = `rgb(${34 + k * 46 + rnd() * 18},${52 + k * 58 + rnd() * 18},${18 + k * 20})`;
    for (const dx of [-512, 0, 512]) for (const dy of [-512, 0, 512]) if (Math.abs(x + dx - 256) < 275 && Math.abs(y + dy - 256) < 275) { g.beginPath(); g.ellipse(x + dx, y + dy, 11, 6, a, 0, 7); g.fill(); }
  }
  return canvasTexture(c, true, 0.8);
}

function wireTexture(): THREE.Texture {
  const [c, g] = canvas(256, 256); // 0.4 m of 50 x 200 mm welded mesh
  g.clearRect(0, 0, 256, 256);
  g.fillStyle = 'rgba(30,66,44,.01)';
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#1e422c';
  for (let x = 0; x < 256; x += 32) g.fillRect(x, 0, 4, 256);
  for (let y = 0; y < 256; y += 128) g.fillRect(0, y, 256, 5);
  return canvasTexture(c, true, 0.4);
}
