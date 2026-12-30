import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmod, mkdir, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import * as antigravity from '../src/lib/server/agents/antigravity.js';
import * as codex from '../src/lib/server/agents/codex.js';
import { askAgain, limitsOf, statusOf } from '../src/lib/server/agents/index.js';
import { free, plan, running } from '../src/lib/server/agents/kept.js';
import { change, settings } from '../src/lib/server/settings/performance.js';
import { until } from './standin.js';

assert.match(homedir(), /^\/tmp\/carcosa-[\w-]+$/);

const bin = join(homedir(), 'bin');
const log = join(homedir(), 'log.txt');
const background = join(homedir(), 'background');
const auth = join(homedir(), '.codex', 'auth.json');
await mkdir(bin, { recursive: true });
await mkdir(join(homedir(), '.codex'));
await writeFile(auth, '{}');
await writeFile(log, '');
await writeFile(
	join(bin, 'codex'),
	`#!${process.execPath}
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync } from 'node:fs';
const note = (what) => appendFileSync(${JSON.stringify(log)}, JSON.stringify({ pid: process.pid, ...what }) + '\\n');
if (process.argv.includes('mcp')) process.exit(console.log('[]') ?? 0);
const tool = spawn('/bin/sh', ['-c', 'trap "" TERM; while :; do sleep 1; done'], { stdio: 'ignore' });
note({ what: 'start', tool: tool.pid });
const say = (message) => console.log(JSON.stringify(message));
const wait = (time) => new Promise((done) => setTimeout(done, time));
const asked = new Map();
async function turn({ threadId, input }) {
	const text = input.at(-1).text;
	const time = text.match(/wait (\\d+)/);
	if (time) await wait(Number(time[1]));
	if (/may I/.test(text)) {
		say({ id: 'q', method: 'item/commandExecution/requestApproval', params: { threadId, command: 'true' } });
		note({ what: 'answer', decision: (await new Promise((done) => asked.set('q', done))).decision });
	}
	say({ method: 'item/agentMessage/delta', params: { threadId, itemId: 'i', delta: 'done' } });
	say({ method: 'turn/completed', params: { threadId, turn: { id: 't', status: 'completed' } } });
}
const answers = {
	'thread/start': () => ({ thread: { id: crypto.randomUUID() } }),
	'thread/resume': ({ threadId }) => (note({ what: 'resume', threadId }), { thread: { id: threadId } }),
	'thread/fork': () => ({ thread: { id: crypto.randomUUID() } }),
	'turn/start': (params) => (setTimeout(turn, 20, params), { turn: { id: 't' } }),
	'thread/backgroundTerminals/list': () => ({ data: existsSync(${JSON.stringify(background)}) ? [{}] : [] }),
	'account/read': () => (note({ what: 'status' }), { account: {}, requiresOpenaiAuth: true }),
	'model/list': () => ({ data: [{ model: 'm', displayName: 'M', supportedReasoningEfforts: [] }] }),
	'config/read': () => ({ config: {} }),
	'account/rateLimits/read': () => (note({ what: 'limits' }), { rateLimits: { primary: { usedPercent: 10, windowDurationMins: 300, resetsAt: 9e9 } } })
};
for await (const line of console) {
	const { id, method, params, result } = JSON.parse(line);
	if (!method) asked.get(id)?.(result);
	else if (id) say({ id, result: answers[method]?.(params) ?? { data: [] } });
}
`
);
await writeFile(
	join(bin, 'agy'),
	`#!${process.execPath}
import { appendFileSync } from 'node:fs';
const note = (what) => appendFileSync(${JSON.stringify(log)}, JSON.stringify({ pid: process.pid, ...what }) + '\\n');
note({ what: 'agy' });
const say = (message) => console.log(JSON.stringify({ jsonrpc: '2.0', ...message }));
const select = (id, currentValue, ...values) => ({ type: 'select', id, currentValue, options: values.map((value) => ({ value, name: value })) });
const configOptions = [select('model', 'm', 'm'), select('mode', 'default', 'default', 'plan')];
const answers = {
	initialize: () => ({ protocolVersion: 1, agentCapabilities: {} }),
	'session/new': () => ({ sessionId: crypto.randomUUID(), configOptions }),
	'session/resume': ({ sessionId }) => (note({ what: 'agy resume', sessionId }), { configOptions }),
	'session/prompt': ({ sessionId }) => {
		say({ method: 'session/update', params: { sessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'done' } } } });
		return { stopReason: 'end_turn' };
	}
};
for await (const line of console) {
	const { id, method, params } = JSON.parse(line);
	if (id) say({ id, result: answers[method]?.(params) ?? {} });
}
`
);
for (const name of ['codex', 'agy']) await chmod(join(bin, name), 0o755);
process.env.PATH = `${bin}:${process.env.PATH}`;

