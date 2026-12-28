import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, realpath, rm } from 'node:fs/promises';
import net from 'node:net';
import { join } from 'node:path';
import { moveTo } from '../turn.js';
import { all as allChats, amend, get, remove as removeChat } from './chats.js';
import { save } from './disk.js';
import { launch } from './launch.js';
import { workingFolder } from './local.js';
import { abilitiesOf, changes } from '../settings/abilities.js';
import { providerOf } from './agents/index.js';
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

export async function start({ text, folder, mode, contenders }) {
	const cwd = await workingFolder(folder);
	const repo = await repoOf(cwd);
	if (!repo) throw new Error('The arena makes its copies with git, and this folder isn’t in a git repository. Pick another one, or run “git init” in it first.');
	for (const { provider, name } of contenders) {
		const program = await providerOf(provider);
		if (!program.reply) throw new Error(`${name} isn’t switched on any more.`);
		if (!changes(abilitiesOf(program))) throw new Error(`${name} only talks. It can’t change files, so it has no place in the arena.`);
	}
	const base = await snapshot(repo.root).catch((cause) => {
		console.error('[arena]', cause);
		throw new Error('Git couldn’t take in the project as it is now. The server’s terminal has the details.');
	});
	const ports = await freePorts(contenders.length);
	const id = randomBytes(4).toString('hex');
	await mkdir(placeOf(id), { recursive: true, mode: 0o700 });
	const top = await realpath(placeOf(id));
	const entries = contenders.map(({ name, ...choice }, i) => ({ id: randomUUID(), chat: null, name, provider: choice.provider, path: join(top, `${i + 1}-${choice.provider.replace(/[^\w-]/g, '')}`), port: ports[i], problem: '' }));
	const arena = { id, at: Date.now(), text, folder: cwd, ...repo, mode, base, kept: null, entries };
	await store(arena);
	preparing.add(id);

	(async () => {
		for (const [i, entry] of entries.entries()) {
			const { name, ...choice } = contenders[i];
			const said = {};
			try {
				await copyTo(repo, base, entry.path);
				if (!(await load(id))) return await removeCopy(repo.root, entry.path);
				const run = await launch({ text, note: rulesFor(entries.length, entry.port), folder: join(entry.path, repo.prefix), mode, choice, title: `${name}: ${text}`, made: { by: 'arena', arena: id } });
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

const nameIn = ({ title, choice, turns: [{ text, about }] }) => (title?.endsWith(`: ${text}`) ? title.slice(0, -text.length - 2) : (about?.by ?? choice.provider));

async function bare() {
	const chats = (await allChats()).filter(({ made, turns }) => made?.by === 'arena' && ID.test(made.arena) && turns.length);
	const records = new Set((await readdir(DIR).catch(() => [])).filter((name) => ID.test(name)));
	return [...Map.groupBy(chats, ({ made }) => made.arena)]
		.filter(([id, those]) => those.length > 1 && !records.has(id))
		.map(([id, those]) => {
			const [{ folder, mode, turns }] = those;
			const entries = those.map((chat) => ({ id: chat.id, chat: chat.id, name: nameIn(chat), provider: chat.choice.provider, problem: '' }));
			return { id, at: Math.max(...those.map(({ at }) => at)), text: turns[0].text, folder, mode, kept: null, over: true, entries: entries.sort((a, b) => a.name.localeCompare(b.name)) };
		});
}

const everyOne = async () => [...(await all()), ...(await bare())].sort((a, b) => b.at - a.at);

export const count = async () => (await everyOne()).length;

const known = new Map();

async function changesOf(arena, entry, run) {
	const have = known.get(entry.id);
	if (have?.key === run) return have.changes;
	const changes = await snapshot(entry.path).then((tip) => changesIn(arena.root, arena.base, tip)).catch(() => null);
	if (changes) known.set(entry.id, { key: run, changes });
	return changes;
}

const inside = (folder, path) => folder === path || folder.startsWith(`${path}/`);

async function look(arena, entry, servers) {
	const { id, chat: chatId, name, provider, port, problem, path } = entry;
	const about = { id, chat: chatId, name, provider, problem };
	if (problem) return { ...about, state: 'failed' };
	if (!chatId) return preparing.has(arena.id) ? { ...about, state: 'preparing' } : { ...about, state: 'failed', problem: 'Carcosa was restarted before this one began.' };
	const chat = await get(chatId);
	const turn = chat?.turns.at(-1);
	if (!turn) return { ...about, chat: null, state: 'stopped' };
	const run = find(turn.run);
	const state = run ? (run.questions.size ? 'waiting' : 'running') : turn.status === 'running' ? 'stopped' : turn.status;
	const own = path ? servers.filter(({ folder }) => inside(folder, path)) : [];
	const server = own.find((one) => one.port === port) ?? own[0];
	return {
		...about,
		state,
		run: turn.run,
		queued: (chat.queue ?? []).filter(({ due }) => due).map(({ id, text }) => ({ id, text })),
		problem: state === 'failed' ? (turn.error ?? '') : '',
		step: run ? (run.events.findLast(({ type }) => type === 'stage')?.text ?? '') : '',
		reply: run ? '' : turn.reply.trim().slice(0, 600),
		ms: turn.about?.ms ?? null,
		changes: !path || run ? null : await changesOf(arena, entry, turn.run),
		server: server ? { port: server.port, folder: server.folder } : null
	};
}

export async function overview() {
	const arenas = await everyOne();
	const servers = arenas.some(({ root }) => root) ? await agentServers() : [];
	const found = await Promise.all(
		arenas.map(async (arena) => {
			const { id, at: begun, text, folder, mode, kept, alone, over, entries } = arena;
			const at = Math.max(begun, ...(await Promise.all(entries.map(({ chat }) => chat && get(chat)))).map((chat) => chat?.at ?? 0));
			return { id, at, text, folder, mode, kept, alone, over, copies: Boolean(arena.root), entries: await Promise.all(entries.map((entry) => look(arena, entry, servers))) };
		})
	);
	return found.sort((a, b) => b.at - a.at);
}

/** The list of saved chats, with one row for all the chats of an arena. Without `looked`, also for one whose chats haven't begun. */
export async function grouped(chats, looked = false) {
	const rows = new Map(chats.map((chat) => [chat.id, chat]));
	for (const { id, at, text, folder, alone, entries } of await everyOne()) {
		if (alone) continue;
		const found = entries.map(({ chat }) => rows.get(chat)).filter(Boolean);
		if (!found.length && looked) continue;
		for (const { id } of found) rows.delete(id);
		rows.set(id, {
			id,
			title: text.replace(/\s+/g, ' ').slice(0, 200),
			at: Math.max(at, ...found.map((chat) => chat.at)),
			folder,
			arena: { chats: entries.flatMap(({ chat }) => chat ?? []), names: entries.map(({ name }) => name) },
			excerpt: found.every(({ excerpt }) => excerpt) ? found[0]?.excerpt : undefined
		});
	}
	return [...rows.values()].sort((a, b) => b.at - a.at);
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

// Right away, or once the reply in progress is done. It waits in the chat like any other message, see launch.js.
async function tell(id, text) {
	const chat = id && (await get(id));
	if (!chat) throw new Error('its chat isn’t there any more.');
	const isBusy = find(chat.turns.at(-1)?.run);
	const waits = chat.queue?.some(({ due }) => due);
	if (!isBusy && !waits) return void (await launch({ chat: id, text }));
	await amend(id, (now) => void (now.queue = [...(now.queue ?? []), { id: randomUUID(), run: randomUUID(), text, files: [], due: true }]));
	if (!isBusy) await launch({ chat: id, queued: true });
}

/** One more message for every version, or only for the one that's in the project. Resolves to who didn't get it and why, or to nothing if all of them did. */
export const say = (id, text) =>
	inTurn(id, async () => {
		const arena = await load(id);
		if (!arena && (await bare()).some((one) => one.id === id)) throw new Error('The copies of this arena are gone. Open one of them on its own to go on with it.');
		if (!arena || arena.alone) throw new Error('This arena isn’t there any more.');
		if (preparing.has(id)) throw new Error('The copies are still being made. Try again in a moment.');
		const missed = [];
		const those = arena.entries.filter((entry) => !arena.kept || entry.id === arena.kept);
		for (const { chat, name } of those) await tell(chat, text).catch(({ message }) => missed.push(`${name} didn’t get this: ${message}`));
		if (missed.length === those.length) throw new Error(missed.join(' '));
		return missed.join(' ');
	});

const listed = (files) => `${files.slice(0, 3).join(', ')}${files.length > 3 ? ` and ${files.length - 3} more` : ''}`;
const busy = async ({ chat }) => Boolean(chat && find((await get(chat))?.turns.at(-1)?.run));

export const keep = (id, which) =>
	inTurn(id, async () => {
		const { arena, entry } = await entryOf(id, which);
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
		const arena = (await load(id)) ?? (await bare()).find((one) => one.id === id);
		if (!arena) return;
		for (const entry of arena.entries) {
			const run = !(arena.alone && arena.kept) && entry.chat && find((await get(entry.chat))?.turns.at(-1)?.run);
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
			if (!arena.alone && entry.chat) await removeChat(entry.chat);
			else if (entry.chat && entry.id !== arena.kept) await amend(entry.chat, (chat) => moveTo(chat, arena.folder));
		}
		await rm(placeOf(id), { recursive: true, force: true });
	});
