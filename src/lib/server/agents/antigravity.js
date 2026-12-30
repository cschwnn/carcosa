// Google's Antigravity CLI.

import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { asInput, placesOf } from '../files.js';
import { inside } from '../mentions.js';
import { mayChange } from '../../settings/modes.js';
import { folder, globalProgram, RULES, switchedTo, upwards } from '../local.js';
import { strangers, table } from '../processes.js';
import { choicesOf, connect, optionOf } from './acp.js';
import { inFull, long } from './commands.js';
import { keep, retire, using, watch } from './kept.js';
import { markOf } from './known.js';
import { questionForCall, stageForCall, stageFromReasoning } from './stages.js';
import { windowName } from '../../settings/usage.js';

export const name = 'Antigravity';
export const keeps = true;
export const plans = true;
export const install = 'curl -fsSL https://antigravity.google/cli/install.sh | bash';
export const found = () => Boolean(globalProgram('agy'));

const run = promisify(execFile);

const SIGN_IN = 'agy login';
const SIGNED_OUT = -32000;
const HOME = join(homedir(), '.gemini', 'antigravity-cli');
const SETTINGS = join(HOME, 'settings.json');
const PLANS = join(HOME, 'brain') + sep;
const APART = 'carcosa';
const EMPTY = join(HOME, APART, 'empty');
const ASKS = ['write_file(*)', 'command(*)', 'mcp(*)'];
const OWN = ['hooks.json', 'plugins.json', 'plugins', 'mcp_config.json'];
const CHANGES = ['edit', 'delete', 'move', 'execute'];
const PICTURE_LIMIT = 15 * 1024 * 1024;
const NOTES = 'AGENTS.md';
const TRIES = 5;
const WARMING = 10_000;
const SHOWN = 400;
const KEPT = 3;
const READING = 'Commands never run here, not even ones that only look. You can read files by their path and search the web.';
const HELD = {
	read: `That was held back, because this chat is read only. ${READING} Go on with that, and answer the person. Say what you couldn't find out without a command.`,
	plan: `That was held back, because this chat only plans so far. ${READING} Go on with that and finish the plan. Say in it what you couldn't find out without a command.`,
	ask: "The person said no to that. Don't look for a way around it: say what you would have done, or ask what they'd prefer.",
	full: 'That was held back, but it goes through now. Go on with it.'
};
const PLANNING = 'If you write the plan as an artifact, the person sees the whole of it below your reply. Then don’t repeat it there.';
const MIDDLE = /[^\s.!?…:;)\]"'`»”*|]\s*$/;
const ONWARD = /^[\s,.;:)\]»”\p{Ll}]/u;
const LAST = "Don't use any more tools. Answer the person now with what you know, and say what you couldn't do.";

const signedOut = () => new Error(`Antigravity isn’t signed in on this computer. In Terminal, run: ${SIGN_IN}`);

const SLOT = Symbol.for('local-chat.antigravity 2');
const SERVERS = join(homedir(), '.gemini', 'config', 'mcp_config.json');
const OWN_PROCESS = / acp( .*)? --(process-per-session|worker)( |$)/;

async function keepAsking() {
	const settings = await readFile(SETTINGS, 'utf8')
		.catch((cause) => (cause.code === 'ENOENT' ? '{}' : Promise.reject(cause)))
		.then(JSON.parse)
		.catch(() => {
			throw new Error(`Couldn’t read Antigravity’s settings in ${SETTINGS}.`);
		});
	const permissions = { ...settings.permissions, ask: [...new Set([...(settings.permissions?.ask ?? []), ...ASKS])] };
	await mkdir(EMPTY, { recursive: true });
	await writeFile(join(HOME, APART, 'settings.json'), JSON.stringify({ ...settings, toolPermission: 'request-review', permissions }, null, '\t'));
}

async function tasks({ child }) {
	const servers = await readFile(SERVERS, 'utf8')
		.then((text) => Object.values(JSON.parse(text).mcpServers ?? {}))
		.catch(() => []);
	return strangers(await table(), child.pid, OWN_PROCESS, servers).length > 0;
}

function slotNow() {
	const bin = globalProgram('agy');
	if (!bin) throw new Error('Antigravity isn’t installed on this computer.');
	if (globalThis[SLOT]) return globalThis[SLOT];
	const slot = (globalThis[SLOT] = keep({ agent: 'antigravity', tasks, leave: () => globalThis[SLOT] === slot && (globalThis[SLOT] = undefined) }));
	const start = async () => {
		await keepAsking();
		return connect({ name, bin, args: ['acp', '--process-per-session', '--cli_dir_name', APART], cwd: EMPTY, started: (child) => watch(slot, child) });
	};
	slot.ready = start();
	return slot;
}

