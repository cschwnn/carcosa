// Talks to the server about replies. They run there, so losing touch with one doesn't end it. See /api/chat.

import { asJson } from './browser.js';

let place = '/api/chat';
let refused = null;
export const reachBy = (path, onrefused) => ([place, refused] = [path, onrefused]);

const reach = (path, options) =>
	fetch(`${place}${path}`, options).then(
		(response) => {
			if (response.status === 403) refused?.();
			return response;
		},
		(cause) => {
			throw options.signal?.aborted ? cause : new Error('The chat server didn’t answer.');
		}
	);
const send = (path, method, body, signal) => reach(path, { ...asJson(method, body), signal });

const SILENCE = 40_000;

function next(reader) {
	let timer;
	const silence = new Promise((resolve) => (timer = setTimeout(resolve, SILENCE, { done: true })));
	return Promise.race([reader.read(), silence])
		.catch(() => ({ done: true }))
		.finally(() => clearTimeout(timer));
}

// Calls `on` for every event of a reply, and resolves after the last one. An error is `gone` if the server
// doesn't have that reply any more, and `lost` if the connection broke, while the reply may still be going on.
export async function listen(response, on) {
	if (!response.ok) {
		const problem = await response.json().catch(() => null);
		throw Object.assign(new Error(problem?.message ?? 'The chat server didn’t answer.'), { gone: response.status === 404 });
	}
	const decoder = new TextDecoder();
	const reader = response.body.getReader();
	let rest = '';
	let ended = false;
	for (;;) {
		const { done, value } = await next(reader);
		if (done) break;
		const lines = (rest + decoder.decode(value, { stream: true })).split('\n');
		rest = lines.pop();
		for (const line of lines) {
			const event = JSON.parse(line);
			if (event.type === 'alive') continue;
			ended ||= ['done', 'stopped', 'error'].includes(event.type);
			on(event);
		}
	}
	if (ended) return;
	reader.cancel().catch(() => {});
	throw Object.assign(new Error('The connection dropped before the reply was finished.'), { lost: true });
}

/** Sends a message. */
export const ask = async ({ signal, ...message }, on) => listen(await send('', 'POST', message, signal), on);

/** Picks up a reply that's already in progress, from its beginning. */
export const rejoin = async (run, on, signal) => listen(await reach(`/${run}`, { signal }), on);

/** Answers something the model asked to do. */
export const allow = (run, id, yes) => send(`/${run}`, 'POST', { id, yes }).catch(() => {});

/** Another mode for a reply in progress, see settings/modes.js. */
export const switchMode = (run, mode) =>
	send(`/${run}`, 'PUT', { mode })
		.then((response) => (response.ok ? response.json() : {}))
		.then(
			({ now }) => now === true,
			() => false
		);

/** Adds words, and files by their ids, to a reply in progress. Resolves to whether it took them. */
export const add = (run, text, files = []) =>
	send(`/${run}`, 'PATCH', { text, files }).then(
		({ ok }) => ok,
		() => false
	);

export const halt = (run) => fetch(`${place}/${run}`, { method: 'DELETE', keepalive: true }).catch(() => {});
