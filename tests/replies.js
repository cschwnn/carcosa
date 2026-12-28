import assert from 'node:assert/strict';
import { chmod, mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { rejoin } from '../src/lib/ask.js';
import { get, list } from '../src/lib/history.js';
import { reply } from '../src/lib/server/agents/claude.js';
import { begin, find, follow, stopIn } from '../src/lib/server/runs.js';

assert.match(homedir(), /^\/tmp\/carcosa-[\w-]+$/);

const bin = join(homedir(), 'bin');
await mkdir(bin);
await writeFile(
	join(bin, 'claude'),
	`#!${process.execPath}
if (process.argv[2] === 'plugin') process.exit(console.log('[]') ?? 0);
const say = (message) => console.log(JSON.stringify(message));
say({ type: 'system', subtype: 'init', session_id: 'session' });
say({ type: 'result', subtype: 'success', origin: { kind: 'task-notification' }, is_error: false, num_turns: 0, result: '' });
for await (const line of console) {
	const { type, request, request_id, message } = JSON.parse(line);
	if (type === 'control_request') say({ type: 'control_response', response: { request_id, response: request.subtype === 'mcp_status' ? { mcpServers: [] } : {} } });
	if (type !== 'user') continue;
	const text = message.content[0].text + ', background off: ' + process.env.CLAUDE_CODE_DISABLE_BACKGROUND_TASKS;
	for (const event of [{ type: 'content_block_start', content_block: { type: 'text' } }, { type: 'content_block_delta', delta: { type: 'text_delta', text } }, { type: 'message_stop' }]) say({ type: 'stream_event', event });
	say({ type: 'result', subtype: 'success', is_error: false, num_turns: 1, result: text });
}
`
);
await chmod(join(bin, 'claude'), 0o755);
process.env.PATH = `${bin}:${process.env.PATH}`;

let said = '';
await reply({
	text: 'hello',
	files: [],
	earlier: [],
	from: { thread: 'session', at: 'somewhere', branch: false },
	mode: 'full',
	temporary: false,
	cwd: homedir(),
	signal: new AbortController().signal,
	emit: ({ type, delta }) => type === 'text' && (said += delta),
	ask: async () => true,
	takes: () => {},
	switches: () => {}
});
assert.equal(said, 'hello, background off: 1');

const chat = crypto.randomUUID();
const start = (work) => begin({ id: crypto.randomUUID(), chat, mode: 'read' }, work);
const stuck = start(() => new Promise(() => {}));
await new Promise((done) => setTimeout(done, 20));
stopIn(crypto.randomUUID());
assert.ok(find(stuck.id));
stopIn(chat);
assert.equal((await stuck.over).type, 'stopped');
let worked = false;
const next = start(async () => (worked = true));
next.stop();
assert.deepEqual([await Promise.race([next.over, new Promise((done) => setTimeout(done, 3000))]), worked, find(next.id)], [{ type: 'stopped' }, false, undefined]);

const { setTimeout: later, setInterval: often } = globalThis;
globalThis.setTimeout = (work, ms, ...rest) => later(work, ms / 100, ...rest);
globalThis.setInterval = (work, ms, ...rest) => often(work, ms / 100, ...rest);

const run = crypto.randomUUID();
begin({ id: run, chat: null, mode: 'read' }, async ({ emit }) => {
	await new Promise((done) => setTimeout(done, 100_000));
	emit({ type: 'text', delta: 'at last' });
});
globalThis.fetch = async () => follow(find(run));
const heard = [];
await rejoin(run, (event) => heard.push(event));
assert.deepEqual(heard, [{ type: 'text', delta: 'at last' }, { type: 'done' }]);

globalThis.fetch = async () => new Response('[{"id":', { headers: { 'content-type': 'application/json' } });
assert.deepEqual([await list(), await get(chat)], [null, null]);

let ended = false;
globalThis.fetch = async () => new Response(new ReadableStream({ cancel: () => void (ended = true) }));
await assert.rejects(rejoin(run, () => {}), { lost: true });
assert.equal(ended, true);

process.exit(0);
