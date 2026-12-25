import { error } from '@sveltejs/kit';
import { readFile } from 'node:fs/promises';
import { find } from '#lib/server/files.js';
import { onlyLocal } from '#lib/server/local.js';

// Previews in the conversation. Pictures only, so nothing uploaded can run as a page.
export async function GET({ params, url }) {
	onlyLocal(url);
	const file = await find(params.id);
	if (!file?.picture) error(404, 'No such picture.');
	return new Response(await readFile(file.path), {
		headers: {
			'content-type': file.picture,
			'x-content-type-options': 'nosniff',
			'cross-origin-resource-policy': 'same-origin',
			'cache-control': 'private, max-age=3600'
		}
	});
}
