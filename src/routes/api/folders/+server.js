import { error, json } from '@sveltejs/kit';
import { look, make } from '#lib/server/folders.js';
import { onlyLocal, onlyOwnPage } from '#lib/server/local.js';

const WHY = {
	ENOENT: 'There’s no folder there.',
	ENOTDIR: 'That’s a file, not a folder.',
	EACCES: 'This computer doesn’t let the chat look in there.',
	EPERM: 'This computer doesn’t let the chat look in there.'
};

const WHY_NOT = {
	...WHY,
	EEXIST: 'There’s already something by that name.',
	EACCES: 'This computer doesn’t let the chat make a folder there.',
	EPERM: 'This computer doesn’t let the chat make a folder there.',
	EROFS: 'Nothing can be saved there.',
	ENAMETOOLONG: 'That name is too long.'
};

const isPath = (path) => typeof path === 'string' && /^\s*['"]?[~/]/.test(path);

export async function GET({ url }) {
	onlyLocal(url);
	const path = url.searchParams.get('path') ?? '';
	if (!isPath(path)) error(400, 'A path starts with / or ~.');
	return json(await look(path).catch(({ code }) => error(404, WHY[code] ?? 'Couldn’t open that folder.')));
}

export async function POST({ request, url }) {
	onlyOwnPage(request, url);
	const { path, name: typed } = await request.json().catch(() => ({}));
	const name = typeof typed === 'string' ? typed.trim() : '';
	if (!isPath(path)) error(400, 'A path starts with / or ~.');
	if (!name || /[/\0]/.test(name)) error(400, 'A name can’t be empty or have a / in it.');
	if (name.startsWith('.')) error(400, 'A name can’t start with a dot.');
	return json(await make(path, name).catch(({ code }) => error(400, WHY_NOT[code] ?? 'Couldn’t make that folder.')));
}
