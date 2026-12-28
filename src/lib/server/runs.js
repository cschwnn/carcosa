// The replies in progress. They belong to the server and not to a page, so they go on when
// the page shows another chat, is reloaded or closed. Only a private one ends with its page.

import { randomUUID } from 'node:crypto';
import { record } from './chats.js';
import { asks, ended } from './news.js';

// Kept on globalThis, so that reloading this file in development doesn't lose them.
const runs = (globalThis[Symbol.for('local-chat.runs')] ??= new Map());
const EVERY = 3000;
const BEAT = 15_000;
const pause = (globalThis[Symbol.for('carcosa.pause')] ??= { until: 0, ended: 0 });
const QUIET = 2500;
const early = new Set(); // stopped before they had begun
const AGAIN = 120_000; // ms in which the same words once more are the same message
const leaving = new Map(); // chat → its latest work. Stopped, it may still be writing down what was said

/**
 * Starts a reply. `work` gets { signal, emit, ask, takes, switches } and resolves when it's finished.
 * It calls `takes` with what passes on more words and the ids of files, resolving to true if they got there, and with null once it's too late for that.
 * `chat` is the saved chat it belongs to, or null in a private one. `mode` is what it may do, see settings/modes.js.
 */
export function begin({ id, chat, mode, provider, by }, work) {
	const stop = new AbortController();
	const run = { id, chat, mode, events: [], listeners: new Set(), questions: new Map(), take: null, change: null, stop: () => stop.abort() };
	const { promise: over, resolve: ends } = Promise.withResolvers();
	run.over = over;
	runs.set(id, run);
	if (early.delete(id)) run.stop();

	let writing;
	const keep = () => {
		if (!chat || writing) return;
		writing = setTimeout(async () => {
			await record(chat, id, [...run.events], { provider, by }).catch((cause) => console.error('[chats]', cause));
			writing = undefined;
		}, EVERY);
	};
	const tell = (event) => {
		const last = run.events.at(-1);
		if (event.type === 'text' && last?.type === 'text') run.events[run.events.length - 1] = { type: 'text', delta: last.delta + event.delta };
		else run.events.push(event);
		for (const listener of run.listeners) listener(event);
		if (runs.has(id)) keep();
	};
	const emit = (event) => {
		if (!stop.signal.aborted) tell(event);
	};
	// Asks the person, and resolves to true only if they say yes, or gave it full access. `gone` is for when the program takes it back.
	const ask = (question, gone) =>
		new Promise((resolve) => {
			const key = randomUUID();
			const answer = (yes) => {
				if (!run.questions.delete(key)) return;
				emit({ type: 'answered', id: key, yes });
				resolve(yes === true);
			};
			if (stop.signal.aborted) return resolve(false);
			if (run.mode !== 'ask') return resolve(run.mode === 'full');
			run.questions.set(key, answer);
			gone?.addEventListener('abort', () => answer(null), { once: true });
			emit({ type: 'ask', id: key, ...question });
			asks(run, by, key, () => run.questions.has(key));
		});

	// Adds words and files to the reply while it's in progress. Resolves to whether the program took them.
	// They can get here twice, when the answer to the first time was lost on the way. It only hears them once.
	let latest;
	run.add = (text, files = []) => {
		const ids = files.map(({ id }) => id);
		const same = JSON.stringify([text, ids]);
		if (latest?.same === same && Date.now() - latest.at < AGAIN) return latest.taken;
		const mine = (latest = { same, at: Date.now() });
		return (mine.taken = (async () => {
			const taken = (await run.take?.(text, ids).catch(() => false)) === true;
			if (taken) emit({ type: 'added', id: randomUUID(), text, files });
			else if (latest === mine) latest = undefined; // so that they can try again
			return taken;
		})());
	};

	const { promise: started, resolve: starts } = Promise.withResolvers();
	const switches = (change) => {
		run.change = change;
		starts();
	};
	let changed = Promise.resolve();
	run.switch = (next) =>
		(changed = changed
			.then(() => started)
			.then(async () => {
				if (run.mode === next) return true;
				if (!(await run.change?.(next))) return false;
				run.mode = next;
				if (next !== 'ask') for (const answer of [...run.questions.values()]) answer(next === 'full');
				return true;
			})
			.catch(() => false));

	(async () => {
		let end = { type: 'done' };
		try {
			const stopped = new Promise((resolve) => (stop.signal.aborted ? resolve() : stop.signal.addEventListener('abort', resolve, { once: true })));
			await Promise.race([leaving.get(chat), stopped]);
			if (!stop.signal.aborted) {
				const working = work({ signal: stop.signal, emit, ask, takes: (take) => (run.take = take), switches });
				if (chat) {
					const over = working.catch(() => {});
					leaving.set(chat, over);
					over.then(() => leaving.get(chat) === over && leaving.delete(chat));
				}
				await Promise.race([working, stopped]);
				working.catch(() => {}); // what it says after being stopped doesn't matter
			}
		} catch (cause) {
			end = { type: 'error', message: cause.message };
		}
		if (stop.signal.aborted) end = { type: 'stopped' };
		switches(null);
		for (const answer of run.questions.values()) answer(null);
		clearTimeout(writing);
		writing = true;
		if (chat) await record(chat, id, [...run.events, end], { provider, by }).catch((cause) => console.error('[chats]', cause));
		runs.delete(id);
		pause.ended = Date.now();
		tell(end);
		ends(end);
		ended(run, by, end);
	})();
	return run;
}

/** Everything a reply has reported and will report, as JSON lines. */
export function follow(run) {
	const encoder = new TextEncoder();
	let listener;
	let beat;
	const stream = new ReadableStream({
		start(controller) {
			listener = (event) => {
				controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
				if (!['done', 'stopped', 'error'].includes(event.type)) return;
				clearInterval(beat);
				controller.close();
			};
			beat = setInterval(() => listener({ type: 'alive' }), BEAT);
			run.listeners.add(listener);
			run.events.forEach(listener);
		},
		cancel() {
			clearInterval(beat);
			run.listeners.delete(listener);
			if (!run.chat && !run.listeners.size) run.stop();
		}
	});
	return new Response(stream, { headers: { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' } });
}

export const find = (id) => runs.get(id);

export function stop(id) {
	if (runs.has(id)) runs.get(id).stop();
	else early.add(id);
}

export function stopIn(chat) {
	for (const run of runs.values()) if (run.chat === chat) run.stop();
}

/** The chats that are being answered right now: chat id → waiting for the person, or running. */
export const busy = () => new Map([...runs.values()].filter(({ chat }) => chat).map(({ chat, questions }) => [chat, questions.size ? 'waiting' : 'running']));

export const isPaused = () => Date.now() < pause.until;

export function hold(time) {
	if (runs.size || Date.now() - pause.ended < QUIET) return false;
	pause.until = Date.now() + time;
	return true;
}

export const letGo = () => (pause.until = 0);
