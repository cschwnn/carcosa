import { error, json } from '@sveltejs/kit';
import { onlyLocal, onlyOwnPage } from '#lib/server/local.js';
import { stopServer } from '#lib/server/remote/agents.js';
import { PERMISSIONS, replaceKey, UPGRADE_PERMISSIONS, setUp } from '#lib/server/remote/cloudflare.js';
import { CONFIG, load, STATUS } from '#lib/server/remote/config.js';
import { atLogin, isOn, startsAtLogin, turn } from '#lib/server/remote/launchd.js';

const STALE = 20_000; // ms without news from keeper.js
const FAREWELL = 700; // ms for the last answer to get out through the tunnel
const NOTICE = 2000; // ms a look of keeper.js can take
let doing = ''; // the step of a setup in progress
const stopped = new Map(); // "port folder" → when. keeper.js may take a moment to notice
let last = Promise.resolve(); // the last switch, so that two never cross

const fromOutside = (request) => request.headers.has('x-local-chat-remote'); // see gateway.js

async function state(request) {
	const [config, on, login, status] = await Promise.all([load(CONFIG), isOn(), startsAtLogin(), load(STATUS).catch(() => null)]);
	const outside = fromOutside(request);
	if (!config) return { ready: false, outside, doing, permissions: PERMISSIONS };
	const fresh = on && status && Date.now() - status.at < STALE && (!config.relay || status.transport === 'websocket');
	const host = Object.keys(config.hosts).find((host) => config.hosts[host].kind === 'chat');
	return {
		ready: true,
		outside,
		doing,
		upgrade: !config.relay && !outside,
		permissions: outside ? [] : UPGRADE_PERMISSIONS,
		transport: config.relay ? 'websocket' : 'quic',
		on,
		login,
		connected: Boolean(fresh && status.connected),
		awake: Boolean(fresh && status.awake),
		problem: fresh ? status.problem : '',
		email: config.email,
		url: `https://${host}`,
		servers: fresh ? status.servers.filter(({ port, folder }) => !(status.at < stopped.get(`${port} ${folder}`) + NOTICE)).map(({ port, name, folder, host }) => ({ port, name, folder, url: host && `https://${host}` })) : []
	};
}

// Whether the chat can be reached from outside, and the servers agents have started.
export async function GET({ request, url }) {
	onlyLocal(url);
	return json(await state(request), { headers: { 'cache-control': 'no-store' } });
}

// Sets it up, once, or gives it another key. The token goes to Cloudflare and isn't kept.
export async function POST({ request, url }) {
	onlyOwnPage(request, url);
	if (fromOutside(request)) error(403, 'This only works on the computer itself.');
	const { token, email, upgrade, rekey } = await request.json();
	if (typeof token !== 'string' || !/^[\w-]{20,200}$/.test(token.trim())) error(400, 'That doesn’t look like a token.');
	const previous = await load(CONFIG);
	if (rekey === true) {
		if (!previous?.relay) error(409, 'There’s no key to replace yet. Refresh the page.');
	} else if (upgrade === true) {
		if (!previous || previous.relay) error(409, 'No tunnel to upgrade. Refresh the page.');
	} else {
		if (previous) error(409, 'It’s set up already.');
		if (typeof email !== 'string' || !/^[^\s@*]+@[^\s@*]+\.[^\s@*]+$/.test(email.trim())) error(400, 'That doesn’t look like an email address.');
	}
	if (doing) error(409, 'It’s being set up already.');
	doing = 'Starting';
	try {
		await last;
		if (rekey === true) {
			const on = await isOn();
			let off = false;
			const cut = async () => on && ((off = true), await turn(false));
			try {
				await replaceKey({ token: token.trim(), config: previous, cut, tell: (text) => (doing = text) });
			} finally {
				if (off) {
					doing = 'Connecting again';
					await turn(true);
				}
			}
			return json({ ...(await state(request)), doing: '' });
		}
		await setUp({ token: token.trim(), email: previous?.email ?? email.trim(), previous, site: Number(url.port || 80), tell: (text) => (doing = text) });
		// Respect both switches. Only restart a running job on an upgrade.
		if (!previous || (await isOn())) {
			doing = 'Starting WebSocket';
			if (previous) await turn(false);
			await turn(true);
		}
	} catch (cause) {
		error(502, cause.message);
	} finally {
		doing = '';
	}
	return json(await state(request));
}

// Switches it on or off, now or for the next logins.
export async function PUT({ request, url }) {
	onlyOwnPage(request, url);
	const { on, login } = await request.json();
	if (![on, login].every((value) => value === undefined || typeof value === 'boolean')) error(400, 'That can’t be switched.');
	if (!(await load(CONFIG))) error(409, 'It isn’t set up yet.');
	if (doing) error(409, 'Wait for setup to finish.');
	if (on === false && fromOutside(request)) {
		setTimeout(() => turn(false).catch((cause) => console.error('[remote]', cause)), FAREWELL); // the answer still goes through it
		return json({ ...(await state(request)), on: false, connected: false, servers: [] });
	}
	const work = last.then(async () => {
		if (login !== undefined) await atLogin(login);
		if (on !== undefined) await turn(on);
	});
	last = work.catch(() => {});
	await work.catch((cause) => {
		console.error('[remote]', cause);
		error(502, cause.message);
	});
	return json(await state(request));
}

// Stops one of the servers agents have started. Also from outside: whoever gets here can use the chat for that anyway.
export async function DELETE({ request, url }) {
	onlyOwnPage(request, url);
	const { port, folder } = await request.json();
	if (!Number.isInteger(port) || port < 1 || port > 65535 || typeof folder !== 'string') error(400, 'That isn’t a server.');
	if ([Number(url.port || 80), (await load(CONFIG))?.site].includes(port)) error(400, 'That’s the chat itself.');
	await stopServer({ port, folder }).catch((cause) => error(502, cause.message));
	stopped.set(`${port} ${folder}`, Date.now());
	return json(await state(request));
}
