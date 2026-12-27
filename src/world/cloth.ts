/** The rider's own cloth, and the small pictures for chain, spinning spokes and the dimness under the wheels. */
import * as THREE from 'three';
import { PI, clamp, lerp, smooth } from './skeleton';
import { onPhone } from './device';
import { small } from './textures';

export const ATLAS = 2048;
/** Pixel areas in the cloth texture. `turns` leaves room for the seam to wrap; mx, my are metres per pixel. */
export const CLOTH = {
  torso: { x: 0, y: 0, w: 2048, h: 1024, turns: 1, mx: 1.0 / 2048, my: 0.62 / 1024 },
  sleeve: { x: 0, y: 1024, w: 1024, h: 512, turns: 1.15, mx: 0.39 / 1024, my: 0.26 / 512 },
  sock: { x: 1024, y: 1024, w: 480, h: 512, turns: 1.15, mx: 0.28 / 480, my: 0.2 / 512 },
  collar: { x: 1504, y: 1024, w: 32, h: 512, turns: 1, mx: 0.01 / 32, my: 0.2 / 512 },
  shorts: { x: 0, y: 1536, w: 1024, h: 512, turns: 1.15, mx: 0.66 / 1024, my: 0.5 / 512 },
  pocket: { x: 1024, y: 1536, w: 512, h: 512, turns: 1, mx: 0.32 / 512, my: 0.16 / 512 },
  /** The left arm and leg, so that a kit can differ from side to side. Drawn as if they were the right ones: their mirror image shows. */
  sleeveL: { x: 1536, y: 1024, w: 512, h: 512, turns: 1.15, mx: 0.39 / 512, my: 0.26 / 512 },
  shortsL: { x: 1536, y: 1536, w: 512, h: 512, turns: 1.15, mx: 0.66 / 512, my: 0.5 / 512 },
} as const;
export type Cloth = keyof typeof CLOTH;
export const turnOf = (c: Cloth) => CLOTH[c].w / CLOTH[c].turns / ATLAS;
/** u is a fraction of a turn, v runs along the limb. */
export const clothUV = (c: Cloth, u: number, v: number): [number, number] => {
  const a = CLOTH[c];
  return [(a.x + u * (a.w / a.turns)) / ATLAS, (a.y + clamp(v, 0.015, 0.985) * a.h) / ATLAS];
};

