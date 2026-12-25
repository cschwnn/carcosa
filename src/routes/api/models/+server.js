import { json } from '@sveltejs/kit';
import { onlyLocal } from '#lib/server/local.js';
import { catalog } from '#lib/server/agents/index.js';

export async function GET({ url }) {
	onlyLocal(url);
	return json({ providers: await catalog() });
}
