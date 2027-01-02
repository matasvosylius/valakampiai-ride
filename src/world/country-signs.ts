/** The faces of the signs along a country road, with the names of places. Where each of them stands is worked out by tools/loop/roadside.py. */

/** Draws one face in a cell of its own: name, place in the picture and size, all in points. */
type Slot = (key: string, x: number, y: number, w: number, h: number, draw: () => void) => void;
/** Size of a plate in metres, see `sizeOfPlate`. */
export type PlateSize = [shape: 'square' | 'plate' | 'disc' | 'warning' | 'left' | 'right', w: number, h: number];

const WARNINGS = ['side left', 'side right', 'side both', 'crossroads', 'bend left', 'bend right', 'bends', 'deer', 'narrow', 'bumpy', 'danger', 'rail crossing with barrier', 'rail crossing without barrier'] as const;

/** Blue signs for a place to eat and for a filling station, also with an arrow to the left. */
const SERVICES = ['cafe', 'fuel', 'cafe left', 'fuel left'];

export function sizeOfPlate(key: string): PlateSize {
  if (key.startsWith('town:') || key.startsWith('end:')) return ['plate', 1.4, 0.7];
  if (key.startsWith('region:') || key.startsWith('end region:')) return ['plate', 1.6, 0.5];
  if (key.startsWith('dir:')) return [key.startsWith('dir:l') ? 'left' : key.startsWith('dir:r') ? 'right' : 'plate', 1.5, 0.33];
  if (key.startsWith('km:')) return ['plate', 0.42, 0.3];
  if (key.startsWith('chevron')) return ['plate', 0.6, 0.6];
  if (key.startsWith('brown:')) return ['plate', 1.25, 0.32];
  if (key.startsWith('board:')) return ['plate', 2.1, 0.12 + 0.42 * key.split('|').length];
  if (key === 'parking') return ['square', 0.6, 0.6];
  if (key === 'living' || key === 'end living') return ['plate', 0.9, 0.6];
  if (SERVICES.includes(key)) return ['plate', 0.6, 0.9];
  if (key === 'rest area') return ['plate', 0.7, 1.05];
  if (key === 'white plate' || key === 'blue plate') return ['plate', 0.6, 0.2];
  if (key.startsWith('river:')) return ['plate', 0.95, 0.28];
  if (key.startsWith('plate:')) return ['plate', 0.6, 0.27];
  if (key.startsWith('street:')) return ['plate', 1, 0.2];
  if (key === 'zone parking' || key === 'end zone parking') return ['plate', 0.6, 0.8];
  if (key === 'one way') return ['plate', 1, 0.33];
  if (key === 'one way ahead' || key === 'first' || key.startsWith('main road turns ')) return ['square', 0.6, 0.6];
  if (key === 'plan plate') return ['plate', 0.6, 0.6];
  if (key === 'lanes merge') return ['plate', 0.62, 0.95];
  if (key === 'stripes up' || key === 'stripes left' || key === 'stripes right') return ['plate', 0.24, 0.62];
  if (key.startsWith('long chevron')) return ['plate', 1.9, 0.5];
  if (key.startsWith('rail stripes')) return ['plate', 0.35, 1.05];
  return (WARNINGS as readonly string[]).includes(key) ? ['warning', 0.9, 0.9] : ['disc', 0.7, 0.7];
}

/** How the plates with the names of streets and stops lie in the picture: so many in a row, their size, how many fit into the 510 points above the lanes, and the height the others take at the very end. On a road with many names they are drawn a little smaller, with very many half as large. */
export function namePlates(count: number): { across: number; wide: number; high: number; above: number; below: number } {
  const across = count > 60 ? 8 : count > 20 ? 5 : 4, wide = Math.floor(2048 / across), high = count > 60 ? 51 : count > 20 ? 82 : 102, above = across * Math.floor(510 / high);
  return { across, wide, high, above, below: Math.ceil(Math.max(0, count - above) / across) * high };
}

