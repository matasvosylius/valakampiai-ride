/** The faces of the signs along a country road, with the names of places. Where each of them stands is worked out by tools/ruda/roadside.py. */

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
  const all = [...new Set(keys)], used = new Set(keys);
  const put = (key: string, w: number, h: number, draw: () => void) => {
    if (!used.has(key)) return; // the picture has room only for what stands beside this road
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
  for (const n of ['10', '20', '40', '60', '70', '80', '90', '10 t']) put(n, 256, 256, () => {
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
  put('no vehicles', 256, 256, () => { g.fillStyle = RED; g.fillRect(0, 0, 256, 256); g.fillStyle = '#f0f0ee'; g.beginPath(); g.arc(128, 128, 97, 0, 7); g.fill(); });
  for (const key of ['end all', 'end overtaking']) put(key, 256, 256, () => {
    g.fillStyle = PALE; g.fillRect(0, 0, 256, 256);
    if (key === 'end overtaking') for (const cx of [84, 172]) { // two cars side by side, seen from behind
      g.fillStyle = '#8d9090'; g.beginPath(); g.moveTo(cx - 34, 160); g.lineTo(cx - 34, 128); g.lineTo(cx - 22, 100); g.lineTo(cx + 22, 100); g.lineTo(cx + 34, 128); g.lineTo(cx + 34, 160); g.closePath(); g.fill();
      g.fillRect(cx - 30, 158, 13, 12); g.fillRect(cx + 17, 158, 13, 12); g.fillStyle = PALE; g.fillRect(cx - 19, 106, 38, 18);
    }
    g.strokeStyle = '#3a3c3c'; for (let k = -2; k <= 2; k++) stroke(7, 48 + k * 15, 208 + k * 15, 208 + k * 15, 48 + k * 15);
    g.strokeStyle = '#5c5e5e'; g.lineWidth = 6; g.beginPath(); g.arc(128, 128, 120, 0, 7); g.stroke();
  });
  for (const way of ['left', 'right'] as const) put(`chevron ${way}`, 256, 256, () => {
    g.fillStyle = RED; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = PALE; g.lineJoin = 'miter'; if (way === 'left') { g.translate(256, 0); g.scale(-1, 1); }
    stroke(54, 84, 12, 172, 128, 84, 244);
  });
  x = 0; y += row; row = 0;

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
