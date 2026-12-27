import { asJson } from './browser.js';

async function said(asked) {
	const response = await asked.catch(() => null);
	const body = await response?.json().catch(() => null);
	if (!response?.ok) throw new Error(body?.message ?? 'The chat server didn’t answer.');
	return body;
}

export const notesOf = (folder) => said(fetch(`/api/memory?folder=${encodeURIComponent(folder ?? '')}`));

export const changeNotes = (folder, does, more) => said(fetch('/api/memory', asJson('POST', { folder, does, ...more })));
