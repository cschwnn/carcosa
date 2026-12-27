import { error, json } from '@sveltejs/kit';
import { changing } from '#lib/settings/abilities.js';
import { isMode } from '#lib/settings/modes.js';
import { branch } from '#lib/server/arena.js';
import { isId } from '#lib/server/files.js';
import { onlyOwnPage } from '#lib/server/local.js';

const isName = (name) => typeof name === 'string' && name.length > 0 && name.length < 200;

export async function POST({ request, url }) {
	onlyOwnPage(request, url);
	const { text, folder, mode, name, provider, chat, runs } = await request.json().catch(() => ({}));
	if (typeof text !== 'string' || text.length > 50_000) error(400, 'That message is empty or too long.');
	if (folder != null && (typeof folder !== 'string' || !folder.startsWith('/'))) error(400, 'Unknown folder.');
	if (!isMode(mode) || !changing({ id: mode })) error(400, 'This chat is read only, so it has no use for a copy.');
	if (!isName(name) || !isName(provider) || !isId(chat)) error(400, 'Unknown chat.');
	if (!Array.isArray(runs) || runs.length > 2000 || !runs.every(isId)) error(400, 'Unknown replies.');
	return json({ folder: await branch({ text, folder, mode, name, provider, chat, runs }).catch(({ message }) => error(409, message)) });
}
