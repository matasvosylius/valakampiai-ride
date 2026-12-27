/**
 * What stands along a country road: signs with the names of places, guard rails, power lines, a water tower and a mast.
 * Where each of them stands is worked out by tools/ruda/roadside.py.
 */
import { Frame, box, hex, seeded, tube, type Buf, type RGB } from './buildings';
import type { WorldContext } from './types';

type P2 = [number, number]; // east, north
type V3 = [number, number, number];

const STEEL = hex('#8b8f90'), GALV = hex('#a3a7a8'), CONCRETE = hex('#a29d92'), WIRE = hex('#2b2d2e'), GLASS = hex('#5a3420'), PINE = hex('#4b4038'), WHITE = hex('#e6e6e2');

// ---------------------------------------------------------------- sign faces

/** Draws one face in a cell of its own: name, place in the picture and size, all in points. */
type Slot = (key: string, x: number, y: number, w: number, h: number, draw: () => void) => void;
/** Size of a plate in metres, see `sizeOfPlate`. */
export type PlateSize = [shape: 'square' | 'plate' | 'disc' | 'warning' | 'left' | 'right', w: number, h: number];

const WARNINGS = ['side left', 'side right', 'side both', 'crossroads', 'bend left', 'bend right', 'bends', 'deer', 'narrow', 'bumpy'] as const;

export function sizeOfPlate(key: string): PlateSize {
  if (key.startsWith('town:') || key.startsWith('end:')) return ['plate', 1.4, 0.7];
  if (key.startsWith('dir:')) return [key.startsWith('dir:l') ? 'left' : key.startsWith('dir:r') ? 'right' : 'plate', 1.5, 0.33];
  if (key.startsWith('km:')) return ['plate', 0.42, 0.3];
  if (key.startsWith('chevron')) return ['plate', 0.6, 0.6];
  if (key.startsWith('brown:')) return ['plate', 1.25, 0.32];
  if (key.startsWith('board:')) return ['plate', 2.1, 0.12 + 0.42 * key.split('|').length];
  if (key === 'parking') return ['square', 0.6, 0.6];
  if (key === 'living') return ['plate', 0.9, 0.6];
  if (key === 'white plate' || key === 'blue plate') return ['plate', 0.6, 0.2];
  return (WARNINGS as readonly string[]).includes(key) ? ['warning', 0.9, 0.9] : ['disc', 0.7, 0.7];
}

