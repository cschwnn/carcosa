import { error, json } from '@sveltejs/kit';
import { askedFolder, onlyLocal, onlyOwnPage } from '#lib/server/local.js';
import { add, edit, LONGEST, overview, remove, toggle } from '#lib/server/memory.js';

const failed = ({ message }) => error(409, message);
const isText = (text) => typeof text === 'string' && Boolean(text.trim()) && text.length <= LONGEST;
const placed = (folder) => {
	if (folder != null && folder !== '' && !(typeof folder === 'string' && folder.startsWith('/'))) error(400, 'Unknown folder.');
	return askedFolder(folder);
};

export async function GET({ url }) {
	onlyLocal(url);
	return json(await overview(await placed(url.searchParams.get('folder'))).catch(failed), { headers: { 'cache-control': 'no-store' } });
}

export async function POST({ request, url }) {
	onlyOwnPage(request, url);
	const asked = await request.json().catch(() => ({}));
	const folder = await placed(asked.folder);
	const does = {
		add: () => (isText(asked.text) ? add(folder, [{ text: asked.text }]) : error(400, `Write a note of up to ${LONGEST} characters.`)),
		edit: () => (isText(asked.text) ? edit(folder, asked.id, asked.text) : error(400, `Write a note of up to ${LONGEST} characters.`)),
		remove: () => remove(folder, asked.id),
		switch: () => toggle(folder, asked.on === true)
	};
	if (!Object.hasOwn(does, asked.does ?? '')) error(400, 'Unknown request.');
	await does[asked.does]()?.catch?.(failed);
	return json(await overview(folder).catch(failed));
}
