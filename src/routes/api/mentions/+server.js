import { error, json } from '@sveltejs/kit';
import { onlyLocal, workingFolder } from '#lib/server/local.js';
import { mentions } from '#lib/server/mentions.js';

export async function GET({ url }) {
	onlyLocal(url);
	const folder = await workingFolder(url.searchParams.get('folder')).catch(({ message }) => error(404, message));
	return json(await mentions(folder, (url.searchParams.get('q') ?? '').slice(0, 200)));
}
