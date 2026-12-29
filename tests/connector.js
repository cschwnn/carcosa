import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { homedir } from 'node:os';
import { connect } from '../src/lib/server/remote/connector.js';
import { PING, PONG, unpack } from '../src/lib/server/remote/wire.js';
import { share, shared, unshare } from '../src/lib/server/remote/friend.js';
import { stopServer } from '../src/lib/server/remote/agents.js';
import { SCRIPT } from '../src/lib/server/view/dress.js';
import { until } from './standin.js';

assert.match(homedir(), /^\/(private\/)?tmp\/carcosa-[\w-]+$/);

const page = createServer((request, response) => {
	response.writeHead(200, { 'content-type': 'text/html', 'x-frame-options': 'DENY', 'content-security-policy': "default-src 'none'" });
	response.end(`<head></head>${request.headers['x-remote-token'] ?? 'no token'}${request.url === SCRIPT ? 'its own' : ''}`);
});
page.listen(0, '127.0.0.1');
await once(page, 'listening');

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const issuer = 'https://team.example';
const asked = [];
globalThis.fetch = async (url) => {
	asked.push(String(url));
	return Response.json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k' }] });
};
const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
function token(aud) {
	const now = Math.floor(Date.now() / 1000);
	const said = `${part({ alg: 'RS256', kid: 'k' })}.${part({ iss: issuer, aud: [aud], exp: now + 60, iat: now, email: 'me@example.com' })}`;
	return `${said}.${sign('RSA-SHA256', Buffer.from(said), privateKey).toString('base64url')}`;
}

const CHAT = 'chat.example.com';
const SITE = 'one.example.com';
const config = { issuer, email: 'me@example.com', relay: { host: 'relay.example', key: 'x' }, hosts: { [CHAT]: { kind: 'chat', aud: 'a' }, [SITE]: { kind: 'agent', aud: 'b' } } };
const FRIEND = 'friend.example.com';
config.friend = FRIEND;
const heard = new Map();
const link = {
	readyState: 1,
	send(data) {
		if (data === PING) return queueMicrotask(() => link.onmessage?.({ data: PONG }));
		const { id, type, value, ...more } = unpack(typeof data === 'string' ? data : data.buffer);
		const mine = heard.get(id);
		if (type === 'head') mine.head = { status: more.status, headers: Object.fromEntries(more.headers) };
		if (type === 'data') mine.body += typeof value === 'string' ? value : new TextDecoder().decode(value);
		if (['end', 'error'].includes(type)) mine.over = type;
	},
	close() {},
	terminate() {}
};
const state = connect(config, (host) => (host === SITE ? { address: '127.0.0.1', port: page.address().port } : null), () => link, (one) => (one.port === 3000 ? { address: '127.0.0.1', port: page.address().port, carcosa: false } : null));
await until(() => link.onopen);
link.onopen();
await until(() => state.connected);

let last = 0;
async function get(path, headers = {}) {
	const id = ++last;
	heard.set(id, { body: '' });
	link.onmessage({ data: JSON.stringify({ id, type: 'open', method: 'GET', path, headers: { 'x-remote-host': SITE, 'x-remote-token': token('b'), 'accept-encoding': 'gzip', ...headers } }) });
	link.onmessage({ data: JSON.stringify({ id, type: 'credit', count: 8 }) });
	const { head, body, over } = await until(() => heard.get(id).over && heard.get(id));
	assert.equal(over, 'end');
	return { ...head, body };
}
const TAG = `<script src="${SCRIPT}"></script>`;
const frame = { 'sec-fetch-dest': 'iframe', 'sec-fetch-mode': 'navigate', 'sec-fetch-site': 'same-site' };

const framed = await get('/', frame);
assert.equal(framed.body, `<head>${TAG}</head>no token`);
assert.equal(framed.headers['content-security-policy'], `frame-ancestors https://${CHAT}`);
assert.equal(framed.headers['x-frame-options'], undefined);
assert.equal(framed.headers['content-encoding'], undefined);

const plain = await get('/', { 'sec-fetch-dest': 'document', 'accept-encoding': 'identity' });
assert.equal(plain.body, '<head></head>no token');
assert.equal(plain.headers['x-frame-options'], 'DENY');

assert.match((await get(SCRIPT, { 'sec-fetch-site': 'same-origin' })).body, /carcosa/);
for (const path of ['/', SCRIPT]) for (const bad of ['', token('a')]) assert.equal((await get(path, { ...frame, 'x-remote-token': bad })).status, 403);
assert.deepEqual(new Set(asked), new Set([`${issuer}/cdn-cgi/access/certs`]));

await share({ port: 3000, folder: '/app', hours: 1 });
const { secret } = await shared();
const visit = { 'x-remote-host': FRIEND, 'x-remote-token': undefined, cookie: `__Host-carcosa-friend=${secret}` };
const seen = await get('/', { ...frame, ...visit, 'sec-fetch-site': 'same-origin', 'accept-encoding': 'identity' });
assert.equal(seen.body, '<head></head>no token');
assert.equal(seen.headers['x-frame-options'], 'DENY');
assert.ok(!JSON.stringify(seen).includes(CHAT));
assert.match((await get(SCRIPT, { ...visit, 'accept-encoding': 'identity' })).body, /its own$/);
await stopServer({ port: 3001, folder: '/app' });
assert.ok(await shared());
await stopServer({ port: 3000, folder: '/app' });
assert.equal(await shared(), null);
assert.equal((await get('/', visit)).status, 403);
await unshare();

await share({ chat: true, providers: ['claude'], port: 3000, folder: '/app', servers: true, hours: 1 });
const preview = await shared();
const previewVisit = { 'x-remote-host': FRIEND, cookie: `__Host-carcosa-friend=${preview.secret}; __Host-carcosa-preview=3000`, referer: `https://${FRIEND}/friend`, 'sec-fetch-site': 'same-origin', 'accept-encoding': 'identity' };
const shown = await get('/', { ...frame, ...previewVisit });
assert.equal(shown.body, `<head>${TAG}</head>no token`);
assert.equal(shown.headers['content-security-policy'], `frame-ancestors https://${FRIEND}`);
assert.equal(shown.headers['x-frame-options'], undefined);
assert.match((await get(SCRIPT, { ...previewVisit, referer: `https://${FRIEND}/` })).body, /carcosa/);
await unshare();
assert.equal((await get('/', { ...frame, ...previewVisit })).status, 403);

state.close();
process.exit(0);
