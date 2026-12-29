import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, realpath, stat } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { INSTRUCTIONS, MAX_BYTES, NAME, PROJECT_FILES } from '../settings/limits.js';
import { newFolder, save } from './disk.js';
import { discard, find, store } from './files.js';
import { isNowhere, upwards, workingFolder } from './local.js';
import { projects as place } from './settings/environment.js';

async function load() {
	try {
		return JSON.parse(await readFile(place.file, 'utf8'));
	} catch (cause) {
		if (cause.code === 'ENOENT') return [];
		throw new Error(`Couldn’t read the list of projects, in ${place.file}.`);
	}
}

let line = Promise.resolve();
function change(how) {
	const work = line.then(async () => {
		const all = await load();
		const said = await how(all);
		await save(place.file, JSON.stringify(all, null, '\t'));
		return said;
	});
	line = work.catch(() => {});
	return work;
}

async function climb(cwd, folders) {
	if (await isNowhere(cwd)) return cwd;
	for (const path of upwards(cwd)) {
		if (folders.has(path)) return path;
		const at = join(path, '.git');
		const found = await stat(at).catch(() => null);
		if (found?.isDirectory()) return path;
		if (!found?.isFile()) continue;
		const [, own] = (await readFile(at, 'utf8').catch(() => '')).match(/^gitdir: (.+?)\s*$/m) ?? [];
		const [, main, kind] = own ? (resolve(path, own).match(/^(.+)\/(\.git|git)\/worktrees\/[^/]+$/) ?? []) : [];
		const arena = kind === 'git' && (await readFile(join(main, 'arena.json'), 'utf8').then(JSON.parse).catch(() => null));
		if (arena && !arena.root) return arena.folder;
		const from = kind === 'git' ? arena?.root : main;
		const root = from && (await realpath(from).catch(() => null));
		return root ? climb(join(root, relative(path, cwd)), folders) : path;
	}
	return cwd;
}

const foldersOf = (all) => new Set(all.map(({ folder }) => folder));

export const rootOf = async (folder) => climb(await realpath(folder), foldersOf(await load()));

export async function projectOf(folder) {
	const all = await load();
	if (!all.length) return null;
	const root = await climb(await realpath(folder), foldersOf(all));
	return all.find((project) => project.folder === root) ?? null;
}

export async function sorter() {
	const all = await load().catch((cause) => (console.error('[projects]', cause.message), []));
	const folders = foldersOf(all);
	const known = new Map();
	const look = async (picked) => {
		const cwd = await workingFolder(picked).then((path) => realpath(path)).catch(() => picked);
		const root = cwd && (await climb(cwd, folders));
		return all.find(({ folder }) => folder === root)?.id;
	};
	return async (folder) => {
		if (!all.length) return undefined;
		const key = folder ?? '';
		if (!known.has(key)) known.set(key, look(folder));
		return known.get(key);
	};
}

export const list = async () =>
	Promise.all((await load()).map(async (project) => ({ ...project, gone: !(await stat(project.folder).catch(() => null))?.isDirectory() })));

const nameIn = (text) => {
	const name = typeof text === 'string' ? text.replace(/[\p{Cc}\s]+/gu, ' ').trim() : '';
	if (!name || name.length > NAME) throw new Error(`Give it a name of up to ${NAME} characters.`);
	return name;
};

const folderFor = (name) =>
	newFolder(place.folder(), name.replace(/[/\\:]/g, '-').replace(/^\.+/, '').trim() || 'Project').catch(() => {
		throw new Error('Couldn’t make a folder for this project.');
	});

export const create = ({ name: typed, folder: picked }) =>
	change(async (all) => {
		const name = nameIn(typed);
		const folder = picked ? await workingFolder(picked).catch(() => null) : await folderFor(name);
		if (!folder) throw new Error(`There’s no folder at ${picked}.`);
		const there = all.find((project) => project.folder === folder);
		if (there) throw new Error(`That folder is the project “${there.name}” already.`);
		const project = { id: randomUUID(), name, folder, instructions: '', files: [], at: Date.now() };
		all.push(project);
		return project;
	});

const one = (all, id) => {
	const project = all.find((project) => project.id === id);
	if (!project) throw new Error('That project isn’t there any more.');
	return project;
};

export const edit = (id, { name, instructions }) =>
	change((all) => {
		const project = one(all, id);
		if (instructions !== undefined && (typeof instructions !== 'string' || instructions.length > INSTRUCTIONS)) throw new Error(`Instructions can be up to ${INSTRUCTIONS} characters.`);
		if (name !== undefined) project.name = nameIn(name);
		if (instructions !== undefined) project.instructions = instructions.trim();
	});

export async function addFiles(id, files) {
	const made = [];
	try {
		await change(async (all) => {
			const { files: there } = one(all, id);
			const size = [...there, ...files].reduce((sum, file) => sum + file.size, 0);
			if (there.length + files.length > PROJECT_FILES || size > MAX_BYTES) throw new Error(`A project has room for ${PROJECT_FILES} files, ${MAX_BYTES / 1024 / 1024} MB together.`);
			for (const file of files) made.push(await store(file, false));
			there.push(...made);
		});
	} catch (cause) {
		await discard(made.map(({ id }) => id));
		throw cause;
	}
}

export async function removeFile(id, file) {
	const gone = await change((all) => {
		const project = one(all, id);
		const found = project.files.filter((other) => other.id === file);
		project.files = project.files.filter((other) => other.id !== file);
		return found;
	});
	await discard(gone.map(({ id }) => id));
}

export async function remove(id) {
	const { files } = await change((all) => all.splice(all.indexOf(one(all, id)), 1)[0]);
	await discard(files.map(({ id }) => id));
}

const clean = (text) => text.replace(/<\/?project\b[^>]*>/gi, '');

export async function told(folder, { talks, knows }) {
	const project = await projectOf(folder);
	const files = project ? (await Promise.all(project.files.map(async ({ id }) => ({ id, ...(await find(id)) })))).filter(({ path }) => path) : [];
	const ids = files.map(({ id }) => id);
	if (!project || !(project.instructions || files.length)) {
		const text = knows ? '<project>\nWhat was said earlier about a project, its instructions and its files doesn’t count any more.\n</project>' : '';
		return { key: null, text, files: [] };
	}
	const text = [
		`${knows ? 'The person’s project that this chat is in has changed. It’s this now, in place of what was said about it before' : 'This chat is in a project of the person’s'}: “${clean(project.name)}”.`,
		project.instructions && `Their instructions for every chat in it. Follow them in each reply, unless they ask for something else in the chat:\n\n${clean(project.instructions)}`,
		files.length &&
			(talks
				? 'The files they keep for it are at the end of this message. They’re for reference.'
				: `The files they keep for it, as copies on this computer. They’re for reference: open the ones that help with what’s asked.\n${files.map(({ path, text }) => `- ${path}${text ? ` (plain text version: ${text})` : ''}`).join('\n')}`)
	].filter(Boolean).join('\n\n');
	const key = createHash('sha256').update(JSON.stringify([project.name, project.instructions, ids])).digest('hex').slice(0, 12);
	return { key, text: key === knows ? '' : `<project>\n${text}\n</project>`, files: ids };
}
