/**
 * Raw numbers made small for the way over the network. A host squeezes text but not .bin files, so the build does it
 * (vite.config.ts) and the game undoes it. Nothing is rounded: the numbers come out as they went in.
 * Neighbours in these files are alike, so what is stored is how each differs from the last, one byte of all numbers after the other.
 */

/** How one column of a table is kept: as it is, as steps from row to row, as the bend of a square grid of heights, or not at all. */
type Way = 'plain' | 'step' | 'grid' | 'drop';
/** `side`: numbers in a row of the grid, where it isn't as high as it is wide. */
interface Column { size: 1 | 2 | 4; way: Way; side?: number }
const col = (size: Column['size'], way: Way = 'plain', side?: number): Column => ({ size, way, ...(side && { side }) });

/** The long loops made by tools/loop, by the names of their folders. `large`: their heights come in two files, height.bin and near.bin (heights.ts). */
export const LONG: Record<string, { large: boolean }> = {
  ruda: { large: false },
  bezdonys: { large: false },
  'ruda-plus': { large: true },
  treniruociu: { large: true },
};

const MAPPED = [col(2, 'step'), col(2), col(1), col(1), col(1), col(1)];
export const PACKED: Record<string, Column[]> = {
  '/data/height.bin': [col(2, 'grid')],
  // East, north, height, how tall, kind; the sixth number is a leftover nobody reads and comes back as 0.
  '/data/trees.bin': [col(4), col(4), col(4), col(4), col(4), col(4, 'drop')],
  '/assets/overview/trees.bin': MAPPED,
  ...Object.fromEntries(Object.entries(LONG).flatMap(([loop, { large }]): [string, Column[]][] => [
    [`/data/${loop}/height.bin`, [col(2, 'grid')]],
    ...(large ? [[`/data/${loop}/near.bin`, [col(2, 'grid', 64)]] as [string, Column[]]] : []),
    // As in stock.ts; the last byte is spare.
    [`/data/${loop}/trees.bin`, [col(2, 'step'), col(2, 'step'), col(2), col(1), col(1), col(1), col(1)]],
    [`/assets/overview/${loop}/trees.bin`, MAPPED],
  ])),
};

const width = (columns: Column[], all = true) => columns.reduce((s, c) => s + (all || c.way !== 'drop' ? c.size : 0), 0);
const cut = (v: number, size: number) => (size === 4 ? v >>> 0 : v & (size === 2 ? 0xffff : 0xff));
/** What a number is expected to be from those before it. */
const guess = (way: Way, v: Uint32Array, i: number, side: number) => {
  if (way === 'step') return i ? v[i - 1]! : 0;
  if (way !== 'grid') return 0;
  const x = i % side, left = x ? v[i - 1]! : 0, up = i >= side ? v[i - side]! : 0;
  return x && i >= side ? left + up - v[i - side - 1]! : left || up;
};

export function pack(file: Uint8Array, columns: Column[]): Uint8Array {
  const row = width(columns), n = file.length / row, out = new Uint8Array(n * width(columns, false)), v = new Uint32Array(n), square = Math.round(Math.sqrt(n));
  if (n !== Math.floor(n)) throw new Error('This file does not hold whole rows');
  let from = 0, to = 0;
  for (const { size, way, side = square } of columns) {
    if (way !== 'drop') {
      for (let i = 0, o = from; i < n; i++, o += row) { v[i] = 0; for (let k = 0; k < size; k++) v[i] = v[i]! + file[o + k]! * 2 ** (8 * k); }
      for (let i = 0; i < n; i++) {
        let d = cut(v[i]! - guess(way, v, i, side), size);
        // Small steps up and down both become small numbers.
        if (way === 'grid') d = d < 0x8000 ? d * 2 : (0xffff - d) * 2 + 1;
        for (let k = 0; k < size; k++) out[to + k * n + i] = (d >>> (8 * k)) & 255;
      }
      to += n * size;
    }
    from += size;
  }
  return out;
}

export function unpack(packed: Uint8Array, columns: Column[]): ArrayBuffer {
  const row = width(columns), n = packed.length / width(columns, false), out = new Uint8Array(n * row), v = new Uint32Array(n), square = Math.round(Math.sqrt(n));
  let from = 0, to = 0;
  for (const { size, way, side = square } of columns) {
    if (way !== 'drop') {
      for (let i = 0; i < n; i++) {
        let d = 0;
        for (let k = 0; k < size; k++) d += packed[from + k * n + i]! * 2 ** (8 * k);
        if (way === 'grid') d = d & 1 ? 0xffff - (d >> 1) : d >> 1;
        v[i] = cut(d + guess(way, v, i, side), size);
      }
      for (let i = 0, o = to; i < n; i++, o += row) for (let k = 0; k < size; k++) out[o + k] = (v[i]! >>> (8 * k)) & 255;
      from += n * size;
    }
    to += size;
  }
  return out.buffer;
}
