import { error, json } from '@sveltejs/kit';
import { diff, keep, overview, remove, undo, vote } from '#lib/server/arena.js';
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
	const { keep: entry, undo: back, vote: result } = await request.json().catch(() => ({}));
	if (result !== undefined) await vote(params.id, result).catch(why);
	else await (back === true ? undo(params.id) : keep(params.id, entry)).catch(why);
	return json(await overview(params.id));
}

export async function DELETE({ params, request, url }) {
	onlyOwnPage(request, url);
	await remove(params.id).catch(why);
	return json(await overview(null));
}
