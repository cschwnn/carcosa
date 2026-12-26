// Launched by security.test.js with an isolated home, never against a running chat.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { readFile, stat, utimes } from 'node:fs/promises';
import { join } from 'node:path';
import { handle } from '../src/hooks.server.js';
import { prepareRuntime, socketFor } from '../src/lib/server/runtime.js';
import { serveKeeper } from '../src/lib/server/remote/socket.js';
import { catalog } from '../src/lib/server/agents/index.js';
import { addServer, choose } from '../src/lib/server/settings/agents.js';
import { store, renew, find, expireTemporary } from '../src/lib/server/files.js';
import { replaceKey } from '../src/lib/server/remote/cloudflare.js';

assert.match(homedir(), /^\/tmp\/carcosa-[\w-]+$/);
assert.equal(tmpdir(), homedir());
assert.equal(process.env.CHAT_REMOTE, join(homedir(), 'remote'));
prepareRuntime();
const check = (headers, { path = '/api/chats', id = path, method = 'GET', at = 'http://localhost:5173' } = {}) => {
	const url = new URL(path, at);
	return handle({
		event: { request: new Request(url, { headers, method }), url, route: { id } },
		resolve: () => new Response('ok')
	});
};
const own = { 'sec-fetch-site': 'same-origin', origin: 'http://localhost:5173' };
assert.equal((await check({})).status, 200);
assert.equal((await check({ 'sec-fetch-site': 'same-origin' })).status, 200);
assert.equal((await check(own, { method: 'POST' })).status, 200);
for (const site of ['same-site', 'cross-site']) {
	const foreign = { 'sec-fetch-site': site };
	assert.equal((await check(foreign)).status, 403);
	assert.equal((await check({ ...foreign, 'sec-fetch-mode': 'navigate' })).status, 403);
	assert.equal((await check(foreign, { path: '/api/files/1', id: '/api/files/[id]' })).status, 403);
	assert.equal((await check(foreign, { path: '/__data.json', id: '/(chat)' })).status, 403);
	const visit = await check({ ...foreign, 'sec-fetch-mode': 'navigate' }, { path: '/', id: '/(chat)' });
	assert.equal(visit.status, 200);
	assert.equal(visit.headers.get('x-frame-options'), 'DENY');
}
for (const origin of ['http://localhost:3000', 'http://127.0.0.1:5173', 'https://evil.example', 'null']) {
	await assert.rejects(async () => check({ origin }), { status: 403 });
	await assert.rejects(async () => check({ origin }, { method: 'POST' }), { status: 403 });
}
await assert.rejects(async () => check({}, { method: 'DELETE' }), { status: 403 });
await assert.rejects(async () => check({}, { at: 'http://evil.example:5173' }), { status: 403 });

const tcp = createServer((_req, res) => res.end('different service'));
serveKeeper({
	httpServer: tcp,
	middlewares: (req, res) => res.end(`remote ${req.headers['x-local-chat-remote']}`)
});
tcp.listen(0, '127.0.0.1');
await once(tcp, 'listening');
const port = tcp.address().port;
const local = 'http://127.0.0.1:' + port;
try {
	assert.equal(await (await fetch(local, { unix: socketFor(port) })).text(), 'remote 1');
	assert.equal(await (await fetch(local)).text(), 'different service');
} finally {
	tcp.close();
}

const copy = (temporary) => store(new File(['hello'], 'doc.txt'), temporary);
const stale = await copy(true);
const active = await copy(true);
const kept = await copy(false);
for (const { id } of [stale, active]) await utimes(join(tmpdir(), 'local-chat-files', id), 0, 0);
await renew([active.id]);
await expireTemporary();
assert.equal(await find(stale.id), null);
assert.ok(await find(active.id));
assert.ok(await find(kept.id));

const id = await addServer({ name: 'test', url: 'https://model.example/v1', key: 'private' });
await choose(id, false);
const requests = [];
globalThis.fetch = async (url, options) => {
	requests.push({ url, options });
	return Response.json({ data: [] });
};
const providers = await catalog();
assert.ok(providers.some((p) => p.id === id && !p.on));
assert.ok(!requests.some(({ url }) => url.includes('model.example')));
assert.ok(!requests.some(({ options }) => options.headers.authorization));

const host = 'relay.example';
const config = { relay: { host, key: 'old' } };
const mock = async (url) => {
	const result = url.includes('/accounts?') ? [{ id: 'account' }] : { bindings: [{ name: 'ADDRESS', text: host }] };
	return Response.json({ result });
};
const rotate = (rejected) => replaceKey({ config, token: 'test', fetch: mock, pause: 0, works: async () => true, rejected });
await assert.rejects(rotate(async () => null), /old one may still work/);
await rotate(async ({ key }) => key === 'old');
const file = join(process.env.CHAT_REMOTE, 'config.json');
assert.equal((await stat(file)).mode & 0o077, 0);
assert.notEqual(JSON.parse(await readFile(file)).relay.key, 'old');
