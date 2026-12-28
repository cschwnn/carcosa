import { error, json } from '@sveltejs/kit';
import { diff, keep, overview, remove, say, undo } from '#lib/server/arena.js';
import { onlyLocal, onlyOwnPage } from '#lib/server/local.js';

const LONGEST = 300_000;

const why = (cause) => {
	if (cause.stderr) console.error('[arena]', cause);
	error(409, cause.stderr ? 'Git couldn’t do that. The server’s terminal has the details.' : cause.message);
};

export async function GET({ params, url }) {
	onlyLocal(url);
	const text = await diff(params.id, url.searchParams.get('entry')).catch(why);
	return json({ text: text.slice(0, LONGEST), cut: text.length > LONGEST });
}

export async function POST({ params, request, url }) {
	onlyOwnPage(request, url);
	const { keep: entry, undo: back, say: text } = await request.json().catch(() => ({}));
	if (text !== undefined) {
		if (typeof text !== 'string' || !text.trim() || text.length > 50_000) error(400, 'That message is empty or too long.');
		const missed = await say(params.id, text.trim()).catch(why);
		return json({ arenas: await overview(), missed });
	}
	await (back === true ? undo(params.id) : keep(params.id, entry)).catch(why);
	return json(await overview());
}

export async function DELETE({ params, request, url }) {
	onlyOwnPage(request, url);
	await remove(params.id).catch(why);
	return json(await overview());
}
