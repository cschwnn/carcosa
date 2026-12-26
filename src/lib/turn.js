// One question and its answer, and what happens to them while the answer comes in.
// Shared by the page and the server, which writes down the end of a reply nobody waited for.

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
	began: Date.now(),
	heard: Date.now() // when the model last reported something
});

export const newTurn = (text, files) => ({ id: crypto.randomUUID(), ...fresh(text, files) });

/** The other versions of a turn are kept in `versions`, with an empty place for the one that's `shown`. */
export function turnTo(turn, version) {
	const { id, versions = [null], shown = 0, ...current } = turn;
	const all = versions.with(shown, current);
	const next = all[version] ?? fresh(turn.text, turn.files);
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

const versions = (turn) => [turn, ...(turn.versions ?? []).filter(Boolean)];

/** The files that went with a turn, and with what was added during the reply. */
export const sentWith = ({ files, added }) => [files, ...(added ?? []).map((more) => more.files)].flatMap((some) => some ?? []);

/** The ids of every file attached in a chat, in all versions of its messages. */
export const filesIn = (turns) => [...new Set(turns.flatMap(versions).flatMap(sentWith).flatMap(({ id }) => id ?? []))];

/** What was sent, in words. A message can be just files. */
export const inWords = ({ text, files }) => text || files.map(({ name }) => name).join(', ');

/** Everything the person said in a turn, with what they added during the reply. */
export const allSaid = ({ text, added = [] }) => [text, ...added.map((more) => more.text)].filter(Boolean).join('\n\n');

/** What a chat is called: how it began, or how it went its own way if it came out of another one. */
export const titleOf = ({ title, turns }) => title ?? inWords(turns[0]);
