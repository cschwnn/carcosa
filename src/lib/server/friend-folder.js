import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { copyFile, lstat, mkdir, open, readdir, realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join, relative, sep } from 'node:path';
import { DATA, newFolder } from './disk.js';
import { friends } from './settings/environment.js';
import { DIR } from './settings/remote.js';

const READS = 60_000;
const WRITES = 200_000;
const LISTED = 300;
const DEEP = 6;
const HIDDEN = /^\.|^node_modules$/i;
const NOTES = /^(claude|agents|gemini)(\.[\w-]+)*\.md$/i;
const BROAD = ['Desktop', 'Documents', 'Downloads', 'Library', 'Movies', 'Music', 'Pictures', 'Public', 'Applications'];

const holds = (outer, inner) => inner === outer || inner.startsWith(outer.endsWith(sep) ? outer : outer + sep);
const refuse = (text) => {
	throw new Error(text);
};

export async function lendable(asked) {
	const home = await realpath(homedir());
	const path = await realpath(asked.trim().replace(/^~(?=\/|$)/, home)).catch(() => refuse('There’s no folder there.'));
	if (!(await stat(path)).isDirectory()) refuse('That’s a file, not a folder.');
	const own = await Promise.all([DATA, DIR, process.cwd()].map((dir) => realpath(dir).catch(() => dir)));
	if (own.some((dir) => holds(dir, path) || holds(path, dir))) refuse('Carcosa itself is in there. Pick another folder.');
	const inHome = holds(home, path);
	if (!inHome && !/^\/Volumes\/[^/]+\/./.test(path)) refuse('Pick a folder inside your home folder.');
	const parts = relative(inHome ? home : '/Volumes', path).split(sep);
	if (!parts[0] || (inHome && ((parts.length === 1 && BROAD.includes(parts[0])) || parts[0] === 'Library'))) refuse('That’s too much to lend. Pick a folder inside it.');
	if (parts.some((part) => HIDDEN.test(part))) refuse('Hidden folders can’t be lent.');
	return path;
}

export async function folderForFriend(now = new Date()) {
	const at = now.toLocaleString('sv-SE', { dateStyle: 'short', timeStyle: 'short' }).replace(':', '.');
	return lendable(await newFolder(friends.folder(), `Friend ${at}`));
}

async function placeOf(root, asked) {
	if (typeof asked !== 'string' || asked.length > 500 || /[\0\\]/.test(asked) || asked.startsWith('/')) refuse('Give a path inside the folder, such as notes/plan.md.');
	const parts = asked.split('/').filter((part) => part && part !== '.');
	if (parts.includes('..')) refuse('That’s outside the folder.');
	if (parts.some((part) => HIDDEN.test(part))) refuse('Hidden files and node_modules are closed.');
	let path = root;
	for (const [i, part] of parts.entries()) {
		path = join(path, part);
		const info = await lstat(path).catch(() => null);
		if (!info) return { path: join(root, ...parts), name: parts.join('/'), info: null };
		if (info.isSymbolicLink()) refuse('Links are closed.');
		if (i < parts.length - 1 && !info.isDirectory()) refuse('There’s a file where a folder should be.');
	}
	return { path, name: parts.join('/'), info: await lstat(path) };
}

async function readAt({ path, info }) {
	if (!info) refuse('There’s no such file.');
	if (!info.isFile()) refuse('That isn’t a file.');
	const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
	try {
		const { buffer, bytesRead } = await file.read(Buffer.alloc(WRITES + 1), 0, WRITES + 1, 0);
		const bytes = buffer.subarray(0, bytesRead);
		if (bytes.includes(0)) refuse('That isn’t a text file.');
		return { text: bytes.toString('utf8'), whole: bytesRead <= WRITES };
	} finally {
		await file.close();
	}
}

