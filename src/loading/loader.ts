/** The loading screen as the page sees it: tell it how far things are, and it does the rest. */
import { MAP } from '../maps';
import { Laying, Picture, SPOT, type Order } from './lap';

const box = document.getElementById('loader');
const bar = box?.querySelector<HTMLElement>('[role=progressbar]') ?? null;
/** index.html shows the first map. Another one takes its place before anything moves. */
if (box && bar && MAP.outline) {
  const [x, y] = MAP.outline.slice(1).split(/[ C]/), set = (what: string, to: Record<string, string>) => { for (const e of box.querySelectorAll(what)) for (const k in to) e.setAttribute(k, to[k]!); };
  document.title = MAP.name;
  box.querySelector('h1')!.textContent = MAP.name;
  box.querySelector('.l-of')!.textContent = `of ${MAP.km} km`;
  bar.dataset.km = MAP.km;
  set('path', { d: MAP.outline }); set('circle', { cx: x!, cy: y! });
  if (MAP.count) { const [cx, foot] = MAP.count; set('.km', { x: `${cx}`, y: `${foot}` }); set('.l-of', { x: `${cx}`, y: `${foot + 30}` }); }
}
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const path = bar?.querySelector('path')?.getAttribute('d') ?? '', km = Number(bar?.dataset.km ?? 0), spot = MAP.count ?? SPOT;
let share = 0, done = false, send: (o: { share: number; done: boolean }) => void = () => {}, arrived: () => void = () => {};
const there = new Promise<void>((r) => { arrived = r; });

/** The canvas lies over the drawing in index.html, which shows the same until the first picture is there. */
function sheet(): { canvas: HTMLCanvasElement; size: () => { w: number; h: number } } {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  bar!.append(canvas);
  return { canvas, size: () => { const k = Math.min(3, devicePixelRatio || 1); return { w: Math.max(1, Math.round(canvas.clientWidth * k)), h: Math.max(1, Math.round(canvas.clientHeight * k)) }; } };
}

/** For browsers that can't hand a canvas to another thread: the same picture, moved by the page itself. */
function byPage() {
  const { canvas, size } = sheet(), g = canvas.getContext('2d', { alpha: false }), laying = new Laying(calm), picture = new Picture(path, km, spot);
  if (!g) { arrived(); return; }
  laying.to(share, done); send = (o) => laying.to(o.share, o.done);
  let last = performance.now();
  const frame = (now: number) => {
    const { w, h } = size();
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    laying.step(Math.max(0, now - last) / 1000); last = now;
    picture.draw(g, w, h, laying.at);
    if (laying.there) arrived(); else requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

function byWorker() {
  const { canvas, size } = sheet(), worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  const off = canvas.transferControlToOffscreen(), tell = (o: Order, give: Transferable[] = []) => worker.postMessage(o, give);
  tell({ canvas: off, path, km, spot, calm, ...size() }, [off]);
  send = (o) => tell(o);
  const watch = new ResizeObserver(() => tell(size()));
  watch.observe(canvas);
  const end = () => { watch.disconnect(); worker.terminate(); };
  worker.onmessage = () => { arrived(); setTimeout(end, 1500); };
  worker.onerror = () => { end(); canvas.remove(); byPage(); };
}

if (bar && path) {
  try { if ('transferControlToOffscreen' in HTMLCanvasElement.prototype && typeof OffscreenCanvas !== 'undefined') byWorker(); else byPage(); } catch { bar.querySelector('canvas')?.remove(); byPage(); }
}

/** `to` is the share that is ready, 0 to 1. Files are found while others load, so it can fall back; the road never does. */
export function loading(to: number, ready: boolean, note?: string) {
  share = Math.max(share, Math.min(1, to));
  if (ready && !done) { done = true; performance.mark('ready'); }
  send({ share, done });
  bar?.setAttribute('aria-valuenow', String(Math.round(share * 100)));
  const text = box?.querySelector('.note');
  if (text && note && text.textContent !== note) text.textContent = note;
}

/** Waits until the lap is closed, then fades out. */
export async function loaded() {
  if (!box) return;
  await Promise.race([there, new Promise((r) => setTimeout(r, 2500))]);
  box.classList.add('gone');
  setTimeout(() => box.remove(), 1200);
}

/** Says why nothing loads yet, and waits until the rider wants it to. */
export function again(text: string): Promise<void> {
  if (!box) return Promise.resolve();
  const note = box.querySelector('.note')!, was = note.textContent, go = document.createElement('button');
  box.classList.add('failed');
  note.textContent = text;
  go.textContent = 'Try again';
  box.append(go);
  return new Promise((r) => go.addEventListener('click', () => { go.remove(); box.classList.remove('failed'); note.textContent = was; r(); }));
}

/** Loading can't go on: says so where the rider is looking. Returns whether the loading screen was still there. */
export function failed(text: string, ...more: Node[]): boolean {
  if (!box?.isConnected) return false;
  box.classList.add('failed');
  box.querySelector('.note')!.replaceChildren(text, ...more);
  return true;
}
