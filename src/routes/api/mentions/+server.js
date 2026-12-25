import { json } from '@sveltejs/kit';
import { askedFolder, onlyLocal } from '#lib/server/local.js';
import { mentions } from '#lib/server/mentions.js';

export async function GET({ url }) {
	onlyLocal(url);
	const folder = await askedFolder(url.searchParams.get('folder'));
	return json(await mentions(folder, (url.searchParams.get('q') ?? '').slice(0, 200)));
}
