import { randomUUID } from 'node:crypto';
import { asCommand, called } from '../commands.js';
import { abilitiesOf, changes, modeFor, modeIn } from '../settings/abilities.js';
import { mayChange, refuses } from '../settings/modes.js';
import { finish, goingOn, newTurn, soFar, wasOther } from '../turn.js';
import { changed, commandsOf, providerOf } from './agents/index.js';
import { amend, get, put } from './chats.js';
import { workingFolder } from './local.js';
import { brief } from './briefing.js';
import { add } from './memory.js';
import * as past from './past.js';
import { begin, find, isPaused } from './runs.js';
import { sift } from './sift.js';

const GRACE = 4000;
const SLOW = 1500;

export const work = (program, { run, chat, aim, text, note, command, folder, mode: wanted, earlier, from, ...message }) => async (tools) => {
	const { reply, name } = program;
	const can = abilitiesOf(program);
	const mode = modeFor(can, wanted, aim);
	const { signal, emit, switches } = tools;
	const cwd = await workingFolder(folder);
	const found = command && called(await commandsOf(program, cwd), command.name);
	if (command && !found) throw new Error(`${name} doesn’t have /${command.name} here.`);
	if (found?.acts && !mayChange(mode)) throw new Error(refuses(found.name, mode));
	const asked = found && { ...found, words: command.words.trim() };

	if (['fix', 'handover'].includes(aim?.kind) && !changes(can)) throw new Error(`${name} only talks, so it can’t change files. Pick another model for that.`);
	const told = await brief({ run, chat, aim, note, command, cwd, earlier, from, talks: !can.works });
	const works = chat && can.works;
	let kept = null;
	const look = async () => {
		if (!works || kept) return;
		const slow = setTimeout(() => emit({ type: 'stage', id: 'past', kind: 'tool', icon: 'clock', text: 'Keeping how the files are now' }), SLOW);
		kept = await past.begin(cwd, { run, chat });
		clearTimeout(slow);
	};
	try {
		if (mayChange(mode)) await look();
		if (signal.aborted) return;
		emit({ type: 'knows', key: told.key });
		const listen = (event) => {
			if (event.type === 'thread' && event.fresh && !told.isNew) emit({ type: 'knows', key: null });
			emit(event);
		};
		const sifted = works ? sift(listen) : { emit: listen, end: () => [] };
		const change = (how) =>
			switches(
				how &&
					(async (next) => {
						if (mode === 'plan' || modeFor(can, next, aim) !== next) return false;
						if (mayChange(next)) await look();
						return how(next);
					})
			);
		const words = told.note ? `${told.note}\n\n${text || 'Take a look at what I attached.'}` : text;
		let notes;
		try {
			await reply({ ...message, text: words, mode, command: asked, cwd, earlier: told.earlier, from, reference: told.files, ...tools, emit: sifted.emit, switches: change });
		} catch (cause) {
			await changed(program);
			throw cause;
		} finally {
			notes = sifted.end();
		}
		if (!notes.length || !told.writes || signal.aborted) return;
		const made = await add(cwd, notes, { by: name, chat }).catch((cause) => (console.error('[memory]', cause.message), []));
		if (made.length) emit({ type: 'learnt', notes: made });
	} finally {
		await kept?.end();
	}
};

export function carryOn(run) {
	run.over.then(async ({ type }) => {
		if (!run.chat || type !== 'done') return;
		await new Promise((done) => setTimeout(done, GRACE).unref());
		await next(run);
	}).catch((cause) => console.error('[queue]', cause));
	return run;
}

const isBusy = (chat) => find(chat.turns.at(-1)?.run);
const ready = ({ due, files }) => due && files.every(({ id }) => id);

async function next({ id: run, chat: id }) {
	const chat = await get(id);
	const last = chat?.turns.at(-1);
	if (last?.run !== run || last.status !== 'done' || !ready(chat.queue?.find(({ due }) => due) ?? {})) return;
	await launch({ chat: id, queued: true });
}

export async function launch({ chat: id = null, text, note, folder = null, mode: allowed = 'read', choice, title, made, queued = false }) {
	if (isPaused()) throw new Error('Carcosa is just being updated. Try again in a moment.');
	const before = id && (await get(id));
	if (id && !before) throw new Error('That chat isn’t there any more.');
	const picked = choice ?? before?.choice;
	const program = await providerOf(picked?.provider);
	if (!program.reply) throw new Error('The model it goes to isn’t switched on.');

	const can = abilitiesOf(program);
	const typed = asCommand(queued ? before.queue.find(({ due }) => due).text : text);
	const place = before ? before.folder : folder;
	const command = typed && called(await commandsOf(program, await workingFolder(place)), typed.name);

	const turn = newTurn(text, []);
	const add = (chat) => {
		if (isBusy(chat)) return false;
		if (chat.turns.at(-1)?.status === 'running') finish(chat.turns.at(-1), 'stopped');
		if (queued) {
			const item = chat.queue?.find(({ due }) => due);
			if (!item) return false;
			Object.assign(turn, { id: item.id, run: item.run ?? turn.run, text: item.text, files: item.files, aim: item.aim ?? null });
			chat.queue = chat.queue.filter((other) => other !== item);
		}
		const mode = turn.aim?.kind === 'review' ? 'read' : chat.mode;
		Object.assign(turn, { by: picked.provider, about: { by: program.name }, mode, now: mode, command: command?.name ?? null });
		chat.turns.push(turn);
		chat.choice = picked;
		chat.at = Date.now();
	};

	let chat;
	if (before) chat = await amend(id, add);
	else {
		chat = { id: randomUUID(), tips: {}, folder, mode: modeIn(can, allowed).id, choice: picked, turns: [], queue: [], title, made };
		add(chat);
		await put(chat);
	}
	if (!chat) throw new Error('That chat is still busy.');

	const at = chat.turns.length - 1;
	const { seen, from } = goingOn(chat, at, picked.provider);
	const mode = modeFor(can, chat.mode, turn.aim);
	const message = {
		run: turn.run,
		chat: chat.id,
		aim: turn.aim,
		text: turn.text,
		note,
		files: turn.files.map((file) => file.id),
		earlier: soFar(chat.turns.slice(0, at), seen),
		from,
		mode,
		switched: wasOther(chat, at),
		command: command && { name: command.name, words: typed.words },
		folder: chat.folder,
		temporary: false,
		model: picked.model,
		effort: picked.effort,
		fast: picked.fast === true
	};
	return carryOn(begin({ id: turn.run, chat: chat.id, mode, provider: picked.provider, by: program.name }, work(program, message)));
}
