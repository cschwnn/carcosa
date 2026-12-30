import { execFile } from 'node:child_process';
import { basename } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const LINE = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\w+\s+\w+\s+\d+\s+[\d:]+\s+\d+)\s+(.*)$/;
const PATIENCE = 1500;

export async function table() {
	const { stdout } = await run('ps', ['-A', '-ww', '-o', 'pid=,ppid=,rss=,lstart=,command='], { env: { ...process.env, LC_ALL: 'C' }, maxBuffer: 32 * 1024 * 1024, timeout: 10_000 });
	const all = new Map();
	for (const line of stdout.split('\n')) {
		const [, pid, parent, rss, began, command] = line.match(LINE) ?? [];
		if (pid) all.set(Number(pid), { pid: Number(pid), parent: Number(parent), memory: Number(rss) * 1024, began, command });
	}
	return all;
}

export function under(all, pid) {
	const children = Map.groupBy(all.values(), ({ parent }) => parent);
	const found = [];
	const seen = new Set([pid]);
	const queue = [pid];
	while (queue.length) {
		for (const child of children.get(queue.shift()) ?? []) {
			if (seen.has(child.pid)) continue;
			seen.add(child.pid);
			found.push(child);
			queue.push(child.pid);
		}
	}
	return found;
}

export const memoryOf = (all, pid) => [all.get(pid), ...under(all, pid)].reduce((sum, one) => sum + (one?.memory ?? 0), 0);

function serves({ command, args = [] }, line) {
	const words = args.filter((word) => typeof word === 'string' && word.length > 2 && !word.startsWith('-'));
	return words.length ? words.some((word) => line.includes(word)) : Boolean(command) && line.includes(basename(command));
}

export function strangers(all, pid, own, servers) {
	const known = new Map([[pid, 'own']]);
	return under(all, pid).filter(({ pid, parent, command }) => {
		const from = known.get(parent);
		const kind = from === 'own' && own.test(command) ? 'own' : from === 'server' || servers.some((server) => serves(server, command)) ? 'server' : 'stranger';
		known.set(pid, kind);
		return kind === 'stranger';
	});
}

const signal = (pid, name) => {
	try {
		process.kill(pid, name);
	} catch {}
};

export async function endAll(those) {
	const left = async () => {
		if (!those.length) return [];
		const now = await table();
		return those.filter(({ pid, began }) => now.get(pid)?.began === began && !/<defunct>|^\(.*\)$/.test(now.get(pid).command));
	};
	let still = await left();
	if (!still.length) return;
	still.forEach(({ pid }) => signal(pid, 'SIGTERM'));
	for (const end = Date.now() + PATIENCE; still.length && Date.now() < end; still = await left()) await new Promise((done) => setTimeout(done, 100));
	still.forEach(({ pid }) => signal(pid, 'SIGKILL'));
}
