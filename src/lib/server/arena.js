import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, realpath, rm } from 'node:fs/promises';
import net from 'node:net';
import { join } from 'node:path';
import { moveTo } from '../turn.js';
import { amend, get } from './chats.js';
import { save } from './disk.js';
import { launch } from './launch.js';
import { workingFolder } from './local.js';
import { abilitiesOf, changes } from '../settings/abilities.js';
import { battlePool } from '../settings/models.js';
import { catalog, providerOf } from './agents/index.js';
import { copyWithout } from './past.js';
import { agentServers, stopServer } from './remote/agents.js';
import { apply, changesIn, copyTo, diffOf, patchTo, removeCopy, repoOf, snapshot } from './repo.js';
import { find } from './runs.js';
import { background } from './settings/environment.js';

export const MOST = 4;
const DIR = background.arena;
const ID = /^[0-9a-f]{8}$/;
const placeOf = (id) => join(DIR, id);
const fileOf = (id) => join(DIR, id, 'arena.json');
const PORTS = 5310;

const load = async (id) => (ID.test(id) ? readFile(fileOf(id), 'utf8').then(JSON.parse).catch(() => null) : null);
const store = (arena) => save(fileOf(arena.id), JSON.stringify(arena, null, '\t'));

const preparing = (globalThis[Symbol.for('carcosa.preparing')] ??= new Set());
const queues = (globalThis[Symbol.for('carcosa.arenas')] ??= new Map());
function inTurn(id, work) {
	const next = (queues.get(id) ?? Promise.resolve()).catch(() => {}).then(work);
	queues.set(id, next);
	return next;
}

const change = (id, how) =>
	inTurn(id, async () => {
		const arena = await load(id);
		if (!arena) return;
		await how(arena);
		await store(arena);
	});

const isFree = (port) =>
	Promise.all(['127.0.0.1', '::1'].map((host) => new Promise((resolve) => {
		const server = net.createServer().on('error', ({ code }) => resolve(code !== 'EADDRINUSE'));
		server.listen(port, host, () => server.close(() => resolve(true)));
	}))).then((all) => all.every(Boolean));

async function freePorts(count) {
	const taken = new Set((await all()).flatMap(({ entries }) => entries.map(({ port }) => port)));
	const found = [];
	for (let port = PORTS; found.length < count; port++) if (!taken.has(port) && (await isFree(port))) found.push(port);
	return found;
}

const rulesFor = (count, port) => `<arena>
You're one of ${count} agents who got the same task, each in a copy of the project of its own. Yours is the folder you're in. The person compares what you all made and keeps one.
Only change files in this folder. Don't commit, push or publish anything: they get your changes as they are.
If the result shows in a browser, start this folder's own dev server for it on port ${port}, and leave it running. Servers of this project on other ports are the others', so don't use, stop or change those.
End with two or three sentences on what you made and what's special about it.
</arena>`;

async function draw(mode) {
	const pool = battlePool(await catalog(), mode);
	if (pool.length < 2) throw new Error('Battle needs two different models. Switch on another model or try Side by Side.');
	const take = () => pool.splice(randomInt(pool.length), 1)[0];
	return [take(), take()];
}

const hidden = (arena) => arena.blind && !arena.vote;
const label = (index) => `Model ${'AB'[index]}`;

export async function start({ text, folder, mode, contenders, blind = false }) {
	const cwd = await workingFolder(folder);
	const copies = mode !== 'read';
	const repo = copies ? await repoOf(cwd) : null;
	if (copies && !repo) throw new Error('Project copies need a git repository. Pick Read only for a comparison without copies, or run “git init” in this folder.');
	if (blind) contenders = await draw(mode);
	for (const { provider, name } of contenders) {
		const program = await providerOf(provider);
		if (!program.reply) throw new Error(`${name} isn’t switched on any more.`);
		if (copies && !changes(abilitiesOf(program))) throw new Error(`${name} only talks. Pick Read only to compare its answers.`);
	}
	const base = copies && await snapshot(repo.root).catch((cause) => {
		console.error('[arena]', cause);
		throw new Error('Git couldn’t take in the project as it is now. The server’s terminal has the details.');
	});
	const ports = copies ? await freePorts(contenders.length) : [];
	const id = randomBytes(4).toString('hex');
	await mkdir(placeOf(id), { recursive: true, mode: 0o700 });
	const top = await realpath(placeOf(id));
	const entries = contenders.map(({ name, provider }, i) => ({
		id: randomUUID(), chat: null, name, provider, problem: '',
		...(copies && { path: join(top, blind ? String(i + 1) : `${i + 1}-${provider.replace(/[^\w-]/g, '')}`), port: ports[i] })
	}));
	const arena = { id, at: Date.now(), text, folder: cwd, ...repo, mode, base, blind, vote: null, kept: null, entries };
	await store(arena);
	preparing.add(id);

	(async () => {
		for (const [i, entry] of entries.entries()) {
			const { name, ...choice } = contenders[i];
			const said = {};
			try {
				if (copies) await copyTo(repo, base, entry.path);
				if (!(await load(id))) {
					if (copies) await removeCopy(repo.root, entry.path);
					return;
				}
				const note = [copies && rulesFor(entries.length, entry.port), blind && '<arena>Keep your model and provider anonymous in the answer.</arena>'].filter(Boolean).join('\n');
				const run = await launch({ text, note, folder: copies ? join(entry.path, repo.prefix) : cwd, mode, choice, title: `${blind ? label(i) : name}: ${text}`, made: { by: 'arena', arena: id, blind } });
				said.chat = run.chat;
			} catch (cause) {
				console.error('[arena]', cause);
				said.problem = cause.stderr ? 'Git couldn’t make its copy of the project.' : cause.message;
			}
			await change(id, (now) => void Object.assign(now.entries[i], said));
		}
	})()
		.catch((cause) => console.error('[arena]', cause))
		.finally(() => preparing.delete(id));
	return id;
}

