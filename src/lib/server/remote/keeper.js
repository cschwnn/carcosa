// Run by launchd while remote access is on. It keeps two things going: the connection to Cloudflare, and the
// chat's own server if nobody else has started that. It keeps the computer awake for that long, and also finds the servers agents have started and gives each an address.

import { spawn } from 'node:child_process';
import { stat, truncate } from 'node:fs/promises';
import net from 'node:net';
import { join } from 'node:path';
import { prepareRuntime, socketFor } from '../runtime.js';
import { agentServers } from './agents.js';
import { CONFIG, load, LOG, STATUS, store } from '../settings/remote.js';
import { connect } from './connector.js';
import { canPreview } from './friend.js';

const EVERY = 4000; // ms
const RESTING = 12_000;
const LATELY = 60_000;
const config = await load(CONFIG);
if (!config?.relay) throw new Error('Remote access isn’t set up.');
const { site, hosts } = config;
prepareRuntime();
const socketPath = socketFor(site);
if ((await stat(LOG).catch(() => null))?.size > 5_000_000) await truncate(LOG); // launchd only ever adds to it

const kept = (await load(STATUS).catch(() => null))?.slots ?? {};
const slots = Object.fromEntries(Object.keys(hosts).filter((host) => hosts[host].kind === 'server').map((host) => [host, kept[host] ?? null]));
let servers = []; // each with the `host` it has, or null if there are none left
let home = null; // where the chat answers

const reach = () =>
	new Promise((resolve) => {
		const socket = net.connect({ path: socketPath, timeout: 1500 });
		const end = (found) => (socket.destroy(), resolve(found));
		socket.on('connect', () => end({ socketPath, port: site })).on('error', () => end(null)).on('timeout', () => end(null));
	});

/* ---------- the chat ---------- */

let missed = 0;
async function findChat() {
	home = await reach();
	missed = home ? 0 : missed + 1;
	if (missed !== 2) return; // it may just be restarting, or take a while to start
	console.log('Starting the chat.');
	// Built first, which takes a second or two. The development server sends well over a hundred files, one wave after
	// another, and from outside that means seconds of waiting. It's only for when the chat can't be built, so that it can still be reached.
	start([VITE, 'build', '--logLevel', 'warn'], { timeout: 120_000 }).on('exit', (code) => {
		if (code !== 0) console.error('The chat couldn’t be built. Starting the development server instead.');
		start(code === 0 ? [join('scripts', 'serve.js'), String(site)] : [VITE, 'dev', '--port', String(site), '--strictPort']).on('exit', () => (missed = Math.min(missed, 0)));
	});
}

// On its own, so that it goes on when remote access is switched off.
const VITE = join('node_modules', 'vite', 'bin', 'vite.js');
function start([program, ...args], options) {
	const child = spawn(process.execPath, [join(process.cwd(), program), ...args], { detached: true, stdio: ['ignore', 'inherit', 'inherit'], ...options });
	child.on('error', (cause) => {
		console.error('The chat didn’t start:', cause.message);
		missed = Math.min(missed, 0);
	});
	child.unref();
	return child;
}

/* ---------- servers of agents ---------- */

// One keeps its address for as long as it can, also when it's started again later.
async function findServers() {
	const now = await agentServers([site]);
	const keyOf = ({ folder, port }) => `${folder}:${port}`;
	const running = new Set(now.map(keyOf));
	servers = now.map((server) => {
		const key = keyOf(server);
		const all = Object.keys(slots);
		const host = all.find((host) => slots[host] === key) ?? all.find((host) => !slots[host]) ?? all.find((host) => !running.has(slots[host])) ?? null;
		if (host) slots[host] = key;
		return { ...server, host };
	});
}

// Only forward to loopback servers selected here. The Worker cannot supply a port or IP.
const find = (host) => hosts[host].kind === 'chat' ? home : servers.find((server) => server.host === host);
const findShared = (share) => servers.find((server) => server.port === share.port && (share.preview ? canPreview(share, server) : server.folder === share.folder));
const link = connect(config, find, undefined, findShared);

/* ---------- staying awake ---------- */

// Only against falling asleep by itself: the screen still goes dark, and they can still send it to sleep.
// It ends with this process, however that ends.
let awake = false;
function stayAwake() {
	const holding = spawn('/usr/bin/caffeinate', ['-i', '-w', String(process.pid)], { stdio: 'ignore' });
	holding.on('spawn', () => (awake = true));
	holding.on('error', (cause) => console.error('Couldn’t keep the computer awake:', cause.message));
	holding.on('close', () => {
		awake = false;
		setTimeout(stayAwake, 5000);
	});
}

/* ---------- all of it ---------- */

function end() {
	link.close();
	process.exit(0);
}
process.on('SIGTERM', end).on('SIGINT', end);
stayAwake();

for (;;) {
	await Promise.all([findChat(), findServers()]).catch((cause) => console.error(cause));
	await store(STATUS, { at: Date.now(), connected: link.connected, problem: link.problem, servers, slots, awake }).catch((cause) => console.error(cause.message));
	const resting = home && link.connected && Date.now() - link.used > LATELY;
	await new Promise((done) => setTimeout(done, resting ? RESTING : EVERY));
}
