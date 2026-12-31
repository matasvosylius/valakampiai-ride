/**
 * What comes into sight is made a little with every picture, so that no picture has to wait for it. When a ride comes over from another map (over/link.ts), this page has time
 * before anybody sees it, and then nothing may be missing. So all of it is made at once.
 */
const haste = { on: false, more: false };

/** Until when to go on making things: a picture has `ms` to spare for it. */
export const spare = (ms: number) => performance.now() + (haste.on ? 250 : ms);
/** Something within sight is still to be made. */
export const unfinished = () => { haste.more = true; };
/** Does `work` without a thought for the next picture. True if something is left to be made. */
export function hurry(work: () => void): boolean {
  haste.on = true; haste.more = false;
  try { work(); } finally { haste.on = false; }
  return haste.more;
}
