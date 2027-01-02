/**
 * Everything with writing on it that is not a road sign: names of shops, letters on a roof, company boards, totems, banners. What each one says, and where,
 * comes from tools/loop/roadside.py. All of them are painted into one picture, each as large as it can be seen from the road. The emblems are drawn
 * here from simple shapes, only as well as one can make them out while riding by.
 */
import { Frame, box, canvas, canvasTexture, hex, tube, type Buf, type P2, type RGB } from './buildings';
import type * as THREE from 'three';
import { MAP } from '../maps';
import { FIELD, FUELS } from './prices';

export type Row = [text: string, colour: string, size?: number];
export interface Look {
  kind?: 'letters' | 'board' | 'totem' | 'post' | 'banner' | 'notice';
  /** What hangs on a notice board: 0 papers, 1 a map, 2 pictures, 3 papers behind glass. */
  sort?: number;
  lines?: Row[];
  bg?: string;
  logo?: string;
  font?: 'bold' | 'condensed' | 'serif' | 'round';
  stripe?: [colour: string, where: 'left' | 'right' | 'top' | 'bottom', share: number];
  /** Letters on a strip of the colour `bg` along the wall. */
  strip?: 1;
  /** 1 if roadside.py found the wall it hangs on. */
  wall?: 1;
  /** Written on one side only: a totem whose back was noted by itself. */
  one?: 1;
  /** A price pylon: under the name stand the fuels and what they cost. */
  prices?: 1;
}
/** East, north, lower edge above the ground, width, height, compass heading its face looks, metres from the middle of the road. */
export type NameSign = [e: number, n: number, up: number, wide: number, high: number, face: number, far: number, look: Look];
export interface Pots { boards: Buf; letters: Buf; paint: Buf; metal: Buf }

// ---------------------------------------------------------------- room in the picture

export interface Cell { x: number; y: number; w: number; h: number }
const RIM = 8, WIDE = 2048, HIGH = 4096;

/** A place for each sign, `[width, height, metres from the eye]`, in one picture. `half`: for phones, where everything is half as large. */
export function room(signs: readonly (readonly [number, number, number])[], half = false): { cells: Cell[]; W: number; H: number; scale: number } {
  const W = half ? WIDE / 2 : WIDE, most = half ? HIGH / 2 : HIGH, rim = half ? RIM / 2 : RIM;
  for (let scale = half ? 0.5 : 1; ; scale *= 0.93) {
    const size = signs.map(([w, h, d]) => { const k = Math.min(1250 / Math.max(3.5, d), 900 / w, 460 / h) * scale; return [Math.max(12, Math.min(W - 2 * rim, Math.round(w * k))), Math.max(8, Math.round(h * k))] as const; }), cells: Cell[] = new Array(signs.length);
    let x = 0, y = 0, row = 0;
    for (const i of size.map((_, k) => k).sort((a, b) => size[b]![1] - size[a]![1])) {
      const [w, h] = size[i]!;
      if (x + w + 2 * rim > W) { x = 0; y += row; row = 0; }
      cells[i] = { x: x + rim, y: y + rim, w, h }; x += w + 2 * rim; row = Math.max(row, h + 2 * rim);
    }
    const H = Math.max(64, Math.ceil((y + row) / 64) * 64);
    if (H <= most) return { cells, W, H, scale };
  }
}

// ---------------------------------------------------------------- painting

type G = CanvasRenderingContext2D;
type Font = NonNullable<Look['font']> | 'heavy';
const FACE: Record<Font, string> = { bold: 'bold # Arial, Helvetica, sans-serif', heavy: "900 # 'Arial Black', Arial, Helvetica, sans-serif", condensed: 'bold # Arial, Helvetica, sans-serif', serif: "bold # Georgia, 'Times New Roman', serif", round: 'bold # Arial, Helvetica, sans-serif' };
const path = (g: G, pts: readonly (readonly [number, number])[]) => { g.beginPath(); pts.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y)); g.closePath(); };
const disc = (g: G, x: number, y: number, r: number, c: string) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };

/**
 * One line of text that fills its box from edge to edge if `full`, else as large as it fits. `tints`: other colours for single letters.
 * It may be squeezed or stretched a little, as sign makers do.
 */
function write(g: G, text: string, x: number, y: number, w: number, h: number, colour: string, font: Font, full: boolean, align: 'left' | 'center' = 'center', tints: Record<number, string> = {}): void {
  if (!text.trim() || w < 2 || h < 2) return;
  const probe = 100, set = (px: number) => { g.font = FACE[font].replace('#', `${px}px`); }; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; set(probe);
  const m = g.measureText(text), caps = g.measureText('H'), up = Math.max(caps.actualBoundingBoxAscent, m.actualBoundingBoxAscent) || 72, down = m.actualBoundingBoxDescent > 2 ? m.actualBoundingBoxDescent : 0, left = m.actualBoundingBoxLeft || 0, long = (m.actualBoundingBoxRight || m.width) + left || 1, narrow = font === 'condensed' ? 0.8 : 1;
  let k = h / (up + down), sx = narrow; const room_ = w / (long * k * narrow);
  if (room_ < 1) { sx = narrow * Math.max(0.78, room_); k *= Math.min(1, w / (long * k * sx)); } else if (full) { const wider = Math.min(1.35, room_); sx = narrow * wider; }
  const px = probe * k, tw = long * k * sx, x0 = align === 'left' ? x : x + (w - tw) / 2, y0 = y + (h - (up + down) * k) / 2 + up * k;
  set(px); g.save(); g.translate(x0 + left * k * sx, y0); g.scale(sx, 1); g.fillStyle = colour;
  if (font === 'round') { g.strokeStyle = colour; g.lineJoin = 'round'; g.lineWidth = px * 0.05; g.strokeText(text, 0, 0); }
  g.fillText(text, 0, 0);
  for (const [i, c] of Object.entries(tints)) { const at = g.measureText(text.slice(0, +i)).width, one = text[+i]!; g.save(); g.beginPath(); g.rect(at, -px * 1.2, g.measureText(one).width, px * 1.5); g.clip(); g.clearRect(at, -px * 1.2, g.measureText(one).width, px * 1.5); g.fillStyle = c; g.fillText(one, at, 0); g.restore(); }
  g.restore();
}

