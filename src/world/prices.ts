/** The lit rows of a price pylon at a filling station: which fuel, and what a litre costs. */
import { Frame, box, type Buf, type RGB } from './buildings';

/** From top to bottom. What it costs is only an example. */
export const FUELS: readonly (readonly [fuel: string, price: string])[] = [['95', '1.459'], ['98', '1.569'], ['D', '1.499'], ['LPG', '0.689'], ['D+', '1.589']];
export const FIELD = '#20262c';
const NAME: RGB = [0.95, 0.97, 1], LIT: RGB = [1.9, 1.35, 0.5];

/** Bars of a digit or a letter: top, upper right, lower right, bottom, lower left, upper left, middle. */
const BARS: Record<string, string> = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', D: 'abcdef', L: 'fed', P: 'abfeg', G: 'afedc', '+': 'g|' };
/** Text of such bars in a box of w x h, just before the plane at `z`. */
function lit(b: Buf, f: Frame, text: string, u: number, v: number, w: number, h: number, z: number, c: RGB): void {
  const n = [...text.replace('.', '')].length, one = Math.min(h * 0.62, (w / n) * 0.84), step = one / 0.84, t = Math.min(h * 0.15, one * 0.24), bar = (x0: number, x1: number, y0: number, y1: number) => box(b, f, x0, x1, y0, y1, z, z + 0.004, c, 'blrtd');
  let x = u + (w - step * n) / 2 + (step - one) / 2;
  for (const s of text) {
    if (s === '.') { bar(x - (step - one) / 2 - t * 0.45, x - (step - one) / 2 + t * 0.45, v, v + t); continue; }
    for (const k of BARS[s] ?? '') {
      if (k === 'a') bar(x, x + one, v + h - t, v + h); else if (k === 'g') bar(x, x + one, v + (h - t) / 2, v + (h + t) / 2); else if (k === 'd') bar(x, x + one, v, v + t); else if (k === '|') bar(x + (one - t) / 2, x + (one + t) / 2, v + h * 0.22, v + h * 0.78);
      else { const right = k === 'b' || k === 'c', up = k === 'b' || k === 'f'; bar(right ? x + one - t : x, right ? x + one : x + t, up ? v + h / 2 : v, up ? v + h : v + h / 2); }
    }
    x += step;
  }
}

/** Row `k` of the pylon, on a dark field `w` wide and `h` high whose lower left corner is at u, v. */
export function priceRow(b: Buf, f: Frame, k: number, u: number, v: number, w: number, h: number, z: number): void {
  const [fuel, price] = FUELS[k % FUELS.length]!, m = h * 0.2;
  lit(b, f, fuel, u + w * 0.05, v + m, w * 0.25, h - 2 * m, z, NAME); lit(b, f, price, u + w * 0.36, v + m, w * 0.59, h - 2 * m, z, LIT);
}
