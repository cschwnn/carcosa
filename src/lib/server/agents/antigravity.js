// Google's Antigravity CLI.

import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { asInput } from '../files.js';
import { folder, globalProgram, RULES, upwards } from '../local.js';
import { choicesOf, connect, optionOf } from './acp.js';
import { inFull, long } from './commands.js';
import { questionForCall, stageForCall, stageFromReasoning } from './stages.js';

export const name = 'Antigravity';
export const install = 'curl -fsSL https://antigravity.google/cli/install.sh | bash';
export const found = () => Boolean(globalProgram('agy'));

const SIGN_IN = 'agy login';
const SIGNED_OUT = -32000;
const FRESH = 10 * 60_000;
const HOME = join(homedir(), '.gemini', 'antigravity-cli');
const SETTINGS = join(HOME, 'settings.json');
const PLANS = join(HOME, 'brain') + sep;
const APART = 'carcosa';
const ASKS = ['write_file(*)', 'command(*)', 'mcp(*)'];
const OWN = ['hooks.json', 'plugins.json', 'plugins', 'mcp_config.json'];
const CHANGES = ['edit', 'delete', 'move', 'execute'];
const PICTURE_LIMIT = 15 * 1024 * 1024;
const NOTES = 'AGENTS.md';

const signedOut = () => new Error(`Antigravity isn’t signed in on this computer. In Terminal, run: ${SIGN_IN}`);

const SLOT = Symbol.for('local-chat.antigravity 1');

async function keepAsking() {
	const settings = await readFile(SETTINGS, 'utf8')
		.catch((cause) => (cause.code === 'ENOENT' ? '{}' : Promise.reject(cause)))
		.then(JSON.parse)
		.catch(() => {
			throw new Error(`Couldn’t read Antigravity’s settings in ${SETTINGS}.`);
		});
	const permissions = { ...settings.permissions, ask: [...new Set([...(settings.permissions?.ask ?? []), ...ASKS])] };
	await mkdir(join(HOME, APART), { recursive: true });
	await writeFile(join(HOME, APART, 'settings.json'), JSON.stringify({ ...settings, toolPermission: 'request-review', permissions }, null, '\t'));
}

function getClient() {
	const bin = globalProgram('agy');
	if (!bin) throw new Error('Antigravity isn’t installed on this computer.');
	const now = globalThis[SLOT];
	if (now && !now.client?.over) return now.ready;
	const slot = (globalThis[SLOT] = { busy: 0 });
	const start = async () => {
		await keepAsking();
		return connect({ name, bin, args: ['acp', '--cli_dir_name', APART], cwd: folder() });
	};
	slot.ready = start().then(
		(client) => (slot.client = client),
		(cause) => {
			if (globalThis[SLOT] === slot) globalThis[SLOT] = undefined;
			throw cause;
		}
	);
	return slot.ready;
}

const endIfDone = (slot) => slot.old && !slot.busy && slot.ready.then((client) => client.kill(), () => {});

export function close() {
	const slot = globalThis[SLOT];
	if (!slot) return;
	globalThis[SLOT] = undefined;
	slot.old = true;
	endIfDone(slot);
}

async function look(client) {
	const id = await client.start(folder());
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
	if (client.can.sessionCapabilities?.close) await client.request('session/close', { sessionId: id }).catch(() => {});
	client.sessions.delete(id);
	return { models, usual };
}

/** See index.js. */
export async function status() {
	if (!found()) return { state: 'missing', command: install };
	const client = await getClient();
	if (!(Date.now() - client.looked?.at < FRESH)) {
		const looked = (client.looked = { at: Date.now(), asked: look(client) });
		looked.asked.catch(() => client.looked === looked && (client.looked = undefined));
	}
	try {
		return { state: 'ready', ...(await client.looked.asked) };
	} catch (cause) {
		if (cause.code === SIGNED_OUT) return { state: 'signed-out', command: SIGN_IN };
		throw cause;
	}
}

export const commands = () => long({ notes: NOTES, asks: true });

function checkLimits(cwd, mode) {
	if (mode === 'full') return;
	const all = upwards(cwd);
	const top = all.findIndex((path) => existsSync(join(path, '.git')));
	const own = all.slice(0, Math.max(0, top) + 1).flatMap((path) => OWN.map((file) => join(path, '.agents', file))).find(existsSync);
	if (own) throw new Error(`This folder brings its own Antigravity setup, which can run things without asking: ${own}. Only a chat with full access can use Antigravity here.`);
}

async function asBlocks({ words, files }, can) {
	const pictures = can.promptCapabilities?.image ? files.filter(({ picture, size }) => picture && size <= PICTURE_LIMIT) : [];
	const blocks = pictures.map(async ({ path, picture }) => ({ type: 'image', mimeType: picture, data: (await readFile(path)).toString('base64') }));
	return [{ type: 'text', text: words.startsWith('/') ? ` ${words}` : words }, ...(await Promise.all(blocks))];
}

