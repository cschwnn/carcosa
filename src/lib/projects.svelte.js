import { ahead } from './ahead.svelte.js';
import { asJson } from './browser.js';

const kept = ahead();
let failed = $state('');

export const projects = {
	get all() {
		return kept.now;
	},
	get problem() {
		return kept.problem;
	},
	get failed() {
		return failed;
	}
};

const at = (id, more = '') => `/api/projects/${encodeURIComponent(id)}${more}`;

async function ask(...what) {
	const response = await fetch(...what).catch(() => null);
	const said = await response?.json().catch(() => null);
	if (!response?.ok) throw new Error(said?.message ?? 'The chat server didn’t answer.');
	return said;
}

async function change(guess, ...what) {
	let said;
	failed = '';
	try {
		await kept.do(guess, async () => (said = await ask(...what)).projects);
	} catch (cause) {
		failed = cause.message;
		throw cause;
	}
	return said;
}

const same = (all) => all;
const on = (id, turn) => (all) => all.map((project) => (project.id === id ? turn(project) : project));

export const settle = () => (failed = '');
export const look = () => kept.look(async () => {
	const said = await ask('/api/projects');
	return said.projects ?? said;
});
export const create = async (name, folder) => (await change(same, '/api/projects', asJson('POST', { name, folder: folder || null }))).id;
export const edit = (id, what) => change(on(id, (project) => ({ ...project, ...what })), at(id), asJson('PATCH', what));
export const remove = (id) => change((all) => all.filter((project) => project.id !== id), at(id), { method: 'DELETE' });
export const removeFile = (id, file) => change(on(id, (project) => ({ ...project, files: project.files.filter((one) => one.id !== file) })), at(id, '/files'), asJson('DELETE', { file }));

export function addFiles(id, files) {
	const body = new FormData();
	for (const file of files) body.append('files', file, file.name);
	return change(same, at(id, '/files'), { method: 'POST', body });
}

export const projectAt = (folder) => projects.all?.find((project) => project.folder === folder);
export const projectBy = (id) => projects.all?.find((project) => project.id === id);
