import { error, json } from '@sveltejs/kit';
import { get, put, remove } from '#lib/server/chats.js';
import { isId } from '#lib/server/files.js';
import { onlyLocal, onlyOwnPage } from '#lib/server/local.js';

export async function GET({ params, url }) {
	onlyLocal(url);
	const chat = await get(params.id);
	return chat ? json(chat, { headers: { 'cache-control': 'no-store' } }) : error(404, 'That chat isn’t saved any more.');
}

export async function PUT({ params, request, url }) {
	onlyOwnPage(request, url);
	const chat = await request.json().catch(() => null);
	const valid = isId(params.id) && chat?.id === params.id && !chat.private && Array.isArray(chat.turns) && chat.turns.length;
	if (!valid || !chat.turns.every((turn) => typeof turn?.text === 'string' && Array.isArray(turn.files))) error(400, 'That isn’t a chat.');
	await put({ ...chat, at: Number.isFinite(chat.at) ? chat.at : Date.now() });
	return new Response(null, { status: 204 });
}

// ?files=keep leaves the copies of its files, for a chat that's still on screen.
export async function DELETE({ params, request, url }) {
	onlyOwnPage(request, url);
	if (!isId(params.id)) error(400, 'Unknown chat.');
	await remove(params.id, url.searchParams.get('files') === 'keep');
	return new Response(null, { status: 204 });
}
