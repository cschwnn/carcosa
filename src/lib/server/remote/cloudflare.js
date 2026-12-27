// Sets up remote access in the person's own Cloudflare account, with a token they make for it. The token is
// used for this once and not kept. If a step fails, everything made until then is taken away again.

import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CONFIG, store } from '../settings/remote.js';
import { accepts, checkLink, refuses } from './connector.js';

const API = 'https://api.cloudflare.com/client/v4';
const SERVERS = 6;
const COMPATIBLE = '2026-07-01';
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

/** What the token has to be allowed to do, as Cloudflare calls it. */
export const PERMISSIONS = [
	{ name: 'Workers Scripts', type: 'Edit', key: 'workers_scripts' },
	{ name: 'Access: Apps and Policies', type: 'Edit', key: 'access' },
	{ name: 'Access: Organizations, Identity Providers, and Groups', type: 'Edit', key: 'access_acct' }
];

export const KEY_PERMISSIONS = PERMISSIONS.slice(0, 1);

async function upload(main, bindings, migrations) {
	const form = new FormData();
	const metadata = { main_module: main, compatibility_date: COMPATIBLE, bindings, migrations };
	form.set('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
	for (const file of main === 'relay.js' ? [main, 'wire.js'] : [main]) {
		const source = await readFile(join(process.cwd(), 'src/lib/server/remote', file), 'utf8');
		form.set(file, new Blob([source], { type: 'application/javascript+module' }), file);
	}
	return form;
}

const address = (host) => ({ type: 'plain_text', name: 'ADDRESS', text: host });
const binding = { type: 'durable_object_namespace', name: 'LINK', class_name: 'Link' };

// Asks Cloudflare's API, with the person's token.
const caller = (token, fetch) =>
	async function call(method, path, body) {
		const form = body instanceof FormData;
		const response = await fetch(API + path, {
			method,
			headers: { authorization: `Bearer ${token}`, ...(body && !form && { 'content-type': 'application/json' }) },
			body: form ? body : body && JSON.stringify(body),
			redirect: 'error', signal: AbortSignal.timeout(30_000)
		}).catch(() => {
			throw new Error('Cloudflare didn’t answer. Check the connection and try again.');
		});
		const said = await response.json().catch(() => null);
		if (response.ok && said?.success !== false) return said?.result;
		const why = (said?.errors?.map(({ message }) => message).join(' ') || `it answered ${response.status}`).replaceAll(token, '[redacted]');
		throw Object.assign(new Error(why), { status: response.status });
	};

const relayBindings = ({ host, key }, hosts, friend) => [
	binding,
	address(host),
	{ type: 'plain_text', name: 'HOSTS', text: Object.keys(hosts).join(',') },
	{ type: 'plain_text', name: 'FRIEND', text: friend },
	{ type: 'secret_text', name: 'KEY', text: key }
];

const friendForm = (host, relayName) => upload('friend-worker.js', [address(host), { ...binding, script_name: relayName }]);

async function answersFriends(host, fetch, pause) {
	for (let n = 0; n < 30; n++) {
		if (n) await wait(pause);
		const response = await fetch(`https://${host}/`, { redirect: 'manual', signal: AbortSignal.timeout(8000) }).catch(() => null);
		response?.body?.cancel().catch(() => {});
		if (response?.status === 403 && response.headers.get('x-carcosa') === 'friend') return;
	}
	throw new Error('The address for friends doesn’t answer yet. Try again in a few minutes.');
}

async function ownRelay(call, at, host) {
	const script = `${at}/workers/scripts/${host.split('.')[0]}`;
	const { bindings } = await call('GET', `${script}/settings`).catch((cause) => {
		throw new Error(cause.status === 404 ? 'This token is for another account.' : `Couldn’t look at the connection’s Worker: ${cause.message}`);
	});
	if (!bindings?.some(({ name, text }) => name === 'ADDRESS' && text === host)) throw new Error('The connection’s Worker has changed. It doesn’t have this address.');
	return script;
}

async function accountOf(call) {
	const accounts = await call('GET', '/accounts?per_page=50');
	if (!accounts?.length) throw new Error('This token doesn’t belong to an account. Make it with the link above.');
	if (accounts.length > 1) throw new Error('This token is good for more than one account. Limit it to the one you want to use.');
	return `/accounts/${accounts[0].id}`;
}

/**
 * Gives the connection another key, and makes sure the one before doesn't work any more. The new one is stored as soon as
 * Cloudflare has it, whatever happens then. If that goes wrong halfway, doing it once more puts it right.
 * `cut` is called when the token is good, to end the connection that would keep coming back with the old key.
 */
export async function replaceKey({ token, config, tell = () => {}, cut, fetch = globalThis.fetch, works = accepts, rejected = refuses, pause = 2000 }) {
	const call = caller(token, fetch);
	const { host, key: before } = config.relay;
	tell('Checking the token');
	const script = await ownRelay(call, await accountOf(call), host);

	await cut?.();
	tell('Replacing the key');
	const relay = { host, key: randomBytes(32).toString('base64url') };
	const refused = await call('PUT', `${script}/secrets`, { name: 'KEY', text: relay.key, type: 'secret_text' }).then(() => null, (cause) => cause);
	// Without an answer it may have the new one or not, so that has to be tried.
	if ([401, 403].includes(refused?.status)) throw new Error('This token may not change Workers. It needs Workers Scripts: Edit.');
	if (refused && (refused.status || !(await works(relay)))) throw refused;
	await store(CONFIG, { ...config, relay });

	tell('Checking that the old key is refused');
	for (let n = 0; n < 20; n++) {
		if (n) await wait(pause);
		if ((await works(relay)) === true && (await rejected({ host, key: before })) === true) return;
	}
	throw new Error('Cloudflare has the new key, but the old one may still work. Replace it once more in a few minutes.');
}

export async function addFriend({ token, config, tell = () => {}, cut, fetch = globalThis.fetch, works = accepts, pause = 2000 }) {
	const call = caller(token, fetch);
	const { relay, hosts } = config;
	tell('Checking the token');
	const at = await accountOf(call);
	const script = await ownRelay(call, at, relay.host);
	const [relayName, ...domain] = relay.host.split('.');
	const chat = Object.keys(hosts).find((host) => hosts[host].kind === 'chat');
	const name = `${chat.split('.')[0]}-friend`;
	const friend = [name, ...domain].join('.');
	const path = `${at}/workers/scripts/${name}`;

	await cut?.();
	tell('Updating the connection');
	await call('PUT', script, await upload('relay.js', relayBindings(relay, hosts, friend)));
	for (let n = 0; (await works(relay)) !== true; n++) {
		if (n >= 15) throw new Error('The connection doesn’t answer after the change. Try again in a few minutes.');
		await wait(pause);
	}
	tell('Adding the address for friends');
	try {
		await call('PUT', path, await friendForm(friend, relayName));
		await call('POST', `${path}/subdomain`, { enabled: true, previews_enabled: false });
		await answersFriends(friend, fetch, pause);
	} catch (cause) {
		const left = await call('DELETE', `${path}?force=true`).then(() => false, ({ status }) => status !== 404);
		throw left ? new Error(`${cause.message} Couldn’t remove the Worker ${name} again.`) : cause;
	}
	await store(CONFIG, { ...config, friend });
}

/** Only the local setup page supplies a management token. */
export async function setUp({ token, email, site, tell = () => {}, fetch = globalThis.fetch, probe = checkLink }) {
	const undo = [];
	const call = caller(token, fetch);
	const step = async (text, work, hint = '') => {
		tell(text);
		return work().catch((cause) => {
			const refused = [401, 403].includes(cause.status) ? ` The token may lack a permission.` : '';
			throw new Error(`${text}: ${cause.message}${/[.!?]$/.test(cause.message) ? '' : '.'}${refused}${hint && ` ${hint}`}`);
		});
	};

	let at, subdomain, issuer, name;
	const hosts = {};
	const scriptPath = (script) => `${at}/workers/scripts/${script}`;
	const enable = (path) => call('POST', path + '/subdomain', { enabled: true, previews_enabled: false });

	async function prepare() {
		at = await step('Checking the token', () => accountOf(call));

		const zeroTrust = 'Zero Trust has to be switched on in the account first. Its free plan is enough.';
		const team = await step('Looking for your sign-in page', () => call('GET', `${at}/access/organizations`), zeroTrust);
		if (!team?.auth_domain) throw new Error(zeroTrust);
		const logins = await step('Looking for a way to sign in', () => call('GET', `${at}/access/identity_providers`));
		if (!logins?.length) await step('Adding sign-in by email', () => call('POST', `${at}/access/identity_providers`, { name: 'One-time PIN login', type: 'onetimepin', config: {} }));

		({ subdomain } = (await call('GET', `${at}/workers/subdomain`).catch(({ status }) => (status === 404 ? {} : Promise.reject(new Error('The token can’t see your Workers. It may lack a permission.'))))) ?? {});
		if (!subdomain) ({ subdomain } = await step('Picking an address', () => call('PUT', `${at}/workers/subdomain`, { subdomain: `chat-${randomBytes(4).toString('hex')}` })));

		issuer = new URL(team.auth_domain.includes('://') ? team.auth_domain : `https://${team.auth_domain}`).origin;
		name = `local-chat-${randomBytes(4).toString('hex')}`;
		for (let i = 0; i <= SERVERS; i++) {
			const script = i ? `${name}-${i}` : name;
			const host = `${script}.${subdomain}.workers.dev`;
			const text = `Protecting addresses, ${i + 1} of ${SERVERS + 1}`;
			const app = await step(text, () =>
				call('POST', `${at}/access/apps`, {
					type: 'self_hosted',
					name: i ? `Local chat, server ${i}` : 'Local chat',
					domain: host,
					session_duration: '24h',
					app_launcher_visible: false,
					http_only_cookie_attribute: true,
					same_site_cookie_attribute: 'lax',
					policies: [{ name: 'Only me', decision: 'allow', precedence: 1, include: [{ email: { email } }] }]
				})
			);
			undo.push(() => call('DELETE', `${at}/access/apps/${app.id}`));
			if (!app.aud) throw new Error('Cloudflare didn’t say how to recognise its sign-in.');
			hosts[host] = { aud: app.aud, kind: i ? 'server' : 'chat' };
		}
	}

	try {
		await prepare();

		const relayName = `${name}-link-${randomBytes(4).toString('hex')}`;
		const relay = { host: `${relayName}.${subdomain}.workers.dev`, key: randomBytes(32).toString('base64url') };
		const relayPath = scriptPath(relayName);
		const friend = `${name}-friend.${subdomain}.workers.dev`;
		await step('Creating the WebSocket connection', async () => {
			const form = await upload('relay.js', relayBindings(relay, hosts, friend), { new_tag: 'v1', new_sqlite_classes: ['Link'] });
			await call('PUT', relayPath, form);
			undo.push(() => call('DELETE', relayPath + '?force=true'));
			await enable(relayPath);
		});
		await step('Testing WebSocket on port 443 for 25 seconds', async () => {
			for (let i = 0; ; i++) {
				try { await probe(relay); return; } catch (error) {
					if (error.unstable || i >= 7) throw error;
					await wait(2000);
				}
			}
		});

		await step('Adding the address for friends', async () => {
			const path = scriptPath(friend.split('.')[0]);
			await call('PUT', path, await friendForm(friend, relayName));
			undo.push(() => call('DELETE', path + '?force=true'));
			await enable(path);
		});

		// Move the chat last.
		const ordered = Object.keys(hosts).sort((a, b) => Number(hosts[a].kind === 'chat') - Number(hosts[b].kind === 'chat'));
		for (const [i, host] of ordered.entries()) {
			const path = scriptPath(host.split('.')[0]);
			await step(`Connecting addresses, ${i + 1} of ${ordered.length}`, async () => {
				const form = await upload('worker.js', [address(host), { ...binding, script_name: relayName }]);
				await call('PUT', path, form);
				undo.push(() => call('DELETE', path + '?force=true'));
				await enable(path);
			});
		}
		tell('Checking that nobody else gets in');
		await Promise.all([answersFriends(friend, fetch, 3000), ...ordered.map((host) => guarded(host, issuer, fetch))]);
		await store(CONFIG, { issuer, email, site, relay, hosts, made: name, friend });
	} catch (cause) {
		if (undo.length) tell('That didn’t work. Cleaning up');
		let left = 0;
		for (const step of undo.reverse()) await step().catch(() => left++);
		throw left ? new Error(`${cause.message} Couldn’t fully roll back the Cloudflare changes. Check the local-chat Workers.`) : cause;
	}
}

// A new address takes a while to work everywhere. It's only good once a stranger is sent to the sign-in page.
async function guarded(host, issuer, fetch) {
	for (let n = 0; n < 30; n++) {
		const response = await fetch(`https://${host}/`, { redirect: 'manual', signal: AbortSignal.timeout(8000) }).catch(() => null);
		response?.body?.cancel().catch(() => {});
		if (response?.headers.get('location')?.startsWith(`${issuer}/`)) return;
		if (response?.ok) throw new Error('One of the addresses was open to everybody.');
		await wait(3000);
	}
	throw new Error('Cloudflare doesn’t ask for a sign-in at the new addresses yet. Try again in a few minutes.');
}
