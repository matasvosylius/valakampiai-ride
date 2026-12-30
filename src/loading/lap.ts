/**
 * The loading screen: the road is laid once round the loop, and somebody rides at its end.
 * Here is how that moves and how it is drawn. It knows nothing of the page, because it runs on a thread of its own (worker.ts):
 * building the world keeps the page itself busy for seconds at a time, and a picture moved by the page would stand still that long.
 */
export interface Pen extends CanvasPathDrawingStyles, CanvasTransform, CanvasRect, CanvasDrawPath, CanvasPath, CanvasFillStrokeStyles, CanvasText, CanvasTextDrawingStyles {}

/** The part of the drawing that is shown, as in the viewBox of index.html. */
export const VIEW = { x: 22, y: 6, w: 356, h: 384 } as const;

/** Where the number stands: the middle of its foot, in the frame of the drawing. Inside the loop of Valakampiai by default. */
export type Spot = readonly [number, number];
export const SPOT: Spot = [192, 196];

/** What the page tells the picture. */
export type Order = { canvas: OffscreenCanvas; path: string; km: number; spot: Spot; w: number; h: number; calm: boolean } | { w: number; h: number } | { share: number; done: boolean };

/** Turns `M x y C …` into a line of points with their distance along it, 0 to 1. */
export function trace(path: string, cut = 14): { x: number[]; y: number[]; at: number[] } {
  const n = (path.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number), x = [n[0]!], y = [n[1]!], at = [0];
  for (let i = 2; i + 5 < n.length; i += 6) {
    const [ax, ay] = [x.at(-1)!, y.at(-1)!], [bx, by, cx, cy, dx, dy] = n.slice(i, i + 6) as [number, number, number, number, number, number];
    for (let k = 1; k <= cut; k++) {
      const t = k / cut, u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t, px = a * ax + b * bx + c * cx + d * dx, py = a * ay + b * by + c * cy + d * dy;
      at.push(at.at(-1)! + Math.hypot(px - x.at(-1)!, py - y.at(-1)!)); x.push(px); y.push(py);
    }
  }
  const all = at.at(-1)!;
  return { x, y, at: at.map((s) => s / all) };
}

/** How far the road is laid. It follows the real share softly, and rolls on gently while no news comes. It never goes back. */
export class Laying {
  at = 0;
  private speed = 0;
  private share = 0;
  private done = false;
  private from = 0;
  private quiet = 0;
  constructor(private calm = false) {}
  get there() { return this.done && this.at === 1; }
  to(share: number, done = false) {
    if (done) this.done = true;
    if (share <= this.share) return;
    this.share = share; this.from = Math.max(this.at, share); this.quiet = 0;
  }
  step(dt: number) {
    if (this.calm) { this.at = this.done ? 1 : Math.max(this.at, this.share); return; }
    this.quiet += dt;
    // Without news it uses up a third of what is left, ever more slowly, so it neither stops nor arrives too early.
    const goal = this.done ? 1 : this.from + Math.max(0, 0.985 - this.from) * 0.34 * (1 - Math.exp(-this.quiet / 5));
    const pull = this.done ? 6 : 2.6, most = this.done ? 1.5 : 0.3;
    for (let left = Math.min(dt, 0.1); left > 1e-6; left -= 1 / 240) {
      const h = Math.min(left, 1 / 240);
      this.speed = Math.min(most, Math.max(0, this.speed + (pull * pull * (goal - this.at) - 2 * pull * this.speed) * h));
      this.at += this.speed * h;
    }
    if (this.done && this.at > 0.9985) this.at = 1;
  }
}

/** Draws the loop with `at` of it laid, on a canvas of w by h points. */
export class Picture {
  private readonly line: ReturnType<typeof trace>;
  private readonly length: number;
  /** A loop ends where it begins, and its drawing says so. The way from one place to another stays open. */
  private readonly loop: boolean;
  constructor(path: string, private km: number, private spot: Spot = SPOT) {
    this.line = trace(path);
    this.loop = /z\s*$/i.test(path);
    const { x, y } = this.line;
    this.length = x.reduce((sum, px, i) => (i ? sum + Math.hypot(px - x[i - 1]!, y[i]! - y[i - 1]!) : 0), 0);
  }
  /** Lays the line on the pen from the start up to `end` and returns where it stops. */
  private run(g: Pen, end: number): [number, number] {
    const { x, y, at } = this.line;
    g.beginPath(); g.moveTo(x[0]!, y[0]!);
    let i = 1;
    while (i < at.length - 1 && at[i]! < end) { g.lineTo(x[i]!, y[i]!); i++; }
    const f = Math.min(1, Math.max(0, (end - at[i - 1]!) / (at[i]! - at[i - 1]!))), px = x[i - 1]! + (x[i]! - x[i - 1]!) * f, py = y[i - 1]! + (y[i]! - y[i - 1]!) * f;
    g.lineTo(px, py);
    return [px, py];
  }
  draw(g: Pen, w: number, h: number, at: number) {
    const k = w / VIEW.w, stroke = (ink: string, width: number) => { g.strokeStyle = ink; g.lineWidth = width; g.stroke(); };
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#f3efe4'; g.fillRect(0, 0, w, h);
    g.setTransform(k, 0, 0, k, -VIEW.x * k, -VIEW.y * k);
    g.lineJoin = 'round'; g.lineCap = 'butt';
    this.run(g, 1); if (this.loop) g.closePath(); stroke('#ddd6c4', 17);
    const [x, y] = this.run(g, at);
    if (at > 0) { stroke('#101312', 17); g.setLineDash([this.length * 0.0075, this.length * 0.0125]); stroke('#f3efe4', 1.8); g.setLineDash([]); }
    for (const [r, ink] of [[17, '#f3efe4'], [11.5, '#ff6a1f']] as const) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = ink; g.fill(); }
    this.number(g, (at * this.km).toFixed(1), ...this.spot);
  }
  /** Every figure gets the same room, so the number stands still while it counts. */
  private number(g: Pen, text: string, x: number, y: number) {
    const sans = 'system-ui, "Segoe UI", sans-serif';
    g.textAlign = 'center'; g.fillStyle = '#101312'; g.font = `700 74px ${sans}`;
    const wide = g.measureText('0').width * 0.985, dot = g.measureText('.').width * 0.94, all = [...text].reduce((s, c) => s + (c === '.' ? dot : wide), 0);
    let left = x - all / 2;
    for (const c of text) { const room = c === '.' ? dot : wide; g.fillText(c, left + room / 2, y); left += room; }
    g.font = `550 19px ${sans}`; g.fillStyle = '#5d6361'; g.fillText(`of ${this.km.toFixed(1)} km`, x, y + 30);
  }
}