/** The faces that only this kind of road needs, below the usual ones: `y0` is where they may start, `keys` what stands anywhere. Returns where they end. */
export function countrySigns(g: CanvasRenderingContext2D, slot: Slot, keys: string[], y0: number): number {
  const RED = '#a30f15', BLUE = '#06367a', PALE = '#eceeee', INK = '#111';
  let x = 0, y = y0, row = 0;
  /** The next free place, from left to right and then down. */
  const put = (key: string, w: number, h: number, draw: () => void) => {
    if (x + w > 2048) { x = 0; y += row; row = 0; }
    slot(key, x, y, w, h, draw);
    x += w; row = Math.max(row, h);
  };
  const fitted = (text: string, cx: number, cy: number, wide: number, px: number, font = 'bold') => {
    g.textAlign = 'center'; g.textBaseline = 'middle';
    do g.font = `${font} ${px}px Arial, Helvetica, sans-serif`; while (g.measureText(text).width > wide && --px > 14);
    g.fillText(text, cx, cy);
  };
  const warning = (draw: () => void) => {
    g.fillStyle = RED; g.fillRect(0, 0, 256, 256);
    g.fillStyle = g.strokeStyle = PALE; g.lineJoin = 'round'; g.lineWidth = 10;
    g.beginPath(); for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + (i * Math.PI * 2) / 3; g[i ? 'lineTo' : 'moveTo'](128 + Math.cos(a) * 84, 161 + Math.sin(a) * 84); } g.closePath(); g.fill(); g.stroke();
    g.fillStyle = g.strokeStyle = INK; g.lineCap = 'butt';
    draw();
  };
  const stroke = (w: number, ...p: number[]) => { g.lineWidth = w; g.beginPath(); g.moveTo(p[0]!, p[1]!); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i]!, p[i + 1]!); g.stroke(); };
  const arrow = (px: number, py: number, dx: number, dy: number, s: number) => { g.beginPath(); g.moveTo(px + dx * s, py + dy * s); g.lineTo(px - dy * s * 0.75, py + dx * s * 0.75); g.lineTo(px + dy * s * 0.75, py - dx * s * 0.75); g.closePath(); g.fill(); };
  const pictures: Record<(typeof WARNINGS)[number], () => void> = {
    'side left': () => { stroke(20, 134, 212, 134, 108); stroke(10, 134, 168, 98, 168); },
    'side right': () => { stroke(20, 122, 212, 122, 108); stroke(10, 122, 168, 158, 168); },
    'side both': () => { stroke(20, 128, 212, 128, 108); stroke(10, 92, 170, 164, 170); },
    crossroads: () => { stroke(17, 98, 200, 158, 132); stroke(17, 158, 200, 98, 132); },
    'bend left': () => { stroke(15, 146, 212, 146, 172, 112, 146); arrow(112, 146, -0.8, -0.6, 24); },
    'bend right': () => { stroke(15, 110, 212, 110, 172, 144, 146); arrow(144, 146, 0.8, -0.6, 24); },
    bends: () => { stroke(14, 118, 212, 118, 188, 140, 168, 122, 144); arrow(122, 144, -0.5, -0.85, 22); },
    deer: () => {
      g.beginPath(); g.ellipse(126, 164, 32, 13, -0.35, 0, 7); g.fill(); // leaping to the left
      g.lineCap = 'round'; stroke(10, 100, 158, 88, 130); g.beginPath(); g.ellipse(82, 127, 12, 6, 0.35, 0, 7); g.fill();
      stroke(3.5, 90, 124, 98, 104, 92, 96); stroke(3.5, 97, 108, 106, 102);
      stroke(6, 102, 172, 84, 184, 72, 176); stroke(6, 108, 176, 96, 196); stroke(6, 150, 156, 168, 176, 176, 200); stroke(6, 146, 164, 156, 188, 152, 208);
    },
    narrow: () => { stroke(11, 102, 212, 102, 178, 116, 158, 116, 122); stroke(11, 154, 212, 154, 178, 140, 158, 140, 122); },
    bumpy: () => { g.beginPath(); g.ellipse(104, 194, 24, 20, 0, Math.PI, 0); g.fill(); g.beginPath(); g.ellipse(152, 194, 24, 20, 0, Math.PI, 0); g.fill(); g.fillRect(74, 192, 108, 7); },
  };
  for (const w of WARNINGS) put(w, 256, 256, () => warning(pictures[w]));
  for (const n of ['20', '40', '60', '70', '80', '90']) put(n, 256, 256, () => {
    g.fillStyle = RED; g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#f0f0ee'; g.beginPath(); g.arc(128, 128, 97, 0, 7); g.fill();
    g.fillStyle = INK; fitted(n, 128, 134, 170, 124);
  });
  for (const n of ['30', '40', '50', '70']) put(`end ${n}`, 256, 256, () => {
    g.fillStyle = PALE; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = '#5c5e5e'; g.lineWidth = 6; g.beginPath(); g.arc(128, 128, 120, 0, 7); g.stroke();
    g.fillStyle = '#7d8080'; fitted(n, 128, 134, 170, 124);
    g.strokeStyle = '#3a3c3c'; for (let k = -2; k <= 2; k++) stroke(6, 52 + k * 13, 204 + k * 13, 204 + k * 13, 52 + k * 13);
  });
  for (const way of ['left', 'right'] as const) put(`chevron ${way}`, 256, 256, () => {
    g.fillStyle = RED; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = PALE; g.lineJoin = 'miter'; if (way === 'left') { g.translate(256, 0); g.scale(-1, 1); }
    stroke(54, 84, 12, 172, 128, 84, 244);
  });
  x = 0; y += row; row = 0;

  const all = [...new Set(keys)];
  for (const key of all.filter((k) => k.startsWith('town:') || k.startsWith('end:'))) put(key, 512, 256, () => {
    const over = key.startsWith('end:');
    g.fillStyle = INK; g.fillRect(0, 0, 512, 256);
    g.fillStyle = PALE; g.beginPath(); g.roundRect(8, 8, 496, 240, 14); g.fill();
    // Roofs and a church above the name.
    g.fillStyle = INK; g.beginPath(); g.moveTo(96, 132);
    for (const [px, py] of [[96, 100], [120, 80], [144, 100], [144, 92], [176, 92], [176, 66], [208, 66], [208, 98], [226, 98], [226, 62], [240, 22], [254, 62], [254, 84], [292, 84], [292, 104], [306, 104], [334, 78], [362, 104], [362, 88], [404, 88], [404, 132]] as const) g.lineTo(px, py);
    g.closePath(); g.fill();
    fitted(key.slice(key.indexOf(':') + 1), 256, 190, 440, 86);
    if (over) { g.strokeStyle = RED; stroke(26, 16, 244, 496, 12); }
  });
  x = 0; y += row; row = 0;
  for (const key of all.filter((k) => k.startsWith('dir:'))) put(key, 512, 114, () => {
    const [, way, text = '', km] = key.split(':'), k = way === 'l' ? 1 : way === 'r' ? -1 : 0;
    g.fillStyle = PALE; g.fillRect(0, 0, 512, 114);
    g.fillStyle = BLUE;
    if (!k) { g.fillRect(6, 6, 500, 102); }
    else { const p = [[8, 57], [66, 7], [505, 7], [505, 107], [66, 107]].map(([a, b]) => [k > 0 ? a! : 512 - a!, b!]); g.beginPath(); p.forEach(([a, b], i) => g[i ? 'lineTo' : 'moveTo'](a!, b!)); g.closePath(); g.fill(); }
    g.fillStyle = PALE; fitted(text, 256 + k * 22 - (km ? 34 : 0), 60, km ? 330 : 400, 62);
    if (km) { g.textAlign = 'right'; g.font = 'bold 56px Arial, Helvetica, sans-serif'; g.fillText(km, k < 0 ? 446 : 490, 60); }
  });
  for (const key of all.filter((k) => k.startsWith('board:'))) {
    const rows = key.slice(6).split('|'), H = 24 + rows.length * 82;
    put(key, 410, H, () => {
      g.fillStyle = PALE; g.fillRect(0, 0, 410, H); g.fillStyle = BLUE; g.beginPath(); g.roundRect(5, 5, 400, H - 10, 10); g.fill();
      rows.forEach((row, i) => {
        const [way, text = '', km = ''] = row.split(':'), y = 12 + (i + 0.5) * 82, k = way === 'l' ? -1 : 1, x = way === 'l' ? 40 : 370;
        g.fillStyle = g.strokeStyle = PALE; stroke(9, x - k * 22, y, x + k * 6, y); arrow(x + k * 4, y, k, 0, 22);
        fitted(text, way === 'l' ? 210 : 170, y + 3, 230, 44); g.textAlign = 'right'; g.font = 'bold 44px Arial, Helvetica, sans-serif'; g.fillText(km, way === 'l' ? 396 : 334, y + 3);
        if (i && rows[i - 1]![0] !== way) { g.lineWidth = 5; g.beginPath(); g.moveTo(5, y - 41); g.lineTo(405, y - 41); g.stroke(); }
      });
    });
  }
  for (const key of all.filter((k) => k.startsWith('brown:'))) put(key, 512, 114, () => { g.fillStyle = PALE; g.fillRect(0, 0, 512, 114); g.fillStyle = '#5a3417'; g.fillRect(6, 6, 500, 102); g.fillStyle = PALE; fitted(key.slice(6), 256, 60, 460, 58); });
  x = 0; y += row; row = 0;
  // Bans and orders: a red ring, or a blue disc.
  const ring = (draw: () => void) => () => { g.fillStyle = RED; g.fillRect(0, 0, 256, 256); g.fillStyle = '#f0f0ee'; g.beginPath(); g.arc(128, 128, 97, 0, 7); g.fill(); g.fillStyle = g.strokeStyle = INK; g.lineCap = 'butt'; draw(); };
  const discs: Record<string, () => void> = {
    'no trucks': ring(() => { g.fillRect(58, 92, 88, 56); g.fillRect(150, 106, 40, 42); for (const cx of [84, 124, 170]) { g.beginPath(); g.arc(cx, 156, 13, 0, 7); g.fill(); } }),
    'no overtaking': ring(() => { for (const [cx, col] of [[98, RED], [158, INK]] as const) { g.fillStyle = col; g.fillRect(cx - 25, 116, 50, 34); g.fillRect(cx - 18, 96, 36, 22); g.fillRect(cx - 24, 148, 12, 14); g.fillRect(cx + 12, 148, 12, 14); } }),
    30: ring(() => fitted('30', 128, 134, 170, 124)),
    'no cars': ring(() => { g.beginPath(); g.moveTo(70, 158); g.lineTo(70, 128); g.lineTo(90, 122); g.lineTo(104, 98); g.lineTo(152, 98); g.lineTo(168, 122); g.lineTo(186, 128); g.lineTo(186, 158); g.closePath(); g.fill(); for (const cx of [96, 160]) { g.beginPath(); g.arc(cx, 160, 15, 0, 7); g.fill(); } g.fillStyle = '#f0f0ee'; g.fillRect(106, 105, 19, 17); g.fillRect(131, 105, 18, 17); }),
    parking: () => { g.fillStyle = BLUE; g.fillRect(0, 0, 256, 256); g.strokeStyle = PALE; g.lineWidth = 6; g.strokeRect(9, 9, 238, 238); g.fillStyle = PALE; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 196px Arial, Helvetica, sans-serif'; g.fillText('P', 132, 140); },
    'cycle path': () => {
      g.fillStyle = PALE; g.fillRect(0, 0, 256, 256); g.fillStyle = BLUE; g.beginPath(); g.arc(128, 128, 122, 0, 7); g.fill(); g.strokeStyle = PALE; g.lineWidth = 8;
      for (const cx of [84, 172]) { g.beginPath(); g.arc(cx, 150, 32, 0, 7); g.stroke(); }
      stroke(8, 84, 150, 108, 104, 154, 104, 172, 150); stroke(8, 108, 104, 128, 150, 154, 104, 148, 84, 164, 84); stroke(8, 84, 150, 128, 150);
    },
  };
  for (const key of all.filter((k) => k in discs)) put(key, 256, 256, discs[key]!);
  if (all.includes('living')) put('living', 384, 256, () => {
    // A house, a car, a child with a ball: a street where people walk and play.
    g.fillStyle = BLUE; g.fillRect(0, 0, 384, 256); g.strokeStyle = PALE; g.lineWidth = 6; g.strokeRect(9, 9, 366, 238); g.fillStyle = PALE;
    g.beginPath(); g.moveTo(236, 118); g.lineTo(236, 74); g.lineTo(290, 34); g.lineTo(344, 74); g.lineTo(344, 118); g.closePath(); g.fill(); g.fillRect(236, 158, 104, 34); g.fillRect(256, 136, 62, 24); for (const cx of [258, 318]) { g.beginPath(); g.arc(cx, 196, 12, 0, 7); g.fill(); }
    for (const [cx, k] of [[96, 1], [172, 0.62]] as const) { g.beginPath(); g.arc(cx, 212 - 150 * k, 17 * k, 0, 7); g.fill(); g.lineCap = 'round'; stroke(24 * k, cx, 212 - 118 * k, cx, 212 - 70 * k); stroke(11 * k, cx, 212 - 70 * k, cx - 22 * k, 212); stroke(11 * k, cx, 212 - 70 * k, cx + 22 * k, 212); stroke(9 * k, cx, 212 - 116 * k, cx - 34 * k, 212 - 84 * k); stroke(9 * k, cx, 212 - 116 * k, cx + 34 * k, 212 - 96 * k); }
    g.beginPath(); g.arc(212, 206, 9, 0, 7); g.fill();
  });
  for (const [key, back, ink] of [['white plate', PALE, '#3a3c3e'], ['blue plate', BLUE, PALE]] as const) if (all.includes(key)) put(key, 192, 64, () => { g.fillStyle = back; g.fillRect(0, 0, 192, 64); g.fillStyle = ink; g.fillRect(22, 26, 148, 13); });
  x = 0; y += row; row = 0;
  for (const key of all.filter((k) => k.startsWith('km:'))) put(key, 128, 92, () => { g.fillStyle = PALE; g.fillRect(0, 0, 128, 92); g.fillStyle = BLUE; g.fillRect(4, 4, 120, 84); g.fillStyle = PALE; fitted(key.slice(3), 64, 49, 108, 62); });
  return y + row;
}

