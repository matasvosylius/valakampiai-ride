/**
 * Vercel runs this for every address under /strava/ (see the rewrite in vercel.json). The work is
 * done in server/strava-online.mjs, because every file in this folder becomes a function of its own.
 */
import { createOnlineHandler } from '../server/strava-online.mjs';

// Seconds. The handler itself stops waiting for Strava after 45.
export const config = { maxDuration: 60 };

export default { fetch: createOnlineHandler() };