/** The rider's own cloth: `paint` draws the kit, and folds and knit go on top, as shading and as relief. */
export function clothTextures(paint: (canvas: HTMLCanvasElement) => void) {
  const rand = (() => { let s = 7; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();
  const canvas = document.createElement('canvas');
  const every = onPhone() ? 4 : small() ? 2 : 1, SIZE = ATLAS / every; // one point of the finished sheet for so many of the plan
  canvas.width = canvas.height = SIZE;
  paint(canvas);
  const g = canvas.getContext('2d')!;

  // Relief, in metres: folds first, then a fine knit.
  const H = new Float32Array(ATLAS * ATLAS);
  const fold = (c: Cloth, u0: number, v0: number, u1: number, v1: number, width: number, height: number, bow = 0) => {
    const a = CLOTH[c], w = a.w / a.turns, wrap = c === 'torso';
    if (wrap) { v0 = 0.089 + 0.889 * v0; v1 = 0.089 + 0.889 * v1; }
    const x0 = u0 * w * a.mx, y0 = v0 * a.h * a.my, x1 = u1 * w * a.mx, y1 = v1 * a.h * a.my, dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy), ex = dx / l, ey = dy / l, pad = width * 3 + Math.abs(bow);
    const X0 = Math.floor((Math.min(x0, x1) - pad) / a.mx), X1 = Math.ceil((Math.max(x0, x1) + pad) / a.mx), Y0 = Math.max(0, Math.floor((Math.min(y0, y1) - pad) / a.my)), Y1 = Math.min(a.h - 1, Math.ceil((Math.max(y0, y1) + pad) / a.my));
    for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) {
      const px = x * a.mx - x0, py = y * a.my - y0, t = (px * ex + py * ey) / l;
      if (t <= 0 || t >= 1) continue;
      const d = (-px * ey + py * ex - bow * 4 * t * (1 - t)) / (width * (0.55 + 0.45 * Math.sin(PI * t)));
      if (Math.abs(d) > 3) continue;
      // Steeper on one side, like cloth pushed over itself.
      const k = d > 0 ? d * 0.8 : d * 1.35, xx = wrap ? (x + a.w) % a.w : x;
      if (xx >= 0 && xx < a.w) H[(a.y + y) * ATLAS + a.x + xx]! += height * Math.exp(-k * k) * Math.pow(Math.sin(PI * t), 0.8);
    }
  };
  const back = (deg: number) => 0.5 + deg / 360;
  for (const s of [-1, 1]) {
    const j = () => (rand() - 0.5);
    // Drawn from the armpits across the back and the chest.
    for (const [v, reach, drop, amp] of [[0.755, 58, 0.03, 0.0011], [0.72, 38, 0.13, 0.0021], [0.665, 50, 0.17, 0.0013], [0.6, 34, 0.2, 0.0018], [0.52, 24, 0.11, 0.0009]] as const)
      fold('torso', back(s * (91 + j() * 8)), v + j() * 0.03, back(s * (91 - reach + j() * 12)), v - drop + j() * 0.04, 0.0065 + rand() * 0.006, amp * (0.6 + rand() * 0.4), 0.018 * j());
    for (let i = 0; i < 4; i++) fold('torso', back(s * 100), 0.74 - i * 0.04, back(s * (138 + j() * 12)), 0.7 - i * 0.05, 0.007, 0.0018, 0.008 * j());
    // Gathered at the waist where the body bends.
    for (let i = 0; i < 7; i++) fold('torso', back(s * (68 + j() * 16)), 0.25 + i * 0.045 + j() * 0.02, back(s * (128 + j() * 26)), 0.16 + i * 0.05 + j() * 0.03, 0.006 + rand() * 0.004, 0.0024, 0.01 * j());
    for (let i = 0; i < 5; i++) fold('torso', back(s * (12 + rand() * 20)), 0.36 + i * 0.05, back(s * (52 + rand() * 14)), 0.32 + i * 0.055 + j() * 0.02, 0.009, 0.0009, 0.012 * j());
    for (let i = 0; i < 3; i++) fold('torso', back(s * (16 + i * 9)), 0.86 - i * 0.02, back(s * (70 + i * 4)), 0.83 - i * 0.035, 0.01, 0.0012, 0.008);
  }
  for (let i = 0; i < 6; i++) { const c = 180 + (rand() - 0.5) * 30, v = 0.12 + i * 0.05; fold('torso', back(c - 22 - rand() * 12), v, back(c + 20 + rand() * 14), v + (rand() - 0.5) * 0.05, 0.009, 0.0017, 0.02 * (rand() - 0.5)); }
  for (const c of ['sleeve', 'sleeveL'] as const) for (let i = 0; i < 9; i++) { const u = rand(), v = 0.05 + rand() * 0.5; fold(c, u, v, u + 0.16 + rand() * 0.16, v + (rand() - 0.35) * 0.22, 0.005 + rand() * 0.003, 0.0013, 0); }
  for (const c of ['shorts', 'shortsL'] as const) for (let i = 0; i < 8; i++) { const u = rand(), v = 0.1 + rand() * 0.45; fold(c, u, v, u + 0.14 + rand() * 0.1, v + (rand() - 0.5) * 0.12, 0.006, 0.0008, 0); }
  for (let i = 0; i < 3; i++) fold('sock', rand(), 0.8 + i * 0.05, rand() * 0.4 + 0.5, 0.82 + i * 0.05, 0.004, 0.0011, 0);
  for (const u of [1 / 6, 0.5, 5 / 6]) for (let i = 0; i < 3; i++) fold('pocket', u - 0.1 + rand() * 0.06, 0.2 + i * 0.2, u + 0.1 + rand() * 0.05, 0.24 + i * 0.2 + rand() * 0.08, 0.006, 0.0009, 0.004);
  // Stitched hems and grippers.
  const groove = (c: Cloth, v: number, depth: number) => { const a = CLOTH[c]; for (let y = -3; y <= 3; y++) for (let x = 0; x < a.w; x++) H[(a.y + Math.round(v * a.h) + y) * ATLAS + a.x + x]! -= depth * (1 - Math.abs(y) / 4) * (0.6 + 0.4 * Math.sin(x * 0.9)); };
  for (const c of ['sleeve', 'sleeveL'] as const) groove(c, 0.94, 0.0005);
  for (const c of ['shorts', 'shortsL'] as const) groove(c, 0.87, 0.0006);
  groove('sock', 0.09, 0.0005);
  const N = 256, noise = new Float32Array(N * N);
  for (const [cells, amp] of [[8, 0.5], [16, 0.3], [32, 0.2]] as const) {
    const v = Float32Array.from({ length: cells * cells }, () => rand() * 2 - 1);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const fx = (x / N) * cells, fy = (y / N) * cells, i = Math.floor(fx), j = Math.floor(fy), a = smooth(0, 1, fx - i), b = smooth(0, 1, fy - j), i1 = (i + 1) % cells, j1 = (j + 1) % cells;
      noise[y * N + x]! += amp * lerp(lerp(v[j * cells + i]!, v[j * cells + i1]!, a), lerp(v[j1 * cells + i]!, v[j1 * cells + i1]!, a), b);
    }
  }
  const normal = new Uint8Array(SIZE * SIZE * 4), pixels = g.getImageData(0, 0, SIZE, SIZE), px = pixels.data;
  for (const c of Object.keys(CLOTH) as Cloth[]) {
    const a = CLOTH[c], rib = c === 'sock';
    const at = (x: number, y: number) => {
      const xx = x < a.x ? (c === 'torso' ? x + a.w : a.x) : x >= a.x + a.w ? (c === 'torso' ? x - a.w : a.x + a.w - 1) : x, yy = Math.min(a.y + a.h - 1, Math.max(a.y, y));
      const knit = rib ? ((xx % 6) < 3 ? 1.6e-4 : 0) : ((xx + (yy & 2)) & 3) < 2 ? 3e-5 : 0;
      return H[yy * ATLAS + xx]! + noise[((yy >> 1) & 255) * N + ((xx >> 1) & 255)]! * 6e-4 + knit;
    };
    for (let y = a.y; y < a.y + a.h; y += every) for (let x = a.x; x < a.x + a.w; x += every) {
      const dx = (at(x + 1, y) - at(x - 1, y)) / (2 * a.mx), dy = (at(x, y + 1) - at(x, y - 1)) / (2 * a.my), l = 127.5 / Math.sqrt(1 + dx * dx + dy * dy), k = ((y / every) * SIZE + x / every) * 4;
      normal[k] = 127.5 - dx * l; normal[k + 1] = 127.5 - dy * l; normal[k + 2] = 127.5 + l; normal[k + 3] = 255;
      // Dye is never perfectly even, and cloth darkens a little in the folds.
      const f = 1 + noise[(y & 255) * N + (x & 255)]! * 0.05 + noise[((y >> 3) & 255) * N + ((x >> 3) & 255)]! * 0.07 + clamp(H[y * ATLAS + x]! * 60, -0.04, 0.08);
      px[k] = px[k]! * f; px[k + 1] = px[k + 1]! * f; px[k + 2] = px[k + 2]! * f;
    }
  }
  g.putImageData(pixels, 0, 0);
  const finish = (t: THREE.Texture) => { t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
  const map = finish(new THREE.CanvasTexture(canvas));
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, normal: finish(new THREE.DataTexture(normal, SIZE, SIZE)) };
}