const withClient = async (work) => using(slotNow(), work);

export function close() {
	if (globalThis[SLOT]) retire(globalThis[SLOT]);
}

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const isReady = (client, id) => choicesOf(client.sessions.get(id), 'model').length > 0;

async function whenReady(client, open) {
	for (const until = Date.now() + WARMING; ; ) {
		const id = await open();
		for (let n = 0; n < 10 && !isReady(client, id); n++) await wait(100);
		if (isReady(client, id)) return id;
		await leave(client, id);
		if (Date.now() > until) throw new Error('Antigravity is still starting. Try again in a moment.');
	}
}

async function look(client) {
	const id = await whenReady(client, () => client.start(folder()));
	const usual = { model: optionOf(client.sessions.get(id), 'model')?.currentValue, effort: optionOf(client.sessions.get(id), 'thought_level')?.currentValue };
	const models = [];
	for (const { value, name, description } of choicesOf(client.sessions.get(id), 'model')) {
		await client.set(id, 'model', value);
		const config = client.sessions.get(id);
		models.push({
			id: value,
			name,
			about: description ?? '',
			effort: optionOf(config, 'thought_level')?.currentValue,
			efforts: choicesOf(config, 'thought_level').map(({ value: level, description: about }) => ({ id: level, about }))
		});
	}
	await leave(client, id);
	return { models, usual };
}

async function leave(client, id) {
	client.sessions.delete(id);
	if (client.can.sessionCapabilities?.close) await client.request('session/close', { sessionId: id }).catch(() => {});
}

function leaveOld(client, last) {
	const config = client.sessions.get(last);
	client.sessions.delete(last);
	client.sessions.set(last, config);
	const idle = [...client.sessions.keys()].filter((id) => !client.handlers.has(id));
	for (const id of idle.slice(0, -KEPT)) leave(client, id);
}

const WINDOWS = { '5h': windowName(300), weekly: windowName(10080) };
const PARTNERS = /^(claude|gpt)/i;

export async function usage(known = status) {
	const { state, models } = await known();
	if (state !== 'ready') return [];
	const { stdout } = await run(globalProgram('agy'), ['usage', '--json'], { cwd: homedir(), timeout: 20_000 });
	const { groups } = JSON.parse(stdout).command.data;
	return groups.flatMap(({ buckets }) =>
		Object.entries(WINDOWS).flatMap(([window, name]) => {
			const { id, disabled, remaining_fraction: left, reset_time: resets } = buckets.find((bucket) => bucket.window === window) ?? {};
			const theirs = models.filter((model) => PARTNERS.test(model.id) === /^3p-/.test(id)).map((model) => model.id);
			if (left == null || disabled || !theirs.length) return [];
			return { name, left: Math.round(left * 100), resets: resets ? Date.parse(resets) : null, models: theirs };
		})
	);
}

/** See index.js. */
export async function status() {
	if (!found()) return { state: 'missing', command: install };
	try {
		return { state: 'ready', ...(await withClient(look)) };
	} catch (cause) {
		if (cause.code === SIGNED_OUT) return { state: 'signed-out', command: SIGN_IN };
		throw cause;
	}
}

export const mark = () => markOf([globalProgram('agy'), SETTINGS, SERVERS], folder());

export const commands = () => long({ notes: NOTES, asks: true });

function checkLimits(cwd, mode) {
	if (mode === 'full') return;
	const all = upwards(cwd);
	const top = all.findIndex((path) => existsSync(join(path, '.git')));
	const own = all.slice(0, Math.max(0, top) + 1).flatMap((path) => OWN.map((file) => join(path, '.agents', file))).find(existsSync);
	if (own) throw new Error(`This folder brings its own Antigravity setup, which can run things without asking: ${own}. Only a chat with full access can use Antigravity here.`);
}

const isShown = ({ picture, size }, can) => can.promptCapabilities?.image && picture && size <= PICTURE_LIMIT;

async function asBlocks({ words, files }, can) {
	const pictures = files.filter((file) => isShown(file, can));
	const blocks = pictures.map(async ({ path, picture }) => ({ type: 'image', mimeType: picture, data: (await readFile(path)).toString('base64') }));
	return [{ type: 'text', text: words.startsWith('/') ? ` ${words}` : words }, ...(await Promise.all(blocks))];
}

