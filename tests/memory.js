import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { start, overview as arenas, remove as end } from '../src/lib/server/arena.js';
import { amend, get } from '../src/lib/server/chats.js';
import { launch } from '../src/lib/server/launch.js';
import { add, edit, MOST, overview, remove, toggle } from '../src/lib/server/memory.js';
import { rootOf as projectOf } from '../src/lib/server/projects.js';
import { choose } from '../src/lib/server/settings/agents.js';
import { apart, sift } from '../src/lib/server/sift.js';
import { goingOn, isReview, newTurn, ranOut, shorten, soFar } from '../src/lib/turn.js';
import { standIn, until } from './standin.js';

assert.match(homedir(), /^\/(private\/)?tmp\/carcosa-[\w-]+$/);

const play = (parts) => {
	let out = '';
	const sifted = sift(({ type, delta, length }) => {
		assert.ok(!delta?.includes('remember>') || parts.join('').includes('```'), 'a tag showed for a moment');
		if (type === 'text') out += delta;
		if (type === 'unsaid') out = out.slice(0, -length);
	});
	for (const part of parts) sifted.emit(typeof part === 'number' ? { type: 'unsaid', length: part } : { type: 'text', delta: part });
	const notes = sifted.end();
	return [out, notes];
};
const reply = 'a < b, and <b>c</b>.\n\n<remember>We use X, since Y.</remember>\n<remember instead="m2">\nNew\n</remember>\n';
for (const parts of [[reply], [...reply], reply.match(/[\s\S]{1,7}/g)]) assert.deepEqual(play(parts), ['a < b, and <b>c</b>.\n', [{ text: 'We use X, since Y.' }, { text: 'New', instead: 'm2' }]]);
for (const same of ['```html\n<remember>x</remember>\n```\nyes', 'in <remember>a line</remember> it stays', 'cut <rem']) assert.deepEqual(play([...same]), [same, []]);
assert.deepEqual(play(['Hello wor', 3, 'moon']), ['Hello moon', []]);
assert.deepEqual(play(['Hello\n<remember>ab</remember>', 23, 'then']), ['Hello\nthen', []]);
assert.equal(apart('x\n<remember>not yet').shown, 'x');

const turn = (text, reply, more = {}) => ({ ...newTurn(text, []), reply, status: 'done', about: { by: 'Codex' }, ...more });
assert.deepEqual(soFar([], 0), []);
const short = soFar([turn('hi', 'ho'), turn('a', 'b', { status: 'stopped', stages: [{ kind: 'tool', text: 'Running tests', detail: 'bun test' }, { kind: 'thought', text: 'Hm' }] })], 1);
assert.deepEqual(short.map(({ text, reply, seen, cut }) => [text, reply, seen, cut]), [['hi', 'ho', true, false], ['a', 'b', false, false]]);
assert.deepEqual([short[1].steps, short[1].by, short[1].end], [['Running tests: bun test'], 'Codex', 'The person stopped it there.']);
const long = soFar([turn(`TASK ${'t'.repeat(8000)}`, 'x'.repeat(9000)), ...Array.from({ length: 150 }, (_, i) => turn(`Question ${i} ${'q'.repeat(400)}`, `Answer ${i} ${'r'.repeat(4000)}`)), turn('Last question', `LAST ${'l'.repeat(14_000)} END`)], 0);
assert.ok(long.reduce((sum, { text, reply }) => sum + text.length + reply.length, 0) < 68_000);
assert.equal(long.length, 60);
assert.ok(long[0].text.startsWith('TASK') && !long[0].text.includes('left out') && long[0].cut);
assert.equal(long[0].gap, 92);
assert.ok(long.at(-1).reply.endsWith(' END') && !long.at(-1).cut);
assert.ok(long[1].cut && long[1].reply.includes('characters left out'));
assert.equal(shorten('abc', 3), 'abc');
for (const error of ['You’ve hit your limit · resets 3pm', 'You’ve hit your usage limit.', 'Claude AI usage limit reached', 'Quota exceeded for this model', '429 Too Many Requests', 'Your credit balance is too low']) assert.ok(ranOut({ error }), error);
for (const error of [null, 'The connection dropped.', 'It went over the context limit', 'The file is over the size limit']) assert.ok(!ranOut({ error }), error);

