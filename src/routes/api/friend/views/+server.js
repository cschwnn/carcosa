import { error, json } from '@sveltejs/kit';
import { canPreview } from '#lib/server/remote/friend.js';
import { servers } from '#lib/server/view/index.js';

const allowed = async (share) => share.servers === true && share.folder
	? (await servers()).filter((one) => canPreview(share, one))
	: [];

export async function GET({ locals }) {
	return json((await allowed(locals.share)).map(({ port, folder, name }) => ({ port, folder, name })));
}

export async function POST({ locals, request }) {
	const { port, folder } = await request.json().catch(() => ({}));
	if (!(await allowed(locals.share)).some((one) => one.port === port && one.folder === folder)) error(404, 'This server is not shared.');
	return json({ address: `/~preview/${port}/` });
}