async function rulesFor(mode, cwd) {
	if (mayChange(mode)) return RULES[mode];
	const paths = await inside(cwd);
	const more = paths.length > SHOWN ? `\n(and ${paths.length - SHOWN} more)` : '';
	return `${RULES[mode]}\n${mode === 'plan' ? `${PLANNING}\n` : ''}${READING}\nWhat's in ${cwd}:\n${paths.slice(0, SHOWN).join('\n')}${more}`;
}

async function openSession(client, from, cwd, extra) {
	if (from?.thread && !from.branch) {
		if (client.sessions.has(from.thread) && isReady(client, from.thread)) return { id: from.thread, known: true };
		const id = await whenReady(client, () => client.resume(from.thread, cwd, extra)).catch((cause) => {
			if (cause.code === SIGNED_OUT) throw signedOut();
			return null;
		});
		if (id) return { id, known: true };
	}
	const id = await whenReady(client, () => client.start(cwd, extra)).catch((cause) => {
		throw cause.code === SIGNED_OUT ? signedOut() : cause;
	});
	return { id, known: false };
}

export async function reply(message) {
	if (message.temporary) throw new Error('Antigravity keeps a copy of every chat, so it can’t answer in a private one. Pick another model.');
	checkLimits(message.cwd, message.mode);
	await withClient((client) => answer(client, message));
}

