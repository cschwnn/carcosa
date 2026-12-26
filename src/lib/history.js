// Saved chats. The server keeps them as files, see server/chats.js. This browser only
// remembers which ones have a reply that hasn't been seen.

import { asJson } from './browser.js';
import { KEYS, read, write } from './settings/browser.js';

const BEFORE = KEYS.chats.before; // where they were kept at first
const VISITED = KEYS.chats.visited;
const UNREAD = KEYS.chats.unread;

const at = (id) => `/api/chats/${encodeURIComponent(id)}`;
const put = (chat) => fetch(at(chat.id), asJson('PUT', chat));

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

/** Whether it worked. A private chat is never saved. */
export async function save(chat) {
	if (chat.private || !chat.turns.length) return true;
	const response = await put({ ...chat, at: Date.now() }).catch(() => null);
	return Boolean(response?.ok);
}

export const remove = (id, keepFiles) => fetch(`${at(id)}${keepFiles ? '?files=keep' : ''}`, { method: 'DELETE' }).catch(() => {});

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

/** Whether this browser has never opened the chat before. Asking counts as a visit. */
export function firstVisit(chats) {
	const first = !read(VISITED) && !chats?.length;
	write(VISITED, true);
	return first;
}

export const unread = () => read(UNREAD) ?? [];
export const setUnread = (ids) => write(UNREAD, ids);