export async function branch({ text, folder, mode, name, provider, chat, runs }) {
	const program = await providerOf(provider);
	if (!program.reply) throw new Error(`${name} isn’t switched on any more.`);
	if (!changes(abilitiesOf(program))) throw new Error(`${name} only talks, so it has no use for a copy.`);
	const cwd = await workingFolder(folder);
	const repo = await repoOf(cwd);
	if (!repo) throw new Error('Copies are made with git, and this folder isn’t in a git repository.');
	const id = randomBytes(4).toString('hex');
	await mkdir(placeOf(id), { recursive: true, mode: 0o700 });
	const path = join(await realpath(placeOf(id)), `1-${provider.replace(/[^\w-]/g, '')}`);
	try {
		const base = await snapshot(repo.root);
		await copyTo(repo, base, path);
		if (runs.length) await copyWithout(cwd, runs, path);
		const [port] = await freePorts(1);
		await store({ id, at: Date.now(), text, folder: cwd, ...repo, mode, base, kept: null, alone: true, entries: [{ id: randomUUID(), chat, name, provider, path, port, problem: '' }] });
		return join(path, repo.prefix);
	} catch (cause) {
		await removeCopy(repo.root, path);
		await rm(placeOf(id), { recursive: true, force: true });
		if (!cause.stderr) throw cause;
		console.error('[arena]', cause);
		throw new Error('Git couldn’t make a copy of the project. The server’s terminal has the details.');
	}
}

export async function all() {
	const names = (await readdir(DIR).catch(() => [])).filter((name) => ID.test(name));
	return (await Promise.all(names.map(load))).filter(Boolean).sort((a, b) => b.at - a.at);
}

export const count = async () => (await readdir(DIR).catch(() => [])).filter((name) => ID.test(name)).length;

const known = new Map();

async function changesOf(arena, entry, run) {
	const have = known.get(entry.id);
	if (have?.key === run) return have.changes;
	const changes = await snapshot(entry.path).then((tip) => changesIn(arena.root, arena.base, tip)).catch(() => null);
	if (changes) known.set(entry.id, { key: run, changes });
	return changes;
}

const inside = (folder, path) => folder === path || folder.startsWith(`${path}/`);

// The saved chat can be several seconds behind the answer being written.
function liveReply(run) {
	let reply = '';
	for (const event of run.events) {
		if (event.type === 'text') reply += event.delta;
		if (event.type === 'unsaid') reply = reply.slice(0, -event.length);
	}
	return reply;
}

async function look(arena, entry, servers, index) {
	const { id, chat: chatId, name, provider, port, problem, path } = entry;
	const masked = hidden(arena);
	const about = masked ? { id, name: label(index) } : { id, chat: chatId, name, provider, problem };
	if (problem) return { ...about, state: 'failed' };
	if (!chatId) return preparing.has(arena.id) ? { ...about, state: 'preparing' } : { ...about, state: 'failed', problem: 'Carcosa was restarted before this one began.' };
	const chat = await get(chatId);
	const turn = path ? chat?.turns.at(-1) : chat?.turns[0];
	if (!turn) return { ...about, chat: null, state: 'stopped' };
	const run = find(turn.run);
	const state = run ? (run.questions.size ? 'waiting' : 'running') : turn.status === 'running' ? 'stopped' : turn.status;
	const own = path ? servers.filter(({ folder }) => inside(folder, path)) : [];
	const server = own.find((one) => one.port === port) ?? own[0];
	return {
		...about,
		state,
		problem: !masked && state === 'failed' ? (turn.error ?? '') : '',
		step: !masked && run ? (run.events.findLast(({ type }) => type === 'stage')?.text ?? '') : '',
		reply: (run ? liveReply(run) : turn.reply).trim(),
		run: run?.id,
		asks: run?.questions.size ? run.events.filter((event) => event.type === 'ask' && run.questions.has(event.id)) : [],
		ms: masked ? null : turn.about?.ms ?? null,
		changes: !path || run ? null : await changesOf(arena, entry, turn.run),
		server: !masked && server ? { port: server.port, folder: server.folder } : null
	};
}

