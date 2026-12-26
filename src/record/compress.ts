/** A canvas as a JPEG file. Reading a large one back from the graphics card holds up the page for 25 ms and more, so a worker does it. */
import type { Order } from './compress.worker';

let worker: Worker | null = null, able = typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined' && typeof createImageBitmap !== 'undefined', orders = 0;
const waiting = new Map<number, (file: Blob | null) => void>();

function hire(): Worker {
  const w = new Worker(new URL('./compress.worker.ts', import.meta.url), { type: 'module' });
  w.onmessage = ({ data }: MessageEvent<{ id: number; file: Blob | null }>) => { if (!data.file) able = false; waiting.get(data.id)?.(data.file); waiting.delete(data.id); };
  w.onerror = () => { able = false; for (const done of waiting.values()) done(null); waiting.clear(); };
  return w;
}

/** The page does it, for browsers whose workers cannot draw. */
const byHand = (drawn: HTMLCanvasElement, width: number, height: number) => new Promise<Blob | null>((done) => {
  const sheet = document.createElement('canvas'), g = (sheet.width = width, sheet.height = height, sheet.getContext('2d', { alpha: false }));
  if (!g) { done(null); return; }
  g.drawImage(drawn, 0, 0, width, height);
  sheet.toBlob((file) => { sheet.width = sheet.height = 0; done(file); }, 'image/jpeg', 0.92);
});

/** Takes the drawing at once, before it changes, and gives the file when it is ready, or null. */
export async function compress(drawn: HTMLCanvasElement, width: number, height: number): Promise<Blob | null> {
  if (!able) return byHand(drawn, width, height);
  const copy = createImageBitmap(drawn);
  try {
    const bitmap = await copy, id = ++orders, order: Order = { id, bitmap, width, height };
    return await new Promise((done) => { waiting.set(id, done); (worker ??= hire()).postMessage(order, [bitmap]); });
  } catch { able = false; return null; }
}
