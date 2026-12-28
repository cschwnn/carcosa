import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { all, diff, keep, overview, remove, start, undo, vote } from '../src/lib/server/arena.js';
import { get } from '../src/lib/server/chats.js';
import { find } from '../src/lib/server/runs.js';
import { choose } from '../src/lib/server/settings/agents.js';
import { standIn, until } from './standin.js';

assert.match(homedir(), /^\/(private\/)?tmp\/carcosa-[\w-]+$/);
await standIn();
await choose('claude', true);

const project = join(homedir(), 'project');
const git = (...args) => execFileSync('git', ['-C', project, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { encoding: 'utf8' }).trim();
await mkdir(join(project, 'app', 'node_modules', 'thing'), { recursive: true });
const read = (path) => readFile(join(project, path), 'utf8');

const contender = (name) => ({ provider: 'claude', model: 'stand-in', name });
const run = async (text, more = {}) => {
	const id = await start({ text, folder: join(project, 'app'), mode: 'full', contenders: [contender('One'), contender('Two')], ...more });
	return { id, entries: await until(async () => {
		const { entries } = (await overview()).find((arena) => arena.id === id);
		return entries.every(({ state }) => !['preparing', 'running'].includes(state)) && entries;
	}) };
};

await assert.rejects(start({ text: 'x', folder: project, mode: 'full', contenders: [contender('One'), contender('Two')] }), /git init/);

git('init', '-qb', 'main');
await writeFile(join(project, 'app', 'a.txt'), 'committed\n');
await writeFile(join(project, 'app', 'node_modules', 'thing', 'index.js'), 'x');
await writeFile(join(project, '.gitignore'), 'node_modules\n.env\n');
await writeFile(join(project, 'app', '.env'), 'KEY=1\n');
git('add', '-A');
git('commit', '-qm', 'one');
git('config', 'filter.bad.clean', `touch ${join(homedir(), 'ran')}; cat`);
git('config', 'core.fsmonitor', `touch ${join(homedir(), 'ran')}; false`);
await writeFile(join(project, '.gitattributes'), '*.txt filter=bad\n');
await writeFile(join(project, 'app', 'a.txt'), 'not committed yet\n');
await writeFile(join(project, 'app', 'new.txt'), 'nor this\n');
const before = [git('-c', 'core.fsmonitor=false', 'status', '--porcelain'), git('branch', '-a'), git('rev-parse', 'HEAD')];

const first = await run('write b.txt made');
assert.deepEqual(first.entries.map(({ state, problem }) => [state, problem]), [['done', ''], ['done', '']]);
assert.deepEqual(first.entries[0].changes, { files: [{ path: 'app/b.txt', added: 1, removed: 0 }], added: 1, removed: 0 });
assert.match(await diff(first.id, first.entries[0].id), /\+made/);
const [{ entries: [copy] }] = await all();
const inCopy = (path) => readFile(join(copy.path, 'app', path), 'utf8');
assert.equal(await inCopy('a.txt'), 'not committed yet\n');
assert.equal(await inCopy('new.txt'), 'nor this\n');
assert.equal(await inCopy('node_modules/thing/index.js'), 'x');
assert.equal(await inCopy('.env'), 'KEY=1\n');
assert.ok(!existsSync(join(project, 'app', 'b.txt')));
assert.deepEqual([git('-c', 'core.fsmonitor=false', 'status', '--porcelain'), git('branch', '-a'), git('rev-parse', 'HEAD')], before);
assert.ok(!existsSync(join(homedir(), 'ran')));
const heard = (await readFile(join(homedir(), 'heard.txt'), 'utf8')).trim().split('\n').map(JSON.parse);
assert.equal(new Set(heard.map(({ cwd }) => cwd)).size, 2);
assert.equal(new Set(heard.map(({ text }) => text.match(/on port (\d+)/)[1])).size, 2);
const chat = await get(first.entries[0].chat);
assert.equal(chat.turns[0].text, 'write b.txt made');
assert.deepEqual([chat.made.by, chat.title, chat.turns[0].status, chat.turns[0].reply], ['arena', 'One: write b.txt made', 'done', 'did it']);

await vote(first.id, 'tie');
assert.equal((await overview(first.id))[0].vote, 'tie');
assert.ok(!existsSync(join(project, 'app', 'b.txt')));
await assert.rejects(vote(first.id, 'a'), /already/);

await keep(first.id, first.entries[0].id);
assert.equal(await read('app/b.txt'), 'made\n');
assert.equal(git('rev-parse', 'HEAD'), before[2]);
assert.equal((await get(first.entries[0].chat)).folder, copy.path && chat.folder && join(git('rev-parse', '--show-toplevel'), 'app'));
await assert.rejects(keep(first.id, first.entries[1].id), /in the project already/);
await undo(first.id);
assert.ok(!existsSync(join(project, 'app', 'b.txt')));
assert.equal((await get(first.entries[0].chat)).folder, chat.folder);
assert.equal(await read('app/a.txt'), 'not committed yet\n');

const second = await run('write a.txt theirs');
await writeFile(join(project, 'app', 'a.txt'), 'mine by now\n');
await assert.rejects(keep(second.id, second.entries[0].id), /app\/a\.txt.*Nothing was touched/);
assert.equal(await read('app/a.txt'), 'mine by now\n');
await assert.rejects(run('nothing').then(({ id, entries }) => keep(id, entries[0].id)), /didn’t change anything/);

await writeFile(join(project, '.gitignore'), '.env\n');
const other = await run('write node_modules/thing/index.js changed');
assert.deepEqual(other.entries.map(({ changes }) => changes.files), [[], []]);

const third = await start({ text: 'wait 60000', folder: project, mode: 'full', contenders: [contender('One'), contender('Two')] });
await until(async () => (await overview()).find(({ id }) => id === third).entries.every(({ state }) => state === 'running'));
const chats = (await overview()).find(({ id }) => id === third).entries.map((entry) => entry.chat);
await assert.rejects(vote(third, 'b'), /finish/);
await assert.rejects(keep(third, (await overview()).find(({ id }) => id === third).entries[0].id), /still working/);
for (const { id } of await all()) await remove(id);
for (const id of chats) {
	const { turns, folder } = await get(id);
	assert.equal(find(turns[0].run), undefined);
	assert.equal(turns[0].status, 'stopped');
	assert.ok(existsSync(folder));
}
assert.deepEqual(await all(), []);
assert.ok(!existsSync(copy.path));
assert.equal(git('worktree', 'list').split('\n').length, 1);

// No Git checkout is needed for text battles. Neither identity is in the response until the vote.
const reply = 'A full answer. '.repeat(60).trim();
const battle = await run(`say "${reply}"`, { blind: true, mode: 'read', folder: homedir(), contenders: undefined });
assert.deepEqual(battle.entries.map((entry) => entry.name), ['Model A', 'Model B']);
for (const entry of battle.entries) {
	assert.equal(entry.state, 'done');
	assert.equal(entry.reply, reply);
	assert.equal(entry.changes, null);
	assert.ok(!entry.provider && !entry.chat && !entry.path);
}
await assert.rejects(vote(battle.id, 'bogus'), /Unknown vote/);
await assert.rejects(keep(battle.id, battle.entries[0].id), /no project copies/);
const results = await Promise.allSettled([vote(battle.id, 'a'), vote(battle.id, 'b')]);
assert.equal(results.filter(({ status }) => status === 'fulfilled').length, 1);
const [revealed] = await overview(battle.id);
assert.equal(revealed.vote, 'a');
assert.deepEqual(revealed.entries.map((entry) => entry.name).sort(), ['Large for tests', 'Small for tests']);
assert.ok(revealed.entries.every((entry) => entry.chat && entry.provider === 'claude'));
await remove(battle.id);
assert.equal((await get(revealed.entries[0].chat)).folder, homedir());
assert.ok(existsSync(project));

process.exit(0);
