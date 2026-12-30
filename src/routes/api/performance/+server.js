import { error, json } from '@sveltejs/kit';
import { askAgain, askedAt } from '#lib/server/agents/index.js';
import { free, plan, running } from '#lib/server/agents/kept.js';
import { onlyLocal, onlyOwnPage } from '#lib/server/local.js';
import { change, settings } from '#lib/server/settings/performance.js';
import { isPerformance } from '#lib/settings/performance.js';

const state = async () => ({ ...settings(), ...(await running()), asked: await askedAt() });

export async function GET({ url }) {
	onlyLocal(url);
	return json(await state(), { headers: { 'cache-control': 'no-store' } });
}

export async function PUT({ request, url }) {
	onlyOwnPage(request, url);
	const next = await request.json().catch(() => null);
	if (!next || !isPerformance(next)) error(400, 'That can’t be set.');
	await change(next);
	plan();
	return json(await state());
}

export async function POST({ request, url }) {
	onlyOwnPage(request, url);
	const { does } = (await request.json().catch(() => null)) ?? {};
	if (does === 'free') await free();
	else if (does === 'ask') await askAgain();
	else error(400, 'Unknown request.');
	return json(await state());
}
