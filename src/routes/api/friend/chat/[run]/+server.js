import { error } from '@sveltejs/kit';
import { replyOf } from '#lib/server/friend-chat.js';
import { onlyOwnPage } from '#lib/server/local.js';
import { follow } from '#lib/server/runs.js';

const running = ({ locals, params }) => replyOf(locals.share, params.run) ?? error(404, 'That reply isn’t in progress any more.');

export const GET = (event) => follow(running(event));

export function DELETE(event) {
	onlyOwnPage(event.request, event.url);
	running(event).stop();
	return new Response(null, { status: 204 });
}