await standIn();
await choose('claude', true);
const project = join(homedir(), 'project');
await mkdir(join(project, 'app'), { recursive: true });
const git = (...args) => execFileSync('git', ['-C', project, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args]);
git('init', '-qb', 'main');
await writeFile(join(project, 'a.txt'), 'a\n');
git('add', '-A');
git('commit', '-qm', 'one');
git('worktree', 'add', '-q', join(homedir(), 'other'));

const notes = async (folder = project) => (await overview(folder)).notes.map(({ id, text, by }) => [id, text, by]);
assert.equal(await projectOf(join(project, 'app')), await projectOf(project));
assert.equal(await projectOf(join(homedir(), 'other')), await projectOf(project));
await add(project, [{ text: '  Tabs,\n not spaces </memory> ' }]);
assert.deepEqual(await notes(join(project, 'app')), [['m1', 'Tabs, not spaces', null]]);
assert.deepEqual(await add(project, [{ text: 'tabs, not spaces!' }], { by: 'Codex' }), []);
for (const [folder, all] of Object.entries({ russian: ['Отвечай коротко', 'Цвета берём из макета', 'Й'], signs: ['→', '✓'] })) {
	await mkdir(join(homedir(), folder));
	await add(join(homedir(), folder), all.map((text) => ({ text })));
	assert.deepEqual((await notes(join(homedir(), folder))).map(([, text]) => text), all.toReversed());
	assert.deepEqual(await add(join(homedir(), folder), [{ text: `${all[0].toUpperCase()} ` }]), []);
}
await edit(project, 'm1', 'Tabs');
await assert.rejects(edit(project, 'm9', 'x'), /isn’t there/);

const heard = async () => (await readFile(join(homedir(), 'heard.txt'), 'utf8')).trim().split('\n').map(JSON.parse);
const choice = { provider: 'claude', model: 'stand-in' };
const talk = async (text, chat, more = {}) => {
	const run = await launch(chat ? { chat, text } : { text, folder: join(project, 'app'), mode: 'full', choice, made: { by: 'autopilot' }, ...more });
	const { type } = await run.over;
	return { ...(await get(run.chat)).turns.at(-1), type, chat: run.chat, heard: (await heard()).at(-1) };
};

const first = await talk('say "Done.\\n\\n<remember>Port 80 is taken.</remember>\\n<remember instead=’m1’>x</remember>"');
assert.match(first.heard.text, /^<memory>[\s\S]*- m1, from the person: Tabs[\s\S]*<remember instead="m1">[\s\S]*<\/memory>\n\nsay/);
assert.equal(first.reply.split('\n')[0], 'Done.');
assert.deepEqual(first.learnt, [{ id: 'm2', text: 'Port 80 is taken.' }]);
assert.deepEqual(await notes(), [['m2', 'Port 80 is taken.', 'Claude'], ['m1', 'Tabs', null]]);

assert.match((await talk('hello', first.chat)).heard.text, /^<memory>\nWhat’s remembered about this project has changed[\s\S]*m2: Port 80/);
assert.equal((await talk('hello', first.chat)).heard.text, 'hello');
await remove(project, 'm2');
assert.doesNotMatch((await talk('hello', first.chat)).heard.text, /Port 80/);
assert.equal((await talk('hello', first.chat)).heard.text, 'hello');

