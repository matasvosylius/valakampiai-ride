/** Small helpers for building the interface. */
import type { Segment } from '../workouts/parse';

export type Child = Node | string | null;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K, props: Partial<HTMLElementTagNameMap[K]> & { attrs?: Record<string, string> } = {}, ...children: Child[]
): HTMLElementTagNameMap[K] {
  const { attrs, ...rest } = props;
  const el = Object.assign(document.createElement(tag), rest) as HTMLElementTagNameMap[K];
  if (attrs) for (const k in attrs) el.setAttribute(k, attrs[k]!);
  for (const c of children) if (c !== null) el.append(c);
  return el;
}

export function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>, ...children: SVGElement[]) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const k in attrs) el.setAttribute(k, attrs[k]!);
  el.append(...children);
  return el;
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** 75 -> 1:15, 3675 -> 1:01:15 */
export function clock(seconds: number): string {
  const t = Math.max(0, Math.floor(seconds));
  const two = (n: number) => String(n).padStart(2, '0');
  const m = Math.floor(t / 60);
  return m < 60 ? `${m}:${two(t % 60)}` : `${Math.floor(m / 60)}:${two(m % 60)}:${two(t % 60)}`;
}

/** Unix milliseconds -> Today, 14:05, or 25 Dec, 14:05 */
export function dayTime(at: number, now = Date.now()): string {
  const d = new Date(at), ago = (days: number) => { const e = new Date(now); e.setDate(e.getDate() - days); return e.toDateString() === d.toDateString(); };
  return `${ago(0) ? 'Today' : ago(1) ? 'Yesterday' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
}

/** 45 -> 45 min, 75 -> 1 h 15, 120 -> 2 h. */
export const lasts = (minutes: number) => minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${String(minutes % 60).padStart(2, '0')}` : ''}`;

/** 598.34 -> 9:58.3, for times that may lie close together. */
export const tenths = (seconds: number) => { const t = Math.round(seconds * 10); return `${clock(t / 10)}.${t % 10}`; };

/** 1 -> 1st, 12 -> 12th, 23 -> 23rd */
export const nth = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;

export function minutes(seconds: number): string {
  const m = Math.round(seconds / 60);
  if (m < 1) return `${Math.round(seconds)} s`;
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

export function describe(s: Segment): string {
  const d = clock(s.duration);
  if (s.from === null || s.to === null) return `${d} free ride`;
  return s.from === s.to ? `${d} at ${s.from} W` : `${d}, ${s.from} to ${s.to} W`;
}

export const message = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);
/** Closing the browser's Bluetooth window arrives as an error, but nothing went wrong. */
export const cancelled = (e: unknown) => e instanceof Error && (e.name === 'NotFoundError' || /cancel/i.test(e.message));

/** Line drawings on a 24 by 24 grid. */
const ICONS = {
  trainer: 'M12 16.2a6.6 6.6 0 1 0 0-13.2a6.6 6.6 0 0 0 0 13.2zM12 11.5a1.9 1.9 0 1 0 0-3.8a1.9 1.9 0 0 0 0 3.8zM8.2 15L5.4 20.5M15.8 15l2.8 5.5M3.2 20.5h17.6',
  heart: 'M12 20S4 15.2 4 9.4A4.3 4.3 0 0 1 12 7.3a4.3 4.3 0 0 1 8 2.1C20 15.2 12 20 12 20zM6.8 12h2.7l1.4-2.6 2 4.6 1.3-2h3',
  workout: 'M4 20v-5h4v5M8 20V9h4v11M12 20v-8h4v8M16 20V5h4v15M3 20h18',
  ghost: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9v4.2l2.6 1.6M9.5 2.5h5',
  maps: 'M9 4.5L3.5 6.8v12.7L9 17.2l6 2.3 5.5-2.3V4.5L15 6.8zM9 4.5v12.7M15 6.8v12.7',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.6a2.4 2.4 0 1 0 0 4.8 2.4 2.4 0 0 0 0-4.8zM9 14.6a2.4 2.4 0 1 0 0 4.8 2.4 2.4 0 0 0 0-4.8z',
  friends: 'M9 11a3.4 3.4 0 1 0 0-6.8A3.4 3.4 0 0 0 9 11zM2.8 19.5a6.2 6.2 0 0 1 12.4 0M16 4.6a3.4 3.4 0 0 1 0 6M17.6 13.8a6.2 6.2 0 0 1 3.6 5.7',
  mic: 'M12 14.5a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v5.5a3 3 0 0 0 3 3zM5.8 11.5a6.2 6.2 0 0 0 12.4 0M12 17.7V21M9 21h6',
  board: 'M8 4h8v5.5a4 4 0 0 1-8 0zM8 5.8H4.6V7A3.4 3.4 0 0 0 8 10.4M16 5.8h3.4V7a3.4 3.4 0 0 1-3.4 3.4M12 13.5V20M8 20h8',
  plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', close: 'M6 6l12 12M18 6L6 18',
  tilt: 'M3.5 16.5L12 21l8.5-4.5L12 12zM12 12V3M8.8 6L12 3l3.2 3',
  centre: 'M12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM12 2.5V6M12 18v3.5M2.5 12H6M18 12h3.5M12 12h.01',
  check: 'M5 12.5l4.6 4.5L19 7.5',
  go: 'M7 17L17 7M8.5 7H17v8.5', preview: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
} as const;
export type Icon = keyof typeof ICONS;
export const icon = (name: Icon) => svg('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' }, svg('path', { d: ICONS[name] }));
