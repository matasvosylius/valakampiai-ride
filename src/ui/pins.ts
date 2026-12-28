/** Names and the starting point standing over the map. Each hangs on a thin stem from its place on the ground. */
import type { Route } from '../ride/route';
import { h } from './dom';
import type { MapView } from './types';

interface Pin { el: HTMLElement; e: number; n: number; stem: number; shift: number; w: number; tall: number; shown: boolean }
export interface Place { name: string; e: number; n: number; kind: 'street' | 'beach' | 'bridge' | 'village'; go?: () => void; hint?: string }

/** Length of the shortest stem, pixels. A label that would cover a neighbour goes one or two storeys higher. */
const STEM = 30, POLE = 46, STOREYS = [0, 1, 2];

/** Left, top, right, bottom. */
export type Box = [number, number, number, number];
export const meet = (a: Box, b: Box) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];

/** The smallest sideways step that takes `box` clear of every card, or null if that is more than `most`. */
export function freeShift(box: Box, cards: Box[], most: number): number | null {
  const near = cards.filter((c) => box[1] <= c[3] && box[3] >= c[1]);
  const steps = [0, ...near.flatMap((c) => [c[0] - box[2] - 1, c[2] - box[0] + 1])].sort((a, b) => Math.abs(a) - Math.abs(b));
  return steps.find((d) => Math.abs(d) <= most && !near.some((c) => meet(c, [box[0] + d, box[1], box[2] + d, box[3]]))) ?? null;
}

export class Pins {
  readonly el = h('div', { className: 'pins' });
  readonly dot = h('div', { className: 'start-dot' }, h('i'));
  private readonly pins: Pin[];
  private readonly start: Pin;
  private readonly startText = h('span');
  private map: MapView | null = null;

  constructor(private readonly route: Route, places: Place[], private readonly go: (s: number) => void) {
    this.pins = places.map((p) => {
      const className = `name ${p.kind}`;
      return this.make(p.go ? h('button', { type: 'button', className, onclick: p.go, title: p.hint ?? '' }, p.name) : h('div', { className }, p.name), p.e, p.n);
    });
    this.start = this.make(h('div', { className: 'flag' }, this.startText), 0, 0);
    this.start.el.classList.add('start');
    this.el.append(this.dot);
    this.drag();
  }

  private make(label: HTMLElement, e: number, n: number): Pin {
    const el = h('div', { className: 'pin' }, h('i', { className: 'stem' }), label);
    this.el.append(el);
    return { el, e, n, stem: 0, shift: 0, w: 0, tall: 0, shown: true };
  }

  attach(map: MapView) { this.map = map; this.update(); }

  setStart(s: number, text: string) {
    const p = this.route.at(s);
    Object.assign(this.start, { e: p.x, n: p.n, w: 0 });
    this.startText.textContent = text;
    this.update();
  }

  /** The cards, which labels keep clear of. */
  avoid(cards: DOMRect[]) {
    // The window's own edges count as cards too.
    this.cards = [[-1e4, -1e4, 5, 1e4], [innerWidth - 5, -1e4, 1e4, 1e4], ...cards.map((c): Box => [c.left - 6, c.top - 6, c.right + 6, c.bottom + 6])];
    this.update();
  }
  private cards: Box[] = [];

  /** Put every label where its place now appears. The start comes first; a name with no free spot steps aside. */
  update() {
    const { map } = this;
    if (!map || this.el.offsetParent === null) return;
    const taken: Box[] = [];
    for (const p of [this.start, ...this.pins]) {
      if (!p.w) { const label = p.el.lastElementChild as HTMLElement; p.w = label.offsetWidth; p.tall = label.offsetHeight; }
      const at = map.project(p.e, p.n), here: Box = [at.x, at.y, at.x, at.y], first = p === this.start;
      let spot: { stem: number; shift: number; box: Box } | null = null;
      // The start hides only when it is outside the window, other names also behind a card.
      if (at.seen && !(first ? this.cards.slice(0, 2) : this.cards).some((c) => meet(c, here))) {
        for (const storey of STOREYS) {
          const stem = (first ? POLE : STEM) + storey * (this.start.tall + 9);
          const over = (d: number): Box => [at.x - p.w / 2 + d, at.y - stem - p.tall, at.x + p.w / 2 + d, at.y - stem];
          // The start is a flag: it flies to the right of its pole, or to the left where there is no room.
          const shift = first ? (p.w / 2) * (this.cards.some((c) => meet(c, over(p.w / 2))) ? -1 : 1) : freeShift(over(0), this.cards, p.w / 2 - 16);
          const box = over(shift ?? 0);
          if (first || (shift !== null && !taken.some((t) => meet(t, box)))) { spot = { stem, shift: shift ?? 0, box }; break; }
        }
      }
      if (p.shown !== !!spot) { p.shown = !!spot; p.el.classList.toggle('away', !spot); if (first) this.dot.classList.toggle('away', !spot); }
      if (!spot) continue;
      const { box, stem, shift } = spot;
      taken.push([box[0] - 4, box[1] - 3, box[2] + 4, box[3] + 3]);
      if (stem !== p.stem) { p.stem = stem; p.el.style.setProperty('--stem', `${stem}px`); }
      if (shift !== p.shift) { p.shift = shift; p.el.style.setProperty('--shift', `${shift.toFixed(1)}px`); }
      p.el.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`;
      if (first) { this.dot.style.transform = p.el.style.transform; taken.push([at.x - 16, at.y - 16, at.x + 16, at.y + 16]); }
    }
  }

  private drag() {
    const { dot } = this;
    dot.addEventListener('pointerdown', (e) => { if (e.button) return; dot.setPointerCapture(e.pointerId); dot.classList.add('held'); });
    dot.addEventListener('pointermove', (e) => {
      if (!this.map || !dot.hasPointerCapture(e.pointerId)) return;
      const s = this.map.nearest(e.clientX, e.clientY);
      if (s !== null) this.go(s);
    });
    for (const end of ['pointerup', 'pointercancel'] as const) dot.addEventListener(end, () => dot.classList.remove('held'));
  }
}
