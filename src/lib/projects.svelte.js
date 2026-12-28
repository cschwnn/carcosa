import { asJson } from './browser.js';

export const projects = $state({ all: null });

const at = (id, more = '') => `/api/projects/${encodeURIComponent(id)}${more}`;

async function ask(...what) {
	const response = await fetch(...what).catch(() => null);
	const said = await response?.json().catch(() => null);
	if (!response?.ok) throw new Error(said?.message ?? 'The chat server didn’t answer.');
	projects.all = said.projects ?? said;
	return said;
}

export const look = () => ask('/api/projects').catch(() => null);
export const create = async (name, folder) => (await ask('/api/projects', asJson('POST', { name, folder: folder || null }))).id;
export const edit = (id, what) => ask(at(id), asJson('PATCH', what));
export const remove = (id) => ask(at(id), { method: 'DELETE' });
export const removeFile = (id, file) => ask(at(id, '/files'), asJson('DELETE', { file }));

export function addFiles(id, files) {
	const body = new FormData();
	for (const file of files) body.append('files', file, file.name);
	return ask(at(id, '/files'), { method: 'POST', body });
}

export const projectAt = (folder) => projects.all?.find((project) => project.folder === folder);
export const projectBy = (id) => projects.all?.find((project) => project.id === id);