const said = async (what) => (await readFile(log, 'utf8')).split('\n').filter(Boolean).map((line) => JSON.parse(line)).filter((entry) => entry.what === what);
const alive = (pid) => {
	try {
		return Boolean(process.kill(pid, 0));
	} catch {
		return false;
	}
};
const pause = (time) => new Promise((done) => setTimeout(done, time));
const send = async (text, mode, from, ask = async () => false, agent = codex) => {
	let thread = {};
	let words = '';
	const nothing = () => {};
	await agent.reply({
		text, mode, from, ask, files: [], earlier: [], temporary: false, cwd: homedir(), signal: new AbortController().signal, takes: nothing, switches: nothing,
		emit: ({ type, id, at, fresh, delta }) => {
			if (type === 'thread') thread = { id, at: at ?? thread.at, fresh: fresh ?? thread.fresh };
			if (type === 'text') words += delta;
		}
	});
	assert.equal(words, 'done');
	return thread;
};
const longAgo = () => {
	for (const entry of globalThis[Symbol.for('carcosa.kept')].all) Object.assign(entry, { used: Date.now() - 6 * 60_000, again: 0 });
	plan();
};
const agents = async () => (await running()).agents;

assert.deepEqual(settings(), { unload: true, minutes: 5 });
const other = spawn(join(bin, 'codex'), ['app-server'], { stdio: ['pipe', 'ignore', 'ignore'] });
await until(async () => (await said('start')).length === 1);
assert.deepEqual(await agents(), []);

const [first] = await Promise.all([send('one', 'read'), send('two', 'read'), send('three', 'read')]);
assert.equal((await said('start')).length, 2);
await send('four', 'full');
const [, reads, full] = await said('start');
assert.deepEqual((await agents()).map(({ agent, mode, state }) => [agent, mode, state]), [['codex', 'read', 'idle'], ['codex', 'full', 'idle']]);
assert.ok((await agents()).every(({ memory, until }) => memory > 0 && until > Date.now()));

plan();
await pause(300);
assert.ok(alive(reads.pid) && alive(full.pid));

const busy = send('wait 1500', 'full');
await until(async () => (await agents()).some(({ state }) => state === 'working'));
longAgo();
await until(() => !alive(reads.pid) && !alive(reads.tool));
assert.ok(alive(full.pid) && alive(other.pid));
await busy;

const again = await send('five', 'read', { thread: first.id, at: first.at, branch: false });
assert.equal(again.id, first.id);
assert.equal(again.fresh, false);
assert.deepEqual((await said('resume')).map(({ threadId }) => threadId), [first.id]);
assert.equal((await said('start')).length, 4);

let allow;
const waiting = send('may I', 'ask', undefined, () => new Promise((done) => (allow = done)));
await until(() => allow);
longAgo();
await free();
assert.deepEqual((await agents()).map(({ mode, state }) => [mode, state]), [['ask', 'working']]);
allow(true);
await waiting;
assert.deepEqual((await said('answer')).map(({ decision }) => decision), ['accept']);

await writeFile(background, '');
longAgo();
await until(async () => (await agents())[0]?.state === 'background');
assert.equal(await free(), 0);
await rm(background);
assert.equal(await free(), 1);
assert.deepEqual(await agents(), []);

await change({ unload: false, minutes: 5 });
await send('six', 'read');
longAgo();
await pause(300);
assert.equal((await agents())[0].until, null);
await change({ unload: true, minutes: null });
plan();
await pause(300);
assert.equal((await agents()).length, 1);
await change({ unload: true, minutes: 1 });
plan();
await until(async () => !(await agents()).length);

const both = await Promise.all([statusOf(codex), statusOf(codex)]);
assert.ok(both.every(({ state, models }) => state === 'ready' && models[0].id === 'm'));
assert.equal((await said('status')).length, 1);
await limitsOf(codex, 60_000);
await free();
const starts = (await said('start')).length;
await statusOf(codex);
assert.equal((await limitsOf(codex, 60_000))[0].left, 90);
assert.equal((await said('start')).length, starts);
await utimes(auth, 1, 1);
await statusOf(codex);
assert.equal((await said('status')).length, 2);
await askAgain();
await statusOf(codex);
assert.equal((await said('status')).length, 3);

await free();
const google = await send('one', 'ask', undefined, undefined, antigravity);
assert.deepEqual((await agents()).map(({ agent, state }) => [agent, state]), [['antigravity', 'idle']]);
longAgo();
await until(async () => !(await agents()).length);
assert.ok(!alive((await said('agy'))[0].pid));
const later = await send('two', 'ask', { thread: google.id, at: google.at, branch: false }, undefined, antigravity);
assert.deepEqual([later.id, later.fresh], [google.id, false]);
assert.deepEqual((await said('agy resume')).map(({ sessionId }) => sessionId), [google.id]);
assert.equal((await said('agy')).length, 2);

await free();
assert.ok(alive(other.pid));
for (const { pid, tool } of (await said('start')).slice(1)) await until(() => !alive(pid) && !alive(tool));
const [{ tool }] = await said('start');
other.kill('SIGKILL');
process.kill(tool, 'SIGKILL');
process.exit(0);
