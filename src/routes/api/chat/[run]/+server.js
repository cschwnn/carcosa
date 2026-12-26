import { error, json } from '@sveltejs/kit';
import { MAX_FILES } from '#lib/settings/limits.js';
import { isMode } from '#lib/settings/modes.js';
import { find as findFile, isId } from '#lib/server/files.js';
import { onlyLocal, onlyOwnPage } from '#lib/server/local.js';
import { find, follow, stop } from '#lib/server/runs.js';

const running = (id) => find(id) ?? error(404, 'That reply isn’t in progress any more.');
const nothing = () => new Response(null, { status: 204 });

// A reply in progress, from its beginning. For a page that was reloaded or comes back to a chat.
export function GET({ params, url }) {
	onlyLocal(url);
	return follow(running(params.run));
}

// The person's answer to something the model asked to do.
export async function POST({ params, request, url }) {
	onlyOwnPage(request, url);
	const { id, yes } = await request.json();
	const answer = running(params.run).questions.get(id);
	if (!answer || typeof yes !== 'boolean') error(404, 'That question isn’t open any more.');
	answer(yes);
	return nothing();
}

// Another mode was picked while it's replying.
export async function PUT({ params, request, url }) {
	onlyOwnPage(request, url);
	const { mode } = await request.json();
	if (!isMode(mode)) error(400, 'Unknown mode.');
	return json({ now: await running(params.run).switch(mode) });
}

// More words and files for it, while it's replying.
export async function PATCH({ params, request, url }) {
	onlyOwnPage(request, url);
	const { text, files = [] } = await request.json();
	if (!Array.isArray(files) || files.length > MAX_FILES || !files.every(isId)) error(400, 'Those attachments aren’t valid.');
	if (typeof text !== 'string' || !(text.trim() || files.length) || text.length > 50_000) error(400, 'That message is empty or too long.');
	const kept = await Promise.all(files.map(findFile));
	if (kept.includes(null)) error(404, 'An attached file is no longer here. Attach it again.');
	const shown = kept.map(({ name, size, picture }, i) => ({ key: files[i], id: files[i], name, size, image: Boolean(picture) }));
	if (!(await running(params.run).add?.(text, shown))) error(409, 'It can’t take that right now.');
	return nothing();
}

export function DELETE({ params, request, url }) {
	onlyOwnPage(request, url);
	stop(params.run);
	return nothing();
}