/** How large the signs may be drawn (1 is full size) for all of them to end above `room`, with the plates of so many names below them. */
export function signSize(keys: string[], names: number, y0: number, room: number): number {
  const nothing: unknown = new Proxy(() => undefined, { get: (_, key) => (key === 'measureText' ? () => ({ width: 0 }) : nothing), set: () => true, apply: () => nothing });
  for (let k = 1; k > 0.5; k -= 0.04) if (countrySigns(nothing as CanvasRenderingContext2D, () => undefined, keys, y0, k) + namePlates(names).below <= room) return k;
  return 0.5;
}

/** The faces that only this kind of road needs, below the usual ones: `y0` is where they may start, `keys` what stands anywhere, `k` their size. Returns where they end. */
export function countrySigns(g: CanvasRenderingContext2D, slot: Slot, keys: string[], y0: number, k = 1): number {
  const RED = '#a30f15', BLUE = '#06367a', PALE = '#eceeee', INK = '#111';
  let end = y0;
  /** Rows of faces, each as high as the first in it; a new face goes where it leaves the least room above it. */
  const shelves: { x: number; y: number; high: number }[] = [];
  const all = [...new Set(keys)], used = new Set(keys);
  /** `fine` below 1 is for wide boards, which need fewer points a metre than a small sign. */
  const faces: [key: string, w: number, h: number, draw: () => void, fine?: number][] = [];
  const put = (...face: (typeof faces)[number]) => { if (used.has(face[0])) faces.push(face); }; // the picture has room only for what stands beside this road
  const place = ([key, w, h, draw, fine = 1]: (typeof faces)[number]) => {
    const wide = Math.ceil(w * k * fine), high = Math.ceil(h * k * fine);
    let to = shelves.filter((q) => q.x + wide <= 2048 && q.high >= high).sort((a, b) => a.high - b.high)[0];
    if (!to) { shelves.push(to = { x: 0, y: end, high }); end += high; }
    slot(key, to.x, to.y, wide, high, k * fine === 1 ? draw : () => { g.scale(wide / w, high / h); draw(); });
    to.x += wide;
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
    danger: () => { g.beginPath(); g.moveTo(116, 108); g.lineTo(140, 108); g.lineTo(134, 176); g.lineTo(122, 176); g.closePath(); g.fill(); g.beginPath(); g.arc(128, 194, 11, 0, 7); g.fill(); },
    'rail crossing with barrier': () => { g.fillRect(70, 142, 116, 9); g.fillRect(70, 184, 116, 9); for (let k = 0; k < 5; k++) { const x = 76 + k * 23; g.beginPath(); g.moveTo(x, 206); g.lineTo(x, 140); g.lineTo(x + 6, 128); g.lineTo(x + 12, 140); g.lineTo(x + 12, 206); g.closePath(); g.fill(); } },
    // An old steam engine, seen from its left.
    'rail crossing without barrier': () => {
      g.fillRect(92, 158, 62, 24); g.fillRect(150, 132, 30, 50); g.fillRect(144, 126, 42, 8); g.fillRect(100, 138, 10, 22); g.fillRect(96, 134, 18, 7); g.beginPath(); g.arc(130, 158, 8, Math.PI, 0); g.fill();
      for (const [cx, r] of [[100, 9], [122, 9], [144, 9], [168, 13]] as const) { g.beginPath(); g.arc(cx, 194 - r + 9, r, 0, 7); g.fill(); }
      g.beginPath(); g.moveTo(92, 182); g.lineTo(76, 200); g.lineTo(92, 200); g.closePath(); g.fill(); g.beginPath(); g.ellipse(124, 122, 17, 7, -0.25, 0, 7); g.fill();
    },
    bumpy: () => { g.beginPath(); g.ellipse(104, 194, 24, 20, 0, Math.PI, 0); g.fill(); g.beginPath(); g.ellipse(152, 194, 24, 20, 0, Math.PI, 0); g.fill(); g.fillRect(74, 192, 108, 7); },
  };
  for (const w of WARNINGS) put(w, 256, 256, () => warning(pictures[w]));
  for (const n of ['10', '20', '40', '60', '70', '80', '90', '10 t', '3,5 t']) put(n, 256, 256, () => {
    g.fillStyle = RED; g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#f0f0ee'; g.beginPath(); g.arc(128, 128, 97, 0, 7); g.fill();
    g.fillStyle = INK; fitted(n, 128, 134, 170, 124);
  });
  for (const n of ['20', '30', '40', '50', '60', '70']) put(`end ${n}`, 256, 256, () => {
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
  }, 0.75);
  // The edge of a city or a district: white letters on blue.
  for (const key of all.filter((k) => k.startsWith('region:') || k.startsWith('end region:'))) put(key, 512, 160, () => {
    g.fillStyle = PALE; g.fillRect(0, 0, 512, 160); g.fillStyle = BLUE; g.fillRect(6, 6, 500, 148);
    g.fillStyle = PALE; fitted(key.slice(key.indexOf(':') + 1), 256, 84, 450, 82);
    if (key.startsWith('end')) { g.strokeStyle = RED; stroke(20, 14, 150, 498, 10); }
  }, 0.8);
  for (const key of all.filter((k) => k.startsWith('dir:'))) put(key, 512, 114, () => {
    const [, way, text = '', km] = key.split(':'), k = way === 'l' ? 1 : way === 'r' ? -1 : 0;
    g.fillStyle = PALE; g.fillRect(0, 0, 512, 114);
    g.fillStyle = BLUE;
    if (!k) { g.fillRect(6, 6, 500, 102); }
    else { const p = [[8, 57], [66, 7], [505, 7], [505, 107], [66, 107]].map(([a, b]) => [k > 0 ? a! : 512 - a!, b!]); g.beginPath(); p.forEach(([a, b], i) => g[i ? 'lineTo' : 'moveTo'](a!, b!)); g.closePath(); g.fill(); }
    g.fillStyle = PALE; fitted(text, 256 + k * 22 - (km ? 34 : 0), 60, km ? 330 : 400, 62);
    if (km) { g.textAlign = 'right'; g.font = 'bold 56px Arial, Helvetica, sans-serif'; g.fillText(km, k < 0 ? 446 : 490, 60); }
  }, 0.875);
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
  // Bans and orders: a red ring, or a blue disc.
  const ring = (draw: () => void) => () => { g.fillStyle = RED; g.fillRect(0, 0, 256, 256); g.fillStyle = '#f0f0ee'; g.beginPath(); g.arc(128, 128, 97, 0, 7); g.fill(); g.fillStyle = g.strokeStyle = INK; g.lineCap = 'butt'; draw(); };
  const discs: Record<string, () => void> = {
    // Whoever comes this way waits at the narrow place: their arrow goes up and is red, the black one comes down.
    'oncoming first': ring(() => { stroke(18, 98, 74, 98, 146); arrow(98, 146, 0, 1, 40); g.fillStyle = g.strokeStyle = RED; stroke(18, 160, 182, 160, 110); arrow(160, 110, 0, -1, 40); }),
    'no trucks': ring(() => { g.fillRect(58, 92, 88, 56); g.fillRect(150, 106, 40, 42); for (const cx of [84, 124, 170]) { g.beginPath(); g.arc(cx, 156, 13, 0, 7); g.fill(); } }),
    'no overtaking': ring(() => { for (const [cx, col] of [[98, RED], [158, INK]] as const) { g.fillStyle = col; g.fillRect(cx - 25, 116, 50, 34); g.fillRect(cx - 18, 96, 36, 22); g.fillRect(cx - 24, 148, 12, 14); g.fillRect(cx + 12, 148, 12, 14); } }),
    30: ring(() => fitted('30', 128, 134, 170, 124)),
    'no cars': ring(() => { g.beginPath(); g.moveTo(70, 158); g.lineTo(70, 128); g.lineTo(90, 122); g.lineTo(104, 98); g.lineTo(152, 98); g.lineTo(168, 122); g.lineTo(186, 128); g.lineTo(186, 158); g.closePath(); g.fill(); for (const cx of [96, 160]) { g.beginPath(); g.arc(cx, 160, 15, 0, 7); g.fill(); } g.fillStyle = '#f0f0ee'; g.fillRect(106, 105, 19, 17); g.fillRect(131, 105, 18, 17); }),
    // A way for people on foot: two of them, a grown-up and a child.
    walkers: () => {
      g.fillStyle = PALE; g.fillRect(0, 0, 256, 256); g.fillStyle = BLUE; g.beginPath(); g.arc(128, 128, 122, 0, 7); g.fill(); g.fillStyle = g.strokeStyle = PALE; g.lineCap = 'round';
      for (const [cx, k] of [[104, 1], [168, 0.68]] as const) { g.beginPath(); g.arc(cx, 200 - 138 * k, 15 * k, 0, 7); g.fill(); stroke(26 * k, cx, 200 - 106 * k, cx, 200 - 66 * k); stroke(11 * k, cx, 200 - 64 * k, cx - 15 * k, 200); stroke(11 * k, cx, 200 - 64 * k, cx + 15 * k, 200); stroke(9 * k, cx, 200 - 108 * k, cx - 24 * k, 200 - 74 * k); stroke(9 * k, cx, 200 - 108 * k, cx + 24 * k, 200 - 74 * k); }
    },
    parking: () => { g.fillStyle = BLUE; g.fillRect(0, 0, 256, 256); g.strokeStyle = PALE; g.lineWidth = 6; g.strokeRect(9, 9, 238, 238); g.fillStyle = PALE; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 196px Arial, Helvetica, sans-serif'; g.fillText('P', 132, 140); },
    'cycle path': () => {
      g.fillStyle = PALE; g.fillRect(0, 0, 256, 256); g.fillStyle = BLUE; g.beginPath(); g.arc(128, 128, 122, 0, 7); g.fill(); g.strokeStyle = PALE; g.lineWidth = 8;
      for (const cx of [84, 172]) { g.beginPath(); g.arc(cx, 150, 32, 0, 7); g.stroke(); }
      stroke(8, 84, 150, 108, 104, 154, 104, 172, 150); stroke(8, 108, 104, 128, 150, 154, 104, 148, 84, 164, 84); stroke(8, 84, 150, 128, 150);
    },
  };
  const orders: Record<string, () => void> = {
    roundabout: () => { for (let k = 0; k < 3; k++) { const a = (k * Math.PI * 2) / 3 - 0.5; g.lineWidth = 24; g.beginPath(); g.arc(128, 128, 62, a, a - 1.25, true); g.stroke(); const b = a - 1.25; arrow(128 + Math.cos(b) * 62, 128 + Math.sin(b) * 62, Math.sin(b), -Math.cos(b), 34); } },
    'pass both': () => { for (const k of [-1, 1]) { stroke(24, 128, 92, 128 + k * 52, 146); arrow(128 + k * 48, 142, k * 0.69, 0.72, 38); } },
  };
  for (const key of all.filter((k) => k in orders)) put(key, 256, 256, () => { g.fillStyle = PALE; g.fillRect(0, 0, 256, 256); g.fillStyle = BLUE; g.beginPath(); g.arc(128, 128, 122, 0, 7); g.fill(); g.fillStyle = g.strokeStyle = PALE; g.lineCap = 'butt'; orders[key]!(); });
  for (const key of all.filter((k) => k in discs)) put(key, 256, 256, discs[key]!);
  // On the way to a level crossing: three red stripes, then two, then one.
  for (const n of [1, 2, 3]) put(`rail stripes ${n}`, 96, 288, () => {
    g.fillStyle = PALE; g.fillRect(0, 0, 96, 288); g.strokeStyle = RED;
    for (let k = 0; k < n; k++) { const y = 144 + (k - (n - 1) / 2) * 84; stroke(34, -12, y + 34, 108, y - 34); }
  });
  // Black and white stripes at the nose of an island or on a post close to the road, and the long arrows of a sharp bend.
  for (const way of ['up', 'left', 'right'] as const) put(`stripes ${way}`, 96, 248, () => {
    g.fillStyle = PALE; g.fillRect(0, 0, 96, 248); g.strokeStyle = INK;
    for (let y = -60; y < 330; y += 74) if (way === 'up') stroke(34, -10, y + 58, 48, y, 106, y + 58); else stroke(30, -10, y + (way === 'left' ? 0 : 60), 106, y + (way === 'left' ? 60 : 0));
  });
  for (const way of ['left', 'right'] as const) put(`long chevron ${way}`, 512, 135, () => {
    g.fillStyle = PALE; g.fillRect(0, 0, 512, 135); if (way === 'left') { g.translate(512, 0); g.scale(-1, 1); }
    g.strokeStyle = RED; g.lineJoin = 'miter'; for (let k = 0; k < 4; k++) stroke(44, 14 + k * 128, -12, 78 + k * 128, 67, 14 + k * 128, 147);
  });
  // The plan of a crossing under its triangle: the main road straight on, one small road to each side of it.
  put('plan plate', 256, 256, () => {
    g.fillStyle = INK; g.fillRect(0, 0, 256, 256); g.fillStyle = PALE; g.fillRect(8, 8, 240, 240); g.strokeStyle = INK; g.lineCap = 'butt';
    stroke(40, 128, 226, 128, 30); stroke(16, 128, 160, 40, 160); stroke(16, 128, 100, 216, 100);
  });
  // A lane that ends beside one that goes on.
  put('lanes merge', 168, 256, () => {
    g.fillStyle = PALE; g.fillRect(0, 0, 168, 256); g.fillStyle = BLUE; g.fillRect(5, 5, 158, 246); g.strokeStyle = g.fillStyle = PALE; g.lineCap = 'butt';
    for (const y of [52, 104]) { stroke(15, 24, y + 44, 104, y - 4); arrow(98, y, 0.86, -0.5, 36); }
    stroke(15, 34, 236, 34, 204, 52, 180, 96, 158); arrow(92, 160, 0.86, -0.5, 36);
  });
  // A place to rest: a spruce and a bench, black on a white square.
  put('rest area', 192, 288, () => {
    g.fillStyle = PALE; g.fillRect(0, 0, 192, 288); g.fillStyle = BLUE; g.beginPath(); g.roundRect(5, 5, 182, 278, 8); g.fill();
    g.fillStyle = PALE; g.fillRect(28, 60, 136, 136); g.fillStyle = g.strokeStyle = INK; g.lineCap = 'butt';
    g.beginPath(); for (const [x, y] of [[72, 68], [92, 100], [82, 100], [102, 132], [90, 132], [112, 164], [32, 164], [54, 132], [42, 132], [62, 100], [52, 100]] as const) g.lineTo(x, y); g.closePath(); g.fill(); g.fillRect(67, 162, 10, 26);
    stroke(7, 100, 171, 158, 171); stroke(6, 109, 171, 109, 188); stroke(6, 149, 171, 149, 188);
  });
  for (const key of SERVICES) put(key, 192, 288, () => {
    g.fillStyle = PALE; g.fillRect(0, 0, 192, 288); g.fillStyle = BLUE; g.fillRect(5, 5, 182, 278); g.fillStyle = PALE; g.fillRect(28, 28, 136, 150); g.fillStyle = g.strokeStyle = INK; g.lineCap = 'round';
    if (key.startsWith('cafe')) { stroke(9, 74, 100, 74, 162); for (const x of [60, 74, 88]) stroke(5, x, 46, x, 84); stroke(7, 60, 84, 74, 100, 88, 84); stroke(9, 120, 96, 120, 162); g.beginPath(); g.ellipse(120, 70, 15, 25, 0, 0, 7); g.fill(); } // a fork and a spoon
    else { g.fillRect(58, 52, 54, 112); g.fillRect(50, 158, 70, 10); g.fillStyle = PALE; g.fillRect(67, 62, 36, 28); stroke(8, 114, 92, 130, 92, 130, 140, 142, 140, 142, 82, 128, 62); } // a pump with its hose
    if (key.endsWith('left')) { g.fillStyle = g.strokeStyle = PALE; g.lineCap = 'butt'; stroke(18, 150, 230, 76, 230); arrow(80, 230, -1, 0, 40); }
  });
  put('one way', 384, 128, () => { g.fillStyle = PALE; g.fillRect(0, 0, 384, 128); g.fillStyle = BLUE; g.fillRect(6, 6, 372, 116); g.fillStyle = g.strokeStyle = PALE; stroke(26, 60, 64, 280, 64); arrow(270, 64, 1, 0, 52); });
  put('first', 192, 192, () => { // whoever comes this way goes first over the narrow bridge
    g.fillStyle = PALE; g.fillRect(0, 0, 192, 192); g.fillStyle = BLUE; g.fillRect(5, 5, 182, 182);
    g.fillStyle = g.strokeStyle = PALE; stroke(24, 126, 166, 126, 78); arrow(126, 74, 0, -1, 44); g.fillStyle = g.strokeStyle = RED; stroke(14, 62, 44, 62, 116); arrow(62, 120, 0, 1, 32);
  });
  put('one way ahead', 192, 192, () => { g.fillStyle = PALE; g.fillRect(0, 0, 192, 192); g.fillStyle = BLUE; g.fillRect(5, 5, 182, 182); g.fillStyle = g.strokeStyle = PALE; stroke(24, 96, 164, 96, 70); arrow(96, 74, 0, -1, 48); });
  // Under the sign of the main road, where that one bends and another goes straight on.
  for (const way of ['left', 'right'] as const) put(`main road turns ${way}`, 192, 192, () => {
    g.fillStyle = PALE; g.fillRect(0, 0, 192, 192); g.strokeStyle = INK; g.lineCap = 'butt'; g.lineWidth = 5; g.strokeRect(6, 6, 180, 180); if (way === 'left') { g.translate(192, 0); g.scale(-1, 1); }
    stroke(9, 96, 22, 96, 100); stroke(30, 96, 172, 96, 96, 172, 96);
  });
  for (const key of ['zone parking', 'end zone parking']) put(key, 192, 256, () => {
    g.fillStyle = PALE; g.fillRect(0, 0, 192, 256); g.strokeStyle = INK; g.lineWidth = 4; g.strokeRect(5, 5, 182, 246);
    g.fillStyle = key === 'zone parking' ? BLUE : '#8a8d8e'; g.fillRect(44, 24, 104, 104); g.fillStyle = PALE; fitted('P', 96, 79, 90, 92); g.fillStyle = INK; fitted('ZONA', 96, 166, 150, 46);
    if (key === 'end zone parking') for (let k = -1; k <= 1; k++) stroke(5, 30 + k * 14, 226, 162 + k * 14, 30);
  });
  // Small plates under a sign: `plate:30 m`, and with an arrow for up, down, both, left and right.
  for (const key of all.filter((k) => k.startsWith('plate:'))) put(key, 192, 86, () => {
    const text = key.slice(6).split(' '), way = ['up', 'down', 'both', 'left', 'right'].includes(text[0]!) ? text.shift()! : '', rest = text.join(' ');
    g.fillStyle = PALE; g.fillRect(0, 0, 192, 86); g.strokeStyle = g.fillStyle = INK; g.lineWidth = 4; g.strokeRect(4, 4, 184, 78);
    const x = rest ? 40 : 96;
    if (way === 'up' || way === 'down' || way === 'both') { stroke(7, x, 22, x, 64); if (way !== 'down') arrow(x, 26, 0, -1, 14); if (way !== 'up') arrow(x, 60, 0, 1, 14); }
    if (way === 'left' || way === 'right') { const k = way === 'left' ? -1 : 1, w = rest ? 22 : 60; stroke(7, x - w, 43, x + w, 43); arrow(x + k * (w - 6), 43, k, 0, 14); }
    if (rest) fitted(rest, way ? 122 : 96, 46, way ? 110 : 160, 52);
  });
  for (const key of all.filter((k) => k.startsWith('street:'))) put(key, 512, 103, () => { g.fillStyle = PALE; g.fillRect(0, 0, 512, 103); g.strokeStyle = INK; g.lineWidth = 4; g.strokeRect(5, 5, 502, 93); g.fillStyle = INK; fitted(key.slice(7), 256, 54, 460, 60); }, 0.7);
  for (const key of ['living', 'end living']) put(key, 384, 256, () => {
    // A house, a car, a child with a ball: a street where people walk and play.
    g.fillStyle = BLUE; g.fillRect(0, 0, 384, 256); g.strokeStyle = PALE; g.lineWidth = 6; g.strokeRect(9, 9, 366, 238); g.fillStyle = PALE;
    g.beginPath(); g.moveTo(236, 118); g.lineTo(236, 74); g.lineTo(290, 34); g.lineTo(344, 74); g.lineTo(344, 118); g.closePath(); g.fill(); g.fillRect(236, 158, 104, 34); g.fillRect(256, 136, 62, 24); for (const cx of [258, 318]) { g.beginPath(); g.arc(cx, 196, 12, 0, 7); g.fill(); }
    for (const [cx, k] of [[96, 1], [172, 0.62]] as const) { g.beginPath(); g.arc(cx, 212 - 150 * k, 17 * k, 0, 7); g.fill(); g.lineCap = 'round'; stroke(24 * k, cx, 212 - 118 * k, cx, 212 - 70 * k); stroke(11 * k, cx, 212 - 70 * k, cx - 22 * k, 212); stroke(11 * k, cx, 212 - 70 * k, cx + 22 * k, 212); stroke(9 * k, cx, 212 - 116 * k, cx - 34 * k, 212 - 84 * k); stroke(9 * k, cx, 212 - 116 * k, cx + 34 * k, 212 - 96 * k); }
    g.beginPath(); g.arc(212, 206, 9, 0, 7); g.fill();
    if (key === 'end living') { g.strokeStyle = RED; g.lineCap = 'butt'; stroke(24, 14, 246, 370, 10); }
  });
  for (const [key, back, ink] of [['white plate', PALE, '#3a3c3e'], ['blue plate', BLUE, PALE]] as const) if (all.includes(key)) put(key, 192, 64, () => { g.fillStyle = back; g.fillRect(0, 0, 192, 64); g.fillStyle = ink; g.fillRect(22, 26, 148, 13); });
  // The name of a river, white on blue, at its bridge: `river:NERIS`.
  for (const key of all.filter((k) => k.startsWith('river:'))) put(key, 256, 76, () => { g.fillStyle = PALE; g.fillRect(0, 0, 256, 76); g.fillStyle = BLUE; g.fillRect(4, 4, 248, 68); g.fillStyle = PALE; fitted(key.slice(6), 128, 41, 224, 46); });
  for (const key of all.filter((k) => k.startsWith('km:'))) put(key, 128, 92, () => { g.fillStyle = PALE; g.fillRect(0, 0, 128, 92); g.fillStyle = BLUE; g.fillRect(4, 4, 120, 84); g.fillStyle = PALE; fitted(key.slice(3), 64, 49, 108, 62); });
  faces.sort((a, b) => b[2] - a[2]).forEach(place); // the highest first, which leaves the least room between the rows
  return end;
}
