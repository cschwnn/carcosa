import { json } from '@sveltejs/kit';
import { count as arenas } from '#lib/server/arena.js';
import { count as tasks } from '#lib/server/autopilot.js';
import { get } from '#lib/server/chats.js';
import { onlyLocal } from '#lib/server/local.js';
import { heard } from '#lib/server/news.js';
import { busy } from '#lib/server/runs.js';
import { titleOf } from '#lib/turn.js';

export async function GET({ url }) {
	onlyLocal(url);
	const [page, idle] = [url.searchParams.get('page'), Number(url.searchParams.get('idle') ?? NaN)];
	if (page && page.length <= 40 && idle >= 0) heard(page, url.searchParams.has('front'), idle);
	const chats = await Promise.all([...busy()].map(async ([id, state]) => {
		const chat = await get(id);
		return chat && { id, state, made: chat.made?.by, title: titleOf(chat).slice(0, 80) };
	}));
	return json({ chats: chats.filter(Boolean), arenas: await arenas(), tasks: await tasks() });
}
