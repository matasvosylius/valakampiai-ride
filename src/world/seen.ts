/**
 * Which woods can be seen from the road? Most trees farther off stand behind others, and drawing them would be for nothing. dev/seen.ts finds
 * that out by looking round from everywhere on the loop, and two pictures keep it: seen.png from how far away each patch can be seen at all,
 * views.png which squares can be seen from each stretch of the loop.
 */
import * as THREE from 'three';
import type { Route } from '../ride/route';

/** Metres along the side of one patch, and metres for each step of brightness in seen.png. */
export const SEEN_CELL = 8, SEEN_STEP = 8;
/** Squares of views.png: metres along a side, how many each way (the middle of the map is the corner of four), and metres of road in one stretch. */
export const SQUARE = 32, SQUARES = 114, STRETCH = 32;
/** One picture of all squares for each stretch, so many beside each other. */
export const ACROSS = 15;
/** Farther from the middle of the road than this, views.png says nothing: a camera there may look past the trees. */
const BESIDE = 9;
export type Kind = 'tree' | 'bush';

export const squareOf = (x: number, z: number) => (Math.floor(z / SQUARE) + SQUARES / 2) * SQUARES + Math.floor(x / SQUARE) + SQUARES / 2;
export const stretches = (length: number) => Math.ceil(length / STRETCH);

export interface Seen {
  /** Which square a place lies in, as `from` counts them. */
  square(x: number, z: number): number;
  /** Metres from which on nobody sees a plant of that kind there; 0 where it is never seen, Infinity where that is not known. */
  far(kind: Kind, x: number, z: number): number;
  /** For a camera at x, z: can it see plants of that kind in a square (squareOf)? Null if that is not known, then they all count. */
  from(x: number, z: number): ((kind: Kind, square: number) => boolean) | null;
}

/** The red and the green of a picture. */
async function pixels(url: string, w: number, h: number): Promise<Uint8Array | null> {
  const img = await new THREE.ImageLoader().loadAsync(url).catch(() => null);
  if (!img || img.width !== w || img.height !== h) { console.warn(`${url} is missing or does not fit: all distant trees are drawn.`); return null; }
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const cx = cv.getContext('2d', { willReadFrequently: true })!;
  cx.drawImage(img, 0, 0);
  const { data } = cx.getImageData(0, 0, w, h), out = new Uint8Array(w * h * 2);
  for (let i = 0; i < w * h; i++) { out[i * 2] = data[i * 4]!; out[i * 2 + 1] = data[i * 4 + 1]!; }
  cv.width = cv.height = 1;
  return out;
}

/** `half`: metres from the middle of the map to its edge. */
export async function loadSeen(half: number, route: Route): Promise<Seen> {
  const n = Math.ceil((2 * half) / SEEN_CELL), count = stretches(route.length), wide = ACROSS * SQUARES;
  const [far, views] = await Promise.all([pixels('/data/seen.png', n, n), pixels('/data/views.png', wide, Math.ceil(count / ACROSS) * SQUARES)]);
  const { x: rx, n: rn } = route.data;
  return {
    square: squareOf,
    far(kind, x, z) {
      const i = Math.floor((x + half) / SEEN_CELL), j = Math.floor((z + half) / SEEN_CELL);
      if (!far || i < 0 || j < 0 || i >= n || j >= n) return Infinity;
      const v = far[(j * n + i) * 2 + (kind === 'tree' ? 0 : 1)]!;
      return v === 255 ? Infinity : v * SEEN_STEP;
    },
    from(x, z) {
      let best = 0, least = Infinity;
      for (let i = 0; i < rx.length; i += 2) { const d = (rx[i]! - x) ** 2 + (rn[i]! + z) ** 2; if (d < least) { least = d; best = i; } }
      if (!views || least > BESIDE * BESIDE) return null;
      // The stretches before and after count too, so nothing appears late.
      const at = Math.floor((best * route.ds) / STRETCH), near = [-1, 0, 1].map((k) => (at + k + count) % count);
      return (kind, square) => {
        const i = square % SQUARES, j = Math.floor(square / SQUARES);
        if (i < 0 || j < 0 || j >= SQUARES) return true;
        return near.some((k) => views[((Math.floor(k / ACROSS) * SQUARES + j) * wide + (k % ACROSS) * SQUARES + i) * 2 + (kind === 'tree' ? 0 : 1)]! > 127);
      };
    },
  };
}
