import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { chmod, mkdir, readFile, rm, truncate, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { all, branch, keep, overview, remove } from '../src/lib/server/arena.js';
import { get, put } from '../src/lib/server/chats.js';
import { launch } from '../src/lib/server/launch.js';
import { about, begin, diff, filesOf, jump, move, unjump } from '../src/lib/server/past.js';
import { find } from '../src/lib/server/runs.js';
import { choose } from '../src/lib/server/settings/agents.js';
import { standIn, until } from './standin.js';

assert.match(homedir(), /^\/(private\/)?tmp\/carcosa-[\w-]+$/);
await standIn();
await choose('claude', true);

const project = join(homedir(), 'project');
await mkdir(project);
const at = (path) => join(project, path);
const read = (path) => readFile(at(path), 'utf8');
const write = (path, text) => writeFile(at(path), text);
const id = () => crypto.randomUUID();

async function reply(work) {
	const run = id();
	const kept = await begin(project, { run, chat: id() });
	await work();
	await kept.end();
	return run;
}
const point = async (run) => (await about(project, [run])).points[run];
const lines = (...all) => `${all.join('\n')}\n`;

const ten = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
await write('a.txt', lines(...ten));
await write('.env', 'KEY=1\n');
await write('big.bin', '');
await truncate(at('big.bin'), 21 * 1024 * 1024);
await mkdir(at('node_modules'));
await write('Привет мир.txt', 'да\n');
await write('crlf.txt', 'a\r\nb\r\n');

const first = await reply(async () => {
	await write('a.txt', lines('ONE', ...ten.slice(1)));
	await mkdir(at('new'));
	await write('new/b.txt', 'made\n');
	await write('node_modules/x.js', 'x');
	await write('.env', 'KEY=2\n');
	await writeFile(at('picture.bin'), Buffer.from([0, 1, 2, 255, 0]));
	await rm(at('Привет мир.txt'));
	await write('crlf.txt', 'a\r\nc\r\n');
	await write('run.sh', 'echo\n');
	await chmod(at('run.sh'), 0o755);
});
assert.deepEqual(await point(first), { files: 6, added: 4, removed: 3, out: false, mixed: false });
assert.ok(!existsSync(at('.git')));
assert.match((await diff(project, first)), /^\+ONE$/m);
assert.deepEqual((await filesOf(project, [first])).map(({ path }) => path).sort(), ['a.txt', 'crlf.txt', 'new/b.txt', 'picture.bin', 'run.sh', 'Привет мир.txt'].sort());

await write('a.txt', lines('ONE', ...ten.slice(1, 9), 'TEN'));
await write('mine.txt', 'mine\n');
await move(project, [first]);
assert.equal(await read('a.txt'), lines(...ten.slice(0, 9), 'TEN'));
assert.equal(await read('mine.txt'), 'mine\n');
assert.equal(await read('Привет мир.txt'), 'да\n');
assert.equal(await read('crlf.txt'), 'a\r\nb\r\n');
assert.ok(!existsSync(at('new')) && !existsSync(at('picture.bin')) && !existsSync(at('run.sh')));
assert.equal(await read('.env'), 'KEY=2\n');
assert.equal((await point(first)).out, true);
await assert.rejects(move(project, [first]), /isn’t in the project any more/);
await move(project, [first], true);
assert.equal(await read('a.txt'), lines('ONE', ...ten.slice(1, 9), 'TEN'));
assert.deepEqual([...(await readFile(at('picture.bin')))], [0, 1, 2, 255, 0]);
assert.equal(await read('crlf.txt'), 'a\r\nc\r\n');
assert.ok(statSync(at('run.sh')).mode & 0o100);
assert.equal((await point(first)).out, false);

const second = await reply(() => write('a.txt', lines('ONE', ...ten.slice(1, 5), 'SIX', ...ten.slice(6, 9), 'TEN')));
const third = await reply(() => write('a.txt', lines('UNO', ...ten.slice(1, 5), 'SIX', ...ten.slice(6, 9), 'TEN')));
await assert.rejects(move(project, [first]), /a\.txt.*Nothing was touched/);
assert.equal(await read('a.txt'), lines('UNO', ...ten.slice(1, 5), 'SIX', ...ten.slice(6, 9), 'TEN'));
assert.ok(existsSync(at('new/b.txt')));
await move(project, [second]);
assert.equal(await read('a.txt'), lines('UNO', ...ten.slice(1, 9), 'TEN'));
await move(project, [second], true);
await move(project, [first, second, third]);
assert.equal(await read('a.txt'), lines(...ten.slice(0, 9), 'TEN'));
await move(project, [first, second, third], true);

await write('a.txt', lines('mine now'));
await assert.rejects(move(project, [third]), /Nothing was touched/);
await jump(project, first);
assert.equal(await read('a.txt'), lines(...ten));
assert.ok(!existsSync(at('mine.txt')));
assert.deepEqual((await Promise.all([first, second, third].map(point))).map(({ out }) => out), [true, true, true]);
assert.equal((await about(project, [first])).jumped, first);
await write('after.txt', 'later\n');
await unjump(project);
assert.equal(await read('a.txt'), lines('mine now'));
assert.equal(await read('mine.txt'), 'mine\n');
assert.equal(await read('after.txt'), 'later\n');
assert.equal((await point(third)).out, false);
await assert.rejects(unjump(project), /isn’t kept/);

const blue = await reply(() => write('color.txt', 'blue\n'));
await move(project, [blue]);
const red = await reply(() => write('color.txt', 'red\n'));
await assert.rejects(move(project, [blue], true), /color\.txt/);
await move(project, [blue], true, [red]);
assert.equal(await read('color.txt'), 'blue\n');
assert.deepEqual([(await point(blue)).out, (await point(red)).out], [false, true]);
await move(project, [blue]);

const [one, two] = [id(), id()];
const kept = await begin(project, { run: one, chat: id() });
const other = await begin(project, { run: two, chat: id() });
assert.deepEqual((await about(project, [one])).points[one], { pending: true });
await assert.rejects(move(project, [third]), /working in this folder/);
await write('else.txt', 'both\n');
await Promise.all([kept.end(), other.end()]);
assert.deepEqual([(await point(one)).mixed, (await point(two)).mixed], [true, true]);

assert.equal(await begin(homedir(), { run: id(), chat: id() }), null);
assert.deepEqual(await about(homedir(), [id()]), { points: {}, copies: false, jumped: null });
assert.deepEqual(await about(project, [id()]), { points: {}, copies: false, jumped: null });

const git = (...args) => execFileSync('git', ['-C', project, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { encoding: 'utf8' }).trim();
git('init', '-qb', 'main');
await write('.gitignore', 'node_modules\n.env\nbig.bin\n');
await write('.gitattributes', '*.txt filter=bad text eol=crlf\n');
git('config', 'filter.bad.clean', `touch ${join(homedir(), 'ran')}; cat`);
git('config', 'core.fsmonitor', `touch ${join(homedir(), 'ran')}; false`);
const before = () => execFileSync('git', ['-C', project, '-c', 'core.fsmonitor=false', '-c', 'filter.bad.clean=cat', 'status', '--porcelain'], { encoding: 'utf8' });
const was = before();

const choice = { provider: 'claude', model: 'stand-in' };
const talk = async (text, chat, mode = 'full') => {
	const run = await launch(chat ? { chat, text } : { text, folder: project, mode, choice, made: { by: 'autopilot' } });
	await run.over;
	return run;
};
const begun = await talk('write b.txt made');
const more = await talk('write b.txt again', begun.chat);
assert.deepEqual(await point(begun.id), { files: 1, added: 1, removed: 0, out: false, mixed: false });
assert.deepEqual((await point(more.id)).files, 1);
await move(project, [more.id]);
assert.equal(await read('b.txt'), 'made\n');
await move(project, [begun.id]);
assert.equal(before(), was);
assert.ok(!existsSync(join(homedir(), 'ran')));

const halted = await launch({ text: 'write c.txt half wait 400', folder: project, mode: 'full', choice, made: { by: 'autopilot' } });
await until(() => existsSync(at('c.txt')));
halted.stop();
await halted.over;
assert.equal((await until(async () => (await point(halted.id))?.files && (await point(halted.id)))).files, 1);
await move(project, [halted.id]);
assert.ok(!existsSync(at('c.txt')));
const looked = await talk('hello', null, 'read');
assert.equal(await point(looked.id), undefined);

const tried = await talk('write b.txt first');
await write('a.txt', 'mine, and new\n');
const chat = id();
const folder = await branch({ text: 'write b.txt second', folder: project, mode: 'full', name: 'Stand-in', provider: 'claude', chat, runs: [tried.id] });
assert.ok(!existsSync(join(folder, 'b.txt')));
assert.equal((await readFile(join(folder, 'a.txt'), 'utf8')).replace('\r', ''), 'mine, and new\n');
assert.equal(await read('b.txt'), 'first\n');
const told = await get(tried.chat);
await put({ ...told, id: chat, folder, turns: [], tips: {}, rev: 0 });
await talk('write b.txt second', chat);
assert.equal(await read('b.txt'), 'first\n');
assert.match((await readFile(join(homedir(), 'heard.txt'), 'utf8')).trim().split('\n').at(-1), /<copy>.*copy of the project in.*on port \d+/);
assert.deepEqual((await about(folder, [id()])).points, {});
const [{ id: arena, alone, entries: [entry] }] = await overview();
assert.deepEqual([alone, entry.state, entry.changes.files.map(({ path }) => path)], [true, 'done', ['b.txt']]);
await keep(arena, entry.id);
assert.equal((await read('b.txt')).replace('\r', ''), 'second\n');
assert.equal(await read('a.txt'), 'mine, and new\n');
await remove(arena);
assert.deepEqual(await all(), []);
assert.equal((await get(chat)).folder, project.replace(/^\/tmp/, '/private/tmp'));
assert.equal(find(tried.id), undefined);

process.exit(0);
