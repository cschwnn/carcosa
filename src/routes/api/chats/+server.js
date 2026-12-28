import { json } from '@sveltejs/kit';
import { grouped } from '#lib/server/arena.js';
import { list } from '#lib/server/chats.js';
import { onlyLocal } from '#lib/server/local.js';
import { busy } from '#lib/server/runs.js';

// The saved chats, and which ones are being answered. ?q= looks through everything that was said.
export async function GET({ url }) {
	onlyLocal(url);
	const now = busy();
	const query = url.searchParams.get('q') ?? '';
	const chats = await grouped(await list(query), Boolean(query.trim()));
	return json(chats.map((chat) => ({ ...chat, busy: now.get(chat.id) })), { headers: { 'cache-control': 'no-store' } });
}
