/** Puts the ride display over the picture the game drew at the same moment, as it stood on the screen. */
import { compress } from './compress';
import type { Shot } from './picture';

const LONGEST = 1920;

/** The styles as they were written: read back rule by rule, browsers lose a `font` with a variable in it. */
const styles = async () => (await Promise.all([...document.styleSheets].map(async (s) => {
  try {
    if (!s.href) return s.ownerNode!.textContent;
    const answer = await fetch(s.href);
    if (answer.ok && answer.headers.get('content-type')?.startsWith('text/css')) return await answer.text();
  } catch { /* no network, or not ours */ }
  try { return [...s.cssRules].map((r) => r.cssText).join('\n'); } catch { return ''; }
}))).join('\n');

/** The display as a drawing of its own. It has the size the window had, so everything measured by the window comes out the same. */
export function drawing({ el, width, height }: Shot['display'], css: string): string {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), style = document.createElementNS(NS, 'style'), room = document.createElementNS(NS, 'foreignObject');
  for (const x of [svg, room]) { x.setAttribute('width', String(width)); x.setAttribute('height', String(height)); }
  style.textContent = css;
  const box = document.createElement('div'), ui = document.createElement('div');
  box.setAttribute('style', `position:relative;width:${width}px;height:${height}px`);
  ui.className = 'ui';
  const page = document.querySelector('.ui');
  if (page) ui.style.fontFamily = getComputedStyle(page).fontFamily;
  ui.append(el);
  box.append(ui);
  room.append(box);
  svg.append(style, room);
  return new XMLSerializer().serializeToString(svg);
}

const load = (src: string) => new Promise<HTMLImageElement>((done, fail) => {
  const img = new Image();
  img.onload = () => done(img);
  img.onerror = () => fail(new Error('The browser could not draw this.'));
  img.src = src;
});

/** The picture with the display on it. Browsers that won't draw a page into a picture give the picture alone. */
export async function screenshot({ drawn, display }: Pick<Shot, 'drawn' | 'display'>): Promise<Blob> {
  const url = URL.createObjectURL(drawn), sheet = document.createElement('canvas');
  try {
    // A data address, because a blob: one would lock the canvas.
    const [game, numbers] = await Promise.all([load(url), styles().then((css) => {
      if (!css.includes('.hud')) throw new Error('The display has lost its looks.');
      return load(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(drawing(display, css))}`);
    })]);
    // On a phone the game draws fewer points than the screen has. The numbers are as sharp as the screen all the same.
    const { width: w, height: h } = display, k = Math.min(LONGEST / Math.max(w, h), Math.max(game.naturalWidth / w, Math.min(devicePixelRatio, 2)));
    sheet.width = Math.round(w * k);
    sheet.height = Math.round(h * k);
    const cx = sheet.getContext('2d', { alpha: false })!;
    cx.imageSmoothingQuality = 'high';
    cx.drawImage(game, 0, 0, sheet.width, sheet.height);
    cx.drawImage(numbers, 0, 0, sheet.width, sheet.height);
    return await compress(sheet, sheet.width, sheet.height) ?? drawn;
  } catch {
    return drawn;
  } finally {
    URL.revokeObjectURL(url);
    sheet.width = sheet.height = 0;
  }
}
