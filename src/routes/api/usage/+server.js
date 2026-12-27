import { json } from '@sveltejs/kit';
import { onlyLocal } from '#lib/server/local.js';
import { usage } from '#lib/server/agents/index.js';

export async function GET({ url }) {
	onlyLocal(url);
	return json(await usage(url.searchParams.has('now')), { headers: { 'cache-control': 'no-store' } });
}
