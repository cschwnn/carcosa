// Copies of the files attached to messages, so the models can open them by path.
// They live outside the project, because the dev server reloads the page when
// some files in the project change. Private chats use the temporary folder.

import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { lstat, lutimes, mkdir, open, readdir, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, join } from 'node:path';
import { promisify } from 'node:util';
import { MAX_FILES } from '../settings/limits.js';
import { NOTE } from '../turn.js';
import { storage } from './settings/environment.js';

const run = promisify(execFile);

const SAVED = storage.files;
export const TEMPORARY = join(tmpdir(), 'local-chat-files');
const HOUR = 3600_000;
const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

const PDF_TEXT = `function run([path]) {
	ObjC.import('Quartz');
	const pdf = $.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(path));
	return pdf.isNil() ? '' : (ObjC.unwrap(pdf.string) ?? '');
}`;
const WORD = new Set(['.doc', '.docx', '.rtf', '.odt']);
const CONVERT = new Set(['.heic', '.heif', '.tif', '.tiff']);

export const isId = (id) => typeof id === 'string' && ID.test(id);

// An open private chat renews its copies. Closing the page normally deletes them immediately.
export async function renew(ids) {
	const now = new Date();
	for (const id of ids.filter(isId)) {
		await lutimes(join(TEMPORARY, id), now, now).catch((cause) => {
			if (cause.code !== 'ENOENT') throw cause;
		});
	}
}

// A closed tab or an interrupted upload may never send the delete request.
export async function expireTemporary(now = Date.now()) {
	const root = await lstat(TEMPORARY).catch(() => null);
	if (!root?.isDirectory() || root.uid !== process.getuid() || (root.mode & 0o077)) return;
	if ((await realpath(TEMPORARY)) === (await realpath(SAVED).catch(() => null))) return;
	for (const id of (await readdir(TEMPORARY)).filter(isId)) {
		const dir = join(TEMPORARY, id);
		const info = await lstat(dir).catch(() => null);
		if (info?.isDirectory() && info.uid === process.getuid() && now - info.mtimeMs >= 24 * HOUR) {
			await rm(dir, { recursive: true, force: true });
		}
	}
}

export function startCleanup() {
	const sweep = () => expireTemporary().catch((cause) => console.error('[private files]', cause));
	sweep();
	return setInterval(sweep, HOUR).unref();
}

/** The picture formats models can look at, told apart by their first bytes rather than their name. */
export function pictureIn(bytes) {
	const start = bytes.toString('latin1', 0, 12);
	if (start.startsWith('\x89PNG')) return 'image/png';
	if (start.startsWith('\xff\xd8\xff')) return 'image/jpeg';
	if (start.startsWith('GIF8')) return 'image/gif';
	if (start.startsWith('RIFF') && start.endsWith('WEBP')) return 'image/webp';
	return null;
}

async function pictureType(path) {
	const file = await open(path);
	const { buffer } = await file.read(Buffer.alloc(12), 0, 12, 0).finally(() => file.close());
	return pictureIn(buffer);
}

// Codex has no PDF or Word reader, but macOS does. If this fails, there's still the file itself.
async function writeText(path, dir) {
	const kind = extname(path).toLowerCase();
	const command =
		kind === '.pdf'
			? ['osascript', ['-l', 'JavaScript', '-e', PDF_TEXT, path]]
			: WORD.has(kind) && ['textutil', ['-convert', 'txt', '-stdout', path]];
	if (!command) return;
	const { stdout } = await run(...command, { timeout: 20_000, maxBuffer: 50 * 1024 * 1024 }).catch(() => ({ stdout: '' }));
	if (!stdout.trim()) return;
	await mkdir(join(dir, 'text'));
	await writeFile(join(dir, 'text', `${basename(path)}.txt`), stdout);
}

/** Keeps a copy of one uploaded File. */
export async function store(file, temporary) {
	const id = randomUUID();
	const dir = join(temporary ? TEMPORARY : SAVED, id);
	const clean = basename(file.name.replace(/[\p{Cc}\\]/gu, '')).slice(-120);
	let name = /^\.*$/.test(clean) ? 'file' : clean;
	let path = join(dir, name);

	await mkdir(dir, { recursive: true, mode: 0o700 });
	try {
		await writeFile(path, Buffer.from(await file.arrayBuffer()));
		if (CONVERT.has(extname(name).toLowerCase())) {
			const jpeg = `${basename(name, extname(name))}.jpg`;
			const made = await run('sips', ['-s', 'format', 'jpeg', path, '--out', join(dir, jpeg)], { timeout: 20_000 }).catch(() => null);
			if (made) {
				await rm(path);
				[name, path] = [jpeg, join(dir, jpeg)];
			}
		}
		await writeText(path, dir);
		return { id, name, size: file.size, image: Boolean(await pictureType(path)) };
	} catch (problem) {
		await rm(dir, { recursive: true, force: true });
		throw problem;
	}
}

