// One question and its answer, and what happens to them while the answer comes in.
// Shared by the page and the server, which writes down the end of a reply nobody waited for.

import { ASIDE } from './commands.js';

/** What's new each time a question is asked. The rest of a turn stays: its id, and its other versions. */
export const fresh = (text, files = []) => ({
	run: crypto.randomUUID(), // what the server calls this reply while it's in progress
	text,
	command: null, // the name of the program's command it was, if it began with one
	mode: null, // what it was allowed to do, see settings/modes.js
	files, // { key, name, size, image }, plus an id once the server has its copy
	status: 'running', // running, done, stopped or failed
	stages: [],
	added: [], // what the person said while it was replying: { id, text, files }
	asks: [], // what the model wants to do and hasn't been answered yet, see Permission.svelte
	writing: false,
	reply: '',
	error: null,
	about: null, // { by, model, effort, fast, read, cached, written, ms, at }, all as the program reported it
	mark: null, // { provider, thread, at }: where this answer is in the program's own copy of the chat
	knows: null,
	learnt: [],
	began: Date.now(),
	heard: Date.now() // when the model last reported something
});

export const newTurn = (text, files, aim = null) => ({ id: crypto.randomUUID(), ...fresh(text, files), aim });

/** The other versions of a turn are kept in `versions`, with an empty place for the one that's `shown`. */
export function turnTo(turn, version) {
	const { id, versions = [null], shown = 0, ...current } = turn;
	const all = versions.with(shown, current);
	const next = all[version] ?? { ...fresh(turn.text, turn.files), aim: turn.aim ?? null };
	for (const key of Object.keys(current)) delete turn[key];
	Object.assign(turn, next, { versions: version === all.length ? [...all, null] : all.with(version, null), shown: version });
}

export function addStage(turn, { id, kind, icon, text, detail }) {
	const known = turn.stages.find((stage) => stage.id === id);
	if (known) Object.assign(known, { kind, icon, text, detail });
	else turn.stages.push({ id, kind, icon, text, detail });
}

/** Takes in one event of a reply. See `reply` in server/agents/codex.js for what they are. */
export function hear(chat, turn, event, { provider, by }) {
	turn.heard = Date.now();
	const { type, ...rest } = event;
	const on = {
		text: () => (turn.reply += event.delta),
		unsaid: () => (turn.reply = turn.reply.slice(0, -event.length)),
		writing: () => (turn.writing = true),
		stage() {
			turn.writing = false;
			addStage(turn, event);
		},
		about: () => (turn.about = { by, ...turn.about, ...rest }),
		thread() {
			turn.mark = { provider, thread: event.id, at: event.at ?? null };
			chat.tips = { ...chat.tips, [event.id]: event.at ?? null };
			if (event.fresh)
				addStage(turn, {
					id: 'fresh',
					text: 'Starting a new thread',
					detail: `${by} no longer had the earlier part of this chat, so it got a copy.`
				});
		},
		added() {
			turn.added = [...(turn.added ?? []), rest];
			addStage(turn, { id: `added:${event.id}`, icon: 'write', text: 'You added something', detail: inWords(event) });
		},
		ask: () => turn.asks.push(rest),
		answered() {
			const ask = turn.asks.find(({ id }) => id === event.id);
			turn.asks = turn.asks.filter((other) => other !== ask);
			if (!ask || event.yes === null) return; // no longer needed
			addStage(turn, { id: `ask:${event.id}`, icon: event.yes ? 'check' : 'close', text: event.yes ? 'You allowed it' : 'You didn’t allow it' });
		},
		knows: () => (turn.knows = event.key),
		learnt: () => (turn.learnt = [...(turn.learnt ?? []), ...event.notes]),
		done: () => finish(turn, 'done'),
		stopped: () => finish(turn, 'stopped'),
		error() {
			turn.error = event.message;
			finish(turn, 'failed');
		}
	};
	on[type]?.();
}

export function finish(turn, status) {
	Object.assign(turn, { status, writing: false, asks: [] });
	if (turn.about) Object.assign(turn.about, { ms: Date.now() - turn.began, at: Date.now() });
}

export const ranOut = ({ error }) =>
	/\b(usage|session|weekly|daily|hourly|monthly|rate|plan|spending|your)\b[^.\n]{0,24}\blimit|\b(quota|out of credits|insufficient credits?|too many requests|credit balance|limit reached)\b/i.test(error ?? '');

const versions = (turn) => [turn, ...(turn.versions ?? []).filter(Boolean)];

export const sentWith = ({ files, added }) => [files, ...(added ?? []).map((more) => more.files)].flatMap((some) => some ?? []);

