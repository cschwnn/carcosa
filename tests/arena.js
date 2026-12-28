import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { all, diff, grouped, keep, overview, remove, say, start, undo } from '../src/lib/server/arena.js';
import { get, list } from '../src/lib/server/chats.js';
import { launch } from '../src/lib/server/launch.js';
import { find } from '../src/lib/server/runs.js';
import { choose } from '../src/lib/server/settings/agents.js';
import { background } from '../src/lib/server/settings/environment.js';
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

// One more message for both. The one that's still busy gets it as soon as it's done.
const turnsOf = () => Promise.all(first.entries.map(async ({ chat }) => (await get(chat)).turns));
const now = async () => (await overview()).find(({ id }) => id === first.id);
const settled = (count) => until(async () => (await turnsOf()).every((turns) => turns.length === count && turns.at(-1).status === 'done'), 15);
assert.equal((await now()).copies, true);

// In the list of chats all of an arena is one row, also when something is looked for.
const [row, ...more] = await grouped(await list());
assert.deepEqual([row.id, row.title, row.arena.names, more], [first.id, 'write b.txt made', ['One', 'Two'], []]);
assert.deepEqual(row.arena.chats, first.entries.map(({ chat }) => chat));
assert.deepEqual((await grouped(await list('did it'), true)).map(({ id }) => id), [first.id]);
assert.deepEqual(await grouped(await list('nowhere'), true), []);

assert.equal(await say(first.id, 'write c.txt more'), '');
await settled(2);
assert.deepEqual((await turnsOf()).map((turns) => turns[1].text), ['write c.txt more', 'write c.txt more']);
assert.equal((await turnsOf())[0][0].mark.thread, (await turnsOf())[0][1].mark.thread); // it goes on, and doesn't begin again
assert.equal(await inCopy('c.txt'), 'more\n');
await launch({ chat: first.entries[0].chat, text: 'wait 1500' });
assert.equal(await say(first.id, 'write d.txt last'), '');
assert.deepEqual((await now()).entries.map(({ queued }) => queued.map(({ text }) => text)), [['write d.txt last'], []]);
await until(async () => (await turnsOf()).every((turns) => turns.at(-1).text === 'write d.txt last' && turns.at(-1).status === 'done'), 15);
assert.deepEqual((await turnsOf()).map((turns) => turns.length), [4, 3]);
assert.deepEqual((await now()).entries.map(({ queued }) => queued.length), [0, 0]);
await assert.rejects(say('00000000', 'hello'), /isn’t there any more/);
for (const file of ['c.txt', 'd.txt']) for (const { path } of (await all())[0].entries) await rm(join(path, 'app', file));

await keep(first.id, first.entries[0].id);
assert.equal(await read('app/b.txt'), 'made\n');
assert.equal(git('rev-parse', 'HEAD'), before[2]);
assert.equal((await get(first.entries[0].chat)).folder, copy.path && chat.folder && join(git('rev-parse', '--show-toplevel'), 'app'));
await assert.rejects(keep(first.id, first.entries[1].id), /in the project already/);
assert.equal(await say(first.id, 'hello'), ''); // only the one that's in the project gets it
await until(async () => (await turnsOf())[0].at(-1).text === 'hello' && (await turnsOf())[0].at(-1).status === 'done', 15);
assert.deepEqual((await turnsOf()).map((turns) => turns.length), [5, 3]);
assert.equal((await now()).at, Math.max(...(await Promise.all(first.entries.map(({ chat }) => get(chat)))).map(({ at }) => at)));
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
const runs = await Promise.all(chats.map(async (id) => (await get(id)).turns[0].run));
await assert.rejects(keep(third, (await overview()).find(({ id }) => id === third).entries[0].id), /still working/);
for (const { id } of await all()) await remove(id);
for (const [i, id] of chats.entries()) {
	assert.equal(find(runs[i]), undefined);
	assert.equal(await get(id), null);
}
assert.deepEqual(await grouped(await list()), []);
assert.deepEqual(await all(), []);
assert.ok(!existsSync(copy.path));
assert.equal(git('worktree', 'list').split('\n').length, 1);

// Arenas saved without project copies can still be opened, go on and be removed.
const old = await Promise.all(['One', 'Two'].map((name) => launch({ text: 'hi', folder: homedir(), choice: { provider: 'claude', model: 'stand-in' }, title: `${name}: hi` })));
const legacy = { id: '00abc123', mode: 'read', folder: homedir(), text: 'Old comparison', entries: first.entries.map(({ id, name, provider }, i) => ({ id, chat: old[i].chat, name, provider })) };
const dir = join(background.arena, legacy.id);
await mkdir(dir);
await writeFile(join(dir, 'arena.json'), JSON.stringify(legacy));
const [saved] = await until(async () => { const now = await overview(); return now[0].entries.every(({ state }) => state === 'done') && now; });
assert.ok(saved.entries.every((entry) => entry.reply === 'did it' && entry.changes === null));
await assert.rejects(keep(legacy.id, legacy.entries[0].id), /no project copies/);
assert.equal(await say(legacy.id, 'once more'), '');
await until(async () => (await get(old[0].chat)).turns.length === 2);
assert.equal((await grouped(await list())).length, 1);
await remove(legacy.id);
assert.equal(await get(old[0].chat), null);
assert.deepEqual(await all(), []);

const pair = await Promise.all(['Two', 'One'].map((name) => launch({ text: 'hi: there', folder: homedir(), choice: { provider: 'claude', model: 'stand-in' }, title: `${name}: hi: there`, made: { by: 'arena', arena: 'abcdef01' } })));
const lone = await launch({ text: 'hi', folder: homedir(), choice: { provider: 'claude', model: 'stand-in' }, title: 'One: hi', made: { by: 'arena', arena: 'abcdef02' } });
await until(async () => (await Promise.all([...pair, lone].map(({ chat }) => get(chat)))).every(({ turns }) => turns[0].status === 'done'));
const rows = await grouped(await list());
assert.deepEqual(rows.map(({ title, arena }) => [title, arena?.names]).sort(), [['One: hi', undefined], ['hi: there', ['One', 'Two']]]);
const [left] = await overview();
assert.deepEqual([left.id, left.over, left.copies, left.entries.map(({ state }) => state)], ['abcdef01', true, false, ['done', 'done']]);
await assert.rejects(say('abcdef01', 'more'), /copies of this arena are gone/);
await remove('abcdef01');
assert.deepEqual((await list()).map(({ id }) => id), [lone.chat]);

process.exit(0);
