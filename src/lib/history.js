// Saved chats. The server keeps them as files, see server/chats.js. This browser only
// remembers which ones have a reply that hasn't been seen.

import { read, write } from './storage.js';

const BEFORE = 'local-chat.chats'; // where they were kept at first
const VISITED = 'local-chat.visited';
const UNREAD = 'local-chat.unread';

const at = (id) => `/api/chats/${encodeURIComponent(id)}`;
const put = (chat) => fetch(at(chat.id), { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(chat) });

/** The saved chats, latest first: { id, title, at, folder, busy, excerpt }. Null if the server didn't answer. */
export async function list(query = '') {
	const response = await fetch(`/api/chats?q=${encodeURIComponent(query)}`).catch(() => null);
	return response?.ok ? response.json() : null;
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
	const mine = read(localStorage, BEFORE);
	if (!mine?.length) return;
	const left = [];
	for (const chat of mine.filter(({ turns }) => turns?.length)) {
		const turns = chat.turns.map((turn) => ({ files: [], ...turn })); // the first ones had no files
		const there = (await get(chat.id)) || (await put({ ...chat, turns }).catch(() => null))?.ok;
		if (!there) left.push(chat);
	}
	if (left.length) write(localStorage, BEFORE, left);
	else localStorage.removeItem(BEFORE);
}

/** Whether this browser has never opened the chat before. Asking counts as a visit. */
export function firstVisit(chats) {
	const first = !read(localStorage, VISITED) && !chats?.length;
	write(localStorage, VISITED, true);
	return first;
}

export const unread = () => read(localStorage, UNREAD) ?? [];
export const setUnread = (ids) => write(localStorage, UNREAD, ids);