/** An emblem: how wide it is for its height, its picture in a box of w x h, and the name it already spells out. */
interface Emblem { wide: number; draw: (g: G, w: number, h: number) => void; says?: RegExp; /** Behind the lines, if nobody noted another colour. */ bg?: string; ink?: string; font?: Font; /** It stands after the name. */ after?: boolean; tints?: Record<number, string> }
const field = (c: string, r = 0) => (g: G, w: number, h: number) => { g.fillStyle = c; g.beginPath(); g.roundRect(0, 0, w, h, h * r); g.fill(); };
const word = (wide: number, text: string, ink: string, bg: string | null, font: Font = 'heavy', r = 0.08): Emblem => ({ wide, says: new RegExp(`^${text}$`, 'i'), draw: (g, w, h) => { if (bg) field(bg, r)(g, w, h); const m = bg ? 0.17 : 0; write(g, text, w * (bg ? 0.07 : 0), h * m, w * (bg ? 0.86 : 1), h * (1 - 2 * m), ink, font, true); }, ...(bg ? { bg } : {}), ink });
const plus = (g: G, x: number, y: number, r: number, t: number, c: string) => { g.fillStyle = c; g.fillRect(x - r, y - t, 2 * r, 2 * t); g.fillRect(x - t, y - r, 2 * t, 2 * r); };
export const EMBLEMS: Record<string, Emblem> = {
  maxima: { wide: 1, after: true, font: 'heavy', ink: '#1d3f94', tints: { 2: '#d8232a' }, draw: (g, w, h) => { field('#d8232a', 0.06)(g, w, h); g.strokeStyle = '#ffffff'; g.lineWidth = h * 0.2; g.lineCap = 'butt'; for (const k of [0, 1]) { g.beginPath(); g.moveTo(w * (k ? 0.8 : 0.2), h * 0.14); g.lineTo(w * (k ? 0.2 : 0.8), h * 0.86); g.stroke(); } } },
  ikea: { wide: 2.45, bg: '#0a5aa8', ink: '#0a5aa8', says: /^ikea$/i, draw: (g, w, h) => { field('#0a5aa8')(g, w, h); g.fillStyle = '#fbd914'; g.beginPath(); g.ellipse(w / 2, h / 2, w * 0.47, h * 0.45, 0, 0, 7); g.fill(); write(g, 'IKEA', w * 0.14, h * 0.27, w * 0.72, h * 0.46, '#0a5aa8', 'heavy', true); } },
  aibe: { ...word(2.1, 'Aibė', '#ffffff', '#d5232b', 'round', 0.2) },
  pepco: { ...word(3.3, 'PEPCO', '#ffffff', '#1a4fa3', 'heavy', 0.1) },
  lpexpress: { wide: 2.4, bg: '#ffd400', ink: '#c8102e', says: /^lp ?express$/i, draw: (g, w, h) => { field('#ffd400', 0.06)(g, w, h); write(g, 'LP', w * 0.07, h * 0.12, w * 0.5, h * 0.4, '#c8102e', 'heavy', false, 'left'); write(g, 'EXPRESS', w * 0.07, h * 0.6, w * 0.86, h * 0.27, '#c8102e', 'heavy', true); g.fillStyle = '#c8102e'; path(g, [[w * 0.62, h * 0.14], [w * 0.92, h * 0.31], [w * 0.62, h * 0.5], [w * 0.7, h * 0.31]]); g.fill(); } },
  eurovaistine: { wide: 1, bg: '#ffffff', ink: '#00874a', draw: (g, w, h) => { plus(g, w / 2, h / 2, w * 0.48, w * 0.17, '#00874a'); plus(g, w / 2, h / 2, w * 0.26, w * 0.055, '#ffffff'); } },
  camelia: { wide: 1, bg: '#ffffff', ink: '#2f7d3c', draw: (g, w, h) => { for (let k = 0; k < 5; k++) { const a = -1.571 + k * 1.2566; disc(g, w / 2 + Math.cos(a) * w * 0.25, h / 2 + Math.sin(a) * h * 0.25, w * 0.21, k % 2 ? '#d8447c' : '#c22f6a'); } disc(g, w / 2, h / 2, w * 0.12, '#f3c94a'); } },
  gintarine: { wide: 1, bg: '#ffffff', ink: '#e07b10', draw: (g, w, h) => { disc(g, w / 2, h / 2, w * 0.48, '#f29a1f'); plus(g, w / 2, h / 2, w * 0.28, w * 0.1, '#ffffff'); } },
  benu: { wide: 1, bg: '#ffffff', ink: '#d5202c', draw: (g, w, h) => { disc(g, w / 2, h / 2, w * 0.48, '#d5202c'); plus(g, w / 2, h / 2, w * 0.28, w * 0.1, '#ffffff'); } },
  vaistine: { wide: 1, bg: '#ffffff', ink: '#1b8a45', draw: (g, w, h) => plus(g, w / 2, h / 2, w * 0.47, w * 0.17, '#1b8a45') },
  orlen: { wide: 0.95, bg: '#ffffff', ink: '#d2121d', draw: (g, w, h) => { g.fillStyle = '#d2121d'; path(g, [[0.98, 0.3], [0.7, 0.05], [0.36, 0.08], [0.08, 0.34], [0, 0.72], [0.12, 1], [0.24, 0.72], [0.4, 0.92], [0.46, 0.66], [0.66, 0.78], [0.62, 0.55], [0.82, 0.55], [0.74, 0.42]].map(([x, y]) => [x! * w, y! * h] as const)); g.fill(); disc(g, w * 0.62, h * 0.27, w * 0.05, '#ffffff'); } },
  regusa: { wide: 1, bg: '#1f479c', ink: '#ffffff', draw: (g, w, h) => {
    // A white ring, open at the lower left, with an R whose leg runs on into it.
    g.strokeStyle = '#ffffff'; g.lineCap = 'butt'; g.lineJoin = 'round'; g.lineWidth = h * 0.13; g.beginPath(); g.arc(w / 2, h / 2, h * 0.42, -2.75, 1.05); g.stroke(); g.lineWidth = h * 0.09; g.beginPath(); g.arc(w / 2, h / 2, h * 0.42, 1.9, 3.05); g.stroke();
    g.lineWidth = h * 0.12; g.beginPath(); g.moveTo(w * 0.24, h * 0.31); g.lineTo(w * 0.5, h * 0.31); g.arc(w * 0.5, h * 0.44, h * 0.13, -1.571, 1.571); g.lineTo(w * 0.36, h * 0.57); g.stroke();
    g.beginPath(); g.moveTo(w * 0.36, h * 0.44); g.lineTo(w * 0.36, h * 0.78); g.moveTo(w * 0.47, h * 0.57); g.lineTo(w * 0.68, h * 0.84); g.stroke();
  } },
  chevrons: { wide: 5, bg: '#ffffff', draw: (g, w, h) => {
    // The red board at the end of a road: white arrows from its middle to both sides.
    field('#d5202c')(g, w, h); g.fillStyle = '#ffffff'; const t = h * 0.44;
    for (const side of [-1, 1]) for (const k of [0, 1, 2]) { const x = w / 2 + side * (h * 0.4 + k * h * 0.98), a = side * h * 0.44; path(g, [[x, 0], [x + side * t, 0], [x + a + side * t, h / 2], [x + side * t, h], [x, h], [x + a, h / 2]]); g.fill(); }
  } },
  viada: { wide: 1, bg: '#c4161c', ink: '#ffffff', draw: (g, w, h) => {  // a deer that leaps
    g.fillStyle = g.strokeStyle = '#ffffff'; g.lineCap = g.lineJoin = 'round';
    path(g, [[w * 0.16, h * 0.56], [w * 0.3, h * 0.47], [w * 0.55, h * 0.46], [w * 0.66, h * 0.3], [w * 0.73, h * 0.25], [w * 0.88, h * 0.33], [w * 0.86, h * 0.37], [w * 0.75, h * 0.38], [w * 0.69, h * 0.58], [w * 0.5, h * 0.64], [w * 0.3, h * 0.66], [w * 0.2, h * 0.64]]); g.fill();
    for (const [wide, line] of [[0.045, [[0.64, 0.56], [0.8, 0.66], [0.72, 0.77]]], [0.045, [[0.6, 0.58], [0.72, 0.74], [0.63, 0.84]]], [0.05, [[0.25, 0.6], [0.16, 0.74], [0.04, 0.8]]], [0.05, [[0.3, 0.62], [0.24, 0.8], [0.12, 0.89]]], [0.03, [[0.7, 0.28], [0.6, 0.18], [0.44, 0.13]]], [0.03, [[0.62, 0.2], [0.6, 0.07]]], [0.03, [[0.53, 0.155], [0.48, 0.05]]], [0.03, [[0.72, 0.26], [0.7, 0.13], [0.78, 0.04]]]] as const) {
      g.lineWidth = w * wide; g.beginPath(); line.forEach(([x, y], k) => k ? g.lineTo(w * x, h * y) : g.moveTo(w * x, h * y)); g.stroke();
    }
  } },
  circlek: { wide: 1, bg: '#ffffff', ink: '#d5202c', draw: (g, w, h) => { disc(g, w / 2, h / 2, w * 0.48, '#d5202c'); write(g, 'K', w * 0.28, h * 0.26, w * 0.44, h * 0.48, '#ffffff', 'heavy', false); } },
  iki: word(1.7, 'IKI', '#ffffff', '#d5202c', 'heavy', 0.18), norfa: word(3.1, 'NORFA', '#ffd200', '#0c4da2'), rimi: word(2, 'Rimi', '#ffffff', '#d5202c', 'round', 0.4),
  lidl: { wide: 1, bg: '#0050aa', ink: '#ffffff', says: /^lidl$/i, draw: (g, w, h) => { field('#0050aa')(g, w, h); disc(g, w / 2, h / 2, w * 0.46, '#e3000f'); disc(g, w / 2, h / 2, w * 0.41, '#ffef00'); write(g, 'LIDL', w * 0.16, h * 0.34, w * 0.68, h * 0.3, '#0050aa', 'heavy', true); } },
  unisend: word(3.4, 'unisend', '#ffffff', '#5b2be0', 'round', 0.2), omniva: word(3, 'omniva', '#ffffff', '#ff6600', 'round', 0.1),
  dpd: { wide: 2.2, bg: '#ffffff', ink: '#414042', says: /^dpd$/i, draw: (g, w, h) => { const c = h * 0.46, x = h * 0.45; for (const [q, t] of [[0, '#dc0032'], [1, '#b80029'], [2, '#ef4066']] as const) { g.fillStyle = t; const a = (k: number): readonly [number, number] => [x + Math.cos(k * 1.0472 - 1.5708) * c, h / 2 + Math.sin(k * 1.0472 - 1.5708) * c]; path(g, q === 0 ? [a(4), a(5), [x, h / 2], a(3)] : q === 1 ? [a(1), a(2), a(3), [x, h / 2]] : [a(0), a(1), [x, h / 2], a(5)]); g.fill(); } write(g, 'dpd', h * 1.05, h * 0.2, w - h * 1.1, h * 0.7, '#414042', 'bold', false, 'left'); } },
  post: { wide: 1.2, bg: '#ffffff', ink: '#c8102e', draw: (g, w, h) => { g.strokeStyle = '#c8102e'; g.lineWidth = h * 0.11; g.beginPath(); g.arc(w * 0.42, h * 0.42, h * 0.26, 0.6, 6.2); g.stroke(); g.fillStyle = '#c8102e'; path(g, [[w * 0.5, h * 0.62], [w * 0.98, h * 0.42], [w * 0.98, h * 0.94]]); g.fill(); g.fillRect(w * 0.04, h * 0.62, w * 0.5, h * 0.11); } },
  seb: { ...word(2.2, 'S|E|B', '#1b1b1b', null), says: /^seb$/i },
  swedbank: { wide: 1, bg: '#ffffff', ink: '#5a2d1c', draw: (g, w, h) => { disc(g, w / 2, h / 2, w * 0.48, '#ee7203'); disc(g, w / 2, h * 0.38, w * 0.24, '#ffd9ae'); g.fillStyle = '#ffd9ae'; g.fillRect(w * 0.46, h * 0.5, w * 0.08, h * 0.34); g.fillRect(w * 0.28, h * 0.78, w * 0.44, h * 0.05); } },
  luminor: { wide: 1, bg: '#4b1a4d', ink: '#ffffff', draw: (g, w, h) => { disc(g, w / 2, h / 2, w * 0.45, '#ffffff'); disc(g, w * 0.62, h * 0.4, w * 0.36, '#4b1a4d'); } },
  telia: { wide: 1, bg: '#ffffff', ink: '#990ae3', draw: (g, w, h) => { for (const [t, c] of [[0, '#990ae3'], [1, '#b84bed'], [2, '#d79af6']] as const) { g.strokeStyle = c; g.lineWidth = h * 0.15; g.beginPath(); g.ellipse(w / 2, h / 2, w * (0.4 - t * 0.11), h * (0.4 - t * 0.02), 0.5, 0.4 + t * 0.4, 4.4 + t * 0.5); g.stroke(); } } },
  senukai: { wide: 1, bg: '#ffffff', ink: '#d5202c', draw: (g, w, h) => { field('#d5202c', 0.1)(g, w, h); write(g, 'K', w * 0.2, h * 0.16, w * 0.6, h * 0.68, '#ffffff', 'heavy', false); } },
  perlas: { wide: 1, bg: '#ffffff', ink: '#0b4da0', draw: (g, w, h) => { disc(g, w / 2, h / 2, w * 0.47, '#0b4da0'); disc(g, w * 0.56, h * 0.44, w * 0.27, '#ffffff'); disc(g, w * 0.62, h * 0.38, w * 0.1, '#cfe0f5'); } },
};
const ALSO: Record<string, string> = { 'maxima x': 'maxima', 'ikea industry': 'ikea', aibė: 'aibe', 'lp express': 'lpexpress', 'euro vaistinė': 'eurovaistine', eurovaistinė: 'eurovaistine', gintarinė: 'gintarine', 'gintarinė vaistinė': 'gintarine', 'benu vaistinė': 'benu', vaistinė: 'vaistine', pharmacy: 'vaistine', 'circle k': 'circlek', 'lietuvos paštas': 'post', paštas: 'post', 'lt post': 'post', kesko: 'senukai', moki: 'senukai' };
/** A round or square mark with the first letter of the name, where nobody has drawn the real one. */
const unknown = (name: string, ink: string): Emblem => ({ wide: 1, draw: (g, w, h) => { field(ink, 0.22)(g, w, h); write(g, (name.match(/[\p{L}\d]/u)?.[0] ?? '•').toUpperCase(), w * 0.2, h * 0.2, w * 0.6, h * 0.6, light(ink) ? '#2a2c2e' : '#ffffff', 'heavy', false); } });
const light = (c: string) => { const n = parseInt(c.slice(1), 16); return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) > 165; };
export const emblem = (name: string | undefined, lines: Row[] = []): Emblem | null => { if (!name) return null; const k = name.toLowerCase().trim(); return EMBLEMS[k] ?? EMBLEMS[ALSO[k] ?? ''] ?? unknown(lines[0]?.[0] ?? name, lines[0]?.[1] ?? '#3a6ea5'); };

