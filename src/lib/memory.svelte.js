import { ahead } from './ahead.svelte.js';
import { asJson } from './browser.js';

const EVERY = 3000;
const kept = {};

async function said(asked) {
	const response = await asked.catch(() => null);
	const body = await response?.json().catch(() => null);
	if (!response?.ok) throw new Error(body?.message ?? 'The chat server didn’t answer.');
	return body;
}

export const notesIn = (folder) => (kept[folder] ??= ahead());
const look = (folder) => notesIn(folder).look(() => said(fetch(`/api/memory?folder=${encodeURIComponent(folder)}`)));

export function watchNotes(folder) {
	look(folder);
	const timer = setInterval(look, EVERY, folder);
	return () => clearInterval(timer);
}

async function change(folder, guess, does, more) {
	const mine = notesIn(folder);
	await mine.do((all) => ({ ...all, ...guess(all) }), () => said(fetch('/api/memory', asJson('POST', { folder, does, ...more }))));
	for (const [other, { now }] of Object.entries(kept)) if (other !== folder && now?.root === mine.now?.root) look(other);
}

const own = (text) => ({ text, by: null, chat: null, at: Date.now() });

export const addNote = (folder, text) => {
	const note = { id: crypto.randomUUID(), ...own(text), new: true };
	return change(folder, ({ notes }) => ({ notes: [note, ...notes] }), 'add', { text });
};
export const editNote = (folder, id, text) => {
	const words = own(text);
	return change(folder, ({ notes }) => ({ notes: notes.map((note) => (note.id === id ? { ...note, ...words } : note)) }), 'edit', { id, text });
};
export const removeNote = (folder, id) => change(folder, ({ notes }) => ({ notes: notes.filter((note) => note.id !== id) }), 'remove', { id });
export const switchNotes = (folder, on) => change(folder, () => ({ on }), 'switch', { on });
