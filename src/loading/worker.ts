/** Draws the loading screen on a thread of its own, whatever the page is busy with. */
import { Laying, Picture, type Order } from './lap';

const post = self.postMessage.bind(self) as (message: string) => void;
let laying: Laying, picture: Picture, canvas: OffscreenCanvas, g: OffscreenCanvasRenderingContext2D, last = 0;

const next = (fn: (now: number) => void) => (self.requestAnimationFrame ? self.requestAnimationFrame(fn) : setTimeout(() => fn(performance.now()), 16));
function frame(now: number) {
  // Sixty pictures a second are plenty, also on a screen that shows twice as many.
  if (now - last < 1000 / 60 - 3 && now > last) { next(frame); return; }
  laying.step(Math.max(0, now - last) / 1000);
  last = now;
  picture.draw(g, canvas.width, canvas.height, laying.at);
  if (laying.there) post('there'); else next(frame);
}

self.onmessage = ({ data }: MessageEvent<Order>) => {
  if ('canvas' in data) {
    canvas = data.canvas; canvas.width = data.w; canvas.height = data.h;
    // Drawn without the graphics chip, which is busy with the forest.
    g = canvas.getContext('2d', { alpha: false, willReadFrequently: true })!;
    laying = new Laying(data.calm); picture = new Picture(data.path, data.km, data.spot);
    last = performance.now(); frame(last);
  } else if ('share' in data) laying.to(data.share, data.done);
  else { canvas.width = data.w; canvas.height = data.h; picture.draw(g, data.w, data.h, laying.at); }
};
