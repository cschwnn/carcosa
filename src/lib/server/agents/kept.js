import { settings } from '../settings/performance.js';
import { unloads } from '../../settings/performance.js';
import { endAll, memoryOf, table, under } from '../processes.js';

const SOON = 1000;
const AGAIN = 60_000;
const PATIENCE = 5000;
const ASKING = 5000;

const state = (globalThis[Symbol.for('carcosa.kept')] ??= { all: new Set(), timer: null, last: 0 });

if (!state.watched) {
	state.watched = true;
	process.once('exit', () => state.all.forEach(({ child }) => child?.kill()));
}

const drop = (entry) => {
	state.all.delete(entry);
	entry.leave?.();
};

export function keep({ agent, mode = null, leave, tasks }) {
	const entry = { id: ++state.last, agent, mode, leave, tasks, child: null, busy: 0, used: Date.now(), again: 0, held: false, old: false, going: null };
	state.all.add(entry);
	return entry;
}

export function watch(entry, child) {
	entry.child = child;
	child.once('exit', () => drop(entry));
	child.once('error', () => drop(entry));
	return child;
}

export async function using(entry, work) {
	entry.busy++;
	entry.held = false;
	try {
		const client = await entry.ready.catch((cause) => {
			drop(entry);
			throw cause;
		});
		return await work(client);
	} finally {
		entry.busy--;
		entry.used = Date.now();
		entry.again = 0;
		plan();
	}
}

export function retire(entry) {
	entry.old = true;
	entry.leave?.();
	plan();
}

const isIdle = ({ busy, child, going }) => !busy && child && !going;

function dueAt({ old, used, again }) {
	const now = settings();
	const due = old ? used + SOON : unloads(now) ? used + now.minutes * 60_000 : Infinity;
	return Math.max(due, again);
}

export function plan() {
	clearTimeout(state.timer);
	const next = Math.min(...[...state.all].filter(isIdle).map(dueAt));
	if (next === Infinity) return;
	state.timer = setTimeout(sweep, Math.max(50, next - Date.now()));
	state.timer.unref();
}

async function sweep() {
	await Promise.all([...state.all].filter((entry) => isIdle(entry) && dueAt(entry) <= Date.now()).map(unload));
	plan();
}

const isHeld = (entry) => {
	const { promise, resolve } = Promise.withResolvers();
	const timer = setTimeout(resolve, ASKING, true);
	const asked = Promise.resolve(entry.ready).then((client) => entry.tasks?.(client) ?? false);
	return Promise.race([asked.catch((cause) => (console.error(`[${entry.agent}]`, cause.message), true)), promise]).finally(() => clearTimeout(timer));
};

function unload(entry) {
	if (!isIdle(entry)) return entry.going ?? false;
	const { used } = entry;
	return (entry.going = (async () => {
		const held = await isHeld(entry);
		if (entry.busy || entry.used !== used || !state.all.has(entry)) return false;
		if (held) {
			entry.held = true;
			entry.again = Date.now() + AGAIN;
			return false;
		}
		entry.leave?.();
		await shut(entry);
		return true;
	})()
		.catch((cause) => (console.error(`[${entry.agent}]`, cause.message), false))
		.finally(() => (entry.going = null)));
}

async function shut({ child }) {
	const those = await table().then((all) => under(all, child.pid), () => []);
	if (child.exitCode === null && child.signalCode === null) {
		const ended = new Promise((done) => child.once('exit', done));
		const timer = setTimeout(() => child.kill('SIGKILL'), PATIENCE);
		child.kill();
		await ended;
		clearTimeout(timer);
	}
	await endAll(those);
}

export async function free() {
	const done = await Promise.all([...state.all].filter(isIdle).map(unload));
	plan();
	return done.filter(Boolean).length;
}

export async function running() {
	const all = await table();
	return {
		own: all.get(process.pid)?.memory ?? process.memoryUsage().rss,
		agents: [...state.all]
			.filter(({ child }) => child && all.has(child.pid))
			.map((entry) => {
				const due = isIdle(entry) && !entry.held ? dueAt(entry) : Infinity;
				return { id: entry.id, agent: entry.agent, mode: entry.mode, state: entry.busy ? 'working' : entry.held ? 'background' : 'idle', until: due === Infinity ? null : due, memory: memoryOf(all, entry.child.pid) };
			})
	};
}
