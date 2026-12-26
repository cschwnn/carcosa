// Launched by security.test.js with an isolated home, never against a running chat.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { readFile, stat, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { handle } from '../src/hooks.server.js';
import { codeFile, newCode, prepareRuntime, signIn, socketFor } from '../src/lib/server/access.js';
import { serveKeeper } from '../src/lib/server/remote/socket.js';
import { catalog } from '../src/lib/server/agents/index.js';
import { addServer, choose } from '../src/lib/server/settings/agents.js';
import { store, renew, find, expireTemporary } from '../src/lib/server/files.js';
import { replaceKey } from '../src/lib/server/remote/cloudflare.js';

assert.match(homedir(), /^\/tmp\/carcosa-[\w-]+$/);
assert.equal(tmpdir(), homedir());
assert.equal(process.env.CHAT_REMOTE, join(homedir(), 'remote'));
prepareRuntime();
const code = 'x'.repeat(32);
await writeFile(codeFile, code, { mode: 0o600 });
await utimes(codeFile, 0, 0);
assert.equal(signIn(code), null);
await utimes(codeFile, new Date(), new Date());
assert.equal(signIn('wrong'), null);
const token = signIn(code);
assert.ok(token);
assert.equal(signIn(code), null);
assert.equal(signIn(await newCode()), token);
const url = new URL('http://localhost:5173/api/chats');
const check = (headers) => handle({
	event: { request: new Request(url, { headers }), url, route: { id: '/api/chats' } },
	resolve: () => new Response('ok')
});
const authorization = 'Bearer ' + token;
assert.equal((await check({})).status, 401);
assert.equal((await check({ 'x-local-chat-remote': '1' })).status, 401);
assert.equal((await check({ authorization })).status, 200);
assert.equal((await check({ authorization, 'sec-fetch-site': 'same-site' })).status, 403);
await assert.rejects(check({ authorization, origin: 'http://localhost:3000' }), { status: 403 });

const tcp = createServer((_req, res) => res.end('different service'));
serveKeeper({
	httpServer: tcp,
	middlewares: async (req, res) => res.end(await (await check(req.headers)).text())
});
tcp.listen(0, '127.0.0.1');
await once(tcp, 'listening');
const port = tcp.address().port;
const local = 'http://127.0.0.1:' + port;
try {
	assert.equal(await (await fetch(local, { unix: socketFor(port) })).text(), 'ok');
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