async function listed(root) {
	const found = [];
	const walk = async (dir, deep) => {
		const entries = (await readdir(dir, { withFileTypes: true })).filter(({ name }) => !HIDDEN.test(name)).sort((a, b) => a.name.localeCompare(b.name));
		for (const entry of entries) {
			if (found.length > LISTED) return;
			const path = join(dir, entry.name);
			if (entry.isFile()) found.push(relative(root, path));
			else if (entry.isDirectory()) {
				found.push(`${relative(root, path)}/`);
				if (deep < DEEP) await walk(path, deep + 1);
			}
		}
	};
	await walk(root, 1);
	return found;
}

const text = (description) => ({ type: 'string', description });
const tool = (name, description, properties, required = Object.keys(properties)) => ({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required } } });

const TOOLS = [
	tool('list_files', 'Lists all files in the folder.', {}),
	tool('read_file', 'Reads a text file in the folder.', { path: text('Path inside the folder') }),
	tool('write_file', 'Makes a text file, or replaces all of an existing one.', { path: text('Path inside the folder'), text: text('The whole new content') }),
	tool('replace_in_file', 'Changes one part of a text file.', { path: text('Path inside the folder'), old: text('The exact text to replace. It has to be there exactly once'), new: text('What comes in its place') })
];

export const RULES = (folder) => `You work in one folder, called ${JSON.stringify(basename(folder))}, and only with your tools: list, read and write its text files. You can't delete files, run commands or search the web.
Look before you change something, and read a file before you replace it. Paths are relative to that folder. When you're done, say briefly what you changed.`;

export function hands({ id, folder }, emit) {
	const kept = join(DIR, 'friend-before', id);

	async function write(place, words) {
		if (!place.name) refuse('Give the file a name.');
		if (NOTES.test(basename(place.name))) refuse('Notes for agents are closed.');
		if (place.info && !place.info.isFile()) refuse('That isn’t a file.');
		if (typeof words !== 'string' || Buffer.byteLength(words) > WRITES) refuse('That’s too long for one file.');
		if (place.info) {
			const copy = join(kept, place.name);
			await mkdir(dirname(copy), { recursive: true, mode: 0o700 });
			await copyFile(place.path, copy, constants.COPYFILE_EXCL).catch((cause) => cause.code === 'EEXIST' || Promise.reject(cause));
		} else await mkdir(dirname(place.path), { recursive: true });
		const file = await open(place.path, constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | constants.O_NOFOLLOW, 0o644);
		await file.writeFile(words).finally(() => file.close());
	}

	const can = {
		async list_files() {
			const all = await listed(folder);
			return all.length ? [...all.slice(0, LISTED), ...(all.length > LISTED ? ['(and more)'] : [])].join('\n') : '(empty)';
		},
		async read_file({ path }) {
			const { text } = await readAt(await placeOf(folder, path));
			return text.length > READS ? `${text.slice(0, READS)}\n(cut off here, the file goes on)` : text;
		},
		async write_file({ path, text }) {
			await write(await placeOf(folder, path), text);
			return 'Saved.';
		},
		async replace_in_file({ path, old, new: next }) {
			const place = await placeOf(folder, path);
			const { text, whole } = await readAt(place);
			if (!whole) refuse('That file is too long to change.');
			if (typeof old !== 'string' || !old || text.split(old).length !== 2) refuse('That text isn’t there exactly once. Read the file again.');
			await write(place, text.replace(old, () => next));
			return 'Saved.';
		}
	};
	const SAYS = { list_files: () => 'Looked through the folder', read_file: ({ path }) => `Read ${path}`, write_file: ({ path }) => `Wrote ${path}`, replace_in_file: ({ path }) => `Changed ${path}` };

	return {
		list: TOOLS,
		async call(name, input) {
			if (!Object.hasOwn(can, name)) return 'There’s no such tool.';
			try {
				if ((await realpath(folder)) !== folder) refuse('The folder has moved.');
				const said = await can[name](input ?? {});
				emit({ type: 'stage', id: randomUUID(), kind: 'tool', text: SAYS[name](input ?? {}).slice(0, 200) });
				return said;
			} catch (cause) {
				return `That didn’t work: ${cause.code ? 'the file can’t be opened.' : cause.message}`;
			}
		}
	};
}
