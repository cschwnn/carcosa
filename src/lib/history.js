// Saved chats. The server keeps them as files, see server/chats.js. This browser only
// remembers which ones have a reply that hasn't been seen.

import { asJson } from './browser.js';
import { together } from './merge.js';
import { KEYS, read, write } from './settings/browser.js';

const BEFORE = KEYS.chats.before; // where they were kept at first
const UNREAD = KEYS.chats.unread;

const at = (id) => `/api/chats/${encodeURIComponent(id)}`;
const put = (chat) => fetch(at(chat.id), asJson('PUT', chat));
const copy = (value) => JSON.parse(JSON.stringify(value));

let latest = null;
export const known = () => latest;

/** The saved chats, latest first: { id, title, at, folder, busy, excerpt }. Null if the server didn't answer. */
export async function list(query = '') {
	const response = await fetch(`/api/chats?q=${encodeURIComponent(query)}`).catch(() => null);
	const found = response?.ok ? await response.json() : null;
	if (found && !query) latest = found;
	return found;
}

export async function get(id) {
	const response = await fetch(at(id)).catch(() => null);
	return response?.ok ? response.json() : null;
}

const bases = new Map();
const saving = new Map();

export const adopt = (chat, rev = 0) => bases.set(chat.id, { rev, chat: copy(chat) });

export async function newer({ id }) {
	const { rev } = bases.get(id) ?? {};
	const response = await fetch(`${at(id)}${rev === undefined ? '' : `?rev=${rev}`}`).catch(() => null);
	return response?.status === 200 ? response.json() : null;
}

export function merge(chat, { rev, ...theirs }) {
	const base = bases.get(chat.id)?.chat;
	together(chat, base, theirs);
	bases.set(chat.id, { rev: rev ?? 0, chat: copy(theirs) });
}

async function send(chat, read) {
	for (let tries = 0; tries < 5; tries++) {
		const sent = copy(chat);
		const response = await put({ ...sent, rev: bases.get(chat.id)?.rev ?? 0, at: Date.now() }).catch(() => null);
		const said = await response?.json().catch(() => null);
		if (!response?.ok || !said) return false;
		if (!said.now) {
			bases.set(chat.id, { rev: said.rev, chat: sent });
			return true;
		}
		merge(chat, { ...read(said.now), rev: said.now.rev });
	}
	return false;
}

/** Whether it worked. A private chat is never saved. `read` is for what another device has saved meanwhile. */
export function save(chat, read) {
	if (chat.private || !chat.turns.length) return Promise.resolve(true);
	const work = (saving.get(chat.id) ?? Promise.resolve()).then(() => send(chat, read));
	saving.set(chat.id, work);
	work.then(() => saving.get(chat.id) === work && saving.delete(chat.id));
	return work;
}

export const isSaving = (id) => saving.has(id);

export const remove = (id, keepFiles) => fetch(`${at(id)}${keepFiles ? '?files=keep' : ''}`, { method: 'DELETE', keepalive: true }).catch(() => {});

/** Moves the chats this browser kept itself to the server. What couldn't be moved stays for the next time. */
export async function bringOver() {
	const mine = read(BEFORE);
	if (!mine?.length) return;
	const left = [];
	for (const chat of mine.filter(({ turns }) => turns?.length)) {
		const turns = chat.turns.map((turn) => ({ files: [], ...turn })); // the first ones had no files
		const there = (await get(chat.id)) || (await put({ ...chat, turns }).catch(() => null))?.ok;
		if (!there) left.push(chat);
	}
	if (left.length) write(BEFORE, left);
	else localStorage.removeItem(BEFORE);
}

export const unread = () => read(UNREAD) ?? [];
export const setUnread = (ids) => write(UNREAD, ids);

export const SAYS = { waiting: 'Asks you', running: 'Replying', unread: 'New reply' };

export function dayOf(at) {
	const date = new Date(at);
	return date.toDateString() === new Date().toDateString()
		? date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
		: date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
