import { error, json } from '@sveltejs/kit';
import { isMode } from '#lib/settings/modes.js';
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

// More words for it, while it's replying.
export async function PATCH({ params, request, url }) {
	onlyOwnPage(request, url);
	const { text } = await request.json();
	if (typeof text !== 'string' || !text.trim() || text.length > 50_000) error(400, 'That message is empty or too long.');
	if (!(await running(params.run).add?.(text))) error(409, 'It can’t take more words right now.');
	return nothing();
}

export function DELETE({ params, request, url }) {
	onlyOwnPage(request, url);
	stop(params.run);
	return nothing();
}
