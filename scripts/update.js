import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, open, readdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import net from 'node:net';
import { basename, dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { prepareRuntime, runtime, socketFor } from '../src/lib/server/access.js';
import { LABEL, load, CONFIG, STATUS } from '../src/lib/server/settings/remote.js';
import { archiveOf, copyAt, git, isCommit, MARK, newerThan, note, progress, sealOf } from '../src/lib/server/update.js';
import { listens, serve, until } from './server.js';

const run = promisify(execFile);
const pause = (time) => new Promise((done) => setTimeout(done, time));
const job = `gui/${process.getuid()}/${LABEL}`;
const LOG = join(runtime, 'server.log');
const LOCK = join(runtime, 'update.lock');
const PARTS = ['node_modules', '.svelte-kit'];

const beside = (root, what) => join(dirname(root), `.${basename(root).replace(/^\./, '')}.${what}`);

async function clear(path) {
	if (!existsSync(path)) return;
	if (!existsSync(join(path, MARK))) throw new Error(`${path} is in the way. Move it, then try again.`);
	await rm(path, { recursive: true, force: true });
}

async function room(path) {
	await clear(path);
	await mkdir(path);
	await writeFile(join(path, MARK), '');
}

async function lock() {
	prepareRuntime();
	for (let tries = 0; tries < 2; tries++) {
		const file = await open(LOCK, 'wx', 0o600).catch((cause) => {
			if (cause.code !== 'EEXIST') throw cause;
		});
		if (file) {
			await file.writeFile(String(process.pid));
			await file.close();
			return () => rm(LOCK, { force: true });
		}
		const pid = Number(await readFile(LOCK, 'utf8').catch(() => ''));
		try {
			if (pid) process.kill(pid, 0);
			else await pause(500);
			if (pid) break;
		} catch {}
		await rm(LOCK, { force: true });
	}
	throw new Error('Another update is going on.');
}

export async function seal(path, commit, at = null) {
	const files = await sealOf(path);
	await writeFile(join(path, MARK), JSON.stringify({ commit: isCommit(commit) ? commit : null, at, files }));
}

const plain = () => Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(NODE_ENV$|VITE_|CHAT_|CODEX_DIR$|CARCOSA_|GIT_)/.test(name)));

async function build(root, copy, target, stage, tell) {
	tell('Downloading');
	await room(stage);
	const archive = join(stage, '.svelte-kit.tar');
	if (copy.kind === 'git') await git(root, 'archive', '--format=tar', '-o', archive, target.commit);
	else {
		const response = await fetch(archiveOf(target.commit), { redirect: 'error', signal: AbortSignal.timeout(300_000) }).catch(() => null);
		if (!response?.ok) throw new Error('Couldn’t download the new version.');
		await writeFile(archive, Buffer.from(await response.arrayBuffer()));
	}
	await run('tar', ['-xf', archive, '-C', stage, ...(copy.kind === 'git' ? [] : ['--strip-components', '1'])]);
	await rm(archive);
	tell('Building');
	for (const args of [['install', '--frozen-lockfile'], ['--bun', 'run', 'build']]) {
		await run(process.execPath, args, { cwd: stage, env: plain(), timeout: 600_000, maxBuffer: 64_000_000 }).catch((cause) => {
			console.error(cause.stdout, cause.stderr);
			throw new Error('The new version couldn’t be built.');
		});
	}
	await seal(stage, target.commit, target.at);
}

const freePort = () =>
	new Promise((resolve, reject) => {
		const server = net.createServer();
		server.on('error', reject).listen(0, 'localhost', () => {
			const { port } = server.address();
			server.close(() => resolve(port));
		});
	});

async function works(socket) {
	for (const path of ['/', '/api/session', '/api/chats']) {
		const response = await fetch(`http://localhost${path}`, { unix: socket, signal: AbortSignal.timeout(20_000) });
		if (!response.ok) throw new Error(`${path} answered ${response.status}`);
	}
}