/** Where an attached file is, or null if it's gone. */
export async function find(id) {
	if (!isId(id)) return null;
	for (const root of [SAVED, TEMPORARY]) {
		const dir = join(root, id);
		const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
		const entry = entries.find((item) => item.isFile());
		if (!entry) continue;
		const path = join(dir, entry.name);
		const [text] = await readdir(join(dir, 'text')).catch(() => []);
		const { size } = await stat(path);
		return { name: entry.name, path, size, text: text && join(dir, 'text', text), picture: await pictureType(path) };
	}
	return null;
}

export const placesOf = async (ids) => (await Promise.all(ids.map(find))).flatMap((file) => (file ? dirname(file.path) : []));

/** Deletes the chat's copies. The originals are never touched. */
export async function discard(ids) {
	for (const id of ids.filter(isId)) {
		for (const root of [SAVED, TEMPORARY]) await rm(join(root, id), { recursive: true, force: true });
	}
}

const paths = (files) => files.map(({ path, text }) => `- ${path}${text ? ` (plain text version: ${text})` : ''}`).join('\n');
const listed = (files, shut) => (shut ? `:\n${files.map(({ name }) => `- ${name}`).join('\n')}` : `, as copies on this computer:\n${paths(files)}`);

// The part of the chat a model wasn't there for, because another one was answering.
async function recap(turns, shut) {
	const files = await Promise.all(turns.map(async (turn) => (await Promise.all(turn.files.map(find))).filter(Boolean)));
	const lines = turns.map(({ text, reply, by, steps = [], end, gap }, i) =>
		[
			`Person: ${text || '(only files)'}`,
			files[i].length && `Attached${listed(files[i], shut)}`,
			steps.length && `What ${by ?? 'the other one'} did for it, the last steps:\n${steps.map((step) => `- ${step}`).join('\n')}`,
			reply && `Reply${by ? ` by ${by}` : ''}: ${reply}`,
			end && `(${end})`,
			gap && `[… ${gap} ${gap === 1 ? 'message' : 'messages'} and the replies left out …]`
		]
			.filter(Boolean)
			.join('\n\n')
	);
	const { whole } = turns.find((turn) => turn.whole) ?? {};
	const more = whole ? ` It’s too long to have all of it here. If you need what’s missing, it’s in ${whole}` : '';
	return {
		words: `Earlier in this chat, for context:${more}\n\n<earlier>\n${lines.join('\n\n')}\n</earlier>\n\nThe new message:\n\n`,
		files: files.flat(),
		paths: [...files.flat().map(({ path }) => path), ...(whole ? [whole] : [])]
	};
}

const LONGEST = 20_000;
const isNote = ({ name, size }) => name.endsWith(NOTE) && size <= LONGEST;
const marked = async ({ path }) => `<marked>\n${(await readFile(path, 'utf8')).trim()}\n</marked>`;

/**
 * What a model gets for a message: its words, with a `note` before them if there is one, the files attached to it, and the paths of every file mentioned.
 * One that's `shut` in can't open any path, so it gets the names, and the pictures from earlier once more.
 */
export async function asInput(text, ids, earlier, note, shut = false) {
	const all = await Promise.all(ids.map(find));
	if (all.includes(null)) throw new Error('An attached file is no longer here. Attach it again.');
	const before = earlier.length ? await recap(earlier, shut) : { words: '', files: [], paths: [] };
	const files = all.filter((file) => !isNote(file));
	const message = [
		text || (all.length ? 'Take a look at what I attached.' : ''),
		files.length && `Attached to this message${listed(files, shut)}`,
		...(await Promise.all(all.filter(isNote).map(marked)))
	].filter(Boolean).join('\n\n');
	return { words: before.words + (note ? `${note}\n\n` : '') + message, files: shut ? [...before.files.slice(-MAX_FILES), ...files] : files, paths: [...files.map(({ path }) => path), ...before.paths] };
}
