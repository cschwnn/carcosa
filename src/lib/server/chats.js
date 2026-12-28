// Saved chats: one JSON file each, in the person's own folder. Codex and Claude keep
// their own copy of each thread too, which is how a chat can be continued later.

import { readdir, readFile, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { allSaid, filesIn, hear, inWords, sentWith, titleOf } from '../turn.js';
import { save } from './disk.js';
import { discard, isId } from './files.js';
import { storage } from './settings/environment.js';

const DIR = storage.chats;
const fileOf = (id) => join(DIR, `${id}.json`);

const known = new Map(); // id → { changed, chat, words }, so that a long list isn't read again every time
const queues = new Map(); // id → the last write, so that two never cross

function inTurn(id, work) {
	const next = (queues.get(id) ?? Promise.resolve()).then(work);
	const settled = next.catch(() => {});
	queues.set(id, settled);
	settled.then(() => queues.get(id) === settled && queues.delete(id));
	return next;
}

const write = (chat) => save(fileOf(chat.id), JSON.stringify(chat));

/** @returns {Promise<object | null>} */
export async function get(id) {
	if (!isId(id)) return null;
	const changed = (await stat(fileOf(id)).catch(() => null))?.mtimeMs;
	if (!changed) return null;
	const have = known.get(id);
	if (have?.changed === changed) return have.chat;
	const chat = await readFile(fileOf(id), 'utf8').then(JSON.parse).catch(() => null);
	if (chat) known.set(id, { changed, chat, words: null });
	return chat;
}

export const put = (chat, rev) =>
	inTurn(chat.id, async () => {
		const now = await get(chat.id);
		if (now && rev !== undefined && (now.rev ?? 0) !== rev) return { now };
		const next = { ...chat, rev: Math.max(now?.rev ?? 0, chat.rev ?? 0) + 1 };
		await write(next);
		return { rev: next.rev };
	});

export const amend = (id, how) =>
	inTurn(id, async () => {
		const chat = structuredClone(await get(id));
		if (!chat || how(chat) === false) return null;
		const next = { ...chat, rev: (chat.rev ?? 0) + 1 };
		await write(next);
		return next;
	});

const filesOf = ({ turns, queue = [] }) => filesIn([...turns, ...queue]);

/** Deletes a chat, and the copies of its files unless another chat has them too, or `keepFiles` says they're still on screen. */
export async function remove(id, keepFiles) {
	const chat = await get(id);
	await inTurn(id, () => rm(fileOf(id), { force: true }));
	known.delete(id);
	if (chat && !keepFiles) await discardUnused(filesOf(chat));
}

export async function discardUnused(ids) {
	const used = new Set((await all()).flatMap(filesOf));
	await discard(ids.filter((id) => !used.has(id)));
}

export async function all() {
	const names = await readdir(DIR).catch(() => []);
	const chats = await Promise.all(names.filter((name) => name.endsWith('.json')).map((name) => get(name.slice(0, -5))));
	return chats.filter(Boolean).sort((a, b) => b.at - a.at);
}

const flat = (text) => text.replace(/\s+/g, ' ');
const wordsOf = (chat) => {
	const have = known.get(chat.id);
	have.words ??= chat.turns.map((turn) => flat(`${inWords({ text: allSaid(turn), files: sentWith(turn) })} ${turn.reply}`));
	return have.words;
};

// The part of the chat around the first word that was looked for, unless the title already shows it.
function excerpt(chat, title, looked) {
	if (looked.every((word) => title.toLowerCase().includes(word))) return undefined;
	const text = wordsOf(chat).find((part) => part.toLowerCase().includes(looked[0]));
	const at = Math.max(0, text.toLowerCase().indexOf(looked[0]) - 24);
	return `${at ? '…' : ''}${text.slice(at, at + 90)}`;
}

/** The saved chats, latest first: { id, title, at, folder, excerpt }. With a query, only the ones that have all its words. */
export async function list(query = '') {
	const looked = query.toLowerCase().split(/\s+/).filter(Boolean);
	const has = (chat) => {
		const text = wordsOf(chat).join(' ').toLowerCase();
		return looked.every((word) => text.includes(word));
	};
	return (await all())
		.filter((chat) => !looked.length || has(chat))
		.map((chat) => {
			const title = flat(titleOf(chat)).slice(0, 200);
			return { id: chat.id, title, at: chat.at, folder: chat.folder, made: chat.made, excerpt: looked.length ? excerpt(chat, title, looked) : undefined };
		});
}

/** Writes down a finished reply. The page does it too, but it may be closed by now. */
export const record = (id, run, events, who) =>
	inTurn(id, async () => {
		const chat = structuredClone(await get(id));
		const turn = chat?.turns.find((turn) => turn.run === run);
		if (turn?.status !== 'running') return;
		// The page may have saved it in the middle of the reply, and the events tell it from the beginning.
		Object.assign(turn, { reply: '', added: [], asks: [], learnt: [] });
		for (const event of events) hear(chat, turn, event, who);
		await write({ ...chat, rev: (chat.rev ?? 0) + 1, at: Date.now() });
	});
