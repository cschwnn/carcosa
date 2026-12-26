import { spawn } from 'node:child_process';
import { closeSync, openSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import net from 'node:net';
import { join } from 'node:path';
import { socketFor } from '../src/lib/server/runtime.js';

export async function until(check, seconds) {
	for (const end = Date.now() + seconds * 1000; Date.now() < end; ) {
		if (await check()) return true;
		await new Promise((done) => setTimeout(done, 100));
	}
	return false;
}

export const listens = (path) =>
	new Promise((resolve) => {
		const socket = net.connect({ path, timeout: 1500 });
		const end = (found) => (socket.destroy(), resolve(found));
		socket.on('connect', () => end(true)).on('error', () => end(false)).on('timeout', () => end(false));
	});

export async function serve({ root, port, env, log, socket }) {
	const out = openSync(log, 'w', 0o600);
	const child = spawn(process.execPath, [join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'preview', '--port', String(port), '--strictPort'], {
		cwd: root,
		detached: true,
		stdio: ['ignore', out, out],
		env
	});
	closeSync(out);
	let ended = false;
	child.on('exit', () => (ended = true)).on('error', () => (ended = true));
	child.unref();
	await until(async () => ended || (await listens(socket)), 30);
	if (!ended && (await listens(socket))) return child;
	if (!ended) child.kill('SIGKILL');
	const said = (await readFile(log, 'utf8').catch(() => '')).trim().split('\n').slice(-15).join('\n');
	throw new Error(`Carcosa didn’t start.\n${said}`);
}

export async function ask(port, method, body) {
	const response = await fetch(`http://localhost:${port}/api/update`, {
		method,
		unix: socketFor(port),
		headers: { origin: `http://localhost:${port}`, 'content-type': 'application/json' },
		body: JSON.stringify(body),
		signal: AbortSignal.timeout(30_000)
	});
	return response.ok ? response.json() : null;
}

export async function stop({ pid }) {
	const gone = () => {
		try {
			process.kill(pid, 0);
			return false;
		} catch {
			return true;
		}
	};
	for (const signal of ['SIGTERM', 'SIGKILL']) {
		if (!gone()) process.kill(pid, signal);
		if (await until(gone, 5)) return;
	}
	throw new Error('The chat didn’t stop.');
}

export const who = (port) => ask(port, 'POST', { hold: '' }).catch(() => null);
