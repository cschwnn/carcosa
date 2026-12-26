// The `carcosa` command. install.sh puts it in ~/.local/bin.

import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, rmdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { newCode, prepareRuntime, socketFor } from '../src/lib/server/access.js';
import { DATA } from '../src/lib/server/disk.js';
import { atLogin, turn } from '../src/lib/server/remote/launchd.js';
import { chats } from '../src/lib/server/settings/environment.js';
import { CONFIG, DIR, LABEL, LOGIN_ITEMS } from '../src/lib/server/settings/remote.js';
import { listens, serve, until } from './server.js';
import { update } from './update.js';

const run = promisify(execFile);
const root = join(import.meta.dirname, '..');
const installed = existsSync(join(root, '.installed'));
const port = chats.port();
const address = `http://localhost:${port}`;
const LOG = join(DATA, 'run', 'server.log');
const FOLDER = join(homedir(), 'Carcosa'); // where chats work until another folder is picked

const HELP = `carcosa            Start Carcosa if it isn’t running, and open it signed in
carcosa start      Only start it
carcosa stop       Stop it. That ends the replies in progress
carcosa login      Show a code to sign in with, for a browser that didn’t open by itself
carcosa update     Get the newest version. It waits for the replies in progress
carcosa uninstall  Remove it. Your chats and settings stay`;

/* ---------- the server ---------- */

// Only Carcosa answers at this socket, so it can't be mistaken for another server on the port.
const answers = () => listens(socketFor(port));

const listeners = () =>
	run('/usr/sbin/lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t']).then(({ stdout }) => stdout.split('\n').filter(Boolean).map(Number), () => []);

async function start() {
	if (await answers()) return;
	if ((await listeners()).length) throw new Error(`Something else is using port ${port}. Stop it, or pick another port: CHAT_PORT=${port + 10} carcosa`);
	prepareRuntime();
	const folder = process.env.CODEX_DIR ?? FOLDER;
	if (folder === FOLDER) await mkdir(folder, { recursive: true });
	await serve({ root, port, log: LOG, socket: socketFor(port), env: { ...process.env, CODEX_DIR: folder } });
}

async function stop() {
	if (!(await answers())) return false;
	const pids = await listeners();
	for (const signal of ['SIGTERM', 'SIGKILL']) {
		for (const pid of pids) {
			try {
				process.kill(pid, signal);
			} catch {} // already gone
		}
		if (await until(async () => !(await listeners()).some((pid) => pids.includes(pid)), 5)) return true;
	}
	throw new Error('Carcosa didn’t stop.');
}

/* ---------- the browser ---------- */

async function open() {
	const script = `open location "${address}/#code=${await newCode()}"`;
	// Over stdin, because other accounts on this computer can see arguments.
	const opened = await new Promise((resolve) => {
		const child = spawn('/usr/bin/osascript', ['-'], { stdio: ['pipe', 'ignore', 'ignore'] });
		child.on('error', () => resolve(false)).on('exit', (code) => resolve(code === 0));
		child.stdin.on('error', () => {}).end(script);
	});
	console.log(opened ? `Carcosa is open at ${address}` : `Carcosa is running. Open ${address} and sign in with the code from “carcosa login”.`);
}

/* ---------- remote access ---------- */

// Another copy of Carcosa on this computer may be the one it belongs to.
const job = `gui/${process.getuid()}/${LABEL}`;
const keeperIsOurs = () => run('/bin/launchctl', ['print', job]).then(({ stdout }) => stdout.split('\n').some((line) => line.trim() === `working directory = ${root}`), () => false);
const loginIsOurs = () => readFile(join(LOGIN_ITEMS, `${LABEL}.plist`), 'utf8').then((text) => text.includes(`<string>${root}</string>`), () => false);

/* ---------- what it can do ---------- */

function onlyInstalled(instead) {
	if (!installed) throw new Error(`This copy wasn’t put here by the installer. ${instead}`);
}

const commands = {
	async open() {
		await start();
		await open();
	},

	async start() {
		await start();
		console.log(`Carcosa is running at ${address}`);
	},

	async stop() {
		const stopped = await stop();
		if (!stopped) console.log('Carcosa isn’t running.');
		else console.log((await keeperIsOurs()) ? 'Stopped. Remote access is on, so it starts again within seconds. Turn that off in the chat first.' : 'Stopped.');
	},

	async login() {
		console.log(`Paste this code at ${address} within five minutes.`);
		console.log(await newCode());
	},

	async update() {
		const done = await update(root, { tell: console.log });
		console.log(!done ? 'You already have the newest version.' : (await answers()) ? 'Carcosa is up to date and running again. Run “carcosa” to sign in.' : 'Carcosa is up to date.');
	},

	async uninstall() {
		onlyInstalled('Delete its folder yourself.');
		if (await keeperIsOurs()) await turn(false);
		if (await loginIsOurs()) await atLogin(false);
		await stop();
		const command = join(homedir(), '.local', 'bin', 'carcosa');
		if ((await readFile(command, 'utf8').catch(() => '')).includes(`${root}/scripts/carcosa.js`)) await rm(command);
		await rmdir(FOLDER).catch(() => {}); // only if it's empty
		await rm(root, { recursive: true });
		console.log(`Carcosa is removed. Your chats and settings are still in ${DATA}. Delete that folder if you don’t want them.`);
		if (existsSync(join(DIR, CONFIG))) console.log('Remote access was set up, so there are Workers and Access applications called “local-chat” left in your Cloudflare account.');
	},

	help: () => console.log(HELP)
};

const asked = process.argv[2] ?? 'open';
const name = ['-h', '--help'].includes(asked) ? 'help' : asked;
try {
	if (!Object.hasOwn(commands, name)) throw new Error(`There’s no “${asked}”.\n\n${HELP}`);
	await commands[name]();
} catch (cause) {
	console.error(cause.message);
	process.exitCode = 1;
}
