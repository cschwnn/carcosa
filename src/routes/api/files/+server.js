import { error, json } from '@sveltejs/kit';
import { MAX_BYTES, MAX_FILES } from '#lib/settings/limits.js';
import { discardUnused } from '#lib/server/chats.js';
import { discard, renew, store } from '#lib/server/files.js';
import { onlyOwnPage } from '#lib/server/local.js';

const TOO_MUCH = `Attach up to ${MAX_FILES} files, ${MAX_BYTES / 1024 / 1024} MB together.`;

export async function POST({ request, url }) {
	onlyOwnPage(request, url);
	// A little room for the form around the files.
	if (Number(request.headers.get('content-length')) > MAX_BYTES + 100_000) error(413, TOO_MUCH);
	const form = await request.formData().catch(() => error(400, 'Those files didn’t arrive in one piece. Try again.'));
	const files = form.getAll('files').filter((entry) => entry instanceof File);
	if (!files.length) error(400, 'No files arrived.');
	if (files.length > MAX_FILES || files.reduce((sum, file) => sum + file.size, 0) > MAX_BYTES) error(413, TOO_MUCH);

	const temporary = form.get('temporary') === 'true';
	const stored = [];
	try {
		for (const file of files) {
			stored.push(await store(file, temporary));
			if (temporary) request.signal.throwIfAborted();
		}
	} catch (cause) {
		console.error('[files]', cause);
		await discard(stored.map((file) => file.id));
		error(500, 'Couldn’t keep a copy of those files. The server’s terminal has the details.');
	}
	return json(stored);
}

export async function PATCH({ request, url }) {
	onlyOwnPage(request, url);
	const ids = await request.json().catch(() => null);
	if (!Array.isArray(ids)) error(400, 'Expected a list.');
	await renew(ids);
	return new Response(null, { status: 204 });
}

export async function DELETE({ request, url }) {
	onlyOwnPage(request, url);
	const ids = await request.json().catch(() => null);
	if (!Array.isArray(ids)) error(400, 'Expected a list.');
	await discardUnused(ids);
	return new Response(null, { status: 204 });
}