/** What hangs on a notice board. From the saddle one makes out papers, a map and pictures, but no word on them. */
function notices(g: G, w: number, h: number, rim: number, sort: number, seed: number, bg?: string): void {
  let n = Math.imul(seed + 7, 2654435761) >>> 0; const r = () => ((n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296), pick = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)]!;
  const fill = (x: number, y: number, a: number, b: number, c: string) => { g.fillStyle = c; g.fillRect(x, y, a, b); };
  /** Words too small to read: grey lines of uneven length. */
  const text = (x: number, y: number, a: number, b: number, line: number, c = '#8b8d8e') => { for (let v = y; v + line * 0.5 < y + b; v += line) fill(x, v, a * (r() < 0.2 ? 0.35 + r() * 0.4 : 0.86 + r() * 0.14), line * 0.42, c); };
  const photo = (x: number, y: number, a: number, b: number) => {
    const sky = g.createLinearGradient(0, y, 0, y + b * 0.6), dusk = r() < 0.3; sky.addColorStop(0, dusk ? '#c98f63' : '#7fa9cf'); sky.addColorStop(1, dusk ? '#ecd0a4' : '#d5e3ea'); g.fillStyle = sky; g.fillRect(x, y, a, b);
    g.save(); g.beginPath(); g.rect(x, y, a, b); g.clip(); const low = y + b * (0.5 + r() * 0.12);
    for (let k = 0; k < 9; k++) disc(g, x + (a * (k + r())) / 9, low, b * (0.09 + r() * 0.12), pick(['#3c5a37', '#2f4a30', '#55703f', '#486640']));
    fill(x, low, a, b, pick(['#7d8f4d', '#5d7f95', '#a39a62'])); if (r() < 0.6) { const u = x + a * (0.2 + r() * 0.5), t = b * 0.2; fill(u, low - t, t * 1.5, t * 1.25, pick(['#e2d7bd', '#b9785a', '#d8dad8'])); path(g, [[u - t * 0.15, low - t], [u + t * 0.75, low - t * 1.7], [u + t * 1.65, low - t]]); g.fillStyle = '#7a3f34'; g.fill(); }
    g.restore();
  };
  const paper = (x: number, y: number, a: number, b: number) => {
    g.save(); g.translate(x + a / 2, y + b / 2); g.rotate((r() - 0.5) * 0.07); g.translate(-a / 2, -b / 2); g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(a * 0.03, b * 0.03, a, b);
    fill(0, 0, a, b, pick(['#f7f7f3', '#f7f7f3', '#f2efe2', '#f6eda6', '#f3d3cf', '#d4e6f0', '#dcecc9'])); const head = b * (0.08 + r() * 0.08), m = a * 0.1; fill(m, m, a - 2 * m, head, pick(['#26282a', '#26282a', '#a92f2a', '#24508c', '#2d6b3e'])); let y0 = m + head * 1.6;
    if (r() < 0.35) { photo(m, y0, a - 2 * m, b * 0.36); y0 += b * 0.41; } text(m, y0, a - 2 * m, b - y0 - m, b * 0.055);
    disc(g, a / 2, b * 0.025, a * 0.035, pick(['#c23a30', '#3a62a8', '#d9b22c'])); g.restore();
  };
  if (sort === 1) { // the country round about: woods, fields, water, roads, and a red dot where one stands
    fill(-rim, -rim, w + 2 * rim, h + 2 * rim, bg ?? '#e9e4cf'); const top = h * 0.13, right = w * 0.7, m = h * 0.04; fill(-rim, -rim, w + 2 * rim, top + rim, '#33583f'); fill(m * 1.5, top * 0.32, w * 0.44, top * 0.36, '#eef0e6'); g.save(); g.beginPath(); g.rect(m, top + m, right - m, h - top - 2 * m); g.clip(); fill(0, 0, w, h, '#eee7c6');
    for (let k = 0; k < 12; k++) { const x = r() * right, y = top + r() * (h - top), q = h * (0.07 + r() * 0.13); g.fillStyle = k % 4 ? '#a9c78f' : '#c4d8a4'; g.beginPath(); for (let j = 0; j < 9; j++) { const a = (j / 9) * 6.283, d = q * (0.7 + r() * 0.6); g.lineTo(x + Math.cos(a) * d * 1.3, y + Math.sin(a) * d); } g.fill(); }
    const way = (c: string, t: number, x0: number, y0: number, x1: number, y1: number, b: number) => { g.strokeStyle = c; g.lineWidth = t; g.beginPath(); g.moveTo(x0, y0); g.bezierCurveTo(x0 + (x1 - x0) * 0.3, y0 + b, x0 + (x1 - x0) * 0.7, y1 - b, x1, y1); g.stroke(); };
    way('#7fb2d3', h * 0.022, 0, h * (0.3 + r() * 0.3), right, h * (0.5 + r() * 0.4), h * 0.3); for (let k = 0; k < 4; k++) { const y0 = h * (0.2 + r() * 0.7), y1 = h * (0.2 + r() * 0.7), b = (r() - 0.5) * h * 0.4; way('#8f8a7c', h * 0.022, 0, y0, right, y1, b); way(k ? '#ffffff' : '#f2c94c', h * 0.013, 0, y0, right, y1, b); }
    way('#8f8a7c', h * 0.02, right * 0.4, 0, right * 0.55, h, h * 0.1); way('#ffffff', h * 0.012, right * 0.4, 0, right * 0.55, h, h * 0.1); disc(g, right * 0.47, h * 0.56, h * 0.028, '#ffffff'); disc(g, right * 0.47, h * 0.56, h * 0.021, '#d2281f'); g.restore();
    for (let k = 0; k < 6; k++) { const y = top + m * 1.6 + k * h * 0.058; fill(right + m, y, h * 0.05, h * 0.034, ['#a9c78f', '#7fb2d3', '#f2c94c', '#d2281f', '#eee7c6', '#8f8a7c'][k]!); fill(right + m + h * 0.075, y + h * 0.007, w * 0.13 * (0.6 + r() * 0.4), h * 0.018, '#6d6f6e'); }
    photo(right + m, h * 0.55, w - right - 2 * m, h * 0.2); text(right + m, h * 0.79, w - right - 2 * m, h * 0.17, h * 0.035); return;
  }
  if (sort === 2) { // printed in one piece: pictures with what is told about them
    fill(-rim, -rim, w + 2 * rim, h + 2 * rim, bg ?? '#f1efe6'); const c = pick(['#7a2f2a', '#2c5a7d', '#4b6a3a']), m = h * 0.05; fill(-rim, -rim, w + 2 * rim, h * 0.03 + rim, c); fill(m, h * 0.075, w * 0.52, h * 0.06, c);
    photo(m, h * 0.19, w * 0.42, h * 0.38); photo(w * 0.53, h * 0.075, w * 0.47 - m, h * 0.33); photo(w * 0.53, h * 0.45, w * 0.22, h * 0.24); photo(w * 0.77, h * 0.45, w * 0.23 - m, h * 0.24); text(m, h * 0.63, w * 0.42, h * 0.31, h * 0.036); text(w * 0.53, h * 0.74, w * 0.47 - m, h * 0.2, h * 0.036); return;
  }
  const back = bg ?? (sort === 3 ? '#c9c4b4' : '#8a6a48'); fill(-rim, -rim, w + 2 * rim, h + 2 * rim, back); // cork or boards, papers pinned to it
  for (let k = 1; sort === 0 && k < 7; k++) fill(-rim, (h * k) / 7, w + 2 * rim, h * 0.008, 'rgba(0,0,0,0.3)');
  if (sort === 3) { fill(-rim, -rim, w + 2 * rim, h * 0.15 + rim, '#2d4f7c'); write(g, 'SKELBIMAI', w * 0.2, h * 0.035, w * 0.6, h * 0.08, '#f4f5f5', 'bold', false); }
  const y0 = sort === 3 ? h * 0.19 : h * 0.06; for (let x = w * 0.04; x < w * 0.9; ) { let y = y0 + r() * h * 0.03; const a = h * (0.24 + r() * 0.08); while (y < h * 0.8) { const b = a * (r() < 0.3 ? 0.72 : 1.38); if (y + b > h * 0.985 || x + a > w * 0.99) break; if (r() < 0.86) paper(x, y, a, b); y += b + h * (0.02 + r() * 0.03); } x += a + w * (0.012 + r() * 0.02); }
}