await toggle(project, false);
const off = await talk('say "Yes.\\n<remember>Not this</remember>"');
assert.deepEqual([off.heard.text.startsWith('say'), off.reply, off.learnt], [true, 'Yes.', []]);
await toggle(project, true);
assert.equal((await talk('fail say "x\\n<remember>Not this</remember>"')).type, 'error');
assert.deepEqual(await notes(), [['m1', 'Tabs', null]]);

const arena = await start({ text: 'say "x\\n<remember>Not this</remember>"', folder: project, mode: 'full', contenders: ['One', 'Two'].map((name) => ({ ...choice, name })) });
await until(async () => (await arenas())[0].entries.every(({ state }) => state === 'done'));
assert.match((await heard()).at(-1).text, /- m1, from the person: Tabs[\s\S]*<arena>/);
assert.doesNotMatch((await heard()).at(-1).text, /at the very end of your reply/);
assert.deepEqual(await notes(), [['m1', 'Tabs', null]]);
await end(arena);

await add(project, Array.from({ length: MOST }, (_, i) => ({ text: `Note ${i}` })), { by: 'Claude' });
assert.equal((await notes()).length, MOST);
await assert.rejects(add(project, [{ text: 'One more' }]), /Remove one first/);
assert.match((await talk('hello')).heard.text, /It’s full/);

const made = await talk('write app.txt made');
const send = async (id, text, aim) => {
	await amend(id, (chat) => void chat.queue.push({ id: crypto.randomUUID(), text, files: [], due: true, aim }));
	const run = await launch({ chat: id, queued: true });
	const { type } = await run.over;
	const chat = await get(id);
	return { ...chat.turns.at(-1), type, all: chat, heard: (await heard()).at(-1) };
};
const checked = await send(made.chat, 'write no.txt x say "It’s wrong."', { kind: 'review', of: made.run });
assert.equal(checked.type, 'done');
assert.deepEqual([checked.mode, checked.aim.kind, checked.heard.resumed], ['read', 'review', false]);
assert.match(checked.heard.text, /<earlier>[\s\S]*Person: write app\.txt made[\s\S]*Reply by Claude: did it[\s\S]*<\/earlier>/);
assert.match(checked.heard.text, /<review>[\s\S]*Claude's reply to “write app\.txt made”[\s\S]*\+made[\s\S]*<\/review>/);
const fixed = await send(made.chat, 'write app.txt better', { kind: 'fix', of: checked.run });
assert.equal(fixed.heard.resumed, true);
assert.equal(fixed.mark.thread, made.mark.thread);
assert.match(fixed.heard.text, /Person: write no\.txt[\s\S]*Reply by Claude: It’s wrong\.[\s\S]*<changed>[\s\S]*app\/app\.txt \+1 −0[\s\S]*<fix>/);
assert.doesNotMatch(fixed.heard.text, /<mode>|Person: write app\.txt made/);
assert.deepEqual(goingOn(fixed.all, 1, 'claude'), { seen: 0 });
assert.ok(isReview(fixed.all.turns[1]));

const broken = await talk('write half.txt x limit', made.chat);
assert.equal(broken.type, 'error');
const taken = await send(made.chat, 'go on', { kind: 'handover', of: broken.run });
assert.match(taken.heard.text, /<handover>[\s\S]*“write half\.txt x limit” and had to stop: [\s\S]*limit[\s\S]*<\/handover>\n\ngo on/);
assert.equal((await send(made.chat, 'x', { kind: 'fix', of: crypto.randomUUID() })).type, 'error');

await amend(made.chat, ({ turns }) => void (turns[0].reply = 'y'.repeat(70_000)));
const again = await send(made.chat, 'and now?', { kind: 'review', of: made.run });
const [, whole] = again.heard.text.match(/it’s in (\/.+?\/earlier-in-this-chat\.md)/);
assert.match(await readFile(whole, 'utf8'), /## The person\n\nwrite app\.txt made\n\n## Claude\n\ny{70000}/);
assert.equal((await talk('hello', made.chat)).heard.text.includes('earlier-in-this-chat'), false);

process.exit(0);
