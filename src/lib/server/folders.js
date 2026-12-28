// Looks through the folders on this computer, to pick the one a chat works in.

import { mkdir, readdir, realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

const PACKAGE = /\.(app|bundle|framework|photoslibrary|xcodeproj)$/i; // Finder shows these as files
const { compare } = new Intl.Collator(undefined, { numeric: true });

/** A path as it may be typed or pasted: from home, quoted, or with escaped spaces. */
export const clean = (path) =>
	path
		.trim()
		.replace(/^(['"])(.*)\1$/, '$2')
		.replace(/\\(.)/g, '$1')
		.replace(/^~(?=\/|$)/, homedir());

/** The folder itself and the names of the folders in it. */
export async function look(asked) {
	const path = await realpath(clean(asked));
	const entries = await readdir(path, { withFileTypes: true });
	const isFolder = async (entry) =>
		entry.isDirectory() || (entry.isSymbolicLink() && Boolean((await stat(join(path, entry.name)).catch(() => null))?.isDirectory()));
	const shown = entries.filter(({ name }) => !name.startsWith('.') && !PACKAGE.test(name));
	const folders = await Promise.all(shown.map(isFolder));
	return { path, home: homedir(), folders: shown.filter((_, i) => folders[i]).map(({ name }) => name).sort(compare) };
}

export async function make(parent, name) {
	const path = join(await realpath(clean(parent)), name);
	await mkdir(path);
	return look(path);
}
