import { error, json } from '@sveltejs/kit';
import { drop, keep } from '#lib/server/friend-pictures.js';
import { onlyOwnPage } from '#lib/server/local.js';

export async function POST({ request, url, locals }) {
	onlyOwnPage(request, url);
	const kept = await keep(locals.share, request).catch((cause) => {
		if (cause.status) error(cause.status, cause.message);
		console.error('[friend]', cause);
		error(500, 'Couldn’t keep those pictures. Try again.');
	});
	return json(kept);
}

export async function DELETE({ request, url, locals }) {
	onlyOwnPage(request, url);
	const ids = await request.json().catch(() => null);
	if (!Array.isArray(ids)) error(400, 'Expected a list.');
	await drop(locals.share, ids);
	return new Response(null, { status: 204 });
}
