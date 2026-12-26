/** Riding with a finger: no buttons, only a tap and four ways to swipe. */
export type Gesture = 'tap' | 'left' | 'right' | 'up' | 'down';

/** On a touch screen, where there are no keys. */
export const TOUCH = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

/** What a finger meant that moved `dx` to the right and `dy` down (pixels) in `ms`. Anything unclear means nothing. */
export function gesture(dx: number, dy: number, ms: number): Gesture | null {
  const far = Math.hypot(dx, dy);
  if (far < 10) return ms < 600 ? 'tap' : null;
  if (far < 45 || ms > 1200) return null;
  // Clearly along one way, not in between.
  if (Math.abs(dx) > Math.abs(dy) * 1.5) return dx > 0 ? 'right' : 'left';
  if (Math.abs(dy) > Math.abs(dx) * 1.5) return dy < 0 ? 'up' : 'down';
  return null;
}
