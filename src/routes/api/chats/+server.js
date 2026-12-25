import { json } from '@sveltejs/kit';
import { list } from '#lib/server/chats.js';
import { onlyLocal } from '#lib/server/local.js';
import { busy } from '#lib/server/runs.js';

// The saved chats, and which ones are being answered. ?q= looks through everything that was said.
export async function GET({ url }) {
	onlyLocal(url);
	const now = busy();
	const chats = await list(url.searchParams.get('q') ?? '');
	return json(chats.map((chat) => ({ ...chat, busy: now.get(chat.id) })), { headers: { 'cache-control': 'no-store' } });
}
