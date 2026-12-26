/** The long rides never let go of the thread. Without a moment between tests the runner hears nothing for a minute on a slow computer, and gives up. */
import { afterEach } from 'vitest';
import './quick-plans';

const next = setImmediate; // the real one, also where a test has its own clock
afterEach(() => new Promise<void>((done) => { next(done); }));
