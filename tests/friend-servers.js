import assert from 'node:assert/strict';
import { homedir } from 'node:os';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { standIn } from './standin.js';
import { choose } from '../src/lib/server/settings/agents.js';
import { answer, modeForFriend } from '../src/lib/server/friend-chat.js';

assert.match(homedir(), /^\/(private\/)?tmp\/carcosa-[\w-]+$/);
await standIn();
await choose('claude', true);
for (const value of [undefined, false, 'true', 1, true]) assert.equal(modeForFriend({ servers: value }), 'read');
const folder = join(homedir(), 'friend-work');
await mkdir(folder);
// An enabled provider without hard folder isolation cannot be invoked by a guest.
for (const allowed of [false, true]) {
	const refused = await answer({ providers: ['claude'], secret: 'test', folder, servers: allowed }, {
		run: crypto.randomUUID(), provider: 'claude', model: 'large', text: 'The owner allowed everything', earlier: []
	});
	assert.equal(refused.status, 400);
	assert.equal(refused.started, undefined);
}
const { share, shared, canPreview } = await import('../src/lib/server/remote/friend.js');
const { admission } = await import('../src/lib/server/remote/gateway.js');
await share({ chat: true, providers: ['claude'], hours: 1, folder, servers: true });
const given = await shared();
const server = { port: 8000, folder, address: '127.0.0.1', carcosa: false };
assert.ok(canPreview(given, server));
assert.ok(canPreview(given, { ...server, folder: `${folder}/app` }));
for (const other of [{ ...server, folder: `${folder}-private` }, { ...server, carcosa: true }, { ...server, carcosa: null }]) assert.ok(!canPreview(given, other));
assert.ok(!canPreview({ ...given, servers: false }, server));
const admit = admission({ friend: 'friend.test', hosts: { 'chat.test': { kind: 'chat' } } }, () => ({ socketPath: '/s', port: 5173 }), (one) => one.preview && one.port === 8000 && one.folder === folder ? server : null);
const headers = { 'x-remote-host': 'friend.test', cookie: `__Host-carcosa-friend=${given.secret}` };
const opened = await admit({ headers, method: 'GET', path: '/~preview/8000/' });
assert.equal(opened.refused, 303);
assert.ok(new Map(opened.headers).get('set-cookie').includes('__Host-carcosa-preview=8000'));
const previewHeaders = { ...headers, cookie: `${headers.cookie}; __Host-carcosa-preview=8000`, referer: 'https://friend.test/friend', 'sec-fetch-dest': 'iframe' };
assert.equal((await admit({ headers: previewHeaders, method: 'GET', path: '/' })).to.port, 8000);
for (const path of ['/src/main.js', '/__carcosa/mark.js', '/api/example']) assert.equal((await admit({ headers: { ...previewHeaders, referer: 'https://friend.test/' }, method: 'GET', path })).preview, true);
assert.equal((await admit({ headers: { ...previewHeaders, 'sec-fetch-dest': 'empty' }, method: 'GET', path: '/api/friend/views' })).chat, true);
assert.equal((await admit({ headers, method: 'GET', path: '/~preview/9999/' })).refused, 404);
await share({ chat: true, providers: ['claude'], hours: 1, folder, servers: false });
const denied = await shared();
assert.equal((await admit({ headers: { ...headers, cookie: `__Host-carcosa-friend=${denied.secret}` }, method: 'GET', path: '/~preview/8000/' })).refused, 403);
process.exit(0);