/** Paints one sign into a box of w x h. Its colour runs `rim` farther out on every side, so that nothing foreign shines in from its neighbours. */
export function paint(g: G, w: number, h: number, rim: number, { kind = 'board', lines = [], bg, logo, font = 'bold', stripe, prices, sort = 0 }: Look): void {
  if (kind === 'notice') return notices(g, w, h, rim, sort, Math.round(w * 31 + h * 17), bg);
  const mark = emblem(logo, lines), loose = kind === 'letters', back = bg ?? mark?.bg ?? (lines.some((l) => light(l[1])) ? '#2f4a6a' : '#efefea');
  let x = 0, y = 0, W = w, H = h;
  if (loose) { const c = lines[0]?.[1] ?? mark?.ink ?? '#808080'; g.globalAlpha = 0.03; g.fillStyle = c; g.fillRect(-rim, -rim, w + 2 * rim, h + 2 * rim); g.globalAlpha = 1; } // see-through, but of the colour of the letters
  else { g.fillStyle = back; g.fillRect(-rim, -rim, w + 2 * rim, h + 2 * rim); }
  if (stripe) {
    const [c, where, share] = stripe, sw = w * share, sh = h * share; g.fillStyle = c;
    if (where === 'left') { g.fillRect(-rim, -rim, sw + rim, h + 2 * rim); x += sw; W -= sw; } else if (where === 'right') { g.fillRect(w - sw, -rim, sw + rim, h + 2 * rim); W -= sw; }
    else if (where === 'top') { g.fillRect(-rim, -rim, w + 2 * rim, sh + rim); y += sh; H -= sh; } else { g.fillRect(-rim, h - sh, w + 2 * rim, sh + rim); H -= sh; }
  }
  if (prices) {
    const top = H * 0.3, m = W * 0.07, n = FUELS.length, one = (H - top - m) / n; g.fillStyle = '#f1f3f3'; g.fillRect(x + m * 0.4, y + top - m * 0.4, W - m * 0.8, H - top);
    FUELS.forEach(([fuel, price], k) => {
      const v = y + top + k * one, high = one * 0.82; g.fillStyle = FIELD; g.fillRect(x + m, v, W - 2 * m, high);
      write(g, fuel, x + m * 1.6, v + high * 0.24, W * 0.24, high * 0.52, '#eef2f4', 'bold', false); write(g, price, x + W * 0.38, v + high * 0.2, W * 0.5, high * 0.6, '#ffc861', 'bold', false);
    });
    H = top - m * 0.4;
  }
  if (!loose) { const m = Math.min(W, H) * (kind === 'totem' ? 0.1 : 0.12); x += m; y += m; W -= 2 * m; H -= 2 * m; }
  const rows = lines.filter((l) => l[0].trim() && !(mark?.says?.test(l[0].trim()) ?? false));
  if (mark) {
    const put = (px: number, py: number, pw: number, ph: number) => { const k = Math.min(pw / mark.wide, ph); g.save(); g.translate(px + (pw - k * mark.wide) / 2, py + (ph - k) / 2); mark.draw(g, k * mark.wide, k); g.restore(); };
    if (!rows.length) return put(x, y, W, H);
    if (W / H > 1.5) { const p = Math.min(H * mark.wide, W * 0.42), gap = Math.min(H * 0.22, W * 0.04); put(mark.after ? x + W - p : x, y, p, H); if (!mark.after) x += p + gap; W -= p + gap; } else { const p = Math.min(H * 0.5, W / mark.wide), gap = H * 0.05; put(x, y, W, p); y += p + gap; H -= p + gap; }
  }
  const sum = rows.reduce((s, l) => s + (l[2] || 1), 0), gap = rows.length > 1 ? 0.2 : 0, one = H / (sum * (1 + gap) - gap * (rows.at(-1)?.[2] || 1)), f: Font = mark?.font && font === 'bold' ? mark.font : font;
  for (const [text, colour, size = 1] of rows) { write(g, text, x, y, W, one * size, colour, f, loose || rows.length === 1, 'center', mark?.tints && /^maxima\b/i.test(text) ? mark.tints : {}); y += one * size * (1 + gap); }
}

