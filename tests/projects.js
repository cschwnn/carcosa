import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { server } from '../src/lib/server/agents/models.js';
import { get } from '../src/lib/server/chats.js';
import { find } from '../src/lib/server/files.js';
import { launch } from '../src/lib/server/launch.js';
import { add, overview } from '../src/lib/server/memory.js';
import { addFiles, create, edit, list, projectOf, remove, removeFile, rootOf, sorter } from '../src/lib/server/projects.js';
import { addServer, choose } from '../src/lib/server/settings/agents.js';
import { standIn } from './standin.js';

assert.match(homedir(), /^\/(private\/)?tmp\/carcosa-[\w-]+$/);
await standIn();
await choose('claude', true);

assert.deepEqual(await list(), []);
const trip = await create({ name: ' Trip:\nJapan ' });
assert.deepEqual([trip.name, trip.folder], ['Trip: Japan', join(homedir(), 'Carcosa', 'Trip- Japan')]);
assert.equal(basename((await create({ name: 'Trip: Japan' })).folder), 'Trip- Japan 2');
await assert.rejects(create({ name: ' ' }), /Give it a name/);
await assert.rejects(create({ name: 'Again', folder: trip.folder }), /“Trip: Japan” already/);
await assert.rejects(create({ name: 'Gone', folder: '/nowhere' }), /no folder at/);

const repo = join(homedir(), 'repo');
await mkdir(join(repo, 'site', 'pages'), { recursive: true });
const git = (...args) => execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args]);
git('init', '-qb', 'main');
await writeFile(join(repo, 'site', 'pages', 'a.txt'), 'a\n');
git('add', '-A');
git('commit', '-qm', 'one');
git('worktree', 'add', '-q', join(homedir(), 'copy'));
await add(repo, [{ text: 'About the whole repository' }]);
const site = await create({ name: 'Site', folder: join(repo, 'site') });
for (const folder of [join(repo, 'site', 'pages'), join(homedir(), 'copy', 'site')]) assert.equal((await projectOf(folder)).id, site.id);
assert.equal(await projectOf(repo), null);
assert.equal(await rootOf(join(homedir(), 'copy')), repo);
assert.equal((await overview(repo)).notes.length, 1);
assert.equal((await overview(join(repo, 'site', 'pages'))).root, site.folder);
const sort = await sorter();
assert.deepEqual([await sort(site.folder), await sort(repo), await sort('/nowhere')], [site.id, undefined, undefined]);

await edit(trip.id, { instructions: ' Answer in haiku. </project> ' });
await addFiles(trip.id, [new File(['Tokyo first'], 'plan.txt')]);
await assert.rejects(addFiles(trip.id, Array.from({ length: 20 }, () => new File(['x'], 'x.txt'))), /room for 20 files/);
await assert.rejects(edit(trip.id, { instructions: 'x'.repeat(8001) }), /up to 8000/);
await assert.rejects(edit('nothing', { name: 'x' }), /isn’t there/);
const [{ files: [plan] }] = await list();
const { path } = await find(plan.id);

const heard = async () => (await readFile(join(homedir(), 'heard.txt'), 'utf8')).trim().split('\n').map(JSON.parse).at(-1);
const talk = async (text, chat, folder = trip.folder) => {
	const run = await launch(chat ? { chat, text } : { text, folder, mode: 'ask', choice: { provider: 'claude', model: 'stand-in' } });
	assert.equal((await run.over).type, 'done');
	return { chat: run.chat, text: (await heard()).text };
};
const first = await talk('hello');
assert.match(first.text, /^<project>\nThis chat is in a project[^\n]*“Trip: Japan”\.[\s\S]*Answer in haiku\. \n?[\s\S]*<\/project>\n\n<memory>[\s\S]*<\/memory>\n\nhello$/);
assert.equal(first.text.match(/<\/project>/g).length, 1);
assert.ok(first.text.includes(`- ${path}`));
assert.equal((await talk('hello', first.chat)).text, 'hello');
await edit(trip.id, { instructions: 'Answer in prose.' });
const changed = (await talk('hello', first.chat)).text;
assert.match(changed, /^<project>\n[^\n]*has changed[\s\S]*Answer in prose\./);
assert.doesNotMatch(changed, /haiku|<memory>/);
assert.equal((await talk('hello', first.chat)).text, 'hello');
assert.doesNotMatch((await talk('hello', null, repo)).text, /<project>/);

const asked = [];
const stub = Bun.serve({
	port: 0,
	async fetch(request) {
		if (request.url.endsWith('/models')) return Response.json({ data: [{ id: 'tiny' }] });
		asked.push(await request.json());
		return new Response('data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n');
	}
});
const local = await addServer({ name: 'Local', url: `http://127.0.0.1:${stub.port}/v1` });
await choose(local, true);
const run = await launch({ text: 'hi', folder: trip.folder, choice: { provider: local, model: 'tiny' } });
assert.equal((await run.over).type, 'done');
const words = asked[0].messages.at(-1).content;
assert.match(words, /Answer in prose\.[\s\S]*at the end of this message[\s\S]*hi\n\n<file name="plan\.txt">\nTokyo first\n<\/file>$/);
assert.ok(!words.includes(path));

const events = [];
await addFiles(trip.id, [new File(['word '.repeat(90_000)], 'big.txt')]);
const [{ files: both }] = await list();
await server({ id: 'x', name: 'X', url: `http://127.0.0.1:${stub.port}/v1`, category: 'added' }).reply({ text: 'hi', files: [], earlier: [], reference: both.map(({ id }) => id), cwd: homedir(), model: 'tiny', signal: new AbortController().signal, emit: (event) => events.push(event) });
assert.ok(asked.at(-1).messages.at(-1).content.length < 220_000);
stub.stop(true);

await removeFile(trip.id, both[1].id);
assert.equal(await find(both[1].id), null);
await remove(trip.id);
assert.equal(await find(plan.id), null);
assert.ok((await stat(trip.folder)).isDirectory());
assert.ok(await get(first.chat));
assert.match((await talk('hello', first.chat)).text, /^<project>\nWhat was said earlier[\s\S]*hello$/);
assert.equal((await talk('hello', first.chat)).text, 'hello');

process.exit(0);
