import { error, json } from '@sveltejs/kit';
import { look } from '#lib/server/folders.js';
import { onlyLocal } from '#lib/server/local.js';

const WHY = {
	ENOENT: 'There’s no folder there.',
	ENOTDIR: 'That’s a file, not a folder.',
	EACCES: 'This computer doesn’t let the chat look in there.',
	EPERM: 'This computer doesn’t let the chat look in there.'
};

export async function GET({ url }) {
	onlyLocal(url);
	const path = url.searchParams.get('path') ?? '';
	if (!/^\s*['"]?[~/]/.test(path)) error(400, 'A path starts with / or ~.');
	return json(await look(path).catch(({ code }) => error(404, WHY[code] ?? 'Couldn’t open that folder.')));
}
