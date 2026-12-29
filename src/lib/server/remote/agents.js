// The web servers that an agent has started, for as long as they run. Everything a program of this chat starts
// inherits a mark in its environment, which is still there when the program itself has long finished.

import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { promisify } from 'node:util';
import { shared, unshare } from './friend.js';

const NAME = 'LOCAL_CHAT_AGENT';
/** Goes into the environment of the programs that answer. */
export const MARK = { [NAME]: '1' };

const TRIES = 12; // looks at something that listens but doesn't answer like a web server
const run = promisify(execFile);
const say = (program, args) => run(program, args, { maxBuffer: 8 * 1024 * 1024, timeout: 10_000 }).then(({ stdout }) => stdout, ({ stdout }) => stdout ?? '');
const seen = new Map(); // "pid port" → { agent, tries, server }

async function marked(pid, depth = 0) {
	// The environment comes after the command. Nothing else in it is kept.
	if (new RegExp(`(^|\\s)${NAME}=1(\\s|$)`).test(await say('ps', ['-Eww', '-o', 'command=', '-p', String(pid)]))) return true;
	const parent = Number(await say('ps', ['-o', 'ppid=', '-p', String(pid)]));
	return parent > 1 && depth < 8 ? marked(parent, depth + 1) : false; // some programs of the system hide theirs
}

async function listening() {
	const found = new Map(); // port → { pid, port, address }
	let pid;
	for (const line of (await say('/usr/sbin/lsof', ['-nP', '-a', '-u', String(process.getuid()), '-iTCP', '-sTCP:LISTEN', '-c', '^agy', '-Fpn'])).split('\n')) {
		if (line[0] === 'p') pid = Number(line.slice(1));
		const [, at, port] = line.match(/^n(.+):(\d+)$/) ?? [];
		if (port && !found.has(port)) found.set(port, { pid, port: Number(port), address: at.startsWith('[') && at !== '[::]' ? '::1' : '127.0.0.1' });
	}
	return [...found.values()];
}

async function answers({ port, address }) {
	const response = await fetch(`http://${address.includes(':') ? `[${address}]` : address}:${port}/`, {
		headers: { host: `localhost:${port}`, accept: 'text/html,*/*' },
		redirect: 'manual',
		signal: AbortSignal.timeout(2000)
	}).catch(() => null);
	response?.body?.cancel().catch(() => {});
	return Boolean(response && (response.status < 400 ? response.status >= 300 || /html|json|text/.test(response.headers.get('content-type') ?? '') : response.headers.has('content-type')));
}

const folderOf = async (pid) => (await say('/usr/sbin/lsof', ['-a', '-p', String(pid), '-d', 'cwd', '-Fn'])).match(/^n(.+)$/m)?.[1] ?? '/';

async function isCarcosa({ port, address }) {
	try {
		const response = await fetch(`http://${address.includes(':') ? `[${address}]` : address}:${port}/api/remote`, {
			headers: { host: `localhost:${port}` },
			redirect: 'manual',
			signal: AbortSignal.timeout(2000)
		});
		if (!/json/.test(response.headers.get('content-type') ?? '')) {
			response.body?.cancel().catch(() => {});
			return false;
		}
		const said = await response.json();
		return typeof said?.ready === 'boolean' && 'outside' in said;
	} catch (cause) {
		return cause instanceof SyntaxError ? false : null;
	}
}

async function describe({ pid, port, address }) {
	const folder = await folderOf(pid);
	// A guest server can put a symlink or a named pipe at this path.
	const named = await open(join(folder, 'package.json'), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK).then(async file => {
		try {
			const info = await file.stat();
			if (info.isFile() && info.size <= 1_000_000) return JSON.parse(await file.readFile('utf8')).name;
		} finally {
			await file.close();
		}
	}).catch(() => null);
	const carcosa = named === 'carcosa' || (await isCarcosa({ port, address }));
	return { port, address, folder, carcosa, name: typeof named === 'string' && named ? named : basename(folder) || `Port ${port}` };
}

/** { port, address, folder, name, carcosa } of each. `but` are ports that are never one. */
export async function agentServers(but = []) {
	const now = (await listening()).filter(({ port }) => !but.includes(port));
	const keys = new Set(now.map(({ pid, port }) => `${pid} ${port}`));
	for (const key of seen.keys()) if (!keys.has(key)) seen.delete(key);
	await Promise.all(
		now.map(async (one) => {
			const key = `${one.pid} ${one.port}`;
			const known = seen.get(key) ?? { agent: await marked(one.pid), tries: 0, server: null };
			seen.set(key, known);
			if (known.server?.carcosa === null) known.server.carcosa = await isCarcosa(one);
			if (!known.agent || known.server || known.tries++ >= TRIES) return;
			if (await answers(one)) known.server = await describe(one);
		})
	);
	return [...seen.values()].flatMap(({ server }) => server ?? []).sort((a, b) => a.port - b.port);
}

/* ---------- stopping one ---------- */

// One that has ended but hasn't been cleared away by what started it (Z) doesn't count.
const alive = async (pids) => pids.length > 0 && (await say('ps', ['-o', 'stat=', '-p', pids.join()])).split('\n').some((state) => state.trim() && !state.includes('Z'));
const signal = (pids, name) => pids.forEach((pid) => {
	try {
		process.kill(pid, name);
	} catch {} // it has just ended
});
const holders = async (port) => (await say('/usr/sbin/lsof', ['-nP', '-a', '-u', String(process.getuid()), `-iTCP:${port}`, '-sTCP:LISTEN', '-t'])).split('\n').filter(Boolean).map(Number);

async function until(done, ms) {
	for (const end = Date.now() + ms; Date.now() < end; await new Promise((next) => setTimeout(next, 100))) if (await done()) return true;
	return false;
}

/**
 * Ends the server an agent has started on `port` in `folder`, along with what started it (`npm run dev`, a watcher),
 * or that might start it again. Never the chat, the programs that answer, or a server that isn't an agent's.
 */
export async function stopServer({ port, folder }) {
	const pids = await holders(port);
	const all = new Map();
	for (const line of (await say('ps', ['-Axo', 'pid=,ppid=,pgid=,comm='])).split('\n')) {
		const [, pid, parent, group, program] = line.match(/^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/) ?? [];
		if (pid) all.set(Number(pid), { parent: Number(parent), group: Number(group), name: basename(program) });
	}
	// What the programs that answer run gets a group of its own. They themselves are in the chat's.
	const ours = all.get(process.pid)?.group;
	const spared = (pid) => pid === process.pid || !all.has(pid) || all.get(pid).group === ours || /^(claude|codex|agy)$/.test(all.get(pid).name);
	const ending = new Set();
	for (const pid of pids) {
		if (!(await marked(pid)) || (await folderOf(pid)) !== folder) throw new Error('Another program is at this port now.');
		if (spared(pid)) throw new Error('This one is part of Claude, Codex or Antigravity and ends with its reply.');
		const { group } = all.get(pid);
		for (let at = pid; !spared(at) && all.get(at).group === group; at = all.get(at).parent) {
			if (!/^-?(ba|z|da|fi)?sh$/.test(all.get(at).name)) ending.add(at); // a shell may have more to do
		}
	}
	const those = [...ending];
	signal(those, 'SIGTERM');
	if (!(await until(async () => !(await alive(those)), 3000))) {
		signal(those, 'SIGKILL');
		if (!(await until(async () => !(await alive(those)), 1500))) throw new Error('It didn’t stop.');
	}
	if (those.length && (await holders(port)).length) throw new Error('It started again by itself.');
	const given = await shared();
	if (given?.port === port && given.folder === folder) await unshare();
}