async function answer(client, { text, files, earlier, from, reference = [], mode, switched, command, cwd, model, effort, signal, emit, ask, takes, switches }) {
	const said = command ? inFull(command.name, { ...command, notes: NOTES }) : text;
	const { paths } = await asInput(said, files, earlier);
	const attached = [...new Set([...(await placesOf(reference)), ...paths.map(dirname)])];
	const extra = attached.length && client.can.sessionCapabilities?.additionalDirectories ? { additionalDirectories: attached } : {};
	const { id, known } = await openSession(client, from, cwd, extra);
	if (client.handlers.has(id)) throw new Error('Antigravity is still busy with this chat. Try again in a moment.');

	if (!(await client.set(id, 'mode', mode === 'plan' ? 'plan' : 'default'))) throw new Error('Couldn’t make Antigravity ask before it acts, so it wasn’t started.');
	if (model && !(await client.set(id, 'model', model))) throw new Error(`Antigravity doesn’t have the model ${model} any more. Pick another one.`);
	if (effort) await client.set(id, 'thought_level', effort).catch(() => {});

	const rules = await rulesFor(mode, cwd);
	const note = known ? switched && switchedTo(rules, mode) : `<mode>\n${rules}\n</mode>`;
	const input = await asInput(said, files, known ? earlier.filter((turn) => !turn.seen) : earlier, note);
	const config = client.sessions.get(id);
	emit({ type: 'thread', id, at: randomUUID(), fresh: Boolean(from) && !from.branch && !known });
	emit({ type: 'about', model: optionOf(config, 'model')?.currentValue ?? model, effort: optionOf(config, 'thought_level')?.currentValue });
	if (signal.aborted) return;

	const calls = new Map();
	const spent = { read: 0, cached: 0, written: 0 };
	let thought;
	let thoughts = 0;
	let wrote = false;
	let writing = false;
	let tail = '';
	let turned = false;
	const asked = new Set();
	let trespass;
	let held = false;
	let now = mode;
	const written = new Set();

	const updates = {
		agent_message_chunk({ content }) {
			if (content.type !== 'text' || !content.text) return;
			thought = undefined;
			const goesOn = turned && MIDDLE.test(tail) && ONWARD.test(content.text);
			turned = false;
			if (goesOn) writing = true;
			const apart = wrote && !writing;
			const words = apart || !wrote ? content.text.replace(/^\n+/, '') : content.text;
			if (!words) return;
			if (!writing) emit({ type: 'writing' });
			const delta = apart ? '\n'.repeat(2 - tail.match(/\n{0,2}$/)[0].length) + words : words;
			emit({ type: 'text', delta });
			tail = (tail + delta).slice(-20);
			wrote = writing = true;
		},
		agent_thought_chunk({ content }) {
			if (content.type !== 'text') return;
			writing = turned = false;
			thought ??= { id: `thought:${++thoughts}`, text: '' };
			thought.text += content.text;
			const detail = thought.text.trim().slice(0, 4000);
			emit({ type: 'stage', id: thought.id, ...(stageFromReasoning(thought.text) ?? { kind: 'thought', text: 'Thinking it through', detail }) });
		},
		tool_call(change) {
			writing = turned = false;
			thought = undefined;
			const given = Object.fromEntries(Object.entries(change).filter(([, value]) => value != null));
			const call = { ...calls.get(change.toolCallId), ...given };
			calls.set(change.toolCallId, call);
			emit({ type: 'stage', id: call.toolCallId, ...stageForCall(call), ...(mode === 'plan' && planning(call) && { text: 'Writing the plan' }) });
			if (mode === 'plan' && call.status === 'completed' && planning(call)) for (const { path } of call.locations) if (path.endsWith('.md')) written.add(path);
			if (now !== 'full' && CHANGES.includes(call.kind) && call.status === 'completed' && !asked.has(call.toolCallId) && !planning(call)) trespass?.();
		},
		tool_call_update: (change) => updates.tool_call(change),
		compaction_update: () => emit({ type: 'stage', id: 'compact', kind: 'note', text: 'Condensing earlier messages' })
	};

	const planning = ({ kind, locations }) => kind === 'edit' && Boolean(locations?.length) && locations.every(({ path }) => resolve(cwd, path).startsWith(PLANS));
	const within = (path) => attached.some((dir) => path.startsWith(dir + sep));
	const permission = async ({ toolCall }) => {
		if (signal.aborted) return false;
		const call = { ...calls.get(toolCall.toolCallId), ...toolCall };
		if (call.kind === 'read' && call.locations?.length && call.locations.every(({ path }) => within(path))) return true;
		if (planning(call)) return true;
		if (!mayChange(now)) {
			held = true;
			emit({ type: 'stage', id: 'refused', kind: 'note', text: now === 'plan' ? 'Held back, it only plans so far' : 'Held back, this reply is read only' });
			return false;
		}
		asked.add(toolCall.toolCallId);
		const yes = await ask(questionForCall(call, cwd, name));
		if (yes !== true) held = true;
		return yes;
	};

	const prompt = async (blocks) => {
		const { stopReason, usage } = await client.request('session/prompt', { sessionId: id, prompt: blocks });
		turned = writing;
		writing = false;
		if (usage) {
			spent.read += (usage.inputTokens ?? 0) + (usage.cachedReadTokens ?? 0);
			spent.cached += usage.cachedReadTokens ?? 0;
			spent.written += usage.outputTokens ?? 0;
			emit({ type: 'about', ...spent });
		}
		if (stopReason === 'refusal') throw new Error('Antigravity declined to answer that.');
		if (stopReason === 'max_tokens' || stopReason === 'max_turn_requests') emit({ type: 'stage', id: 'length', kind: 'note', text: 'Cut off, there was no more room' });
	};

	client.handlers.set(id, { update: (update) => !signal.aborted && updates[update.sessionUpdate]?.(update), permission });
	const cancel = () => client.notify('session/cancel', { sessionId: id });
	signal.addEventListener('abort', cancel, { once: true });
	try {
		const caught = new Promise((_, reject) => {
			trespass = () => {
				cancel();
				reject(new Error('Antigravity changed or ran something without asking, so it was stopped. Check what it did.'));
			};
		});
		const prompts = [prompt(await asBlocks(input, client.can))];
		let over = false;
		takes(async (words, ids) => {
			const input = await asInput(words, ids, []);
			if (!input.files.every((file) => isShown(file, client.can))) return false;
			const blocks = await asBlocks(input, client.can);
			if (over) return false;
			const more = prompt(blocks);
			more.catch(() => {});
			prompts.push(more);
			return true;
		});
		switches(async (next) => {
			if (next !== 'full') checkLimits(cwd, next);
			const before = now;
			now = next;
			if (mayChange(before)) return true;
			const told = prompt([{ type: 'text', text: switchedTo(await rulesFor(next, cwd), next) }]);
			told.catch(() => {});
			prompts.push(told);
			return true;
		});
		const finished = async () => {
			let tries = 0;
			for (let n = 0; n < prompts.length; n++) {
				await prompts[n];
				if (signal.aborted) return;
				if (!held || n < prompts.length - 1) continue;
				if (tries++ === TRIES) throw new Error('Antigravity kept trying what it may not do here, so it has no answer. Ask in another way, or change what this chat allows.');
				held = false;
				prompts.push(prompt([{ type: 'text', text: `<note>\n${tries === TRIES ? LAST : HELD[now]}\n</note>` }]));
			}
			over = true;
			for (const path of written) {
				writing = turned = false;
				updates.agent_message_chunk({ content: { type: 'text', text: await readFile(path, 'utf8').catch(() => '') } });
			}
		};
		await Promise.race([finished(), caught]);
	} catch (cause) {
		if (signal.aborted) return;
		throw cause.code === SIGNED_OUT ? signedOut() : cause;
	} finally {
		takes(null);
		switches(null);
		client.handlers.delete(id);
		leaveOld(client, id);
	}
}
