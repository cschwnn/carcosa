// Google's Antigravity CLI. The chat only looks whether it's here: it can't talk to it yet.

import { globalProgram } from './local.js';

export const name = 'Antigravity';

/** See providers.js. */
export const status = async () => ({ state: globalProgram('agy') ? 'unsupported' : 'missing' });
