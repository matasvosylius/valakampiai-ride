/** The link to a ride with friends: `/?ride=ABC234`, and `&map=…` behind it unless it is the first map. Small, because it is there from the start; everything else in this folder is loaded when somebody joins. */
import { inAddress, MAP } from '../maps';
import type { Talk } from '../ui/types';

const KEPT = 'valakampiai-ride', NAME = 'valakampiai-name', LAST = 'valakampiai-last-ride', TALK = 'valakampiai-talk';

/** `in`: this tab has joined the ride, and does so again by itself when the page is loaded anew. */
export interface Invite { ride: string; in: boolean }

/** The code in a link, or typed by hand, or null. */
export function codeIn(text: string): string | null {
  const m = /[?&]ride=([a-z0-9]{6})(?![a-z0-9])/i.exec(text) ?? /^([a-z0-9]{6})$/i.exec(text.replace(/[\s-]/g, ''));
  return m ? m[1]!.toUpperCase() : null;
}
export const linkTo = (ride: string) => [`${location.origin}/?ride=${ride}`, inAddress(MAP.id)].filter(Boolean).join('&');

export function keepInvite(i: Invite | null) { try { if (i) sessionStorage.setItem(KEPT, JSON.stringify(i)); else sessionStorage.removeItem(KEPT); } catch { /* then a reload asks again */ } }
export function invite(): Invite | null {
  try { const i = JSON.parse(sessionStorage.getItem(KEPT) ?? 'null') as Invite | null; if (i && codeIn(i.ride)) return i; } catch { /* nothing is kept */ }
  const ride = codeIn(location.search);
  return ride ? { ride, in: false } : null;
}
/** Takes the code out of the address, so that it doesn't end up in the statistics or in a bookmark. */
export function takeInvite() {
  const ride = codeIn(location.search);
  if (!ride) return;
  keepInvite({ ride, in: false });
  if (invite()?.ride === ride) history.replaceState(null, '', [location.pathname, inAddress(MAP.id)].filter(Boolean).join('?'));
}

/** The ride they were in last time. The link works for a week after anybody last used it, so the same friends can meet on the same road again and again. */
export function lastRide(): string | null { try { return codeIn(localStorage.getItem(LAST) ?? ''); } catch { return null; } }
export function keepLast(ride: string | null) { try { if (ride) localStorage.setItem(LAST, ride); else localStorage.removeItem(LAST); } catch { /* the link still works */ } }

/** What friends call the rider. */
export const keptName = () => { try { return localStorage.getItem(NAME) ?? ''; } catch { return ''; } };
export const keepName = (name: string) => { try { localStorage.setItem(NAME, name); } catch { /* they type it again */ } };

/** The voice chat they chose last. Until they choose, they hear the others and nobody hears them. */
export const keptTalk = (): Talk => { try { const t = localStorage.getItem(TALK); return t === 'none' || t === 'push' || t === 'open' ? t : 'listen'; } catch { return 'listen'; } };
export const keepTalk = (t: Talk) => { try { localStorage.setItem(TALK, t); } catch { /* they choose it again */ } };
