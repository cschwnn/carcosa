import { error, json } from '@sveltejs/kit';
import { get, put, remove } from '#lib/server/chats.js';
import { isId } from '#lib/server/files.js';
import { onlyLocal, onlyOwnPage } from '#lib/server/local.js';
import { stopIn } from '#lib/server/runs.js';

export async function GET({ params, url }) {
	onlyLocal(url);
	const chat = await get(params.id);
	if (chat && url.searchParams.get('rev') === String(chat.rev ?? 0)) return new Response(null, { status: 204 });
	return chat ? json(chat, { headers: { 'cache-control': 'no-store' } }) : error(404, 'That chat isn’t saved any more.');
}

export async function PUT({ params, request, url }) {
	onlyOwnPage(request, url);
	const chat = await request.json().catch(() => null);
	const valid = isId(params.id) && chat?.id === params.id && !chat.private && Array.isArray(chat.turns) && chat.turns.length;
	if (!valid || !chat.turns.every((turn) => typeof turn?.text === 'string' && Array.isArray(turn.files))) error(400, 'That isn’t a chat.');
	const { now, rev } = await put({ ...chat, at: Number.isFinite(chat.at) ? chat.at : Date.now() }, Number.isInteger(chat.rev) ? chat.rev : undefined);
	return json(now ? { now } : { rev });
}

// ?files=keep leaves the copies of its files, for a chat that's still on screen.
export async function DELETE({ params, request, url }) {
	onlyOwnPage(request, url);
	if (!isId(params.id)) error(400, 'Unknown chat.');
	const isOpen = url.searchParams.get('files') === 'keep';
	if (!isOpen) stopIn(params.id);
	await remove(params.id, isOpen);
	return new Response(null, { status: 204 });
}
