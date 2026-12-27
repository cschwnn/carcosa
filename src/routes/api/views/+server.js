import { error, json } from '@sveltejs/kit';
import { load, CONFIG } from '#lib/server/settings/remote.js';
import { askedFolder, onlyLocal, onlyOwnPage } from '#lib/server/local.js';
import { open, servers } from '#lib/server/view/index.js';

const fromOutside = (request) => request.headers.has('x-local-chat-remote');

export async function GET({ url }) {
	onlyLocal(url);
	const folder = await askedFolder(url.searchParams.get('folder'));
	const found = (await servers()).filter((one) => one.folder === folder || one.folder.startsWith(`${folder}/`));
	return json(found.map(({ port, folder, name }) => ({ port, folder, name })));
}

export async function POST({ request, url }) {
	onlyOwnPage(request, url);
	const { port, folder } = await request.json().catch(() => ({}));
	if (!Number.isInteger(port) || typeof folder !== 'string') error(400, 'That isn’t a server.');
	const outside = fromOutside(request);
	const chat = outside ? Object.entries((await load(CONFIG))?.hosts ?? {}).find(([, { kind }]) => kind === 'chat')?.[0] : url.origin;
	const address = await open({ port, folder }, chat, outside).catch(({ message }) => error(404, message));
	return json({ address });
}