// ---------------------------------------------------------------- power lines

/** The poles of one line and the wires between them. `kv`: thousands of volts, `cables`: how many wires it has. */
export function powerLine(ctx: WorldContext, metal: Buf, solid: Buf, cable: Buf, [kv, cables, row]: [number, number, P2[]]): void {
  const TOP = kv >= 100 ? 27 : kv >= 30 ? 16.5 : 10, double = cables > 3;
  const hang = row.map((p, i) => {
    const a = row[Math.max(0, i - 1)]!, b = row[Math.min(row.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, t: P2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    const y = ctx.heightAt(p[0], p[1]), f = Frame.facing(p[0], p[1], y, t[0], t[1]);
    /** Where the wires hang: [height, metres to the side]. */
    const at: P2[] = kv >= 100 ? (double ? [17.5, 21, 24.5].flatMap((v, k): P2[] => [-1, 1].map((s): P2 => [v, s * [3.6, 4.6, 3.2][k]!])) : [[17.5, -4], [17.5, 4], [21.5, 3]])
      : kv >= 30 ? [[12.2, -2.1], [12.2, 2.1], [14.8, 1.6]] : [[9.6, -0.7], [9.6, 0.7], [10.15, 0]];
    if (kv >= 100) {
      const half = (v: number) => (v < 16 ? 2.1 - (v / 16) * 1.45 : 0.65 - ((v - 16) / (TOP - 16)) * 0.5), bar = (u0: number, v0: number, w0: number, u1: number, v1: number, w1: number, r: number) => tube(metal, [f.p(u0, v0, w0), f.p(u1, v1, w1)], r, 4, STEEL);
      const levels = [-0.4, 3.6, 7, 10, 12.7, 15, 17.5, 19.2, 21, 22.8, 24.5, TOP];
      for (let k = 0; k + 1 < levels.length; k++) {
        const v0 = levels[k]!, v1 = levels[k + 1]!, h0 = half(v0), h1 = half(v1);
        for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
          const x2 = -z, z2 = x; // the next corner round
          bar(x * h0, v0, z * h0, x * h1, v1, z * h1, 0.07);
          bar(x * h0, v0, z * h0, x2 * h1, v1, z2 * h1, 0.035);
          bar(x2 * h0, v0, z2 * h0, x * h1, v1, z * h1, 0.035);
          bar(x * h1, v1, z * h1, x2 * h1, v1, z2 * h1, 0.03);
        }
      }
      for (const [v, u] of at) { const k = Math.sign(u), h = half(v); for (const z of [-1, 1]) { bar(k * h, v, z * h, u, v + 0.05, 0, 0.045); bar(k * h, v + 1.5, z * h * 0.9, u, v + 0.05, 0, 0.035); } bar(u, v, 0, u, v - 1.5, 0, 0.055); }
      return [f.p(0, TOP, 0), ...at.map(([v, u]) => f.p(u, v - 1.5, 0))];
    }
    if (kv >= 30) {
      // A round pole of spun concrete with three steel arms.
      tube(solid, [f.p(0, -0.4, 0), f.p(0, TOP * 0.55, 0), f.p(0, TOP, 0)], [0.27, 0.22, 0.16], 9, CONCRETE, true);
      for (const [v, u] of at) { tube(solid, [f.p(0, v + 0.35, 0), f.p(u, v, 0)], 0.05, 5, STEEL); tube(solid, [f.p(u, v, 0), f.p(u, v - 0.75, 0)], 0.05, 6, GLASS); }
      return [f.p(0, TOP, 0), ...at.map(([v, u]) => f.p(u, v - 0.75, 0))];
    }
    tube(solid, [f.p(0, -0.4, 0), f.p(0, TOP, 0)], [0.16, 0.1], 8, CONCRETE, true);
    box(solid, f, -0.8, 0.8, 9.3, 9.38, -0.05, 0.05, STEEL);
    for (const [v, u] of at) tube(solid, [f.p(u, v - 0.2, 0), f.p(u, v, 0)], [0.05, 0.03], 6, GLASS, true);
    return at.map(([v, u]) => f.p(u, v, 0));
  });
  for (let i = 0; i + 1 < hang.length; i++) hang[i]!.forEach((p, k) => {
    const q = hang[i + 1]![k]!, l = Math.hypot(q[0] - p[0], q[2] - p[2]), guard = kv >= 30 && !k, sag = Math.min(guard ? 3.5 : 5.5, l * l * (guard ? 4e-5 : 6e-5)), n = 16;
    tube(cable, Array.from({ length: n + 1 }, (_, j): V3 => { const u = j / n; return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u - 4 * sag * u * (1 - u), p[2] + (q[2] - p[2]) * u]; }), guard ? 0.014 : 0.02, 3, WIRE);
  });
}

