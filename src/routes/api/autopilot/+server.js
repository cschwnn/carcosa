import { error, json } from '@sveltejs/kit';
import { isWhen } from '#lib/when.js';
import { isMode } from '#lib/settings/modes.js';
import { go, overview, remove, set, toggle } from '#lib/server/autopilot.js';
import { isId } from '#lib/server/files.js';
import { onlyLocal, onlyOwnPage } from '#lib/server/local.js';

const isName = (name) => typeof name === 'string' && /^[\w/][\w.:/@+[\] -]{0,199}$/.test(name);
const why = ({ message }) => error(409, message);

export async function GET({ url }) {
	onlyLocal(url);
	return json(await overview().catch(why));
}

export async function PUT({ request, url }) {
	onlyOwnPage(request, url);
	const { id, text, when, folder, mode, choice, chat } = await request.json().catch(() => ({}));
	if (id != null && !isId(id)) error(400, 'Unknown task.');
	if (typeof text !== 'string' || !text.trim() || text.length > 50_000) error(400, 'Say what it should do.');
	if (!isWhen(when)) error(400, when?.kind === 'cron' ? 'That schedule never comes. Write it in five fields, such as 0 9 * * 1-5 for every weekday at 9:00.' : 'Say when.');
	if (chat != null && !isId(chat)) error(400, 'Unknown chat.');
	if (chat == null) {
		if (folder != null && (typeof folder !== 'string' || !folder.startsWith('/'))) error(400, 'Unknown folder.');
		if (!isMode(mode)) error(400, 'Unknown mode.');
		if (!isName(choice?.provider) || !isName(choice.model) || (choice.effort != null && !isName(choice.effort))) error(400, 'Pick a model.');
	}
	const picked = chat == null ? { provider: choice.provider, model: choice.model, effort: choice.effort ?? undefined, fast: choice.fast === true } : null;
	const timing = when.kind === 'cron' ? { kind: 'cron', expression: when.expression.trim().replace(/\s+/g, ' '), ...(when.once === true && { once: true }) } : when;
	await set({ id: id ?? undefined, text: text.trim(), when: timing, folder, mode, choice: picked, chat: chat ?? null }).catch(why);
	return json(await overview());
}

export async function POST({ request, url }) {
	onlyOwnPage(request, url);
	const { id, on } = await request.json().catch(() => ({}));
	await (typeof on === 'boolean' ? toggle(id, on) : go(id)).catch(why);
	return json(await overview());
}

export async function DELETE({ request, url }) {
	onlyOwnPage(request, url);
	const { id } = await request.json().catch(() => ({}));
	await remove(id).catch(why);
	return json(await overview());
}
