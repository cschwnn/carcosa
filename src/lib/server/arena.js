import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, realpath, rm } from 'node:fs/promises';
import net from 'node:net';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { moveTo } from '../turn.js';
import { all as allChats, amend, get, remove as removeChat } from './chats.js';
import { save } from './disk.js';
import { launch } from './launch.js';
import { isNowhere, workingFolder } from './local.js';
import { abilitiesOf, changes } from '../settings/abilities.js';
import { providerOf } from './agents/index.js';
import { copyWithout, hasGit, within } from './past.js';
import { agentServers, stopServer } from './remote/agents.js';
import { apply, changesIn, copyTo, diffOf, emptyIn, init, patchTo, removeCopy, repoOf, snapshot, tooMuch } from './repo.js';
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

const looseRules = (count, port) => `<arena>
You're one of ${count} agents who got the same message, each in a chat of its own. The person reads your replies side by side.
They haven't picked a folder, so this isn't about a project. The folder you're in is yours alone and empty. Don't search it for a project.
Most questions need no files. If this one does, make them in this folder, where the person sees them. For files of theirs, use the full paths they give you, and don't change those: the others got the same message.
If what you made shows in a browser, start this folder's own dev server for it on port ${port}, and leave it running. Servers on other ports are the others', so don't use, stop or change those.
</arena>`;

const readingRules = (count) => `<arena>
You're one of ${count} agents who got the same message, each in a chat of its own but all in the same folder. The person reads your replies side by side.
You only read here, so that you don't get in each other's way. If something should change, show the change in your reply.
</arena>`;

const repoAt = async (cwd) => ((await isNowhere(cwd)) || !(await hasGit()) ? null : repoOf(cwd));

const ALONE = 'To let one of them change files, open it on its own.';
const WHY = {
	git: `Copies are made with git, which isn’t installed here. So they work in the folder itself and only read. ${ALONE}`,
	big: `This folder is too big to copy, so they work in the folder itself and only read. ${ALONE}`,
	repos: `There are git repositories in this folder, so it can’t be copied as a whole. They work in the folder itself and only read. To have them change files, pick one of the repositories.`,
	failed: `This folder couldn’t be copied, so they work in the folder itself and only read. ${ALONE}`
};

const gitOf = ({ root, git }) => git ?? root;

async function begin(cwd, dir) {
	const own = join(dir, 'git');
	const loose = await isNowhere(cwd);
	const git = await hasGit();
	if (loose) {
		if (!git) return { root: null, prefix: '' };
		await init(own);
		return { root: null, prefix: '', git: own, base: await emptyIn(own) };
	}
	if (!git) return { why: WHY.git };
	const repo = await repoOf(cwd);
	if (repo) {
		const base = await snapshot(repo.root).catch((cause) => {
			console.error('[arena]', cause);
			throw new Error('Git couldn’t take in the project as it is now. The server’s terminal has the details.');
		});
		return { ...repo, base };
	}
	if (within(await realpath(homedir()), cwd)) return { why: WHY.big };
	try {
		const much = await tooMuch(cwd);
		if (much) return { why: WHY[much] };
		await init(own);
		return { root: cwd, prefix: '', git: own, base: await snapshot(cwd, own) };
	} catch (cause) {
		console.error('[arena]', cause);
		return { why: WHY.failed };
	}
}

