import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { save } from './disk.js';
import { globalProgram } from './local.js';
import { repoOf } from './repo.js';
import { background } from './settings/environment.js';

const run = promisify(execFile);
const DIR = background.past;
const DAY = 24 * 3600_000;
const KEPT = 30 * DAY;
const POINTS = 400;
const BIGGEST = 20 * 1024 * 1024;
const MOST = 30_000;
const ROOM = 400 * 1024 * 1024;
const SLOW = 60_000;

const OUT = ['node_modules/', '.venv/', '__pycache__/', '.DS_Store', '.env', '.env.*', '!.env.example'].join('\n');
const PLAIN = '* -filter -text -ident -working-tree-encoding\n';
const QUIET = ['core.hooksPath=/dev/null', 'core.fsmonitor=false', 'core.autocrlf=false', 'core.attributesFile=/dev/null', 'core.looseCompression=1', 'core.quotePath=false', 'gc.auto=0'].flatMap((one) => ['-c', one]);
const LINES = ['--no-ext-diff', '--no-textconv', '--no-color', '--no-renames'];

let there;
const hasGit = () =>
	(there ??= (async () => {
		const bin = globalProgram('git');
		return Boolean(bin) && (bin !== '/usr/bin/git' || process.platform !== 'darwin' || run('/usr/bin/xcode-select', ['-p']).then(() => true, () => false));
	})());

const within = (path, top) => path === top || path.startsWith(`${top}/`);

async function placeOf(folder) {
	if (!DIR || !(await hasGit())) return null;
	const cwd = await realpath(folder).catch(() => null);
	if (!cwd) return null;
	const copies = await realpath(background.arena).catch(() => background.arena);
	if (within(cwd, copies)) return null;
	const root = (await repoOf(cwd))?.root ?? cwd;
	if (within(await realpath(homedir()), root)) return null;
	return { root, dir: join(DIR, createHash('sha256').update(root).digest('hex').slice(0, 16)) };
}

