// The comparisons as the server knows them, for the panel and for the chats side by side. See server/arena.js.

import { asJson } from '../browser.js';
import { look as lookAround } from '../background.svelte.js';

const EVERY = 2000; // ms between looks while something shows them

export const arena = $state({ all: null, problem: '', silent: '', busy: '', saying: null }); // `busy` is what's on its way

async function ask(path = '', method, body) {
	const response = await fetch(`/api/arena${path}`, method && asJson(method, body)).catch(() => null);
	const said = await response?.json().catch(() => null);
	if (!response?.ok) throw new Error(said?.message ?? 'The chat server didn’t answer.');
	return said;
}

export async function look() {
	const said = await ask().catch((cause) => void (arena.silent = cause.message));
	if (said && !arena.busy) arena.all = said;
}

/** Keeps them up to date until what it returns is called. */
export function watch() {
	arena.problem = '';
	look();
	const timer = setInterval(look, EVERY);
	return () => clearInterval(timer);
}

/** Starts one, and resolves to its id. */
export async function start(body) {
	const before = new Set((arena.all ?? (await ask())).map(({ id }) => id));
	arena.all = await ask('', 'POST', body);
	return arena.all.find(({ id }) => !before.has(id))?.id;
}

async function act(what, ...request) {
	if (arena.busy) return null;
	arena.problem = '';
	arena.busy = what;
	try {
		const said = await ask(...request);
		arena.all = said.arenas ?? said;
		lookAround(); // for the button in the corner
		return said;
	} catch (cause) {
		arena.problem = cause.message;
		return null;
	} finally {
		arena.busy = '';
	}
}

export const keep = (id, entry) => act(`keep ${entry}`, `/${id}`, 'POST', { keep: entry });
export const undo = (id) => act(`undo ${id}`, `/${id}`, 'POST', { undo: true });
/** Not one of the others: it's also for when the page closes. */
export async function remove(id) {
	const response = await fetch(`/api/arena/${id}`, { ...asJson('DELETE', {}), keepalive: true }).catch(() => null);
	const said = await response?.json().catch(() => null);
	if (response?.ok) arena.all = said;
	else arena.problem = said?.message ?? 'The chat server didn’t answer.';
	lookAround();
	return Boolean(response?.ok);
}

export const holding = (chat) => arena.all?.find(({ alone, entries }) => !alone && entries.some((entry) => entry.chat === chat));

/** One more message for all of them. Resolves to whether any of them got it. */
export async function say(id, text) {
	if (arena.busy) return false;
	arena.saying = { id, text };
	const said = await act(`say ${id}`, `/${id}`, 'POST', { say: text });
	arena.saying = null;
	if (said?.missed) arena.problem = said.missed;
	return Boolean(said);
}

/** All the changed lines of one version: { text, cut }. */
export const lines = (id, entry) => ask(`/${id}?entry=${entry}`);

export const isWorking = ({ state }) => ['preparing', 'running', 'waiting'].includes(state);

const SAYS = { preparing: 'Making a copy of the project', running: 'Working', waiting: 'Needs your go-ahead', stopped: 'Stopped', failed: 'Didn’t finish' };
const time = (ms) => (ms < 60_000 ? `${Math.round(ms / 1000)} s` : `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`);
export const saysOf = ({ kept }, { id, state, ms }) => (kept === id ? 'In the project' : (SAYS[state] ?? (ms ? `Done in ${time(ms)}` : 'Done')));