export async function overview(selected) {
	const arenas = await all();
	// Browsers only need the full replies and diffs for the comparison they have open.
	const focus = selected === undefined ? null : arenas.find(({ id }) => id === selected) ?? arenas[0];
	const servers = (focus ? [focus] : arenas).some(({ root }) => root) ? await agentServers() : [];
	return Promise.all(
		arenas.map(async (arena) => {
			const { id, at, text, folder, mode, kept, alone, blind, vote, entries } = arena;
			if (focus && focus !== arena) return { id, at, text: text.slice(0, 120), alone, blind };
			return { id, at, text, folder, mode, kept, alone, blind, vote, entries: await Promise.all(entries.map((entry, i) => look(arena, entry, servers, i))) };
		})
	);
}

async function entryOf(id, which) {
	const arena = await load(id);
	const entry = arena?.entries.find((entry) => entry.id === which);
	if (!entry) throw new Error('That version isn’t there any more.');
	if (!entry.path) throw new Error('Read-only answers have no project copies.');
	return { arena, entry };
}

export async function diff(id, which) {
	const { arena, entry } = await entryOf(id, which);
	return diffOf(arena.root, arena.base, await snapshot(entry.path));
}

const listed = (files) => `${files.slice(0, 3).join(', ')}${files.length > 3 ? ` and ${files.length - 3} more` : ''}`;
const busy = async ({ chat }) => Boolean(chat && find((await get(chat))?.turns.at(-1)?.run));

export const vote = (id, value) =>
	inTurn(id, async () => {
		const arena = await load(id);
		if (!arena || arena.alone || arena.entries.length !== 2) throw new Error('Choose a comparison with two models.');
		if (arena.vote) throw new Error('This round already has a vote.');
		if (!['a', 'b', 'tie', 'bad', 'skip'].includes(value)) throw new Error('Unknown vote.');
		if (preparing.has(id) || (await Promise.all(arena.entries.map(busy))).some(Boolean)) throw new Error('Wait for both replies to finish.');
		arena.vote = value;
		await store(arena);
	});

export const keep = (id, which) =>
	inTurn(id, async () => {
		const { arena, entry } = await entryOf(id, which);
		if (hidden(arena)) throw new Error('Vote before keeping a version.');
		if (arena.kept) throw new Error('One of them is in the project already. Take it out again first.');
		if (await busy(entry)) throw new Error('It’s still working. Wait until it’s done, or stop it in its chat.');
		const tip = await snapshot(entry.path);
		if (!(await changesIn(arena.root, arena.base, tip)).files.length) throw new Error('It didn’t change anything, so there’s nothing to keep.');
		const patch = join(placeOf(id), 'kept.patch');
		await patchTo(patch, arena.root, arena.base, tip);
		await apply(arena.root, patch).catch(({ files, message }) => {
			throw new Error(files ? `The project has changed since then${files.length ? `, in ${listed(files)}` : ''}, so these changes don’t fit any more. Nothing was touched.` : message);
		});
		arena.kept = which;
		await store(arena);
		await amend(entry.chat, (chat) => moveTo(chat, arena.folder));
	});

export const undo = (id) =>
	inTurn(id, async () => {
		const arena = await load(id);
		const { entry } = await entryOf(id, arena?.kept);
		if (await busy(entry)) throw new Error('Its chat is working in the project right now. Wait until it’s done.');
		await apply(arena.root, join(placeOf(id), 'kept.patch'), true).catch(({ files, message }) => {
			throw new Error(files ? `These files were changed again since then${files.length ? `: ${listed(files)}` : ''}. So this can’t be undone by itself. Nothing was touched.` : message);
		});
		arena.kept = null;
		await store(arena);
		await amend(entry.chat, (chat) => moveTo(chat, join(entry.path, arena.prefix)));
	});

export const remove = (id) =>
	inTurn(id, async () => {
		const arena = await load(id);
		if (!arena) return;
		for (const entry of arena.entries) {
			const run = entry.id !== arena.kept && entry.chat && find((await get(entry.chat))?.turns.at(-1)?.run);
			if (!run) continue;
			run.stop();
			await run.over;
		}
		if (arena.root) {
			for (const { port, folder } of await agentServers()) {
				if (arena.entries.some(({ path }) => inside(folder, path))) await stopServer({ port, folder }).catch((cause) => console.error('[arena]', cause.message));
			}
			for (const { path } of arena.entries) await removeCopy(arena.root, path);
		}
		for (const entry of arena.entries) {
			known.delete(entry.id);
			if (entry.path && entry.chat && entry.id !== arena.kept) await amend(entry.chat, (chat) => moveTo(chat, arena.folder));
		}
		await rm(placeOf(id), { recursive: true, force: true });
	});
