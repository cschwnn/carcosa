import { error, json } from '@sveltejs/kit';
import { onlyLocal, onlyOwnPage } from '#lib/server/local.js';
import { add, isDevice, publicKey, remove } from '#lib/server/push.js';

const failed = ({ message }) => error(409, message);
const nothing = () => new Response(null, { status: 204 });

export async function GET({ url }) {
	onlyLocal(url);
	return json({ key: await publicKey().catch(failed) });
}

export async function POST({ request, url }) {
	onlyOwnPage(request, url);
	const device = await request.json().catch(() => null);
	if (!isDevice(device)) error(400, 'Unknown device.');
	await add(device).catch(failed);
	return nothing();
}

export async function DELETE({ request, url }) {
	onlyOwnPage(request, url);
	const { endpoint } = await request.json().catch(() => ({}));
	if (typeof endpoint !== 'string') error(400, 'Unknown device.');
	await remove(endpoint).catch(failed);
	return nothing();
}
