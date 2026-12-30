import { randomUUID } from 'node:crypto';
import { open, readdir, readFile, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { abilitiesOf, modeIn } from '../settings/abilities.js';
import { isOnce, nextOf } from '../when.js';
import { everything, limitsOf, providerOf } from './agents/index.js';
import { get } from './chats.js';
import { save } from './disk.js';
import { launch } from './launch.js';
import { workingFolder } from './local.js';
import { find, isPaused } from './runs.js';
import { runtime } from './runtime.js';
import { background } from './settings/environment.js';

const FILE = background.autopilot;
const EVERY = 15_000;
const LATE = 12 * 3600_000;
const SPENT = 1;
const AFTER = 60_000;
const RETRY = 10 * 60_000;
const DAY = 24 * 3600_000;

async function all() {
	try {
		return JSON.parse(await readFile(FILE, 'utf8')).tasks;
	} catch (cause) {
		if (cause.code === 'ENOENT') return [];
		console.error('[autopilot]', cause);
		throw new Error(`Couldn’t read what’s on autopilot, in ${FILE}.`);
	}
}

const line = (globalThis[Symbol.for('carcosa.autopilot')] ??= { last: Promise.resolve(), timer: null });

function change(how) {
	const work = line.last.then(async () => {
		const tasks = await all();
		const said = await how(tasks);
		await save(FILE, JSON.stringify({ tasks }, null, '\t'));
		return said;
	});
	line.last = work.catch(() => {});
	return work;
}

const byId = (tasks, id) => {
	const task = tasks.find((task) => task.id === id);
	if (!task) throw new Error('That one isn’t on autopilot any more.');
	return task;
};

async function freeAt({ provider, model } = {}) {
	const program = await providerOf(provider);
	const { usage: tells, name } = program;
	if (!name) throw new Error('The model it goes to isn’t switched on.');
	if (!tells) throw new Error(`${name} doesn’t say when its limits start over.`);
	const limits = await limitsOf(program).catch((cause) => void console.error('[autopilot]', cause.message));
	if (!limits) return null;
	const spent = limits.filter(({ left, resets, models }) => left <= SPENT && resets && (!models || models.includes(model)));
	return spent.length ? Math.max(...spent.map(({ resets }) => resets)) + AFTER : Date.now();
}

const choiceOf = async ({ chat, choice }) => (chat ? (await get(chat))?.choice : choice);
const nextFor = async (task) => (!task.on ? null : task.when.kind === 'limit' ? ((await freeAt(await choiceOf(task))) ?? Date.now() + RETRY) : nextOf(task.when));

function refuseCircle(tasks, task) {
	const seen = new Set();
	for (let at = task; at?.when.kind === 'after'; at = tasks.find(({ id }) => id === at.when.task)) {
		if (seen.has(at.id)) throw new Error('These would start each other over and over.');
		seen.add(at.id);
	}
}

export async function set({ id = randomUUID(), text, when, folder, mode, choice, chat = null }) {
	const picked = await choiceOf({ chat, choice });
	const program = await providerOf(picked?.provider);
	if (!program.reply) throw new Error('Pick a model that’s switched on.');
	if (chat && !(await get(chat))) throw new Error('That chat isn’t there any more.');
	const task = { id, text, on: true, when, folder: chat ? null : await workingFolder(folder), mode: chat ? null : modeIn(abilitiesOf(program), mode).id, choice: chat ? null : choice, by: program.name, chat, last: null };
	if (when.kind === 'once' && when.at < Date.now() - 60_000) throw new Error('That time is over already.');
	task.next = await nextFor(task);
	await change((tasks) => {
		if (when.kind === 'after') byId(tasks, when.task);
		const at = tasks.findIndex((other) => other.id === id);
		if (at < 0) tasks.push(task);
		else tasks[at] = { ...task, last: tasks[at].last };
		refuseCircle(tasks, task);
	});
	wake();
	return id;
}

export const toggle = (id, on) =>
	change(async (tasks) => {
		const task = byId(tasks, id);
		if (on && task.when.kind === 'once' && task.when.at < Date.now()) throw new Error('That time is over already. Change it first.');
		task.on = on;
		task.next = await nextFor(task);
	}).then(wake);

export const remove = (id) => change((tasks) => void tasks.splice(tasks.indexOf(byId(tasks, id)), 1));

export const count = async () => (await all().catch(() => [])).length;

export async function overview() {
	const { providers } = await everything();
	return Promise.all(
		(await all()).map(async (task) => {
			const { last } = task;
			const provider = (await choiceOf(task))?.provider ?? null;
			const mode = task.chat ? null : modeIn(abilitiesOf(Object.hasOwn(providers, provider) ? providers[provider] : { where: 'gone' }), task.mode).id;
			const turn = last?.run && (await get(last.chat))?.turns.find(({ run }) => run === last.run);
			const run = last?.run && find(last.run);
			const state = run ? (run.questions.size ? 'waiting' : 'running') : last?.problem ? 'failed' : turn ? (turn.status === 'running' ? 'stopped' : turn.status) : last ? 'gone' : null;
			return { ...task, provider, mode, last: last && { at: last.at, chat: turn ? last.chat : null, state, problem: last.problem || turn?.error || '' } };
		})
	);
}

export async function go(id) {
	const task = byId(await all(), id);
	const said = { at: Date.now(), chat: null, run: null, problem: '' };
	try {
		const { text, chat, folder, mode, choice } = task;
		const run = await launch(chat ? { chat, text } : { text, folder, mode, choice, made: { by: 'autopilot', task: id } });
		Object.assign(said, { chat: run.chat, run: run.id });
		run.over.then(({ type }) => type === 'done' && follow(id)).catch((cause) => console.error('[autopilot]', cause));
	} catch (cause) {
		said.problem = cause.message;
	}
	await change((tasks) => {
		const now = tasks.find((task) => task.id === id);
		if (now) now.last = said;
	});
	if (said.problem) throw new Error(said.problem);
}

async function follow(id) {
	for (const task of await all()) if (task.on && task.when.kind === 'after' && task.when.task === id) await go(task.id).catch((cause) => console.error('[autopilot]', cause.message));
}

const claim = (id, time) =>
	open(join(runtime, `task-${id}-${time}`), 'wx', 0o600).then(
		(file) => file.close().then(() => true),
		({ code }) => {
			if (code !== 'EEXIST') throw new Error(`Couldn’t write in ${runtime} (${code}).`);
			return false;
		}
	);

async function tidy() {
	for (const name of await readdir(runtime)) {
		if (!name.startsWith('task-')) continue;
		const { mtimeMs = Infinity } = await stat(join(runtime, name)).catch(() => ({}));
		if (Date.now() - mtimeMs > 2 * DAY) await rm(join(runtime, name), { force: true });
	}
}

export async function tick(now = Date.now()) {
	if (isPaused()) return;
	for (const { id, on, when, next, chat, last } of await all()) {
		if (!on || !next || next > now) continue;
		if (chat && find((await get(chat))?.turns.at(-1)?.run)) continue;
		if (when.kind === 'cron' && last?.run && find(last.run)) continue;
		const missed = when.kind !== 'limit' && now - next > LATE;
		let again = null;
		let unknown = false;
		if (when.kind === 'limit') {
			const free = await freeAt(await choiceOf(byId(await all(), id))).catch(() => now);
			unknown = free === null;
			if (unknown) again = now + RETRY;
			else if (free > now) again = free;
		}
		if (!again && !(await claim(id, next))) continue;
		await change((tasks) => {
			const task = tasks.find((task) => task.id === id);
			if (!task || task.next !== next) return;
			if (again) {
				task.next = again;
				if (unknown) task.last = { at: now, chat: null, run: null, problem: `Couldn’t see when ${task.by}’s limit starts over. It tries again in 10 minutes.` };
				return;
			}
			if (isOnce(when)) Object.assign(task, { on: false, next: null });
			else task.next = nextOf(when, now);
			if (missed) task.last = { at: next, chat: null, run: null, problem: 'Missed, because Carcosa wasn’t running.' };
		});
		if (!again && !missed) await go(id).catch((cause) => console.error('[autopilot]', cause.message));
	}
}

let looking = null;
function wake() {
	looking ??= tick()
		.catch((cause) => console.error('[autopilot]', cause.message))
		.finally(() => (looking = null));
}

export function start() {
	clearInterval(line.timer);
	line.timer = setInterval(wake, EVERY);
	line.timer.unref?.();
	wake();
	tidy().catch(() => {});
}