/** Side view of chain links, repeating every two links. */
export function chainTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 32;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0a0a0a'; g.fillRect(0, 0, 128, 32);
  for (let i = 0; i < 2; i++) {
    const x = i * 64;
    g.fillStyle = i ? '#a9a6a0' : '#6d6a65';
    g.beginPath(); g.ellipse(x + 12, 16, 17, 13, 0, 0, 7); g.ellipse(x + 52, 16, 17, 13, 0, 0, 7); g.fill();
    g.fillRect(x + 12, 7, 40, 18);
    g.fillStyle = '#d6d3cd'; g.beginPath(); g.arc(x + 12, 16, 5, 0, 7); g.arc(x + 52, 16, 5, 0, 7); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Spokes smeared by speed: dense at the hub, thin at the rim. */
export function blurTexture() {
  const N = 256, d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = (x + 0.5) / N * 2 - 1, v = (y + 0.5) / N * 2 - 1, r = Math.hypot(u, v), a = Math.atan2(v, u), k = (y * N + x) * 4;
    const cover = clamp((24 * 0.0034) / (2 * PI * Math.max(0.03, r * 0.272)), 0, 0.5) * smooth(1, 0.985, r) * smooth(0.06, 0.1, r);
    d.set([26, 27, 29, 255 * cover * (1 + 0.16 * Math.sin(a * 24) + 0.12 * Math.sin(a * 7 + 1))], k);
  }
  const t = new THREE.DataTexture(d, N, N);
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** The dimness right under a bike and rider that no sun shadow gives when they ride in the shade. */
export function contactTexture() {
  const W = 64, H = 256, d = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    // Texture covers 0.9 m across and 2 m along.
    const px = ((x + 0.5) / W - 0.5) * 0.9, pz = ((y + 0.5) / H - 0.5) * 2;
    const tyre = (c: number) => Math.exp(-Math.pow(px / 0.034, 2) - Math.pow((pz - c) / 0.13, 2)) * 0.62 + Math.exp(-Math.pow(px / 0.075, 2) - Math.pow((pz - c) / 0.24, 2)) * 0.2;
    const a = 1 - (1 - tyre(0.495)) * (1 - tyre(-0.495)) * (1 - 0.24 * Math.exp(-Math.pow(px / 0.2, 2) - Math.pow(pz / 0.5, 2)));
    d[(y * W + x) * 4 + 3] = 255 * a * smooth(0.45, 0.3, Math.abs(px)) * smooth(1, 0.8, Math.abs(pz));
  }
  const t = new THREE.DataTexture(d, W, H);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
