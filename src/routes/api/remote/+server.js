import { error, json } from '@sveltejs/kit';
import { hasFiveHours, lenders } from '#lib/server/friend-chat.js';
import { folderForFriend } from '#lib/server/friend-folder.js';
import { PARTS, spentBy } from '#lib/server/friend-limits.js';
import { onlyLocal, onlyOwnPage } from '#lib/server/local.js';
import { stopServer } from '#lib/server/remote/agents.js';
import { addFriend, KEY_PERMISSIONS, PERMISSIONS, replaceKey, setUp } from '#lib/server/remote/cloudflare.js';
import { HOURS, linkTo, share, shared, unshare } from '#lib/server/remote/friend.js';
import { CONFIG, load, STATUS } from '#lib/server/settings/remote.js';
import { atLogin, isOn, startsAtLogin, turn } from '#lib/server/remote/launchd.js';

const STALE = 20_000; // ms without news from keeper.js
const FAREWELL = 700; // ms for the last answer to get out
const NOTICE = 2000; // ms a look of keeper.js can take
let doing = ''; // the step of a setup in progress
const stopped = new Map(); // "port folder" → when. keeper.js may take a moment to notice
let last = Promise.resolve(); // the last switch, so that two never cross

const fromOutside = (request) => request.headers.has('x-local-chat-remote'); // see gateway.js

async function state(request) {
	const [config, on, login, status, given, lending] = await Promise.all([load(CONFIG), isOn(), startsAtLogin(), load(STATUS).catch(() => null), shared(), lenders()]);
	const outside = fromOutside(request);
	if (!config?.relay) return { ready: false, outside, doing, permissions: PERMISSIONS };
	const fresh = on && status && Date.now() - status.at < STALE;
	const host = Object.keys(config.hosts).find((host) => config.hosts[host].kind === 'chat');
	return {
		ready: true,
		outside,
		doing,
		permissions: outside ? [] : KEY_PERMISSIONS,
		on,
		login,
		connected: Boolean(fresh && status.connected),
		awake: Boolean(fresh && status.awake),
		problem: fresh ? status.problem : '',
		email: config.email,
		url: `https://${host}`,
		hours: HOURS,
		parts: PARTS,
		friends: Boolean(config.friend),
		lenders: lending,
		shared: config.friend && given ? { chat: given.chat === true, providers: given.providers, servers: given.servers === true, port: given.port, folder: given.folder, until: given.until, ...(given.most && { most: given.most, spent: await spentBy(given) }), url: linkTo(config.friend, given) } : null,
		servers: fresh ? status.servers.filter(({ port, folder }) => !(status.at < stopped.get(`${port} ${folder}`) + NOTICE)).map(({ port, name, folder, host, carcosa }) => ({ port, name, folder, carcosa, url: host && `https://${host}` })) : []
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
	const { token, email, rekey, friends } = await request.json();
	const change = rekey === true ? replaceKey : friends === true ? addFriend : null;
	if (typeof token !== 'string' || !/^[\w-]{20,200}$/.test(token.trim())) error(400, 'That doesn’t look like a token.');
	const previous = await load(CONFIG);
	if (change) {
		if (!previous?.relay) error(409, 'Remote access isn’t set up yet. Refresh the page.');
		if (change === addFriend && previous.friend) error(409, 'The address is there already. Refresh the page.');
	} else {
		if (previous?.relay) error(409, 'It’s set up already.');
		if (typeof email !== 'string' || !/^[^\s@*]+@[^\s@*]+\.[^\s@*]+$/.test(email.trim())) error(400, 'That doesn’t look like an email address.');
	}
	if (doing) error(409, 'It’s being set up already.');
	doing = 'Starting';
	try {
		await last;
		if (change) {
			const on = await isOn();
			let off = false;
			const cut = async () => on && ((off = true), await turn(false));
			try {
				await change({ token: token.trim(), config: previous, cut, tell: (text) => (doing = text) });
			} finally {
				if (off) {
					doing = 'Connecting again';
					await turn(true);
				}
			}
			return json({ ...(await state(request)), doing: '' });
		}
		await setUp({ token: token.trim(), email: email.trim(), site: Number(url.port || 80), tell: (text) => (doing = text) });
		doing = 'Starting WebSocket';
		await turn(true);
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
	if (on === false) await unshare();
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

export async function PATCH({ request, url }) {
	onlyOwnPage(request, url);
	const { chat, providers, files, servers: allowServers, most, port, folder, hours } = await request.json();
	if (hours === 0) await unshare();
	else {
		if (!HOURS.includes(hours)) error(400, 'A link can’t work that long.');
		const { friends, lenders = [], servers = [] } = await state(request);
		if (!friends) error(409, 'There’s no address for friends yet.');
		if (chat === true) {
			if (!Array.isArray(providers) || !providers.length || !providers.every((id) => lenders.some((one) => one.id === id))) error(400, 'Pick at least one of the models that are switched on.');
			if (allowServers !== undefined && typeof allowServers !== 'boolean') error(400, 'That can’t be switched.');
			if (files !== undefined && typeof files !== 'boolean') error(400, 'That can’t be switched.');
			if (most !== undefined && !PARTS.includes(most)) error(400, 'That isn’t a part of the limit to pick.');
			if (most && !(await hasFiveHours(providers))) error(409, 'Couldn’t look up the 5-hour limit, so it can’t be shared in part right now. Try again in a moment.');
			const made = (files || allowServers || providers.some((id) => lenders.find((one) => one.id === id)?.confines)) && (await folderForFriend().catch((cause) => {
				console.error('[remote]', cause);
				error(500, 'Couldn’t make a folder for this link.');
			}));
			await share({ chat: true, providers, hours, files: files === true || allowServers === true, servers: allowServers === true, ...(most && { most }), ...(made && { folder: made, made: true }) });
			return json(await state(request));
		}
		const server = servers.find((one) => one.port === port && one.folder === folder);
		if (!server) error(404, 'This server isn’t running any more.');
		if (server.carcosa) error(403, 'This is a copy of carcosa. Whoever opens it could use this computer as you.');
		if (server.carcosa !== false) error(409, 'Still checking this server. Try again in a moment.');
		await share({ port, folder, hours });
	}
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
