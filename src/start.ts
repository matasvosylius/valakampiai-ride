/** Small enough to be there at once: starts the loading screen, then fetches the game itself. */
import { takeInvite } from './friends/invite';
import { failed } from './loading/loader';
import { around, offerWayOut } from './loading/inside';
import { INSIDE } from './over/inside';
import { countVisits } from './visits';

const app = around();
// Whoever goes on to the real browser is counted there, and not twice.
if (app) await offerWayOut(app);
takeInvite();
// The page with the other map, inside this one, is the same visit.
if (import.meta.env.PROD && !INSIDE) countVisits();

import('./main').catch((e: unknown) => {
  console.error(e);
  failed('The game could not load. Check your internet connection, then reload the page.');
});
