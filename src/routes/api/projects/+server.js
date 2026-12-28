import { error, json } from '@sveltejs/kit';
import { clean } from '#lib/server/folders.js';
import { onlyLocal, onlyOwnPage } from '#lib/server/local.js';
import { create, list } from '#lib/server/projects.js';

const failed = ({ message }) => error(409, message);
const isPath = (folder) => typeof folder === 'string' && /^\s*['"]?[~/]/.test(folder);

export async function GET({ url }) {
	onlyLocal(url);
	return json(await list().catch(failed), { headers: { 'cache-control': 'no-store' } });
}

export async function POST({ request, url }) {
	onlyOwnPage(request, url);
	const { name, folder } = (await request.json().catch(() => null)) ?? {};
	if (folder != null && !isPath(folder)) error(400, 'A path starts with / or ~.');
	const { id } = await create({ name, folder: folder && clean(folder) }).catch(failed);
	return json({ id, projects: await list() });
}
