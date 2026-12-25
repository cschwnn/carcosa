// Run by launchd while remote access is on. It keeps three things going: the gateway, the tunnel to it, and the
// chat's own server if nobody else has started that. It keeps the computer awake for that long, and also finds the servers agents have started and gives each an address.

import { execFile, spawn } from 'node:child_process';
import { stat, truncate } from 'node:fs/promises';
import net from 'node:net';
import { join } from 'node:path';
import { agentServers } from './agents.js';
import { CLOUDFLARED, CONFIG, load, LOG, STATUS, store } from './config.js';
import { gateway } from './gateway.js';
import { connect } from './connector.js';

const EVERY = 4000; // ms
const config = await load(CONFIG);
if (!config) throw new Error('Remote access isn’t set up.');
const { port, site, hosts } = config;
const metrics = config.relay ? null : port + 1;
if ((await stat(LOG).catch(() => null))?.size > 5_000_000) await truncate(LOG); // launchd only ever adds to it

const kept = (await load(STATUS).catch(() => null))?.slots ?? {};
const slots = Object.fromEntries(Object.keys(hosts).filter((host) => hosts[host].kind === 'server').map((host) => [host, kept[host] ?? null]));
let servers = []; // each with the `host` it has, or null if there are none left
let home = null; // where the chat answers

const reach = (address, port) =>
	new Promise((resolve) => {
		const socket = net.connect({ host: address, port, timeout: 1500 });
		const end = (found) => (socket.destroy(), resolve(found));
		socket.on('connect', () => end({ address, port })).on('error', () => end(null)).on('timeout', () => end(null));
	});

/* ---------- the chat ---------- */

let missed = 0;
async function findChat() {
	home = (await reach('::1', site)) ?? (await reach('127.0.0.1', site));
	missed = home ? 0 : missed + 1;
	if (missed !== 2) return; // it may just be restarting, or take a while to start
	console.log('Starting the chat.');
	// Built first, which takes a second or two. The development server sends well over a hundred files, one wave after
	// another, and from outside that means seconds of waiting. It's only for when the chat can't be built, so that it can still be reached.
	const at = ['--port', String(site), '--strictPort'];
	vite(['build', '--logLevel', 'warn'], { timeout: 120_000 }).on('exit', (code) => {
		if (code !== 0) console.error('The chat couldn’t be built. Starting the development server instead.');
		vite(code === 0 ? ['preview', ...at] : ['dev', ...at]).on('exit', () => (missed = Math.min(missed, 0)));
	});
}

// On its own, so that it goes on when remote access is switched off.
function vite(args, options) {
	const child = spawn(process.execPath, [join(process.cwd(), 'node_modules', 'vite', 'bin', 'vite.js'), ...args], { detached: true, stdio: ['ignore', 'inherit', 'inherit'], ...options });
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
	const now = await agentServers([port, metrics, site]);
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
let link;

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
		if (!ending) setTimeout(stayAwake, 5000);
	});
}

/* ---------- older installations, until the Workers are upgraded ---------- */

let tunnel;
let problem = '';
let tries = 0;
let ending = false;
function dig() {
	// The key goes in through the environment, because anyone on this computer can see arguments.
	// Workers only come through over QUIC. Left to itself, it would settle for something else after a while and stay there.
	tunnel = spawn(CLOUDFLARED, ['tunnel', '--no-autoupdate', '--protocol', 'quic', '--grace-period', '1s', '--metrics', `127.0.0.1:${metrics}`, 'run'], {
		env: { HOME: process.env.HOME, PATH: process.env.PATH, TUNNEL_TOKEN: config.token },
		stdio: ['ignore', 'ignore', 'pipe']
	});
	tunnel.stderr.setEncoding('utf8').on('data', (text) => {
		for (const line of text.split('\n')) {
			if (!/ (ERR|FTL) |not valid|unauthorized/i.test(line)) continue;
			problem = /token is not valid|unauthorized|tunnel not found/i.test(line) ? 'Cloudflare doesn’t know this tunnel any more.' : 'The tunnel can’t reach Cloudflare. A VPN or this network may block it. It keeps trying.';
			console.error('[cloudflared]', line.trim().slice(0, 300));
		}
	});
	tunnel.on('error', () => (problem = 'cloudflared didn’t start.'));
	tunnel.on('close', () => !ending && setTimeout(dig, Math.min(60_000, 2000 * 2 ** tries++)));
}

const connected = () =>
	fetch(`http://127.0.0.1:${metrics}/ready`, { signal: AbortSignal.timeout(1500) }).then(
		(response) => (response.body?.cancel(), response.ok),
		() => false
	);

/* ---------- all of it ---------- */

// Only leaves once the tunnel is gone, or the next one would find its port taken.
function end() {
	if (ending) return;
	ending = true;
	link?.close();
	if (!tunnel?.pid || tunnel.exitCode !== null || tunnel.signalCode) process.exit(0);
	tunnel.on('close', () => process.exit(0));
	tunnel.kill();
	setTimeout(() => tunnel.kill('SIGKILL'), 2500);
}
process.on('SIGTERM', end).on('SIGINT', end);
stayAwake();

if (config.relay) {
	link = connect(config, find);
} else {
	const door = gateway(config, find);
	door.on('error', (cause) => {
		console.error('The gateway didn’t start:', cause.message);
		process.exit(1); // launchd tries again
	});
	// Clean up only the older connector on this installation.
	execFile('/usr/bin/pkill', ['-KILL', '-f', `^${CLOUDFLARED} `], () => door.listen(port, '127.0.0.1', dig));
}

for (;;) {
	await Promise.all([findChat(), findServers()]).catch((cause) => console.error(cause));
	const up = link ? link.connected : await connected();
	if (up) [problem, tries] = ['', 0];
	await store(STATUS, { at: Date.now(), connected: up, problem: link?.problem ?? problem, servers, slots, awake, transport: link ? 'websocket' : 'quic' }).catch((cause) => console.error(cause.message));
	await new Promise((done) => setTimeout(done, EVERY));
}
