import { error, json } from '@sveltejs/kit';
import { onlyOwnPage } from '#lib/server/local.js';
import { edit, list, remove } from '#lib/server/projects.js';

const failed = ({ message }) => error(409, message);

export async function PATCH({ params, request, url }) {
	onlyOwnPage(request, url);
	const { name, instructions } = (await request.json().catch(() => null)) ?? {};
	await edit(params.id, { name, instructions }).catch(failed);
	return json({ projects: await list() });
}

export async function DELETE({ params, request, url }) {
	onlyOwnPage(request, url);
	await remove(params.id).catch(failed);
	return json({ projects: await list() });
}
