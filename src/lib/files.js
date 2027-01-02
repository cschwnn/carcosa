// Attachments, on the page's side. See /api/files.

import { asJson } from './browser.js';
import { filesIn } from './turn.js';

let place = '/api/files';
export const keepAt = (path) => (place = path);
export const addressOf = (id) => `${place}/${id}`;

/** Hands the files to the server, which keeps copies the models can open. Returns one { id, name, size, image } each. */
export async function upload(files, temporary, signal) {
	const body = new FormData();
	body.set('temporary', String(temporary));
	for (const file of files) body.append('files', file, file.name);
	const response = await fetch(place, { method: 'POST', body, signal });
	const answer = await response.json().catch(() => null);
	if (!response.ok) throw new Error(answer?.message ?? 'Couldn’t attach those files.');
	return answer;
}

/** Deletes the server's copies, except those a saved chat still has. `keepalive` lets this finish while the page is closing. */
export function discard(turns) {
	const ids = filesIn(turns);
	if (!ids.length) return;
	fetch(place, { ...asJson('DELETE', ids), keepalive: true }).catch(() => {});
}

export function renew(turns) {
	const ids = filesIn(turns);
	if (ids.length) fetch(place, asJson('PATCH', ids)).catch(() => {});
}