async function rehearse(stage) {
	const home = await realpath(await mkdtemp('/tmp/carcosa-'));
	let child;
	try {
		const port = await freePort();
		const socket = join(home, '.local-chat', 'run', `chat-${port}.sock`);
		child = await serve({ root: stage, port, socket, log: join(home, 'log'), env: { ...plain(), HOME: home, TMPDIR: home, CODEX_DIR: home, CHAT_REMOTE: join(home, 'remote') } });
		await works(socket);
	} catch (cause) {
		console.error(cause.message);
		throw new Error('The new version doesn’t start on this computer.');
	} finally {
		child?.kill('SIGKILL');
		await rm(home, { recursive: true, force: true });
	}
}

async function ask(port, method, body) {
	const response = await fetch(`http://localhost:${port}/api/update`, {
		method,
		unix: socketFor(port),
		headers: { origin: `http://localhost:${port}`, 'content-type': 'application/json' },
		body: JSON.stringify(body),
		signal: AbortSignal.timeout(30_000)
	});
	return response.ok ? response.json() : null;
}

async function chatOf(root, wanted) {
	const found = [];
	for (const name of await readdir(runtime)) {
		const port = Number(name.match(/^chat-(\d+)\.sock$/)?.[1]);
		if (!port || !(await listens(socketFor(port)))) continue;
		const said = await ask(port, 'POST', { hold: '' }).catch(() => null);
		if (!said) throw new Error(`The Carcosa on port ${port} can’t say if it’s in the middle of a reply. Stop it first.`);
		if (said.root === root) found.push(port);
	}
	if (found.length > 1) throw new Error(`Carcosa runs more than once from here, on the ports ${found.join(' and ')}. Stop all but one.`);
	return found[0] ?? wanted;
}

async function hold(port, root, tell) {
	for (let waited = false; ; await pause(1000)) {
		const said = await ask(port, 'POST', { hold: root }).catch(() => null);
		if (!said) {
			if (await listens(socketFor(port))) throw new Error('The chat didn’t answer.');
			return null;
		}
		if (said.dev) throw new Error('Carcosa runs in development mode here. Update it with git.');
		if (said.held) return said;
		if (!waited) tell('Waiting for the reply to end');
		waited = true;
	}
}

