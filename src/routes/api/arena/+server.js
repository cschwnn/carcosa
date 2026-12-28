import { error, json } from '@sveltejs/kit';
import { changing } from '#lib/settings/abilities.js';
import { isMode } from '#lib/settings/modes.js';
import { MOST, overview, start } from '#lib/server/arena.js';
import { onlyLocal, onlyOwnPage } from '#lib/server/local.js';

const isName = (name) => /^[\w/][\w.:/@+[\] -]{0,199}$/.test(name);
const isContender = (one) =>
	typeof one?.provider === 'string' && typeof one.name === 'string' && one.name.length < 200 && isName(one.model) && (one.effort == null || isName(one.effort));

export async function GET({ url }) {
	onlyLocal(url);
	return json(await overview());
}

export async function POST({ request, url }) {
	onlyOwnPage(request, url);
	const { text, folder, mode, contenders } = await request.json().catch(() => ({}));
	if (typeof text !== 'string' || !text.trim() || text.length > 50_000) error(400, 'Say what they should do.');
	if (folder != null && (typeof folder !== 'string' || !folder.startsWith('/'))) error(400, 'Unknown folder.');
	if (!isMode(mode) || !changing({ id: mode })) error(400, 'In the arena they have to change files.');
	if (!Array.isArray(contenders) || contenders.length < 2 || contenders.length > MOST || !contenders.every(isContender)) error(400, `Pick two to ${MOST} models.`);
	const picked = contenders.map(({ provider, model, effort, fast, name }) => ({ provider, model, effort: effort ?? undefined, fast: fast === true, name }));
	await start({ text: text.trim(), folder, mode, contenders: picked }).catch(({ message }) => error(409, message));
	return json(await overview());
}
