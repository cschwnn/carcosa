// Finds files in a chat's folder by a few letters of their name, for the @ in the message box.

import { readdir } from 'node:fs/promises';
import { join } from 'node:path';

const SKIP = new Set(['node_modules', 'bower_components', 'dist', 'build', 'target', 'vendor', 'venv', '__pycache__', 'DerivedData', 'Pods', 'Library']);
const MOST = 20_000; // files and folders
const TIME = 1500; // ms
const KEEP = 15_000; // ms
const SHOW = 30;

const lists = new Map(); // folder → { at, paths }

// Level by level, so what's near the top is found first if there's too much.
async function walk(root) {
	const until = Date.now() + TIME;
	const paths = [];
	let level = [''];
	while (level.length && paths.length < MOST && Date.now() < until) {
		const next = [];
		for (let i = 0; i < level.length && paths.length < MOST && Date.now() < until; i += 50) {
			const batch = level.slice(i, i + 50);
			const found = await Promise.all(batch.map((dir) => readdir(join(root, dir), { withFileTypes: true }).catch(() => [])));
			found.forEach((entries, n) => {
				for (const entry of entries) {
					if (entry.name.startsWith('.') || (entry.isDirectory() && SKIP.has(entry.name))) continue;
					const path = `${batch[n]}${entry.name}`;
					if (entry.isDirectory()) next.push(`${path}/`);
					paths.push(entry.isDirectory() ? `${path}/` : path);
				}
			});
		}
		level = next;
	}
	return paths.slice(0, MOST);
}

// Lower is better, and undefined is no match: the start of the name, inside it, inside the path, or the letters in this order.
function rank(path, looked) {
	const text = path.toLowerCase();
	const name = text.slice(text.lastIndexOf('/', text.length - 2) + 1);
	if (name.startsWith(looked)) return 0;
	if (name.includes(looked)) return 1;
	if (text.includes(looked)) return 2;
	let at = -1;
	for (const letter of looked) if ((at = text.indexOf(letter, at + 1)) < 0) return undefined;
	return 3;
}

export function inside(folder) {
	let list = lists.get(folder);
	if (!list || Date.now() - list.at > KEEP) {
		list = { at: Date.now(), paths: walk(folder) };
		lists.clear();
		lists.set(folder, list);
	}
	return list.paths;
}

/** The best matches, as paths inside the folder. Folders end with a slash. */
export async function mentions(folder, query) {
	const looked = query.toLowerCase();
	return (await inside(folder))
		.map((path) => ({ path, rank: rank(path, looked) }))
		.filter((entry) => entry.rank !== undefined)
		.sort((a, b) => a.rank - b.rank || a.path.split('/').length - b.path.split('/').length || a.path.length - b.path.length || a.path.localeCompare(b.path))
		.slice(0, SHOW)
		.map(({ path }) => path);
}
