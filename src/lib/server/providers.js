// The programs on this computer that can answer. Each one is a module with
//   name     as shown in the model menu
//   status() → { state, models, usual, command }
//              state is ready, missing, signed-out, broken or unsupported (here, but not connected),
//              models are { id, name, about, effort, efforts, fast }, newest first,
//              where `fast` says what fast mode does and costs, if the model has one,
//              with `full` where the program reports a longer id than it takes,
//              usual is what it would pick itself: { model, effort },
//              command is what to run in Terminal to get it ready
//   reply()  see codex.js
//   usage()  → how much is left of the plan's limits: { name, left, resets } each, where `name` is the
//              time a limit counts for, `left` is in percent and `resets` is when it starts over
//   commands(folder) → what can be typed after a / for it, see commands.js
//   connections(folder) → { servers, plugins }: what the program has of its own when it works there.
//              Both are { id, name, about, on, state }. The servers are the ones that chats can use, and `on` says
//              whether they do, see off.js. Chats never use the plugins, whose `on` is the program's own setting.
//              state is on, connected, failed, sign-in, approval, or off if that can't be changed from here.
//              { state: 'missing' } if the program isn't here
//   switchPlugin(folder, id, on) → switches a plugin on or off in the program itself

import * as antigravity from './antigravity.js';
import * as claude from './claude.js';
import * as codex from './codex.js';

const providers = { codex, claude, antigravity };

export const providerOf = (id) => (Object.hasOwn(providers, id) ? providers[id] : {});

const KEEP = 60_000; // ms, since asking Claude Code starts a program
const limits = {}; // program → { at, asked }

/** What's left of each program's limits. The ones that don't say are left out. */
export async function usage() {
	const found = await Promise.all(
		Object.entries(providers).map(async ([id, { usage }]) => {
			if (!usage) return [id, []];
			if (!(Date.now() - limits[id]?.at < KEEP)) limits[id] = { at: Date.now(), asked: usage().catch(() => []) };
			return [id, await limits[id].asked];
		})
	);
	return Object.fromEntries(found.filter(([, all]) => all.length));
}

export function catalog() {
	return Promise.all(
		Object.entries(providers).map(async ([id, { name, status }]) => {
			const found = await status().catch((cause) => {
				console.error(`[${id}]`, cause);
				return { state: 'broken' };
			});
			return { id, name, models: [], ...found };
		})
	);
}
