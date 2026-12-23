/**
 * A link tapped in LinkedIn, Instagram and the like opens in a small browser inside that app. It often gets much less memory than the phone's own one
 * and then closes the ride without a word. So there the game doesn't start by itself: it offers the way out to the real browser first.
 */
import { closedBefore } from '../world/crash';

const APPS: [RegExp, string][] = [
  [/LinkedInApp/i, 'LinkedIn'], [/Instagram/i, 'Instagram'], [/Barcelona/, 'Threads'], [/Messenger/i, 'Messenger'], [/FBAN|FBAV|FB_IAB/, 'Facebook'], [/musical_ly|Bytedance|TikTok/i, 'TikTok'],
  [/Snapchat/i, 'Snapchat'], [/Twitter/i, 'X'], [/Pinterest/i, 'Pinterest'],
];

/** The app this page is shown in, "this app" for one without a known name, or null in a browser of its own. `installed`: opened from the home screen. */
export function appAround(agent: string, installed: boolean): string | null {
  const iphone = /iPhone|iPad|iPod/.test(agent), android = /Android/.test(agent);
  if (installed || !(iphone || android)) return null;
  for (const [mark, name] of APPS) if (mark.test(agent)) return name;
  // Every real browser on an iPhone calls itself Safari as well; a window inside an app doesn't. Android marks them with "wv".
  return (iphone && !/Safari\//.test(agent)) || (android && /; wv\)/.test(agent)) ? 'this app' : null;
}

/** The address that opens `url` in the phone's own browser. */
export const wayOut = (agent: string, url: string) => (/Android/.test(agent) ? `intent:${url}#Intent;end` : `x-safari-${url}`);

export const around = () => appAround(navigator.userAgent, (navigator as Navigator & { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches);

/** Shows the way out instead of the loading picture. Resolves only if they want to ride here all the same. */
export function offerWayOut(app: string): Promise<void> {
  const box = document.getElementById('loader')!, note = box.querySelector('.note')!, was = note.textContent;
  const here = app === 'this app' ? 'this app’s browser' : `the ${app} browser`;
  const add = <K extends 'a' | 'button' | 'p'>(tag: K, kind: string, text: string) => { const e = document.createElement(tag); e.className = kind; e.textContent = text; box.append(e); return e; };
  box.classList.add('inside');
  note.textContent = `The ride is too big for ${here}.`;
  const out = add('a', 'out', 'Open in browser'), help = document.createElement('p');
  help.className = 'help';
  help.setAttribute('role', 'status');
  out.href = wayOut(navigator.userAgent, location.origin + location.pathname + location.search);
  // Not every app lets go of its visitors. Then they are told how to leave by hand.
  out.addEventListener('click', () => setTimeout(() => { if (!document.hidden) help.textContent = `Nothing happened? Tap ••• in the corner and open it in your browser, or type ${location.host} there.`; }, 1500));
  return new Promise((go) => {
    // Once it has been closed here, trying again would only end the same way.
    let tried = true;
    try { tried = closedBefore(localStorage, Date.now()); } catch { /* nothing is kept here, so nothing is known */ tried = false; }
    const stay = tried ? null : add('button', 'stay', 'Ride a lighter version here');
    stay?.addEventListener('click', () => { for (const e of [out, stay, help]) e.remove(); box.classList.remove('inside'); note.textContent = was; go(); });
    box.append(help);
  });
}
