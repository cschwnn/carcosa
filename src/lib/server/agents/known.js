import { createHash } from 'node:crypto';
import { readFile, realpath, stat } from 'node:fs/promises';
import { save } from '../disk.js';
import { agents } from '../settings/environment.js';

const FILE = agents.known;
const WEEK = 7 * 24 * 3_600_000;
const MOST = 200;
const KEYS = /^(OPENAI|CODEX|ANTHROPIC|CLAUDE|GEMINI|GOOGLE|ANTIGRAVITY)_/;

const asking = new Map();
let kept;
let writing = Promise.resolve();

const all = () =>
	(kept ??= readFile(FILE, 'utf8')
		.then((text) => new Map(Object.entries(JSON.parse(text))))
		.catch(() => new Map()));

const one = (path) =>
	Promise.all([realpath(path), stat(path)]).then(
		([real, { ctimeMs, size, ino }]) => [real, ctimeMs, size, ino].join(' '),
		() => ''
	);

export async function markOf(paths, ...more) {
	const env = Object.entries(process.env).filter(([name]) => KEYS.test(name)).sort();
	const files = await Promise.all([import.meta.filename, ...paths].filter(Boolean).map(one));
	return createHash('sha256').update(JSON.stringify([files, env, more])).digest('hex');
}

function write(map) {
	writing = writing.then(() => save(FILE, JSON.stringify(Object.fromEntries(map)))).catch((cause) => console.error('[known]', cause.message));
}

function put(map, key, entry) {
	map.delete(key);
	map.set(key, entry);
	for (const [old, { at }] of map) if (Date.now() - at > WEEK || map.size > MOST) map.delete(old);
	write(map);
}

export async function recall(key, { fresh, mark }, ask) {
	const map = await all();
	const now = (await mark?.()) ?? '';
	const before = map.get(key);
	const age = before && Date.now() - before.at;
	if (before && before.mark === now && age >= 0 && age < (typeof fresh === 'function' ? fresh(before.value, before.at) : fresh)) return before.value;
	const going = asking.get(key);
	if (going?.mark === now) return going.work;
	const mine = { mark: now };
	mine.work = Promise.resolve()
		.then(ask)
		.then((value) => {
			if (asking.get(key) === mine) put(map, key, { at: Date.now(), mark: now, value });
			return value;
		})
		.finally(() => asking.get(key) === mine && asking.delete(key));
	asking.set(key, mine);
	return mine.work;
}

export async function amend(key, change) {
	const map = await all();
	const before = map.get(key);
	if (before) put(map, key, { ...before, at: Date.now(), value: change(before.value) });
}

export async function forget(...starts) {
	const map = await all();
	const fits = (key) => starts.some((start) => key.startsWith(start));
	for (const key of [...asking.keys()].filter(fits)) asking.delete(key);
	const gone = [...map.keys()].filter(fits);
	for (const key of gone) map.delete(key);
	if (gone.length) write(map);
}

export async function oldest(start) {
	const times = [...(await all())].filter(([key]) => key.startsWith(start)).map(([, { at }]) => at);
	return times.length ? Math.min(...times) : null;
}
