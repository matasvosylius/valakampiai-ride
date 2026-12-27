/** Vercel runs this for /api/friends. The work is done in server/friends.mjs, because every file in this folder becomes a function of its own. */
import { createFriends } from '../server/friends.mjs';

export const config = { maxDuration: 15 };

export default { fetch: createFriends() };
