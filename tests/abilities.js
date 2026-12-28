import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { createServer } from 'vite';
import { branch, start } from '../src/lib/server/arena.js';
import { go, overview, set } from '../src/lib/server/autopilot.js';
import { catalog, everything } from '../src/lib/server/agents/index.js';
import { get } from '../src/lib/server/chats.js';
import { launch, work } from '../src/lib/server/launch.js';
import { begin, find } from '../src/lib/server/runs.js';
import { prepareRuntime } from '../src/lib/server/runtime.js';
import { addServer, choose } from '../src/lib/server/settings/agents.js';
import { background } from '../src/lib/server/settings/environment.js';
import { modesOf } from '../src/lib/settings/abilities.js';
import { standIn, until } from './standin.js';

assert.match(homedir(), /^\/(private\/)?tmp\/carcosa-[\w-]+$/);
prepareRuntime();
await standIn();
await choose('claude', true);

const heard = [];
const models = Bun.serve({
	port: 0,
	hostname: '127.0.0.1',
	async fetch(request) {
		if (new URL(request.url).pathname.endsWith('/models')) return Response.json({ data: [{ id: 'small' }] });
		heard.push(await request.json());
		return new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: 'hello' }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`, { headers: { 'content-type': 'text/event-stream' } });
	}
});
await addServer({ name: 'Talker', url: `http://127.0.0.1:${models.port}/v1` });

const programs = await catalog();
const { providers } = await everything();
const talker = programs.find(({ name }) => name === 'Talker');
const claude = programs.find(({ id }) => id === 'claude');
assert.ok(talker.on && talker.models.length && claude.on && claude.models.length);
for (const program of programs) {
	const { usage, commands, connections, where } = providers[program.id];
	assert.deepEqual([program.limits, program.commands, program.connects, program.works], [Boolean(usage), Boolean(commands), Boolean(connections), !where], program.name);
	assert.equal(modesOf(program).length, where ? 1 : 4, program.name);
}

const vite = await createServer({
	configFile: false,
	logLevel: 'error',
	appType: 'custom',
	server: { middlewareMode: true, hmr: false, ws: false, watch: null },
	optimizeDeps: { noDiscovery: true },
	plugins: [svelte({ configFile: false, compilerOptions: { runes: true } })]
});
const { render } = await vite.ssrLoadModule('svelte/server');
const show = async (file, props) => (await render((await vite.ssrLoadModule(file)).default, { props })).body.replace(/<!--.*?-->/gs, '');
const choiceOf = ({ id, models: [{ id: model, effort }] }) => ({ provider: id, model, effort });
const NAMES = ['Read only', 'Plans first', 'Asks first', 'Full access', 'Only talks'];
const offered = (html) => NAMES.filter((name) => new RegExp(`>\\s*${name}\\s*<`, 'i').test(html));
const source = { programs: () => programs, usage: () => ({}) };
const taskModels = (program, arena) => show('/src/lib/TaskModels.svelte', { source, arena, choice: choiceOf(program), mode: arena ? 'ask' : 'read' });

for (const program of [talker, claude]) {
	const autopilot = await taskModels(program, false);
	assert.equal(autopilot.match(/aria-label="Model: /g)?.length, 1);
	assert.ok(autopilot.includes(program.models[0].name));
	const schedule = await show('/src/lib/Schedule.svelte', { program, when: { kind: 'limit' } });
	assert.equal(schedule.includes('limit starts over'), program.limits, `Autopilot with ${program.name}`);
	for (const mode of ['read', 'plan', 'ask', 'full']) {
		for (const task of [null, 'autopilot']) {
			const picker = await show('/src/lib/ModePicker.svelte', { program, mode, task, within: null });
			assert.deepEqual(offered(picker), [program.works ? { read: 'Read only', plan: 'Plans first', ask: 'Asks first', full: 'Full access' }[mode] : 'Only talks'], `${task ?? 'Chat'} with ${program.name}`);
		}
	}
	const opinion = await show('/src/lib/Opinion.svelte', { programs: [program], author: { provider: 'other', model: 'x' }, fixer: null, effortName: (id) => id });
	assert.equal(/changed lines and the files/.test(opinion), program.works, `Second opinion from ${program.name}`);
}
for (const program of [talker, claude]) {
	const arena = await taskModels(program, true);
	assert.equal(arena.match(/aria-label="Model: /g)?.length, 2);
	for (const model of claude.models.slice(0, 2)) assert.ok(arena.includes(model.name), 'Both picks must be able to change files');
}
const none = await show('/src/lib/TaskModels.svelte', { source: { ...source, programs: () => [talker] }, arena: true, choice: choiceOf(talker) });
assert.ok(!none.includes('aria-label="Model: '));
for (const mode of modesOf(claude).filter(({ changes }) => changes)) {
	const picker = await show('/src/lib/ModePicker.svelte', { program: claude, mode: mode.id, task: 'arena' });
	assert.deepEqual(offered(picker), [mode.name]);
}
for (const file of ['Arena', 'Autopilot']) {
	const panel = await show(`/src/lib/settings/${file}.svelte`, { programs });
	assert.ok(!panel.includes('<textarea'));
}
await vite.close();

const task = { text: 'hello', when: { kind: 'hours', every: 5 }, folder: homedir(), choice: choiceOf(talker) };
const id = await set({ ...task, mode: 'full' });
const saved = async () => JSON.parse(await readFile(background.autopilot, 'utf8')).tasks.find((one) => one.id === id);
assert.equal((await saved()).mode, 'read');
await assert.rejects(set({ ...task, mode: 'read', when: { kind: 'limit' } }), /doesn’t say when/);

const old = JSON.parse(await readFile(background.autopilot, 'utf8'));
old.tasks[0].mode = 'full';
await writeFile(background.autopilot, JSON.stringify(old));
const [shown] = await overview();
assert.deepEqual([shown.mode, shown.provider], ['read', talker.id]);
await go(id);
const { chat } = (await saved()).last;
await until(async () => (await get(chat)).turns[0].status === 'done');
assert.equal((await get(chat)).mode, 'read');

const wide = await launch({ text: 'wait 300', folder: homedir(), mode: 'full', choice: choiceOf(claude) });
assert.equal(find(wide.id).mode, 'full');
await until(async () => (await get(wide.chat)).turns[0].status === 'done');
const narrow = await launch({ chat: wide.chat, text: 'hello', choice: choiceOf(talker) });
assert.equal(narrow.mode, 'read');
await until(async () => (await get(wide.chat)).turns[1].status === 'done');
assert.deepEqual([(await get(wide.chat)).mode, (await get(wide.chat)).turns[1].mode], ['full', 'full']);

const planned = await launch({ text: 'wait 1500', folder: homedir(), mode: 'plan', choice: choiceOf(claude) });
assert.equal(find(planned.id).mode, 'plan');
assert.equal(await find(planned.id).switch('ask'), false);
assert.equal(find(planned.id).mode, 'plan');
await until(async () => (await get(planned.chat)).turns[0].status === 'done');
const planning = (await readFile(`${homedir()}/heard.txt`, 'utf8')).trim().split('\n').map((line) => JSON.parse(line).planning);
assert.deepEqual([planning.at(-1), planning.at(0)], [true, false]);
await assert.rejects(launch({ text: '/init', folder: homedir(), mode: 'plan', choice: choiceOf(claude) }).then(({ over }) => over).then(({ type, message }) => type === 'error' && Promise.reject(new Error(message))), /only plans so far/);

const aimed = async (kind, program) => {
	const said = begin({ id: crypto.randomUUID(), chat: null, mode: 'read' }, work(providers[program.id], { run: crypto.randomUUID(), chat: wide.chat, aim: { kind, of: wide.id }, text: 'look', folder: homedir(), mode: 'full', earlier: [], files: [], model: choiceOf(program).model }));
	return new Promise((resolve) => said.listeners.add((event) => ['done', 'error', 'stopped'].includes(event.type) && resolve(event)));
};
for (const kind of ['fix', 'handover']) assert.match((await aimed(kind, talker)).message, /only talks/);
assert.equal((await aimed('review', talker)).type, 'done');
assert.match(JSON.stringify(heard.at(-1).messages), /can’t open files or look anything up/);

const contenders = [talker, claude].map((program) => ({ ...choiceOf(program), name: program.name }));
await Bun.$`git init -q . && git -c user.name=t -c user.email=t@t commit -q --allow-empty -m x`.cwd(homedir());
await assert.rejects(start({ text: 'x', folder: homedir(), mode: 'full', contenders }), /only talks/);
await assert.rejects(branch({ text: 'x', folder: homedir(), mode: 'full', name: 'Talker', provider: talker.id, chat: wide.chat, runs: [] }), /only talks/);

process.exit(0);
