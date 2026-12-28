/** Which files the pictures come from, and one copy of each on the graphics card however many things use it. */
import * as THREE from 'three';
import { onPhone } from './device';
import type { Quality } from './pace';

/** Written by vite.config.ts: where the smaller copies of the files are, and in the finished site a mark on each that changes when it does. */
declare const __FILES__: Record<string, string>;
let set: Quality = 'high';
/** Choose the pictures for this quality. Has to come before anything is loaded; a change later on counts from the next start. */
export const usePictures = (quality: Quality) => { set = quality; };
/** On phones and weak computers everything baked by the game itself is made smaller too. */
export const small = () => set === 'low';
/** Everywhere but on the strongest computers the page keeps nothing twice that the graphics card has as well. */
export const lean = () => set !== 'high';
/** Phones have smaller copies of the largest pictures, and otherwise those of the low set. */
export const address = (url: string, kind: string = set) => (onPhone() && kind === set ? __FILES__[`phone:${url}`] : undefined) ?? __FILES__[`${kind}:${url}`] ?? __FILES__[url] ?? url;
THREE.DefaultLoadingManager.setURLModifier((url) => address(url));

let anisotropy = 8;
export const setAnisotropy = (n: number) => { anisotropy = n; };

const loader = new THREE.ImageLoader();
const pictures = new Map<string, { source: THREE.Source; waiting: THREE.Texture[] | null }>();

/** Everybody gets a texture of their own to set up, but the picture in it is shared: loaded once and sent to the graphics card once. */
export function texture(url: string, kind: 'color' | 'data'): THREE.Texture {
  const t = new THREE.Texture();
  let p = pictures.get(url);
  if (!p) {
    const made = { source: t.source, waiting: [] as THREE.Texture[] | null };
    pictures.set(url, (p = made));
    loader.load(url, (image) => {
      made.source.data = image;
      for (const w of made.waiting ?? []) w.needsUpdate = true;
      made.waiting = null;
    });
  }
  t.source = p.source;
  // A version of its own is enough for a late one: the picture itself is not new.
  if (p.waiting) p.waiting.push(t); else t.version++;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = anisotropy;
  if (kind === 'color') t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const sent = new Map<string, THREE.Source>();
/** The same for textures somebody made from a picture themselves: the second one for a picture takes the first one's place on the card. */
export function share(t: unknown) {
  if (!(t instanceof THREE.Texture) || !(t.image instanceof HTMLImageElement)) return;
  const { src } = t.image, first = sent.get(src);
  // Alike in this too, or the card would still keep one for each. High keeps the small difference.
  if (set !== 'high') t.anisotropy = anisotropy;
  if (first) { t.source = first; return; }
  sent.set(src, t.source);
  if (small() && t.image.width > 2048) t.source.data = halved(t.image);
}

export function halved(image: HTMLImageElement | HTMLCanvasElement): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = image.width / 2; cv.height = image.height / 2;
  cv.getContext('2d')!.drawImage(image, 0, 0, cv.width, cv.height);
  return cv;
}

/**
 * Pictures the game takes of its own trees are drawn with smooth edges, in buffers four times their size that would stay on the card for good.
 * Once such a picture is finished, let go of them. If it ever has to be drawn again, after the card was lost, they come back by themselves.
 */
export function finished(renderer: THREE.WebGLRenderer, picture: THREE.Texture) {
  const gl = renderer.getContext(), held = renderer.properties.get(picture.renderTarget) as {
    __webglMultisampledFramebuffer?: WebGLFramebuffer; __webglColorRenderbuffer?: WebGLRenderbuffer[]; __webglDepthRenderbuffer?: WebGLRenderbuffer; __webglDepthbuffer?: WebGLRenderbuffer; __webglFramebuffer?: WebGLFramebuffer;
  };
  renderer.setRenderTarget(null);
  for (const f of [held.__webglMultisampledFramebuffer, held.__webglFramebuffer]) if (f) gl.deleteFramebuffer(f);
  for (const b of [...(held.__webglColorRenderbuffer ?? []), held.__webglDepthRenderbuffer, held.__webglDepthbuffer]) if (b) gl.deleteRenderbuffer(b);
}
