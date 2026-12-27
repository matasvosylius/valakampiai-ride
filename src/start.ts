/** Small enough to be there at once: starts the loading screen, then fetches the game itself. */
import { takeInvite } from './friends/invite';
import { failed } from './loading/loader';
import { around, offerWayOut } from './loading/inside';
import { countVisits } from './visits';

const app = around();
// Whoever goes on to the real browser is counted there, and not twice.
if (app) await offerWayOut(app);
takeInvite();
if (import.meta.env.PROD) countVisits();

import('./main').catch((e: unknown) => {
  console.error(e);
  failed('The game could not load. Check your internet connection, then reload the page.');
});
