import assert from 'node:assert/strict';
import { rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { overview, go, remove, set, tick, toggle } from '../src/lib/server/autopilot.js';
import { get, list, put } from '../src/lib/server/chats.js';
import { launch } from '../src/lib/server/launch.js';
import { find } from '../src/lib/server/runs.js';
import { prepareRuntime } from '../src/lib/server/runtime.js';
import { choose } from '../src/lib/server/settings/agents.js';
import { asCron, cronRuns, cronWords, dayTime, fieldWords, inWords, isOnce, isWhen, nextOf } from '../src/lib/when.js';
import { standIn, until } from './standin.js';

assert.match(homedir(), /^\/(private\/)?tmp\/carcosa-[\w-]+$/);
prepareRuntime();
await standIn();
await choose('claude', true);

const at = (text) => new Date(text).getTime();
const daily = (time, ...days) => ({ kind: 'daily', at: time, days });
const cron = (expression) => ({ kind: 'cron', expression });
const weekdays = '*/15 9-17 * * MON-FRI';
assert.equal(inWords(cron(weekdays)), 'Every 15 minutes from 9:00 to 17:45, every weekday');
assert.equal(inWords({ ...cron('30 14 29 12 *'), once: true }), 'Only once, on December 29 at 14:30');
for (const [expression, words] of Object.entries({
	'0 9 * * *': 'Every day at 9:00',
	'0 9 * * 1-5': 'Every weekday at 9:00',
	'0 9 * * 6,7': 'Every Saturday and Sunday at 9:00',
	'0 9 * * FRI-SUN': 'Every Friday, Saturday and Sunday at 9:00',
	'0 9,17 * * MON,wed': 'Every Monday and Wednesday at 9:00 and 17:00',
	'* * * * *': 'Every minute',
	'*/7 * * * *': 'At 0, 7, 14, 21, 28… minutes past every hour',
	'0 */3 * * *': 'Every 3 hours',
	'5 * * * *': 'Every hour, at 5 minutes past',
	'0 9 1,22,13 * *': 'On the 1st, 13th and 22nd of every month at 9:00',
	'0 9 1 JAN,6 *': 'On the 1st of January and June at 9:00',
	'0 9 1,15 * 1': 'On the 1st and 15th of every month, and every Monday at 9:00' // either field is enough, as the runs below say
})) assert.equal(cronWords(expression), words);
for (const [expression, words] of Object.entries({
	'0 9 * * *': 'Only once, at 9:00',
	'0 9 * * 1,5': 'Only once, on the next Monday or Friday at 9:00',
	'*/5 * * * *': 'Only once, the next time it’s due'
})) assert.equal(inWords({ ...cron(expression), once: true }), words);
assert.deepEqual(fieldWords('*/15 9-17 1 * MON-FRI'), ['0, 15, 30 and 45', '9 to 17', '1st', 'any', 'Mon to Fri']);
assert.equal(fieldWords('0 9 * * FRI-SUN')[4], 'Fri to Sun');
assert.deepEqual(fieldWords('0 99 *'), ['0', null, 'any', null, null]);
const noon = at('2026-12-28T12:00Z');
for (const [time, words] of Object.entries({
	'2026-12-28T08:00Z': 'today at 9:00',
	'2026-12-27T23:30Z': 'today at 0:30',
	'2026-12-27T08:00Z': 'yesterday at 9:00',
	'2026-12-29T08:05Z': 'tomorrow at 9:05',
	'2027-01-01T08:00Z': 'on Friday at 9:00',
	'2027-01-04T08:00Z': 'on January 4, 2027 at 9:00',
	'2026-12-20T08:00Z': 'on December 20 at 9:00'
})) assert.equal(dayTime(at(time), 'Europe/Stockholm', noon), words);
assert.deepEqual(cronRuns('0 9 1,15 * 1', at('2027-01-01T00:00'), 3), ['2027-01-01T09:00', '2027-01-04T09:00', '2027-01-11T09:00'].map(at));

// Schedules from before there was only cron run at the same times as an expression, or have none.
for (const old of [daily('09:05', 1, 2, 3, 4, 5), daily('18:00', 0, 1, 2, 3, 4, 5, 6), daily('07:30', 0, 3), daily('00:00', 6, 5)])
	for (let time = at('2026-12-26T12:00'), i = 0; i < 9; i++) {
		assert.equal(nextOf(asCron(old), time), nextOf(old, time));
		time = nextOf(old, time);
	}
const dinner = asCron({ kind: 'once', at: at('2027-03-28T17:30Z') }, 'Europe/Stockholm'); // the day the clocks go forward
assert.deepEqual(dinner, { kind: 'cron', expression: '30 19 28 3 *', once: true });
assert.deepEqual(cronRuns(dinner.expression, at('2027-01-01T00:00Z'), 1, 'Europe/Stockholm'), [at('2027-03-28T17:30Z')]);
assert.deepEqual([asCron({ kind: 'hours', every: 5 }), asCron({ kind: 'limit' }), asCron({ kind: 'after', task: 'x' })], [null, null, null]);
assert.deepEqual([isOnce(dinner), isOnce(cron('0 9 * * *'))], [true, false]);
assert.ok(isWhen(cron(weekdays)));
assert.equal(nextOf(cron(weekdays), at('2026-12-25T17:45')), at('2026-12-28T09:00'));
assert.equal(nextOf(cron('0 10 * * 7'), at('2026-12-26T14:00')), at('2026-12-27T10:00'));
assert.equal(nextOf(cron('0 9 29 2 *'), at('2026-12-26T14:00')), at('2028-02-29T09:00'));
assert.deepEqual(cronRuns('0 9,17 * * 1-5', at('2026-03-27T09:00Z'), 3, 'Europe/Stockholm'), [at('2026-03-27T16:00Z'), at('2026-03-30T07:00Z'), at('2026-03-30T15:00Z')]);
for (const bad of [null, 5, '', '* * * *', '* * * * * *', '@daily', '*/0 * * * *', '60 * * * *', '* 24 * * *', '* * 31 2 *', '* * * 13 1', '* * * * 8', '0 12 * * * echo hi']) {
	assert.ok(!isWhen(cron(bad)));
	assert.equal(nextOf(cron(bad)), null);
}
assert.equal(nextOf(daily('09:00', 0, 1, 2, 3, 4, 5, 6), at('2026-12-26T08:59')), at('2026-12-26T09:00'));
assert.equal(nextOf(daily('09:00', 0, 1, 2, 3, 4, 5, 6), at('2026-12-26T09:00')), at('2026-12-27T09:00'));
assert.equal(nextOf(daily('09:00', 6), at('2026-12-26T09:30')), at('2027-01-02T09:00'));
assert.equal(nextOf(daily('02:30', 1), at('2026-12-26T09:30')), at('2026-12-28T02:30'));
assert.equal(nextOf({ kind: 'hours', every: 3 }, 1000), 1000 + 3 * 3600_000);
assert.match(inWords(daily('09:00', 5, 1, 2, 3, 4)), /^Every weekday at 9:00/);
assert.match(inWords(daily('09:00', 0, 3)), /^Every Wednesday and Sunday at 9:00/);
for (const bad of [null, {}, daily('24:00', 1), daily('09:00'), daily('09:00', 7), { kind: 'hours', every: 0 }, { kind: 'once' }]) assert.ok(!isWhen(bad));

const choice = { provider: 'claude', model: 'stand-in' };
const task = (text, when, more) => set({ text, when, folder: homedir(), mode: 'read', choice, ...more });
const lastOf = async (id) => (await overview()).find((one) => one.id === id)?.last;
const done = (id) => until(async () => (await lastOf(id))?.state === 'done' && lastOf(id));

const morning = await task('look at the news', daily('09:00', 0, 1, 2, 3, 4, 5, 6));
const evening = await task('and then this', { kind: 'after', task: morning });
const { next } = (await overview())[0];
await tick(next - 1000);
assert.equal(await lastOf(morning), null);
await Promise.all([tick(next + 1000), tick(next + 1000)]);
const { chat } = await done(morning);
await done(evening);
const saved = await get(chat);
assert.deepEqual([saved.made.by, saved.mode, saved.turns.length, saved.turns[0].text, saved.turns[0].reply], ['autopilot', 'read', 1, 'look at the news', 'did it']);
assert.equal((await list()).length, 2);
assert.ok((await overview())[0].next > next);

const later = (await overview())[0].next;
await tick(later + 13 * 3600_000);
assert.match((await lastOf(morning)).problem, /Missed/);
await toggle(morning, false);
assert.equal((await overview())[0].next, null);

await assert.rejects(set({ id: morning, text: 'x', when: { kind: 'after', task: evening }, folder: homedir(), mode: 'read', choice }), /over and over/);
await assert.rejects(task('x', { kind: 'once', at: Date.now() - 3600_000 }), /over already/);
await assert.rejects(task('x', { kind: 'once', at: Date.now() }, { choice: { provider: 'codex', model: 'x' } }), /switched on/);

const once = await task('go on with it', { kind: 'once', at: Date.now() + 200 }, { chat, mode: 'full' });
await tick(Date.now() + 1000);
await done(once);
const longer = await get(chat);
assert.deepEqual([longer.turns.length, longer.turns[1].mode, longer.turns[1].text], [2, 'read', 'go on with it']);
assert.equal(longer.turns[0].mark.thread, longer.turns[1].mark.thread);
assert.equal((await overview()).find(({ id }) => id === once).on, false);

// A cron expression that only runs once switches itself off.
const single = await task('just this once', { ...cron('0 9 * * *'), once: true });
const its = (await overview()).find(({ id }) => id === single).next;
await tick(its + 1000);
await done(single);
const after = (await overview()).find(({ id }) => id === single);
assert.deepEqual([after.on, after.next], [false, null]);
await toggle(single, true);
assert.ok((await overview()).find(({ id }) => id === single).next > Date.now());
await remove(single);

const broken = await task('fail', { kind: 'hours', every: 5 });
const never = await task('not this', { kind: 'after', task: broken });
await go(broken);
await until(async () => (await lastOf(broken)).state === 'failed');
assert.match((await lastOf(broken)).problem, /went wrong/);
assert.equal(await lastOf(never), null);
for (const { id } of await overview()) await remove(id);
assert.deepEqual(await overview(), []);

const frequent = await task('recurs', cron('*/5 * * * *'));
const due = (await overview())[0].next;
assert.equal(new Date(due).getMinutes() % 5, 0);
await tick(due - 1);
assert.equal(await lastOf(frequent), null);
await Promise.all([tick(due), tick(due)]);
await done(frequent);
assert.equal((await overview())[0].next, due + 300_000);
await toggle(frequent, false);
assert.equal((await overview())[0].next, null);
await toggle(frequent, true);
assert.ok((await overview())[0].next > Date.now());
await remove(frequent);

const noUsage = join(homedir(), 'no-usage');
await writeFile(noUsage, '');
const freed = await task('go on', { kind: 'limit' });
const unsure = (await overview())[0].next;
assert.ok(unsure > Date.now());
await tick(unsure);
assert.deepEqual([(await overview())[0].on, (await overview())[0].next > unsure, (await lastOf(freed)).chat], [true, true, null]);
assert.match((await lastOf(freed)).problem, /limit starts over/);
await rm(noUsage);
await tick((await overview())[0].next);
await done(freed);
assert.equal((await overview())[0].on, false);
await remove(freed);

const slow = await task('wait 60000', cron('* * * * *'));
const minute = (await overview())[0].next;
await tick(minute);
const started = await lastOf(slow);
assert.equal(started.state, 'running');
await tick(minute + 60_000);
assert.equal((await lastOf(slow)).chat, started.chat);
const active = find((await get(started.chat)).turns[0].run);
active.stop();
await active.over;
await remove(slow);

const waiting = (text) => ({ id: crypto.randomUUID(), run: crypto.randomUUID(), text, files: [], due: true });
const queued = await launch({ text: 'wait 300', folder: homedir(), mode: 'read', choice });
const [first, second] = [waiting('first in line'), waiting('second in line')];
const now = await get(queued.chat);
await put({ ...now, queue: [first, second, { ...waiting('not sent'), due: undefined }] }, now.rev);
const end = await until(async () => {
	const { turns, queue } = await get(queued.chat);
	return turns.length === 3 && turns[2].status === 'done' && { turns, queue };
}, 15);
assert.deepEqual(end.turns.map(({ text }) => text), ['wait 300', 'first in line', 'second in line']);
assert.deepEqual(end.turns.slice(1).map(({ id, run }) => [id, run]), [first, second].map(({ id, run }) => [id, run]));
assert.deepEqual(end.queue.map(({ text }) => text), ['not sent']);
assert.equal(find(second.run), undefined);

process.exit(0);
