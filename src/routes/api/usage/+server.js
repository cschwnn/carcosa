import { json } from '@sveltejs/kit';
import { onlyLocal } from '#lib/server/local.js';
import { usage } from '#lib/server/agents/index.js';
import { AGES } from '#lib/settings/usage.js';

export async function GET({ url }) {
	onlyLocal(url);
	return json(await usage(AGES[url.searchParams.get('when')] ?? AGES.look), { headers: { 'cache-control': 'no-store' } });
}
