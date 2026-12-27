/** What this computer or phone can draw, and the quality to begin with as long as nobody has chosen one. */
import type { Quality } from './pace';

export interface Device {
  /** Name of the graphics chip as the browser gives it; some browsers only say who made it. */
  chip: string;
  /** Largest picture it takes, pixels along one side. */
  largest: number;
  /** A phone or a tablet. */
  handheld: boolean;
  /** Gigabytes, roughly; only Chrome and Edge tell. */
  memory?: number;
  cores?: number;
}

/** A phone or a tablet, whatever its browser calls it. */
export function handheld(nav: Pick<Navigator, 'userAgent' | 'platform' | 'maxTouchPoints'> & { userAgentData?: { mobile: boolean } } = navigator): boolean {
  // An iPad says it is a Mac, but no Mac has a touch screen.
  return nav.userAgentData?.mobile || /Android|iPhone|iPad|Mobile/.test(nav.userAgent) || (/Mac/.test(nav.platform) && nav.maxTouchPoints > 1);
}

let phone = false;
/**
 * The game for phones and tablets. Their browsers close a page that takes much memory, so it leaves out what a ride doesn't need: the view from
 * above, bus 15, the finest shapes, and a good part of the points in every picture.
 * Nor are edges smoothed, so a leaf is either there or not (`alphaToCoverage`): half of one would let the page behind the picture shine through.
 */
export const usePhone = () => { phone = true; };
export const onPhone = () => phone;

/** Looks at the graphics chip through a drawing surface of its own. Null if this browser has no WebGL 2, without which there is no picture. */
export function look(): Device | null {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return null;
  const named = gl.getExtension('WEBGL_debug_renderer_info'), nav = navigator as Navigator & { deviceMemory?: number };
  const out: Device = {
    chip: String(gl.getParameter(named ? named.UNMASKED_RENDERER_WEBGL : gl.RENDERER)), largest: gl.getParameter(gl.MAX_TEXTURE_SIZE) as number,
    handheld: handheld(),
    memory: nav.deviceMemory, cores: nav.hardwareConcurrency,
  };
  gl.getExtension('WEBGL_lose_context')?.loseContext(); // browsers keep only a few of these at a time
  return out;
}

/** Drawn by the processor instead of a graphics chip: many times too slow for a ride. */
export const unaided = (d: Device) => /swiftshader|llvmpipe|softpipe|basic render|software/i.test(d.chip);

/**
 * High for graphics chips about as fast as the one this game was made on, low for whatever is small, old or in a pocket, medium for the rest.
 * A wrong guess is no disaster: the picture gets coarser by itself when drawing takes too long, and the choice is in the settings.
 */
export function firstQuality(d: Device | null): Quality {
  if (!d || unaided(d) || d.handheld || d.largest < 8192 || (d.memory ?? 8) <= 4 || (d.cores ?? 8) <= 2) return 'low';
  const { chip } = d;
  if (/Apple M\d+ (Pro|Max|Ultra)|Apple M([3-9]|\d\d)/.test(chip)) return 'high';
  if (/RTX|GTX 1[06][678]0|Radeon (RX|Pro) ([5-9]\d\d\d|5[789]0)|Arc.{0,6}[AB][57]\d\d/i.test(chip)) return 'high';
  // The graphics built into most older office laptops and into small Chromebooks are ten times slower than the above.
  if ((/Intel/i.test(chip) && !/Xe|Arc/.test(chip)) || /Mali|PowerVR|Adreno \(TM\) \d/.test(chip)) return 'low';
  return 'medium';
}

/** Thrown when there is no way to draw. Its message is meant for the player. */
export class NoPicture extends Error {}
