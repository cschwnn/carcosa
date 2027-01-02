import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { homedir } from 'node:os';
import { mkdir, readdir, readFile, realpath, stat, symlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

assert.match(homedir(), /^\/(private\/)?tmp\/carcosa-[\w-]+$/);
const home = await realpath(homedir());
const lent = join(home, 'lent');
await mkdir(join(lent, '.git'), { recursive: true });
await mkdir(join(home, '.hidden'));
await mkdir(join(home, 'Desktop'));
await writeFile(join(home, 'secret.txt'), 'top secret');
await writeFile(join(lent, 'a.txt'), 'one two');
await writeFile(join(lent, '.env'), 'KEY=1');
await writeFile(join(lent, 'CLAUDE.md'), 'mine');
await symlink('../secret.txt', join(lent, 'link.txt'));
await symlink(home, join(lent, 'up'));

const script = [];
const heard = [];
const ollama = createServer(async (request, response) => {
	let body = '';
	for await (const part of request) body += part;
	const said = body ? JSON.parse(body) : {};
	const give = (value) => response.end(JSON.stringify(value));
	if (request.url === '/v1/models') return give({ data: [{ id: 'small' }, { id: 'huge:cloud' }] });
	if (request.url === '/api/show') return give({ model_info: { 'x.context_length': 32768 } });
	if (request.url !== '/api/chat') return give({});
	heard.push(said);
	const next = script.shift() ?? { content: 'Hello.' };
	if (next.refuses) return response.writeHead(400), give({ error: `"small" does not support tools` });
	if (next.hangs) return void response.write(`${JSON.stringify({ message: { content: 'wait' } })}\n`);
	give({ message: { content: next.content ?? '', tool_calls: next.calls?.map(([name, input]) => ({ function: { name, arguments: input } })) }, done: true, done_reason: 'stop' });
});
ollama.listen(0, '127.0.0.1');
await once(ollama, 'listening');
process.env.OLLAMA_HOST = `http://127.0.0.1:${ollama.address().port}`;

const projects = await import('../src/lib/server/projects.js');
const { choose } = await import('../src/lib/server/settings/agents.js');
const { answer, offered, replyOf, lenders } = await import('../src/lib/server/friend-chat.js');
const { folderForFriend, lendable } = await import('../src/lib/server/friend-folder.js');
const { guest, share, shared, unshare } = await import('../src/lib/server/remote/friend.js');
const { admission, FRIEND, inside } = await import('../src/lib/server/remote/gateway.js');
const { follow } = await import('../src/lib/server/runs.js');
const { DIR } = await import('../src/lib/server/settings/remote.js');
const { handle } = await import('../src/hooks.server.js');

await choose('ollama', true);
await choose('claude', true);
assert.deepEqual((await lenders()).map(({ id }) => id), ['ollama']);

for (const bad of ['/', '~', '~/Desktop', '~/.hidden', '~/.local-chat', '~/none', '~/secret.txt', '/etc', '~/lent/.git', '~/lent/up', process.cwd()]) await assert.rejects(lendable(bad), Error, bad);
assert.equal(await lendable('~/lent'), lent);

await share({ chat: true, providers: ['ollama', 'claude'], hours: 1, folder: lent });
const now = await shared();
assert.deepEqual((await offered(now)).map(({ id, models }) => [id, models.map((one) => one.id)]), [['ollama', ['small', 'huge:cloud']]]);

const HOST = 'friend.example';
const admit = admission({ issuer: 'https://team.example', email: 'me@example.com', hosts: { 'chat.example': { aud: 'a', kind: 'chat' } }, friend: HOST }, (host) => host === 'chat.example' && { socketPath: '/s', port: 5173 }, () => assert.fail());
const come = (path, more = {}) => admit({ path, method: 'GET', headers: { 'x-remote-host': HOST, cookie: `__Host-carcosa-friend=${now.secret}` }, ...more });
assert.equal(new Map((await come(`/~friend/${now.secret}`)).headers).get('location'), '/friend');
assert.equal(new Map((await come('/')).headers).get('location'), '/friend');
for (const good of ['/friend', '/api/friend', '/api/friend/chat', '/_app/immutable/a.js', '/favicon.svg']) assert.equal((await come(good)).pass, now.secret, good);
for (const bad of ['/chat/1', '/api/chats', '/api/chat', '/api/remote', '/api/friend/../chats', '/api/friend%2f..%2fchats', '/_app/../api/chats', '/friend/../api/chats', '/@fs/etc/passwd', '/__data.json', '/push-worker.js', '/friends']) assert.equal((await come(bad)).refused, 403, bad);
assert.equal((await come('/friend', { ws: true })).refused, 403);
assert.equal((await come('/friend', { headers: { 'x-remote-host': HOST } })).refused, 403);
assert.equal(inside({ [FRIEND]: 'forged' }, '', 1, true)[FRIEND], undefined);

const ask = (id, pass, method = 'GET') => {
	const url = new URL('http://localhost:5173/x');
	return handle({ event: { locals: {}, url, route: { id }, request: new Request(url, { method, headers: { ...(pass && { [FRIEND]: pass }), origin: url.origin } }) }, resolve: () => new Response('ok') });
};
for (const id of ['/friend', '/api/friend', '/api/friend/chat/[run]']) {
	assert.equal((await ask(id, now.secret)).status, 200);
	assert.equal((await ask(id)).status, 403);
	assert.equal((await ask(id, 'x')).status, 403);
}
const routes = (await readdir(join(import.meta.dir, '../src/routes'), { recursive: true })).filter((path) => /(^|\/)\+(page\.svelte|server\.js)$/.test(path)).map((path) => `/${dirname(path)}`.replace(/^\/\.$/, '/'));
const closed = routes.filter((id) => !/^\/(api\/)?friend(\/|$)/.test(id));
assert.equal(routes.length - closed.length, 8);
for (const id of ['/api/projects', '/api/projects/[id]', '/api/projects/[id]/files', '/api/arena', '/api/chats']) assert.ok(closed.includes(id), id);
for (const id of [...closed, '/api/friends', null]) for (const method of ['GET', 'POST']) assert.equal((await ask(id, now.secret, method)).status, 403, String(id));

const { id: project } = await projects.create({ name: 'Private plans', folder: lent });
await projects.edit(project, { instructions: 'Only for the owner' });

async function talk(text, answers, from = now, earlier = []) {
	script.push(...answers);
	const at = heard.length;
	const { started, why } = await answer(from, { run: crypto.randomUUID(), provider: 'ollama', model: 'small', text, earlier });
	assert.ok(started, why);
	const events = (await follow(started).text()).trim().split('\n').map((line) => JSON.parse(line));
	return { events, asked: heard.slice(at), results: heard.at(-1).messages.filter(({ role }) => role === 'tool').map(({ content }) => content), reply: events.filter(({ type }) => type === 'text').map(({ delta }) => delta).join('') };
}

const calls = [
	['list_files', {}],
	['read_file', { path: 'a.txt' }],
	['write_file', { path: 'new/b.txt', text: 'made' }],
	['replace_in_file', { path: 'a.txt', old: 'two', new: '$& three' }]
];
const worked = await talk('Do it @../secret.txt', [{ calls }, { content: 'Done.' }]);
assert.deepEqual(worked.results, ['a.txt\nCLAUDE.md', 'one two', 'Saved.', 'Saved.']);
assert.equal(worked.reply, 'Done.');
assert.equal(await readFile(join(lent, 'a.txt'), 'utf8'), 'one $& three');
assert.equal(await readFile(join(lent, 'new/b.txt'), 'utf8'), 'made');
assert.equal((await stat(join(lent, 'new/b.txt'))).mode & 0o111, 0);
assert.equal(await readFile(join(DIR, 'friend-before', now.id, 'a.txt'), 'utf8'), 'one two');

const outside = ['../secret.txt', '/etc/passwd', join(home, 'secret.txt'), 'link.txt', 'up/secret.txt', '.env', '.git/config', 'new/../../secret.txt', '.GIT/hooks/x', 'Node_Modules/x.js', 'a\0b', 'a.txt/b', '', null];
for (let i = 0; i < outside.length; i += 4) {
	const some = outside.slice(i, i + 4);
	const tried = await talk('Try', [{ calls: some.flatMap((path) => [['read_file', { path }], ['write_file', { path, text: 'x' }]]) }, { content: 'No.' }]);
	for (const said of tried.results) assert.match(said, /^That didn’t work/);
}
const more = await talk('Try', [{ calls: [['write_file', { path: 'claude.md', text: 'x' }], ['run', { command: 'id' }], ['constructor', {}], ['write_file', { path: 'big', text: 'x'.repeat(200_001) }]] }, { content: 'No.' }]);
assert.ok(more.results.every((said) => /^(That didn’t work|There’s no such tool)/.test(said)));
assert.equal(await readFile(join(home, 'secret.txt'), 'utf8'), 'top secret');
assert.equal(await readFile(join(lent, 'CLAUDE.md'), 'utf8'), 'mine');
for (const { messages } of heard) assert.ok(!JSON.stringify(messages).includes('top secret') && !JSON.stringify(messages).includes(home.slice(1)) || messages.some(({ tool_calls: made }) => made));

assert.ok(!/Private plans|Only for the owner/.test(JSON.stringify(heard)));

const handless = await talk('Hi', [{ refuses: true }, { content: 'Just talking.' }]);
assert.equal(handless.reply, 'Just talking.');
assert.equal(handless.asked[1].tools, undefined);

const plain = await talk('Hi @a.txt', [], { ...now, folder: undefined }, [{ text: 'Before', reply: 'Yes' }]);
assert.equal(plain.asked[0].tools, undefined);
assert.equal(plain.asked[0].messages.length, 4);
assert.ok(!JSON.stringify(plain.asked[0].messages).includes('three'));

const wrong = { run: crypto.randomUUID(), text: 'x', earlier: [] };
for (const [provider, model] of [['claude', 'opus'], ['codex', 'gpt'], ['ollama', 'missing'], ['lmstudio', 'small']]) assert.equal((await answer(now, { ...wrong, provider, model })).status, 400);

script.push({ hangs: true }, { hangs: true });
const slow = [];
for (let i = 0; i < 2; i++) slow.push((await answer(now, { ...wrong, run: crypto.randomUUID(), provider: 'ollama', model: 'small' })).started);
assert.equal((await answer(now, { ...wrong, provider: 'ollama', model: 'small' })).status, 429);
assert.equal(replyOf(now, slow[0].id), slow[0]);
assert.equal(replyOf({ secret: 'other' }, slow[0].id), null);
assert.equal(replyOf(now, crypto.randomUUID()), null);
const reader = follow(slow[0]).body.getReader();
await reader.read();
await reader.cancel();
assert.equal((await slow[0].over).type, 'stopped');
slow[1].stop();
await slow[1].over;

assert.equal(replyOf(now, slow[1].id), null);

const at = new Date(2026, 11, 28, 9, 5);
const mine = [await folderForFriend(at), await folderForFriend(at), await folderForFriend(at)];
assert.deepEqual(mine, ['', ' 2', ' 3'].map((more) => join(home, 'Carcosa', 'Friends', `Friend 2026-12-28 09.05${more}`)));
assert.deepEqual(await readdir(mine[0]), []);
const there = (path) => stat(path).then(() => true, () => false);
await share({ chat: true, providers: ['ollama'], hours: 1, folder: mine[0], made: true });
assert.equal(await guest(now.secret), null);
await share({ chat: true, providers: ['ollama'], hours: 1, folder: mine[1], made: true });
assert.equal(await there(mine[0]), false);
await writeFile(join(mine[1], 'kept.txt'), 'x');
await share({ chat: true, providers: ['ollama'], hours: 1, folder: mine[2] });
assert.equal(await there(join(mine[1], 'kept.txt')), true);

await unshare();
assert.equal(await there(mine[2]), true);
assert.equal(await guest(now.secret), null);
assert.equal((await ask('/api/friend', now.secret)).status, 403);
assert.equal((await come('/friend')).refused, 403);
process.exit(0);