async function git({ root, dir }, args, { index, input, top = root } = {}) {
	const own = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
	const work = run('git', ['--git-dir', join(dir, 'git'), '--work-tree', top, ...QUIET, ...args], {
		cwd: top,
		env: { ...own, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C', GIT_LITERAL_PATHSPECS: '1', ...(index && { GIT_INDEX_FILE: index }) },
		timeout: SLOW,
		maxBuffer: 64_000_000
	});
	if (input !== undefined) work.child.stdin.end(input);
	return (await work).stdout.trimEnd();
}

const names = (text) => text.split('\0').filter(Boolean);

const MANY = 200;
const TOGETHER = ['-c', 'core.bigFileThreshold=1', '-c', 'core.compression=1'];

const load = ({ root, dir }) =>
	readFile(join(dir, 'log.json'), 'utf8').then(JSON.parse, () => ({ root, points: [], jump: null, big: 0, tidied: Date.now() }));
const store = ({ dir }, log) => save(join(dir, 'log.json'), JSON.stringify(log));

const queues = (globalThis[Symbol.for('carcosa.past')] ??= new Map());
const going = (globalThis[Symbol.for('carcosa.past.going')] ??= new Map());

function inTurn({ dir }, work) {
	const next = (queues.get(dir) ?? Promise.resolve()).then(work);
	const settled = next.catch(() => {});
	queues.set(dir, settled);
	settled.then(() => queues.get(dir) === settled && queues.delete(dir));
	return next;
}

async function prepare(place) {
	const info = join(place.dir, 'git', 'info');
	if (!(await lstat(join(place.dir, 'git', 'HEAD')).catch(() => null))) {
		await mkdir(place.dir, { recursive: true, mode: 0o700 });
		await run('git', ['init', '-q', '--bare', '--template=', join(place.dir, 'git')]);
		await mkdir(info, { recursive: true });
		await writeFile(join(info, 'attributes'), PLAIN);
	}
	const lock = join(place.dir, 'git', 'index.lock');
	if (Date.now() - ((await lstat(lock).catch(() => null))?.mtimeMs ?? Infinity) > 2 * SLOW) await rm(lock, { force: true });
	const own = await readFile(join(place.root, '.git', 'info', 'exclude'), 'utf8').catch(() => '');
	await writeFile(join(info, 'exclude'), `${own}\n${OUT}\n`);
}

const tooBig = () => Object.assign(new Error('This folder is too big for the time machine.'), { big: true });

async function take(place, where = {}) {
	const top = where.top ?? place.root;
	for (let tries = 0; ; tries++) {
		try {
			const fresh = names(await git(place, ['ls-files', '-z', '--others', '--exclude-standard'], where)).filter((path) => !path.endsWith('/'));
			if (fresh.length > MOST) throw tooBig();
			const fit = [];
			let room = ROOM;
			for (let i = 0; i < fresh.length; i += 500) {
				const some = fresh.slice(i, i + 500);
				const sizes = await Promise.all(some.map((path) => lstat(join(top, path)).then(({ size }) => size, () => Infinity)));
				some.forEach((path, n) => {
					if (sizes[n] > BIGGEST) return;
					fit.push(path);
					room -= sizes[n];
				});
				if (room < 0) throw tooBig();
			}
			await git(place, ['add', '-u'], where);
			if (fit.length) await git(place, [...(fit.length > MANY ? TOGETHER : []), 'add', '--pathspec-from-file=-', '--pathspec-file-nul'], { ...where, input: fit.join('\0') });
			return await git(place, ['write-tree'], where);
		} catch (cause) {
			if (cause.big || tries) throw cause;
		}
	}
}

const mark = (place, name, tree) => git(place, ['update-ref', `refs/points/${name}`, tree]);

async function changesIn(place, from, to) {
	const said = await git(place, ['diff', ...LINES, '--numstat', '-z', from, to]);
	return names(said).map((line) => {
		const [added, removed, ...path] = line.split('\t');
		return { path: path.join('\t'), added: added === '-' ? null : Number(added), removed: removed === '-' ? null : Number(removed) };
	});
}

async function tidy(place) {
	const log = await load(place);
	const old = log.points.filter(({ at, run }, i) => (Date.now() - at > KEPT || i < log.points.length - POINTS) && !going.get(place.dir)?.has(run));
	if (!old.length && Date.now() - (log.tidied ?? 0) < 7 * DAY) return;
	for (const { run } of old) for (const end of ['before', 'after']) await git(place, ['update-ref', '-d', `refs/points/${run}/${end}`]);
	log.points = log.points.filter((point) => !old.includes(point));
	log.tidied = Date.now();
	await store(place, log);
	await git(place, ['gc', '--quiet', '--prune=1.day.ago']);
}

export async function begin(folder, { run, chat }) {
	try {
		const place = await placeOf(folder);
		if (!place || Date.now() - (await load(place)).big < DAY) return null;
		const others = going.get(place.dir) ?? new Map();
		going.set(place.dir, others);
		const mine = { mixed: others.size > 0 };
		for (const other of others.values()) other.mixed = true;
		others.set(run, mine);
		const over = () => {
			others.delete(run);
			if (!others.size) going.delete(place.dir);
		};
		const begun = await inTurn(place, async () => {
			await prepare(place);
			const log = await load(place);
			try {
				const before = await take(place);
				await mark(place, `${run}/before`, before);
				log.points = [...log.points.filter((point) => point.run !== run), { run, chat, at: Date.now(), before, after: null, files: [], out: false, mixed: false }];
				await store(place, log);
				return true;
			} catch (cause) {
				if (cause.big || cause.killed) await store(place, { ...log, big: Date.now() });
				console.error('[past]', cause.message);
				return false;
			}
		}).catch((cause) => console.error('[past]', cause.message));
		if (!begun) {
			over();
			return null;
		}
		return {
			async end() {
				await inTurn(place, async () => {
					const log = await load(place);
					const point = log.points.find((point) => point.run === run);
					if (!point) return;
					point.after = await take(place);
					point.files = point.after === point.before ? [] : await changesIn(place, point.before, point.after);
					point.mixed = mine.mixed;
					if (point.files.length) await mark(place, `${run}/after`, point.after);
					await store(place, log);
				}).catch((cause) => console.error('[past]', cause.message));
				over();
				inTurn(place, () => tidy(place)).catch((cause) => console.error('[past]', cause.message));
			}
		};
	} catch (cause) {
		console.error('[past]', cause.message);
		return null;
	}
}

const sum = (files, which) => files.reduce((all, file) => all + (file[which] ?? 0), 0);

export async function about(folder, runs) {
	const place = await placeOf(folder);
	if (!place) return { points: {}, copies: false, jumped: null };
	const now = going.get(place.dir);
	const log = await load(place);
	const points = log.points
		.filter(({ run }) => runs.includes(run))
		.map(({ run, after, files, out, mixed }) =>
			after ? [run, { files: files.length, added: sum(files, 'added'), removed: sum(files, 'removed'), out, mixed }] : now?.has(run) && [run, { pending: true }]
		);
	const jumped = log.points.at(-1)?.at < log.jump?.at ? log.jump.run : null;
	return { points: Object.fromEntries(points.filter(Boolean)), jumped, copies: await stat(join(place.root, '.git')).then(() => true, () => false) };
}

export async function filesOf(folder, runs) {
	const place = await placeOf(folder);
	if (!place) return [];
	const all = new Map();
	for (const { run, files, out } of (await load(place)).points) {
		if (out || !runs.includes(run)) continue;
		for (const { path, added, removed } of files) {
			const have = all.get(path) ?? { path, added: 0, removed: 0 };
			all.set(path, { path, added: have.added + (added ?? 0), removed: have.removed + (removed ?? 0) });
		}
	}
	return [...all.values()];
}

const GONE = 'What the files were like then isn’t kept any more.';

async function pointOf(folder, run) {
	const place = await placeOf(folder);
	const point = place && (await load(place)).points.find((point) => point.run === run && point.after);
	if (!point) throw new Error(GONE);
	return { place, point };
}

export async function diff(folder, run) {
	const { place, point } = await pointOf(folder, run);
	return git(place, ['diff', ...LINES, point.before, point.after]);
}

const listed = (files) => `${files.slice(0, 3).join(', ')}${files.length > 3 ? ` and ${files.length - 3} more` : ''}`;

function inTheWay(cause) {
	const said = String(cause.stderr ?? '');
	const found = [
		...said.matchAll(/^error: (?:patch failed: )?(.+?)(?::\d+$|: (?:patch does not apply|already exists|No such file|does not exist|does not match).*$)/gm),
		...said.matchAll(/^Applied patch to '(.+)' with conflicts\.$/gm),
		...said.matchAll(/^U (.+)$/gm)
	].map(([, name]) => name);
	return [...new Set(found)];
}

const BUSY = 'A reply is working in this folder right now. Wait until it’s done, or stop it.';

const scratch = async (work) => {
	const paths = ['index', 'patch'].map((what) => join(tmpdir(), `carcosa-${what}-${randomUUID()}`));
	try {
		return await work(...paths);
	} finally {
		await Promise.all([...paths, `${paths[0]}.lock`].map((path) => rm(path, { force: true })));
	}
};

const patchTo = (place, file, from, to) => git(place, ['diff', ...LINES, '--binary', '--full-index', `--output=${file}`, from, to]);

const changed = (place, steps) =>
	scratch(async (index, patch) => {
		const now = await take(place);
		await git(place, ['read-tree', now], { index });
		for (const [from, to] of steps) {
			await patchTo(place, patch, from, to);
			await git(place, ['apply', '--cached', '--3way', '--whitespace=nowarn', '--allow-empty', patch], { index }).catch((cause) => {
				const files = inTheWay(cause);
				throw Object.assign(new Error(`The same lines were changed again since then${files.length ? `, in ${listed(files)}` : ''}. Nothing was touched.`), { blocked: true });
			});
		}
		return { now, then: await git(place, ['write-tree'], { index }) };
	});

async function shift(place, steps) {
	const { now, then } = await changed(place, steps);
	if (now === then) return;
	await scratch(async (_, patch) => {
		await patchTo(place, patch, now, then);
		await git(place, ['apply', '--whitespace=nowarn', patch]);
	});
}

const backwards = (points) => points.toReversed().map(({ before, after }) => [after, before]);
const inIt = ({ points }, runs) => points.filter(({ run, after, files, out }) => runs.includes(run) && after && files.length && !out);

function change(folder, how) {
	return placeOf(folder).then((place) => {
		if (!place) throw new Error(GONE);
		return inTurn(place, async () => {
			if (going.get(place.dir)?.size) throw new Error(BUSY);
			const log = await load(place);
			await how(place, log);
			await store(place, log);
		});
	});
}

export const move = (folder, runs, back = false, instead = []) =>
	change(folder, async (place, log) => {
		const points = back ? log.points.filter(({ run, files, out }) => runs.includes(run) && files.length && out) : inIt(log, runs);
		if (!points.length) throw new Error(back ? 'That’s in the project already.' : 'That isn’t in the project any more.');
		const others = inIt(log, instead);
		await shift(place, back ? [...backwards(others), ...points.map(({ before, after }) => [before, after])] : backwards(points));
		for (const point of points) point.out = !back;
		for (const point of others) point.out = true;
	});

export const jump = (folder, run) =>
	change(folder, async (place, log) => {
		const at = log.points.findIndex((point) => point.run === run);
		if (at < 0) throw new Error(GONE);
		const now = await take(place);
		const later = log.points.slice(at);
		log.jump = { run, from: now, to: later[0].before, at: Date.now(), out: later.filter(({ out }) => !out).map(({ run }) => run) };
		await mark(place, 'jump', now);
		await shift(place, [[now, later[0].before]]);
		for (const point of later) point.out = true;
	});

export const unjump = (folder) =>
	change(folder, async (place, log) => {
		if (!log.jump) throw new Error(GONE);
		await shift(place, [[log.jump.to, log.jump.from]]);
		for (const point of log.points) if (log.jump.out.includes(point.run)) point.out = false;
		log.jump = null;
	});

export async function copyWithout(folder, runs, path) {
	const place = await placeOf(folder);
	if (!place) throw new Error(GONE);
	await inTurn(place, async () => {
		const { now, then } = await changed(place, backwards(inIt(await load(place), runs)));
		const said = names(await git(place, ['diff', ...LINES, '--name-status', '-z', now, then]));
		const files = said.flatMap((what, i) => (i % 2 ? [] : [{ gone: what === 'D', name: said[i + 1] }]));
		for (const { gone, name } of files) if (gone) await rm(join(path, name), { force: true });
		await scratch(async (index) => {
			await git(place, ['read-tree', then], { index });
			await git(place, ['checkout-index', '-f', '-z', '--stdin'], { index, top: path, input: files.filter(({ gone }) => !gone).map(({ name }) => `${name}\0`).join('') });
		});
	});
}
