// Talks to Claude Code on this computer: one `claude -p` per message
// (JSON messages, one per line, over stdin and stdout). It uses its own sign-in.
//
// Normally the chat can look but not touch: only tools that read files in its folder and
// search the web, no permission ever granted, and nobody's hooks or MCP tools.
// The other modes also have tools to change files and run commands, and the person's MCP
// servers. Claude Code hands every question about those to the chat. That asks the person,
// or with full access just says yes, see runs.js.
// The skills of the person's plugins work in every mode, their MCP servers where the others do.

import { execFile, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { compacted, inFull, long } from './commands.js';
import { asInput, placesOf } from '../files.js';
import { folder, globalProgram, instructions, RULES, switchedTo, whereabouts } from '../local.js';
import { mayChange } from '../../settings/modes.js';
import { serversOff } from '../settings/tools.js';
import { MARK } from '../remote/agents.js';
import { questionFor, stageForTool, stageFromNote, stageFromReasoning } from './stages.js';
import { keep, watch } from './kept.js';
import { markOf } from './known.js';
import { talk } from './talk.js';
import { windowName } from '../../settings/usage.js';

export const name = 'Claude';
export const forgetful = true;
export const plans = true;
export const plugged = true;
export const found = () => Boolean(globalProgram('claude'));

const run = promisify(execFile);

const ALWAYS = ['--restricted', '--allowedTools', 'WebSearch'];
const looks = (...more) => [...ALWAYS, '--strict-mcp-config', '--tools', ['Read,Glob,Grep,WebSearch', ...more].join(), '--permission-prompts', 'none'];
const acts = (...more) => [...ALWAYS, '--tools', ['Read,Glob,Grep,WebSearch,Edit,Write,Bash', ...more].join(), '--permission-prompt-tool', 'stdio'];
// How long to wait for the MCP servers, in ms. For its first moments Claude Code lists none or only some of them,
// so the first time in a folder it gets `first` to name them all.
const CONNECTING = { every: 150, first: 1500, most: 5000 };
export const install = 'curl -fsSL https://claude.ai/install.sh | bash';
const SIGN_IN = 'claude auth login';
const PICTURE_LIMIT = 3.5 * 1024 * 1024; // bigger ones Claude opens by path, which shrinks them
const ONLY_SKILLS = { disableAllHooks: true, disableSkillShellExecution: true, disableBundledSkills: true, skillOverrides: { doctor: 'off', 'plugin-authoring': 'off' } };
// Only the last --settings counts, so everything goes into one. Claude Code runs commands that it takes for harmless,
// such as git diff, without a question. But a folder's own git settings can make those run anything. So every one asks.
// `off` are the MCP servers that aren't even started.
const settings = (act, fast, off = [], plugins = []) => [
	'--settings',
	JSON.stringify({
		permissions: { ...(act && { ask: ['Bash', 'Edit', 'Write', 'mcp__*'] }), ...(plugins.length && { allow: ['Skill'] }) },
		...(act && { deniedMcpServers: off.map((serverName) => ({ serverName })) }),
		...(plugins.length && { enabledPlugins: Object.fromEntries(plugins.map(({ id }) => [id, true])), ...ONLY_SKILLS }),
		...(fast && { fastMode: true })
	})
];
const NO_LONGER_FAST = ['claude-opus-4-8']; // Claude Code still offers it, but every request would fail
const ASIDE = { characters: 160, ms: 700 }; // how much is held back until it's clear whether it starts the reply

const told = new Map(); // by thread, what it was last told about the plugins
const servers = new Map(); // by folder and the ones switched off, the MCP servers there were last time

// If this server was started by a Claude session, that session's own keys and settings stay out of the chat.
// So does NODE_ENV, which Vite sets for the chat itself: with it, `npm install` would leave things out.
// The mark tells which web servers it starts, see remote/agents.js.
function environment() {
	const inside = Boolean(process.env.CLAUDECODE);
	const own = ([key]) => key !== 'NODE_ENV' && (!inside || key === 'CLAUDE_CONFIG_DIR' || !/^(CLAUDE|ANTHROPIC)/.test(key));
	return { ...Object.fromEntries(Object.entries(process.env).filter(own)), CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1', ...MARK };
}

/** Starts Claude Code in a folder and hands every message it prints to `on`. `ended` resolves to its complaints, if any. */
function start(cwd, args, on, limits = looks(), mode = null) {
	const bin = globalProgram('claude');
	if (!bin) throw new Error('Claude Code isn’t installed on this computer.');
	const format = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose'];
	const entry = keep({ agent: 'claude', mode });
	entry.busy++;
	const child = watch(entry, spawn(bin, [...format, ...limits, ...args], { cwd, env: environment(), stdio: ['pipe', 'pipe', 'pipe'] }));

	const { write, complaint } = talk(child, on);
	const ended = new Promise((resolve) => {
		child.on('error', (cause) => resolve(cause.message));
		child.on('close', () => resolve(complaint()));
	});
	return { child, ended, write };
}

function failure(complaint) {
	if (complaint) console.error('[claude]', complaint);
	return new Error(
		/unknown option/.test(complaint)
			? 'This version of Claude Code is too old for this chat. Update it with: claude update'
			: 'Claude stopped unexpectedly. The server’s terminal has the details.'
	);
}

// "claude-opus-5-6[1m]" is the same model with more room.
const plain = (model) => model.replace(/\[.*\]$/, '');

// With a subscription a model is "Opus 5.6", "For complex work". With an API key it's
// "Opus", "Opus 5.6 · For complex work · $4/$20 per Mtok".
function describe({ value, resolvedModel, displayName, description = '', supportedEffortLevels = [], supportsFastMode }) {
	const about = description.split(' · ').filter((part) => !part.includes('$'));
	const full = about[0]?.startsWith(displayName) ? about.shift() : displayName;
	return {
		id: value,
		full: plain(resolvedModel ?? value),
		name: full,
		about: about.join(' · '),
		effort: supportedEffortLevels.includes('medium') ? 'medium' : supportedEffortLevels[0], // Claude Code's own default
		efforts: supportedEffortLevels.map((id) => ({ id })),
		fast: supportsFastMode && !NO_LONGER_FAST.includes(plain(resolvedModel ?? value))
	};
}

/** Asks Claude Code itself something, one answer per question. Nothing is sent to a model. */
async function inquire(args, ...subtypes) {
	const told = subtypes.map(() => Promise.withResolvers());
	const { child, ended, write } = start(folder(), ['--no-session-persistence', ...args], ({ type, response }) => {
		if (type === 'control_response') told[Number(response.request_id)]?.resolve(response.response);
	});
	ended.then((complaint) => told.forEach(({ reject }) => reject(failure(complaint))));
	const timer = setTimeout(() => child.kill(), 15_000);
	subtypes.forEach((subtype, i) => write({ type: 'control_request', request_id: String(i), request: { subtype } }));
	return Promise.all(told.map(({ promise }) => promise)).finally(() => {
		clearTimeout(timer);
		child.kill();
	});
}

const WINDOWS = { five_hour: windowName(300), seven_day: windowName(10080) };

/** How much of the plan's limits is used. See index.js. */
export async function usage() {
	if (!globalProgram('claude')) return [];
	const [, { rate_limits: limits } = {}] = await inquire([], 'initialize', 'get_usage');
	return Object.entries(WINDOWS)
		.filter(([id]) => limits?.[id]?.utilization != null)
		.map(([id, name]) => ({
			name,
			left: Math.max(0, 100 - Math.round(limits[id].utilization)),
			resets: limits[id].resets_at ? Date.parse(limits[id].resets_at) : null
		}));
}

/** Whether Claude Code can be used here, and with which models. See index.js. */
export async function status() {
	if (!globalProgram('claude')) return { state: 'missing', command: install };
	// Asks for fast mode only to hear whether this account can have it.
	const [{ models, account = {}, fast_mode_disabled_reason: slow }] = await inquire(settings(false, true), 'initialize');

	if (account.tokenSource === 'none' && !account.apiKeySource) return { state: 'signed-out', command: SIGN_IN };
	const usual = models.find(({ value }) => value === 'default');
	const list = models.filter((model) => model !== usual);
	const price = account.apiKeySource ? 'at a higher price' : 'paid from usage credits';
	return {
		state: 'ready',
		models: list.map(describe).map((model) => ({ ...model, fast: model.fast && !slow ? `Up to 2.5x speed, ${price}` : undefined })),
		usual: { model: list.find(({ resolvedModel }) => resolvedModel === usual?.resolvedModel)?.value }
	};
}

// Restricted, Claude Code leaves out the servers added with `claude mcp add`. The ones for all folders are
// in this file, which can be handed to it as it is. A folder's own ones stay out.
const OWN_SERVERS = join(environment().CLAUDE_CONFIG_DIR ?? homedir(), '.claude.json');
async function account() {
	const { oauthAccount: who = {}, customApiKeyResponses: keys, mcpServers } = await readFile(OWN_SERVERS, 'utf8').then(JSON.parse).catch(() => ({}));
	return [who.accountUuid, who.organizationUuid, keys, mcpServers];
}

export async function mark() {
	const home = environment().CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude');
	return markOf([globalProgram('claude'), join(home, 'settings.json'), join(home, 'plugins', 'installed_plugins.json')], await account(), existsSync(join(home, '.credentials.json')));
}

const ownServers = async () =>
	readFile(OWN_SERVERS, 'utf8')
		.then((text) => Object.keys(JSON.parse(text).mcpServers ?? {}))
		.catch(() => []);

// Each server is a line: "name: address or command - ✔ Connected". There's no other form to ask for.
const ACCOUNT = /^claude\.ai /; // how the ones from the person's account begin
function asServer(line) {
	const [, name, target, words] = line.match(/^(.+?): (.*) - \W*(.+)$/) ?? [];
	if (!name) return [];
	const state =
		(/^connected/i.test(words) && 'connected') ||
		(/authenticat|log ?in|sign ?in/i.test(words) && 'sign-in') ||
		(/approv/i.test(words) && 'approval') ||
		(/disabled/i.test(words) && 'off') ||
		(/not checked/i.test(words) && 'on') ||
		(/fail|error|timed/i.test(words) && 'failed') ||
		words;
	return { id: name, name: name.replace(ACCOUNT, ''), about: whereabouts(target.split(' ')[0]), state };
}

async function installed() {
	const { stdout } = await run(globalProgram('claude'), ['plugin', 'list', '--json'], { cwd: '/', env: environment(), timeout: 20_000 });
	return JSON.parse(stdout)
		.filter(({ id }) => !id.endsWith('@builtin')) // parts of Claude Code itself
		.map((plugin) => ({ ...plugin, name: plugin.displayName ?? plugin.id.split('@')[0], path: plugin.readFromFolder ?? plugin.installPath, serves: Object.keys(plugin.mcpServers ?? {}).length > 0 }));
}

function introduce(plugins, act) {
	const names = (some) => some.map(({ name }) => name).join(', ');
	const serving = plugins.filter(({ serves }) => serves);
	return [
		`The person's plugins that are on here: ${names(plugins)}. When they name one, also with a slash or spelled a little differently, they mean that plugin.`,
		'What a plugin can do is in its skills, called "plugin:skill", which you use with the Skill tool, and in its MCP tools.',
		...(!act && serving.length ? [`MCP tools don't work in this mode, so what ${names(serving)} would do with them has to wait for Asks first or Full access. If they ask for it, tell them that.`] : [])
	].join('\n');
}

/** What Claude Code has of its own in a folder. It tries every server to see whether it answers. See index.js. */
export async function connections(cwd) {
	const bin = globalProgram('claude');
	if (!bin) return { state: 'missing' };
	const ask = async (...args) => (await run(bin, args, { cwd, env: environment(), timeout: 45_000 })).stdout;
	const [servers, plugins, own, off] = await Promise.all([ask('mcp', 'list'), installed(), ownServers(), serversOff('claude')]);
	return {
		servers: servers
			.split('\n')
			.flatMap(asServer)
			.filter(({ id }) => ACCOUNT.test(id) || own.includes(id)) // chats have no others
			.map((server) => ({ ...server, on: server.state !== 'off' && !off.includes(server.id) })),
		plugins: plugins.map(({ id, name, summary, version, enabled, serves }) => ({ id, name, about: summary ?? version ?? '', on: enabled, state: 'on', serves }))
	};
}

/** Switches a plugin on or off in Claude Code's own settings, for everything on this computer that uses them. */
export async function switchPlugin(cwd, id, on) {
	if (!/^\w[\w.@-]*$/.test(id)) throw new Error(`Claude Code has no plugin called ${id}.`);
	await run(globalProgram('claude'), ['plugin', on ? 'enable' : 'disable', id], { cwd: '/', env: environment(), timeout: 20_000 });
}

// Its own commands that work here. The others are for its own screen, or start things without a question.
const OWN = [
	{ name: 'compact', about: 'Sum up the chat so far, to make room', needs: 'copy' },
	{ name: 'context', about: 'What fills up the model’s memory', needs: 'copy' }
];

/** See commands.js. */
export const commands = () => [...OWN, ...long({ notes: 'CLAUDE.md', asks: true })];

// A message that starts with a slash would be taken for a command.
const asWords = (text) => ({ type: 'text', text: text.startsWith('/') ? ` ${text}` : text });

const isShown = (file) => file.picture && file.size <= PICTURE_LIMIT;

async function asContent({ words, files }) {
	const pictures = files.filter(isShown);
	return [
		asWords(words),
		...(await Promise.all(
			pictures.map(async ({ path, picture }) => ({
				type: 'image',
				source: { type: 'base64', media_type: picture, data: (await readFile(path)).toString('base64') }
			}))
		))
	];
}

/** Sends one message. Same arguments and events as in codex.js. */
export async function reply({ text, files, earlier, from, reference = [], mode, switched, command, temporary, cwd, model, effort, fast, signal, emit, ask, takes, switches }) {
	const act = mayChange(mode);
	const off = act ? await serversOff('claude') : [];
	const ownOnes = act && (await ownServers()).length ? ['--mcp-config', OWN_SERVERS] : [];
	const plugins = await installed().then(
		(all) => all.filter(({ enabled }) => enabled),
		(cause) => {
			console.error('[claude]', cause);
			emit({ type: 'stage', id: 'plugins', kind: 'note', text: 'Couldn’t load the plugins, going on without them' });
			return [];
		}
	);
	const own = OWN.some(({ name }) => name === command?.name) && command.name;
	if (own && (!from || earlier.some((turn) => !turn.seen))) throw new Error(`Claude hasn’t seen all of this chat yet. Send it a message first, then use /${own}.`);
	if (own === 'context') temporary = true; // it only looks, so it leaves no trace in Claude's copy
	const said = command && !own ? inFull(command.name, { ...command, notes: 'CLAUDE.md' }) : text;

	const intro = plugins.length ? introduce(plugins, act) : '';
	const once = async (known) => {
		const news = known && !own && (told.get(known.thread) ?? '') !== intro && `<plugins>\nThis replaces everything said about plugins and skills before.\n${intro || 'No plugins are on here any more.'}\n</plugins>`;
		const notes = [switched && switchedTo(RULES[mode], mode), news].filter(Boolean).join('\n\n');
		const input = await asInput(said, files, known ? earlier.filter((turn) => !turn.seen) : earlier, notes);
		const places = [...(await placesOf(reference)), ...input.paths.map((path) => dirname(path)), ...plugins.map(({ path }) => path)];
		const args = [
			'--include-partial-messages',
			'--append-system-prompt',
			await instructions(cwd, ['CLAUDE.md', 'AGENTS.md'], [RULES[mode], intro].filter(Boolean).join('\n\n')),
			...(model ? ['--model', model] : []),
			...(effort ? ['--effort', effort] : []),
			...(mode === 'plan' ? ['--permission-mode', 'plan'] : []),
			...settings(act, fast, off, plugins),
			...ownOnes,
			...(known ? ['--resume', known.thread] : []),
			...(known?.branch ? ['--fork-session', '--resume-session-at', known.at] : []),
			...(temporary ? ['--no-session-persistence'] : []),
			...(places.length ? ['--add-dir', ...places] : [])
		];
		if (!own && !plugins.length) args.push('--disable-slash-commands');
		const content = own ? [{ type: 'text', text: `/${own} ${command.words}`.trim() }] : await asContent(input);
		const listen = (event) => {
			if (event.type === 'thread' && !(own && known)) told.set(event.id, intro);
			emit(event);
		};
		return turn(cwd, args, content, { act, mode, off, plugins, own, effort, signal, emit: listen, ask, takes, switches, temporary, fresh: Boolean(from) && !known });
	};
	const known = from?.branch && !from.at ? null : from;
	if (own && !known) throw new Error(`Claude’s own copy of this chat can’t go back to this point. Send it a message first, then use /${own}.`);
	if ((await once(known)) !== 'forgotten') return;
	if (own) throw new Error('Claude no longer has its own copy of this chat. Send it a message first.');
	await once(null);
}

const rounded = (tokens) => (tokens < 1000 ? tokens : `${Math.round(tokens / 100) / 10}k`);
const namesOf = (all) => all.map(({ name }) => name);

// `own` is one of Claude Code's own commands, which answers all at once and without a model's words.
async function turn(cwd, args, content, { act, mode, off, plugins, own, effort, signal, emit, ask, takes, switches, temporary, fresh }) {
	if (signal.aborted) return;
	let last; // the kind of the latest step
	let held = ''; // the start of some text, which may turn out to be a note
	let holding = 0; // since when
	let talking = false; // the current message has started writing the reply
	let wrote = false;
	let cut = false; // the connection dropped mid-sentence, and the next text carries on from there
	let thinking; // the id of the step that shows its current thought
	let parts = 0;
	let signedOut = false;
	let model; // the one that really answers
	let result;
	let thread; // what Claude Code calls this chat
	const asked = new Map(); // what it's waiting to be allowed, by request → takes the question back
	const added = new Set(); // the ids of words that came while it was replying, until a result answers them
	let sizes; // before and after the chat was made shorter
	let connected; // called with the state of the MCP servers
	const place = [cwd, ...off, '', ...plugins.map(({ id }) => id)].join('\n');

	const stage = (id, found) => {
		if (!found) return;
		last = found.kind;
		emit({ type: 'stage', id, ...found });
	};
	const asThought = (note) => note && { ...note, kind: 'thought' };

	const say = (delta) => {
		if (!delta) return;
		emit({ type: 'text', delta });
		wrote = true;
	};
	const whole = (text) => {
		emit({ type: 'writing' });
		say(text);
	};
	const release = () => {
		if (!holding) return;
		holding = 0;
		if (!held) return;
		talking = true;
		emit({ type: 'writing' });
		if (wrote && !cut) say('\n\n');
		cut = false;
		say(held);
	};

	const partial = {
		message_start({ message }) {
			talking = false;
			if (message.model !== model) emit({ type: 'about', model: plain((model = message.model)), effort });
		},
		content_block_start({ content_block: { type } }) {
			const id = `part:${++parts}`;
			if (type === 'text' && !holding && !talking) [held, holding] = ['', Date.now()];
			// What it says right before using a tool is a step, not part of the reply.
			if (type === 'tool_use' && holding && held) {
				holding = 0;
				stage(id, stageFromNote(held));
			}
			// Thinking can come without a word about it. Say so once, not for every piece.
			if (type === 'thinking') {
				thinking = id;
				if (last !== 'thought') stage(id, { kind: 'thought', text: 'Thinking it through' });
			}
		},
		content_block_delta({ delta }) {
			if (delta.type !== 'text_delta') return;
			if (!holding) return say(delta.text);
			held += delta.text;
			if (held.length > ASIDE.characters || Date.now() - holding > ASIDE.ms) release();
		},
		message_delta: ({ delta }) => delta.stop_reason !== 'tool_use' && release(),
		message_stop: release
	};

	const events = {
		system(message) {
			// A private chat isn't kept, so there's nothing to come back to.
			if (message.subtype === 'init' && !temporary) emit({ type: 'thread', id: (thread = message.session_id), fresh });
			if (message.status === 'compacting') stage('compact', { kind: 'tool', icon: 'again', text: 'Summing up the chat so far' });
			if (message.subtype === 'compact_boundary') sizes = message.compact_metadata;
			if (message.subtype === 'api_retry') stage('retry', { kind: 'note', text: 'No answer yet, trying again' });
		},
		stream_event: ({ event }) => partial[event.type]?.(event),
		assistant({ message, error, uuid }) {
			if (thread && uuid) emit({ type: 'thread', id: thread, at: uuid });
			signedOut ||= error === 'authentication_failed';
			if (own) for (const { type, text } of message.content) if (type === 'text') whole(text);
			for (const block of message.content) {
				if (block.type === 'tool_use') stage(block.id, stageForTool(block));
				if (block.type === 'thinking' && block.thinking) {
					stage(thinking, stageFromReasoning(block.thinking) ?? asThought(stageFromNote(block.thinking)));
				}
			}
		},
		user({ isSynthetic, uuid }) {
			cut ||= Boolean(isSynthetic);
			if (own === 'compact' && uuid) emit({ type: 'thread', id: thread, at: uuid }); // the summary, which is what it goes on from
		},
		result(message) {
			if (message.origin?.kind === 'task-notification' && !message.user_message_uuids?.length) return;
			result = message;
			if (own === 'compact' && sizes) whole(compacted(name, `${rounded(sizes.pre_tokens)} tokens became ${rounded(sizes.post_tokens)}`));
			else if (own && !wrote && !message.is_error) whole(message.result || `/${own} had nothing to say.`);
			if (act) write({ type: 'control_request', request_id: 'servers after', request: { subtype: 'mcp_status' } });
			for (const id of message.user_message_uuids ?? []) added.delete(id);
			// What came too late for this answer gets one of its own, right after it.
			if (added.size && message.user_message_uuids && !message.is_error) return;
			takes(null);
			child.stdin.end();
		},
		async control_request({ request_id, request }) {
			if (request.subtype !== 'can_use_tool') return;
			const back = new AbortController();
			asked.set(request_id, back);
			const yes = await ask(questionFor(request, cwd), back.signal);
			if (!asked.delete(request_id)) return; // it isn't waiting any more
			const response = yes ? { behavior: 'allow', updatedInput: request.input } : { behavior: 'deny', message: 'The person said no to this.' };
			write({ type: 'control_response', response: { subtype: 'success', request_id, response } });
		},
		control_cancel_request({ request_id }) {
			const back = asked.get(request_id);
			asked.delete(request_id);
			back?.abort();
		},
		control_response({ response }) {
			const all = response.response?.mcpServers;
			if (!all) return;
			if (result) servers.set(place, namesOf(all));
			else connected?.(all);
		}
	};

	const hear = (message) => {
		if (!signal.aborted && !message.parent_tool_use_id) events[message.type]?.(message);
	};
	const { child, ended, write } = start(cwd, args, hear, (act ? acts : looks)(...(plugins.length ? ['Skill'] : [])), mode);
	const interrupt = () => {
		child.kill('SIGINT'); // lets it keep what was said so far
		setTimeout(() => child.kill('SIGKILL'), 3000).unref();
	};
	signal.addEventListener('abort', interrupt, { once: true });
	switches(() => act);
	// It doesn't wait for its MCP servers by itself, and would answer without them.
	const connect = async () => {
		const began = Date.now();
		const before = servers.get(place);
		write({ type: 'control_request', request_id: 'hello', request: { subtype: 'initialize' } });
		for (let n = 0; Date.now() - began < CONNECTING.most && !signal.aborted; n++) {
			const { promise, resolve } = Promise.withResolvers();
			connected = resolve;
			write({ type: 'control_request', request_id: `servers ${n}`, request: { subtype: 'mcp_status' } });
			const all = await Promise.race([promise, ended.then(() => null)]);
			if (!all) return;
			const named = before ? before.every((name) => namesOf(all).includes(name)) : Date.now() - began > CONNECTING.first;
			if (named && !all.some(({ status }) => status === 'pending')) return;
			await new Promise((done) => setTimeout(done, CONNECTING.every));
		}
	};
	if (act) await connect();
	write({ type: 'user', message: { role: 'user', content }, parent_tool_use_id: null });
	if (!own && !signal.aborted)
		takes(async (text, ids) => {
			const input = await asInput(text, ids, []);
			if (!input.files.every(isShown)) return false;
			const content = await asContent(input);
			if (child.stdin.writableEnded) return false;
			const uuid = randomUUID();
			added.add(uuid);
			// It reads them after the tools it's using now.
			write({ type: 'user', uuid, priority: 'next', message: { role: 'user', content }, parent_tool_use_id: null });
			return true;
		});

	const complaint = await ended;
	takes(null);
	if (signal.aborted) return;
	if (!result) throw failure(complaint);
	if (model && result.usage) {
		const { input_tokens, cache_read_input_tokens: cached = 0, cache_creation_input_tokens = 0, output_tokens, speed } = result.usage;
		emit({ type: 'about', read: input_tokens + cached + cache_creation_input_tokens, cached, written: output_tokens, fast: speed === 'fast' });
	}
	if (!result.is_error) return;
	const problem = result.result ?? result.errors?.join(' ') ?? '';
	if (/No conversation found/i.test(problem)) return 'forgotten';
	if (signedOut) throw new Error(`Claude isn’t signed in on this computer. In Terminal, run: ${SIGN_IN}`);
	throw new Error(problem || 'Claude couldn’t finish that one.');
}