/** Paints all of them. */
export function picture(signs: NameSign[], half: boolean): { map: THREE.Texture; uv: (i: number) => [number, number, number, number] } {
  const { cells, W, H } = room(signs.map(([, , , w, h, , far]) => [w, h, far] as const), half), [c, g] = canvas(W, H), rim = half ? RIM / 2 : RIM;
  signs.forEach(([, , , , , , , look], i) => { const q = cells[i]!; g.save(); g.translate(q.x, q.y); g.beginPath(); g.rect(-rim, -rim, q.w + 2 * rim, q.h + 2 * rim); g.clip(); paint(g, q.w, q.h, rim, look); g.restore(); });
  return { map: canvasTexture(c, true), uv: (i) => { const q = cells[i]!; return [q.x / W, 1 - (q.y + q.h) / H, (q.x + q.w) / W, 1 - q.y / H]; } };
}

// ---------------------------------------------------------------- shapes

const STEEL = hex('#7d8285'), times = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k], PAPER: RGB = [0.92, 0.92, 0.92];
/** Height of the wall at a point just behind the sign, and whether the slab of a flat roof reaches out over it; or null if it hangs on no house. */
export type Behind = (e: number, n: number) => { top: number; slab: boolean } | null;
/** How much lower a name must hang so that it stays under such a slab, if it would stick through it. */
export const lowered = (up: number, high: number, wall: number): number => (up < wall - 0.05 && up + high > wall - 0.12 && wall - 0.12 - high > 1.7 ? up + high - wall + 0.12 : 0);