async function stop({ pid }) {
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

const start = ({ port, env }, root) => serve({ root, port, socket: socketFor(port), log: LOG, env: { ...plain(), ...env } });

async function keeper() {
	const said = await run('/bin/launchctl', ['print', job]).then(({ stdout }) => stdout, () => null);
	const value = (name) => said?.match(new RegExp(`^\\s*${name} = (.*)$`, 'm'))?.[1];
	return said === null ? null : { root: value('working directory'), file: value('path') };
}

async function rest() {
	await run('/bin/launchctl', ['bootout', job]).catch(() => {});
	if (!(await until(async () => !(await keeper()), 10))) throw new Error('Remote access didn’t stop.');
}

async function wake({ file }) {
	const back = async () => {
		await run('/bin/launchctl', ['bootstrap', job.slice(0, job.lastIndexOf('/')), file]).catch(() => {});
		return Boolean(await keeper());
	};
	if (!(await until(back, 10))) throw new Error('Remote access didn’t start again.');
}

const connected = async (since) => {
	const status = await load(STATUS).catch(() => null);
	return Boolean(status?.connected && status.at > since);
};

async function exchange(root, copy, target, stage, old, tell) {
	const port = await chatOf(root, null);
	const own = async () => {
		const job = await keeper();
		if (job && job.root !== root && port && (await load(CONFIG))?.site === port) throw new Error('Remote access belongs to another copy of Carcosa on this computer. Switch it off first.');
		return job?.root === root ? job : null;
	};
	const remote = await own();
	const was = port && (await hold(port, root, tell));
	const online = remote && (await connected(Date.now() - 20_000));
	const undo = [];
	const move = async (from, to) => {
		if (!existsSync(from)) return;
		await rename(from, to);
		undo.push(() => rename(to, from));
	};
	const back = async () => {
		const problems = [];
		for (const step of undo.splice(0).reverse()) await step().catch((cause) => problems.push(cause.message));
		if (problems.length) throw new Error(`The old version couldn’t be put back: ${problems.join(' ')}${existsSync(old) ? ` What’s missing is in ${old}.` : ''}`);
		await clear(old);
	};

	try {
		const now = await copyAt(root);
		if (now.reason || now.commit !== copy.commit) throw new Error(now.reason || 'This copy changed in the meantime. Try again.');
		tell('Restarting');
		if (remote) {
			undo.push(() => wake(remote));
			await rest();
		}
		if (was) {
			undo.push(async () => (await listens(socketFor(port))) || (await start(was, root)));
			await stop(was);
		}
		if (copy.kind === 'git') {
			await room(old);
			for (const part of PARTS) await move(join(root, part), join(old, part));
			undo.push(() => git(root, 'reset', '-q', '--keep', copy.commit));
			await git(root, 'merge', '-q', '--ff-only', target.commit);
			for (const part of PARTS) await move(join(stage, part), join(root, part));
		} else {
			await clear(old);
			await move(root, old);
			await move(stage, root);
		}
	} catch (cause) {
		if (undo.length) await back();
		else if (was) await ask(port, 'DELETE', {}).catch(() => {});
		throw cause;
	}

	let fresh = null;
	try {
		if (was) {
			fresh = await start(was, root);
			await works(socketFor(port));
		}
		if (remote) {
			const since = Date.now();
			await wake(remote);
			if (online) {
				tell('Connecting remote access again');
				if (!(await until(() => connected(since), 60))) throw new Error('Remote access doesn’t connect with the new version.');
			}
		}
	} catch (cause) {
		console.error(cause.message);
		const running = fresh && (await hold(port, root, tell).catch(() => ({ pid: fresh.pid })));
		if (remote) await rest();
		if (running) await stop(running);
		await back();
		throw new Error(cause.message.startsWith('Remote') ? `${cause.message} The old one is back.` : 'The new version didn’t start, so the old one is back.');
	}
	await clear(old).catch((cause) => console.error(cause.message));
}

export async function update(folder, { staged = null, tell: say = () => {} } = {}) {
	const root = await realpath(folder);
	const unlock = await lock();
	const state = { root, pid: process.pid, step: 'Starting', problem: '' };
	let last = Promise.resolve();
	const tell = (step, problem = '') => {
		if (step) say(`${step}…`);
		Object.assign(state, { step, problem });
		const now = { ...state, at: Date.now() };
		return (last = last.then(() => note(now)));
	};
	const [stage, old] = [staged ? await realpath(staged) : beside(root, 'new'), beside(root, 'old')];
	try {
		await tell('Looking for a new version');
		const copy = await copyAt(root);
		if (copy.reason) throw new Error(copy.reason, { cause: 'known' });
		let target;
		if (staged) target = await copyAt(stage);
		else {
			target = await newerThan(root, copy);
			if (!target) return tell('').then(() => false);
			if (target.reason) throw new Error(target.reason, { cause: 'known' });
			state.commit = target.commit;
			await build(root, copy, target, stage, tell);
		}
		tell('Trying it out');
		await rehearse(stage);
		await exchange(root, copy, target, stage, old, tell);
		await tell('');
		return true;
	} catch (cause) {
		await tell('', cause.cause === 'known' ? '' : cause.message);
		throw cause;
	} finally {
		await clear(stage).catch(() => {});
		await unlock();
	}
}

if (import.meta.main) {
	const [first, second] = process.argv.slice(2);
	const own = join(import.meta.dirname, '..');
	try {
		if (first === '--seal') await seal(own, second);
		else if (first === '--put') await update(second, { staged: own, tell: console.log });
		else await update(first, { tell: console.log });
	} catch (cause) {
		console.error(cause.message);
		process.exitCode = 1;
	}
}