async function openSession(client, from, cwd, extra) {
	if (from?.thread && !from.branch) {
		if (client.sessions.has(from.thread)) return { id: from.thread, known: true };
		const id = await client.resume(from.thread, cwd, extra).catch((cause) => {
			if (cause.code === SIGNED_OUT) throw signedOut();
			return null;
		});
		if (id) return { id, known: true };
	}
	const id = await client.start(cwd, extra).catch((cause) => {
		throw cause.code === SIGNED_OUT ? signedOut() : cause;
	});
	return { id, known: false };
}

export async function reply(message) {
	if (message.temporary) throw new Error('Antigravity keeps a copy of every chat, so it can’t answer in a private one. Pick another model.');
	checkLimits(message.cwd, message.mode);
	const client = await getClient();
	const slot = globalThis[SLOT] ?? {};
	slot.busy++;
	await answer(client, message).finally(() => {
		slot.busy--;
		endIfDone(slot);
	});
}

async function answer(client, { text, files, earlier, from, mode, switched, command, cwd, model, effort, signal, emit, ask, takes }) {
	const said = command ? inFull(command.name, { ...command, notes: NOTES }) : text;
	const { paths } = await asInput(said, files, earlier);
	const attached = [...new Set(paths.map(dirname))];
	const extra = attached.length && client.can.sessionCapabilities?.additionalDirectories ? { additionalDirectories: attached } : {};
	const { id, known } = await openSession(client, from, cwd, extra);
	if (client.handlers.has(id)) throw new Error('Antigravity is still busy with this chat. Try again in a moment.');

	if (!(await client.set(id, 'mode', 'default'))) throw new Error('Couldn’t make Antigravity ask before it acts, so it wasn’t started.');
	if (model && !(await client.set(id, 'model', model))) throw new Error(`Antigravity doesn’t have the model ${model} any more. Pick another one.`);
	if (effort) await client.set(id, 'thought_level', effort).catch(() => {});

	const note = (!known || switched) && `<mode>\n${RULES[mode]}\n</mode>`;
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
	const asked = new Set();
	let trespass;

	const updates = {
		agent_message_chunk({ content }) {
			if (content.type !== 'text' || !content.text) return;
			thought = undefined;
			const apart = wrote && !writing;
			const words = apart || !wrote ? content.text.replace(/^\n+/, '') : content.text;
			if (!words) return;
			if (!writing) emit({ type: 'writing' });
			const delta = apart ? '\n'.repeat(2 - tail.match(/\n{0,2}$/)[0].length) + words : words;
			emit({ type: 'text', delta });
			tail = (tail + delta).slice(-2);
			wrote = writing = true;
		},
		agent_thought_chunk({ content }) {
			if (content.type !== 'text') return;
			writing = false;
			thought ??= { id: `thought:${++thoughts}`, text: '' };
			thought.text += content.text;
			const detail = thought.text.trim().slice(0, 4000);
			emit({ type: 'stage', id: thought.id, ...(stageFromReasoning(thought.text) ?? { kind: 'thought', text: 'Thinking it through', detail }) });
		},
		tool_call(change) {
			writing = false;
			thought = undefined;
			const given = Object.fromEntries(Object.entries(change).filter(([, value]) => value != null));
			const call = { ...calls.get(change.toolCallId), ...given };
			calls.set(change.toolCallId, call);
			emit({ type: 'stage', id: call.toolCallId, ...stageForCall(call) });
			if (mode !== 'full' && CHANGES.includes(call.kind) && call.status === 'completed' && !asked.has(call.toolCallId) && !planning(call)) trespass?.();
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
		if (mode === 'read') {
			emit({ type: 'stage', id: 'refused', kind: 'note', text: 'Held back, this chat is read only' });
			return false;
		}
		asked.add(toolCall.toolCallId);
		return ask(questionForCall(call, cwd, name));
	};

	const prompt = async (blocks) => {
		const { stopReason, usage } = await client.request('session/prompt', { sessionId: id, prompt: blocks });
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
		takes(async (words) => {
			const more = prompt([{ type: 'text', text: words.startsWith('/') ? ` ${words}` : words }]);
			more.catch(() => {});
			prompts.push(more);
			return true;
		});
		const finished = async () => {
			for (let n = 0; n < prompts.length; n++) await prompts[n];
		};
		await Promise.race([finished(), caught]);
	} catch (cause) {
		if (signal.aborted) return;
		throw cause.code === SIGNED_OUT ? signedOut() : cause;
	} finally {
		takes(null);
		client.handlers.delete(id);
	}
}
