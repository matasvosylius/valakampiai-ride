/** Vercel runs this for /api/board. The work is done in server/board.mjs, because every file in this folder becomes a function of its own. */
import { createBoard } from '../server/board.mjs';

export const config = { maxDuration: 15 };

export default { fetch: createBoard() };