/** The ids of every file attached in a chat, in all versions of its messages. */
export const filesIn = (turns) => [...new Set(turns.flatMap(versions).flatMap(sentWith).flatMap(({ id }) => id ?? []))];

/** What was sent, in words. A message can be just files. */
export const inWords = ({ text, files }) => text || files.map(({ name }) => name).join(', ');

/** Everything the person said in a turn, with what they added during the reply. */
export const allSaid = ({ text, added = [] }) => [text, ...added.map((more) => more.text)].filter(Boolean).join('\n\n');

/** What a chat is called: how it began, or how it went its own way if it came out of another one. */
export const titleOf = ({ title, turns }) => title ?? inWords(turns[0]);

const ROOM = 60_000;
const TURNS = 60;
const LEAST = 200;
const STEPS = 12;

export function shorten(text, most) {
	if (text.length <= most) return text;
	const head = Math.ceil(most * 0.65);
	return `${text.slice(0, head).trimEnd()}\n[… ${text.length - most} characters left out …]\n${text.slice(head - most).trimStart()}`;
}

/** A message about a plan. If the person has changed that plan, their version goes along, because the model only knows its own. */
export function onPlan(text, plan, edited) {
	const mine = edited?.trim();
	if (!mine || mine === plan.trim()) return text;
	return [text, `The plan with my changes, which replaces yours:\n\n${mine}`].filter(Boolean).join('\n\n');
}

export const isReview = (turn) => turn?.aim?.kind === 'review';

const stepsIn = ({ stages }) =>
	stages.filter(({ kind }) => kind === 'tool').slice(-STEPS).map(({ text, detail }) => shorten([text, detail].filter(Boolean).join(': ').replace(/\s+/g, ' '), 200));

export function soFar(turns, seen) {
	const all = turns.map((turn, at) => ({ turn, at })).filter(({ turn }) => !ASIDE.includes(turn.command));
	if (!all.length) return [];
	const kept = all.length > TURNS ? [all[0], ...all.slice(1 - TURNS)] : all;
	const words = kept.map(({ turn }) => [allSaid(turn), turn.reply]);
	const sizes = words.map((both) => both.map((text) => Math.min(text.length, LEAST)));
	let room = ROOM - sizes.flat().reduce((sum, size) => sum + size, 0);
	const widen = (at, which, most) => {
		const more = Math.min(room, Math.min(most, words[at]?.[which].length ?? 0) - (sizes[at]?.[which] ?? 0));
		if (more <= 0) return;
		sizes[at][which] += more;
		room -= more;
	};
	const latest = kept.length - 1;
	for (const which of [0, 1]) widen(latest, which, 15_000);
	widen(0, 0, 10_000);
	for (let at = latest; at >= 0; at--) widen(at, 0, 2000);
	for (let at = latest; at >= 0; at--) for (const which of [1, 0]) widen(at, which, ROOM);
	return kept.map(({ turn, at }, i) => {
		const [text, reply] = words[i].map((text, which) => shorten(text, sizes[i][which]));
		const gap = i === 0 ? all.length - kept.length : 0;
		return {
			text,
			reply,
			files: sentWith(turn).flatMap((file) => file.id ?? []),
			seen: at < seen,
			by: turn.about?.by ?? null,
			steps: at < seen ? [] : stepsIn(turn),
			end: turn.status === 'failed' ? `It ended there with an error: ${shorten(turn.error ?? '', 300)}` : turn.status === 'stopped' ? 'The person stopped it there.' : null,
			cut: Boolean(gap) || sizes[i].some((size, which) => size < words[i][which].length),
			gap
		};
	});
}

export function goingOn({ turns, tips }, at, provider) {
	if (isReview(turns[at])) return { seen: 0 };
	const last = turns.slice(0, at).findLastIndex((turn) => turn.mark?.provider === provider && !isReview(turn));
	const { mark, knows } = turns[last] ?? {};
	return { seen: last + 1, from: mark && { thread: mark.thread, at: mark.at, branch: tips?.[mark.thread] !== mark.at, knows: knows ?? null } };
}

export const wasOther = ({ turns, mode }, at) =>
	!isReview(turns[at]) && turns.slice(0, at).some((turn) => !ASIDE.includes(turn.command) && !isReview(turn) && (turn.mode !== mode || (turn.now ?? turn.mode) !== mode));

export function moveTo(chat, folder) {
	chat.folder = folder;
	chat.tips = {};
	for (const turn of chat.turns) turn.mark = null;
}

export const NOTE = '.mark.md';

export const shownOf = (files) =>
	files.filter(({ name }) => !name.endsWith(NOTE) || !files.some((other) => other.name === `${name.slice(0, -NOTE.length)}.mark.png`));