export async function start({ text, folder, mode, contenders }) {
	const cwd = await workingFolder(folder);
	const loose = await isNowhere(cwd);
	const able = [];
	for (const { provider, name } of contenders) {
		const program = await providerOf(provider);
		if (!program.reply) throw new Error(`${name} isn’t switched on any more.`);
		able.push(changes(abilitiesOf(program)));
		if (!loose && !able.at(-1)) throw new Error(`${name} only talks. It can’t open files, so it’s only in the arena without a folder.`);
	}
	const ports = await freePorts(contenders.length);
	const id = randomBytes(4).toString('hex');
	await mkdir(placeOf(id), { recursive: true, mode: 0o700 });
	const top = await realpath(placeOf(id));
	const place = await begin(cwd, top).catch(async (cause) => {
		await rm(top, { recursive: true, force: true });
		throw cause;
	});
	const allowed = place.why ? 'read' : able.includes(true) ? mode : null;
	const entries = contenders.map(({ name, ...choice }, i) => ({ id: randomUUID(), chat: null, name, provider: choice.provider, ...(!place.why && { path: join(top, `${i + 1}-${choice.provider.replace(/[^\w-]/g, '')}`), port: ports[i] }), problem: '' }));
	const arena = { id, at: Date.now(), text, folder: cwd, ...place, mode: allowed, kept: null, entries };
	await store(arena);
	preparing.add(id);

	(async () => {
		for (const [i, entry] of entries.entries()) {
			const { name, ...choice } = contenders[i];
			const said = {};
			try {
				if (place.base) await copyTo(place, place.base, entry.path);
				else if (entry.path) await mkdir(entry.path);
				if (!(await load(id))) return entry.path && (await removeCopy(gitOf(place), entry.path));
				const note = place.why ? readingRules(entries.length) : !loose ? rulesFor(entries.length, entry.port) : able[i] ? looseRules(entries.length, entry.port) : undefined;
				const run = await launch({ text, note, folder: entry.path ? join(entry.path, place.prefix) : cwd, mode: allowed ?? 'read', choice, title: `${name}: ${text}`, made: { by: 'arena', arena: id } });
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
	const repo = await repoAt(cwd);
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
	const changes = await snapshot(entry.path).then((tip) => changesIn(gitOf(arena), arena.base, tip)).catch(() => null);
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
		changes: !arena.base || !path || run ? null : await changesOf(arena, entry, turn.run),
		server: server ? { port: server.port, folder: server.folder } : null
	};
}

export async function overview() {
	const arenas = await everyOne();
	const servers = arenas.some(({ entries }) => entries.some(({ path }) => path)) ? await agentServers() : [];
	const found = await Promise.all(
		arenas.map(async (arena) => {
			const { id, at: begun, text, folder, mode, kept, alone, over, why, entries } = arena;
			const at = Math.max(begun, ...(await Promise.all(entries.map(({ chat }) => chat && get(chat)))).map((chat) => chat?.at ?? 0));
			return { id, at, text, folder, mode, kept, alone, over, why, copies: Boolean(arena.root), entries: await Promise.all(entries.map((entry) => look(arena, entry, servers))) };
		})
	);
	return found.sort((a, b) => b.at - a.at);
}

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
	return diffOf(gitOf(arena), arena.base, await snapshot(entry.path));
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
		if (preparing.has(id)) throw new Error('They’re still getting ready. Try again in a moment.');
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
		if (!arena.root) throw new Error('This arena has no project to keep it in.');
		if (arena.kept) throw new Error('One of them is in the project already. Take it out again first.');
		if (await busy(entry)) throw new Error('It’s still working. Wait until it’s done, or stop it in its chat.');
		const tip = await snapshot(entry.path);
		if (!(await changesIn(gitOf(arena), arena.base, tip)).files.length) throw new Error('It didn’t change anything, so there’s nothing to keep.');
		const patch = join(placeOf(id), 'kept.patch');
		await patchTo(patch, gitOf(arena), arena.base, tip);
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
		if (arena.entries.some(({ path }) => path)) {
			for (const { port, folder } of await agentServers()) {
				if (arena.entries.some(({ path }) => path && inside(folder, path))) await stopServer({ port, folder }).catch((cause) => console.error('[arena]', cause.message));
			}
			for (const { path } of arena.entries) await removeCopy(gitOf(arena), path);
		}
		for (const entry of arena.entries) {
			known.delete(entry.id);
			if (!arena.alone && entry.chat) await removeChat(entry.chat);
			else if (entry.chat && entry.id !== arena.kept) await amend(entry.chat, (chat) => moveTo(chat, arena.folder));
		}
		await rm(placeOf(id), { recursive: true, force: true });
	});
