import { error } from '@sveltejs/kit';
import { isOf } from '#lib/server/friend-chat.js';
import { onlyOwnPage } from '#lib/server/local.js';
import { stop } from '#lib/server/runs.js';

export function DELETE({ params, request, url, locals }) {
	onlyOwnPage(request, url);
	if (!isOf(locals.share, params.run)) error(404, 'That reply isn’t in progress any more.');
	stop(params.run);
	return new Response(null, { status: 204 });
}