export function nameSign({ boards, letters, paint: solid, metal }: Pots, [e, n, noted, w, h, face, , look]: NameSign, [u0, v0, u1, v1]: [number, number, number, number], heightAt: (e: number, n: number) => number, behind: Behind): void {
  const kind = look.kind ?? 'board', a = (face * Math.PI) / 180, y = heightAt(e, n), f = Frame.facing(e, n, y, Math.sin(a), Math.cos(a)), house = look.wall ? behind(e - Math.sin(a) * 0.8, n - Math.cos(a) * 0.8) : null, l = -w / 2, r = w / 2, up = noted - (house?.slab ? lowered(noted, h, house.top - y) : 0), top = up + h, bg = hex(look.bg ?? emblem(look.logo, look.lines)?.bg ?? '#d8d8d2');
  const print = (b: Buf, g: Frame, z: number, c: RGB) => b.poly([g.p(l, up, z), g.p(r, up, z), g.p(r, top, z), g.p(l, top, z)], g.w, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], c);
  const turned = new Frame(f.o, [-f.u[0], 0, -f.u[2]], f.v), leg = (u: number, z: number, from: number, to: number, t = 0.035) => box(metal, f, u - t, u + t, from, to, z - t, z + t, STEEL, 'd');
  const roof = house?.top ?? null, over = roof !== null && y + top > roof + 0.12;
  if (kind === 'letters') {
    if (look.strip) box(solid, f, l - 0.5, r + 0.5, up - 0.08, top + 0.08, -0.05, 0.02, bg);
    // Cut out of something thick: the same picture a few times, one behind the other, the edges in shade.
    const deep = Math.max(0.05, Math.min(0.16, h * 0.13)), N = 5;
    for (let k = 0; k < N; k++) print(letters, f, 0.03 + (deep * k) / (N - 1), k === N - 1 ? PAPER : times(PAPER, 0.34 + k * 0.05));
    if (over || !look.wall) {
      const foot = over ? roof! - y - 0.1 : -0.3, count = Math.max(2, Math.ceil(w / 2.2) + 1);
      for (const v of [0.22, 0.78]) box(metal, f, l + 0.05, r - 0.05, up + h * v - 0.02, up + h * v + 0.02, -0.03, 0.02, STEEL);
      for (let k = 0; k < count; k++) { const u = l + 0.12 + ((w - 0.24) * k) / (count - 1); leg(u, -0.04, foot, up + h * 0.8, 0.022); if (over) tube(metal, [f.p(u, up + h * 0.7, -0.05), f.p(u, foot, -0.75)], 0.018, 5, STEEL); }
    }
    return;
  }
  if (kind === 'banner') {
    // Cloth, a little loose between its corners.
    const N = 8, M = 2, z = (i: number, j: number) => 0.03 + 0.035 * Math.sin((i / N) * 9 + up * 7) * Math.sin((i / N) * Math.PI) + (j === 1 ? 0.03 * Math.sin((i / N) * 5 + w) : 0);
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
      const at = (p: number, q: number) => f.p(l + (w * p) / N, up + (h * q) / M, z(p, q)), pts = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], uv = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([p, q]): P2 => [u0 + ((u1 - u0) * p!) / N, v0 + ((v1 - v0) * q!) / M]), lean = (z(i, 1) - z(i + 1, 1)) / (w / N), k = Math.hypot(1, lean), nor: [number, number, number] = [(f.w[0] + f.u[0] * lean) / k, 0, (f.w[2] + f.u[2] * lean) / k];
      boards.poly(pts, nor, uv, PAPER); solid.poly([...pts].reverse(), [-nor[0], 0, -nor[2]], uv, times(bg, 0.7));
    }
    if (!look.wall) for (const u of [l - 0.05, r + 0.05]) tube(metal, [f.p(u, -0.3, 0), f.p(u, top + 0.06, 0)], 0.026, 7, STEEL, true);
    return;
  }
  if (kind === 'totem') {
    const d = Math.max(0.1, Math.min(0.28, w * 0.14)); box(solid, f, l - 0.03, r + 0.03, up - 0.3, top + 0.03, -d, d, times(bg, 0.72), 'fb');
    for (const g of look.one ? [f] : [f, turned]) { print(boards, g, d + 0.004, PAPER); for (const [p, q, s, t] of [[l - 0.03, l, up - 0.3, top + 0.03], [r, r + 0.03, up - 0.3, top + 0.03], [l, r, top, top + 0.03], [l, r, up - 0.3, up]] as const) solid.poly([g.p(p, s, d), g.p(q, s, d), g.p(q, t, d), g.p(p, t, d)], g.w, [[0, 0], [1, 0], [1, 1], [0, 1]], times(bg, 0.72)); }
    return;
  }
  if (kind === 'notice') {
    // Two posts and a frame round it: of wood under a small roof, or of steel.
    const wood = (look.sort ?? 0) < 2, c = hex(wood ? '#5b4532' : '#6d7376'), t = wood ? 0.05 : 0.035, d = 0.05, foot = [l - t, r + t] as const, high = top + (wood ? 0.16 : 0.04);
    for (const u of foot) box(solid, f, u - t, u + t, -0.4, high, -d, d, c, 'd'); for (const [a0, a1, b0, b1] of [[l, r, up - t, up + 0.01], [l, r, top - 0.01, top + t]] as const) box(solid, f, a0, a1, b0, b1, -d * 0.8, d * 0.9, c, 'lr');
    box(solid, f, l, r, up, top, -0.025, 0.008, times(c, 0.8), 'lrtd'); print(boards, f, 0.012, PAPER);
    if (wood) for (const k of [-1, 1]) { const g = new Frame(f.p(0, high + 0.16, 0), k > 0 ? f.u : [-f.u[0], 0, -f.u[2]], [-f.w[0] * k * 0.86, 0.5, -f.w[2] * k * 0.86]); box(solid, g, l - 0.2, r + 0.2, -0.36, 0, 0, 0.03, times(c, 0.75)); }
    return;
  }
  // A board with a rim, its back plain; on posts where nothing else can hold it.
  const d = w * h > 3 ? 0.09 : 0.05, t = Math.min(0.035, Math.min(w, h) * 0.05), c = light(look.bg ?? '#ffffff') ? times(bg, 0.55) : times(bg, 1.25);
  box(solid, f, l - t, r + t, up - t, top + t, 0, d, c); print(boards, f, d + 0.004, PAPER);
  if (over) for (const u of [l + w * 0.15, r - w * 0.15]) { leg(u, -0.03, roof! - y - 0.1, top - h * 0.1, 0.025); tube(metal, [f.p(u, top - h * 0.2, -0.04), f.p(u, roof! - y - 0.05, -0.7)], 0.018, 5, STEEL); }
  if (kind === 'post' || (!look.wall && up > 0.25)) for (const u of w > (MAP.wild && kind === 'post' ? 1.7 : 0.95) ? [l + Math.min(0.25, w * 0.12), r - Math.min(0.25, w * 0.12)] : [0]) leg(u, -0.036, -0.4, top - 0.03, h * w > 2 ? 0.045 : 0.032);
}