// ---------------------------------------------------------------- guard rails

/** A wave of steel on posts, `line` along its middle. It faces the road, wherever that is. */
export function guardRail(ctx: WorldContext, metal: Buf, line: P2[]): void {
  const run = [0]; line.forEach((q, k) => { if (k) run.push(run[k - 1]! + Math.hypot(q[0] - line[k - 1]![0], q[1] - line[k - 1]![1])); });
  const total = run.at(-1)!, n = Math.max(1, Math.round(total / 2)), on = (d: number): P2 => { let k = 1; while (k < run.length - 1 && run[k]! < d) k++; const a = line[k - 1]!, b = line[k]!, t = (d - run[k - 1]!) / (run[k]! - run[k - 1]! || 1); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
  const { data } = ctx.route, mid = on(total / 2);
  let to: P2 = mid, least = Infinity;
  data.x.forEach((x, i) => { const d = Math.hypot(x - mid[0], data.n[i]! - mid[1]); if (d < least) { least = d; to = [x, data.n[i]!]; } });
  // The section, from below: metres towards the road, and up.
  const section: P2[] = [[0.02, 0.44], [0.08, 0.49], [0.08, 0.55], [0.02, 0.6], [0.08, 0.65], [0.08, 0.71], [0.02, 0.76]];
  const rows = Array.from({ length: n + 1 }, (_, k) => {
    const p = on((total * k) / n), a = on(Math.max(0, (total * k) / n - 1)), b = on(Math.min(total, (total * k) / n + 1)), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    let nx = -(b[1] - a[1]) / l, nn = (b[0] - a[0]) / l;
    if (nx * (to[0] - mid[0]) + nn * (to[1] - mid[1]) < 0) { nx = -nx; nn = -nn; }
    const y = ctx.heightAt(p[0], p[1]), f = Frame.facing(p[0], p[1], y, nx, nn), low = k === 0 || k === n ? 0.42 : 0; // its ends go down into the ground
    box(metal, f, -0.05, 0.05, -0.4, 0.72 - low, -0.1, -0.02, GALV, 'd');
    return section.map(([w, v]) => f.p(0, v - low, w));
  });
  for (let k = 0; k < n; k++) for (let i = 0; i + 1 < section.length; i++) {
    const a = rows[k]!, b = rows[k + 1]!, q: V3[] = [a[i]!, b[i]!, b[i + 1]!, a[i + 1]!], e = [q[1]![0] - q[0]![0], q[1]![1] - q[0]![1], q[1]![2] - q[0]![2]], h = [q[3]![0] - q[0]![0], q[3]![1] - q[0]![1], q[3]![2] - q[0]![2]];
    const nor: V3 = [e[1]! * h[2]! - e[2]! * h[1]!, e[2]! * h[0]! - e[0]! * h[2]!, e[0]! * h[1]! - e[1]! * h[0]!], l = Math.hypot(...nor) || 1, unit: V3 = [nor[0] / l, nor[1] / l, nor[2] / l], uv: P2[] = [[0, 0], [2, 0], [2, 0.1], [0, 0.1]];
    metal.poly(q, unit, uv, GALV);
    metal.poly([...q].reverse(), [-unit[0], -unit[1], -unit[2]], uv, GALV);
  }
}

/** The lighter rail between the road and a path: a hollow beam on posts four metres apart, one at every point of `line`. */
export function barrier(ctx: WorldContext, metal: Buf, line: P2[]): void {
  const at = line.map((p, k) => {
    const a = line[Math.max(0, k - 1)]!, b = line[Math.min(line.length - 1, k + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, y = ctx.heightAt(p[0], p[1]);
    return { p, y, u: [(b[0] - a[0]) / l, 0, -(b[1] - a[1]) / l] as V3 };
  });
  at.forEach(({ p, y, u }, k) => {
    const f = new Frame([p[0], y, -p[1]], u, [0, 1, 0]), next = at[k + 1], end = !k || !next;
    box(metal, f, -0.05, 0.05, -0.3, 0.6, -0.04, 0.04, GALV, 'td');
    if (end) box(metal, f, -0.06, 0.06, 0.55, 0.72, -0.05, 0.05, GALV);
    if (!next) return;
    const rise = (w: number, v: number, o: typeof next): V3 => [o.p[0] + -o.u[2] * w, o.y + v, -o.p[1] + o.u[0] * w];
    const ring: P2[] = [[-0.05, 0.58], [0.05, 0.58], [0.05, 0.72], [-0.05, 0.72]], me = { p, y, u };
    ring.forEach((q, i) => {
      const r = ring[(i + 1) % 4]!, n: V3 = i % 2 ? [-u[2] * (i === 1 ? 1 : -1), 0, u[0] * (i === 1 ? 1 : -1)] : [0, i ? 1 : -1, 0];
      metal.poly([rise(q[0], q[1], me), rise(q[0], q[1], next), rise(r[0], r[1], next), rise(r[0], r[1], me)], n, [[0, 0], [4, 0], [4, 0.1], [0, 0.1]], GALV);
    });
  });
}

// ---------------------------------------------------------------- tall and single things

/** The steel water tower of a village: a drum on a narrower stem, both filled with water. */
export function waterTower(solid: Buf, f: Frame): void {
  const grey: RGB = hex('#9aa09e');
  tube(solid, [f.p(0, -0.3, 0), f.p(0, 0.5, 0)], 1.6, 14, CONCRETE, true);
  tube(solid, [f.p(0, 0.5, 0), f.p(0, 13.4, 0), f.p(0, 14.6, 0), f.p(0, 19.2, 0), f.p(0, 20.3, 0), f.p(0, 20.5, 0)], [0.62, 0.62, 1.55, 1.55, 0.35, 0.3], 18, grey, true);
  for (const u of [-0.22, 0.22]) tube(solid, [f.p(u, 1, 0.8), f.p(u, 13.4, 0.8), f.p(u, 14.6, 1.72), f.p(u, 19.4, 1.72)], 0.025, 4, STEEL);
  for (let v = 1.4; v < 13.2; v += 0.7) tube(solid, [f.p(-0.22, v, 0.8), f.p(0.22, v, 0.8)], 0.015, 4, STEEL);
}

/** A lattice mast with a few aerials, `high` metres. */
export function mast(metal: Buf, solid: Buf, f: Frame, high = 48): void {
  const n = Math.round(high / 3), half = (v: number) => 1.5 - (v / high) * 1.15, corners = [[-1, -0.58], [1, -0.58], [0, 1.15]] as const;
  for (let k = 0; k < n; k++) {
    const v0 = (high * k) / n, v1 = (high * (k + 1)) / n, h0 = half(v0), h1 = half(v1);
    corners.forEach(([x, z], i) => { const [x2, z2] = corners[(i + 1) % 3]!; tube(metal, [f.p(x * h0, v0, z * h0), f.p(x * h1, v1, z * h1)], 0.06, 4, STEEL); tube(metal, [f.p(x * h0, v0, z * h0), f.p(x2 * h1, v1, z2 * h1)], 0.03, 3, STEEL); tube(metal, [f.p(x * h1, v1, z * h1), f.p(x2 * h1, v1, z2 * h1)], 0.025, 3, STEEL); });
  }
  for (const [v, a] of [[high - 1.5, 0.4], [high - 1.5, 2.5], [high - 1.5, 4.6], [high - 6, 1.2], [high - 6, 3.6]] as const) { const o = f.p(Math.cos(a) * 0.8, v, Math.sin(a) * 0.8), g = Frame.facing(o[0], -o[2], o[1], Math.cos(a) * f.u[0] + Math.sin(a) * f.w[0], -(Math.cos(a) * f.u[2] + Math.sin(a) * f.w[2])); box(solid, g, -0.14, 0.14, -1, 1, 0, 0.12, WHITE); }
}

/** A carved oak post with a little roof, as they stand by Lithuanian roads. `cross`: with a cross on top. */
export function carving(wood: Buf, f: Frame, cross = false, seed = 1, colour = '#7a5b3c'): void {
  const r = seeded(seed), oak: RGB = hex(colour, 0.9 + r() * 0.3), high = 2.9 + r() * 0.7;
  tube(wood, [f.p(0, -0.3, 0), f.p(0, 0.5, 0), f.p(0, 0.6, 0), f.p(0, 1.5, 0), f.p(0, 1.6, 0), f.p(0, high, 0)], [0.24, 0.24, 0.19, 0.2, 0.25, 0.17], 10, oak, true);
  box(wood, f, -0.21, 0.21, high - 0.85, high - 0.1, 0.02, 0.24, PINE);
  for (const k of [-1, 1]) box(wood, new Frame(f.p(k * 0.17, high + 0.06, 0), [f.u[0] * 0.82, -k * 0.57, f.u[2] * 0.82], [f.u[0] * k * 0.57, 0.82, f.u[2] * k * 0.57]), -0.26, 0.26, 0, 0.05, -0.34, 0.34, oak);
  if (cross) { box(wood, f, -0.035, 0.035, high + 0.1, high + 0.85, -0.03, 0.03, oak); box(wood, f, -0.2, 0.2, high + 0.5, high + 0.57, -0.03, 0.03, oak); }
}
