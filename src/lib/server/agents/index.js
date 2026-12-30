// The programs and model servers on this computer that can answer. Each one is a module with
//   name     as shown in the model menu
//   status() → { state, models, usual, command }
//              state is ready, slow, missing, signed-out or broken, and for a server also silent, refused or empty,
//              models are { id, name, about, effort, efforts, fast }, newest first,
//              where `fast` says what fast mode does and costs, if the model has one,
//              with `full` where the program reports a longer id than it takes,
//              usual is what it would pick itself: { model, effort },
//              command is what to run in Terminal to get it ready
//   reply()  see codex.js
//   usage()  → how much is left of the plan's limits: { name, left, resets } each, where `name` is the
//              time a limit counts for, `left` is in percent and `resets` is when it starts over
//   commands(folder) → what can be typed after a / for it, see commands.js
//   connections(folder) → { servers, plugins }: what the program has of its own when it works there.
//              Both are { id, name, about, on, state }. The servers are the ones that chats can use, and `on` says
//              whether they do, see settings/tools.js. A plugin's `on` is the program's own setting, and `serves` says that it brings MCP servers.
//              Chats use the plugins of programs that export `plugged`.
//              state is on, connected, failed, sign-in, approval, or off if that can't be changed from here.
//              { state: 'missing' } if the program isn't here
//   switchPlugin(folder, id, on) → switches a plugin on or off in the program itself

import * as antigravity from './antigravity.js';
import { abilitiesOf } from '../../settings/abilities.js';
import { chosen } from '../settings/agents.js';
import { AGES } from '../../settings/usage.js';
import * as claude from './claude.js';
import * as codex from './codex.js';
import { forget, oldest, recall } from './known.js';
import { KNOWN, server } from './models.js';

const PROGRAMS = { codex, claude, antigravity };
const MODELS = (servers) => [...KNOWN, ...servers.map((entry) => ({ ...entry, category: 'added' }))].map((entry) => [entry.id, server(entry)]);

export async function everything() {
	const { on, servers } = await chosen();
	return { on, providers: { ...PROGRAMS, ...Object.fromEntries(MODELS(servers)) } };
}

export async function providerOf(id) {
	const { on, providers } = await everything();
	return on.includes(id) && Object.hasOwn(providers, id) ? providers[id] : {};
}

const HALF_DAY = 12 * 3_600_000;
const MINUTE = 60_000;
const WHILE = 10 * MINUTE;

export const statusOf = (provider) =>
	provider.mark ? recall(`status ${provider.name}`, { fresh: ({ state }) => (state === 'ready' ? HALF_DAY : MINUTE), mark: provider.mark }, provider.status) : provider.status();

export const limitsOf = (provider, age = AGES.failed) => {
	const fresh = (limits, at) => (limits.some(({ resets }) => resets > at && resets <= Date.now()) ? 0 : age);
	return recall(`usage ${provider.name}`, { fresh, mark: provider.mark }, () => provider.usage(() => statusOf(provider)));
};

export const commandsOf = async (provider, folder) =>
	provider.mark && provider.commands ? recall(`commands ${provider.name} ${folder}`, { fresh: WHILE, mark: provider.mark }, async () => (await provider.commands(folder)) ?? []) : ((await provider.commands?.(folder)) ?? []);

const SETTLED = ['on', 'connected', 'off'];
export const connectionsOf = (provider, folder) =>
	recall(
		`tools ${provider.name} ${folder}`,
		{ fresh: ({ servers = [] }) => (servers.every(({ state }) => SETTLED.includes(state)) ? WHILE : 0), mark: provider.mark },
		() => provider.connections(folder)
	);

export const changed = ({ name }) => forget(`status ${name}`, `usage ${name}`, `commands ${name}`, `tools ${name}`);
export const toolsChanged = ({ name }) => forget(`commands ${name}`, `tools ${name}`);
export const askAgain = () => forget('');
export const askedAt = () => oldest('status ');

const failed = {};

/** What's left of each program's limits. The ones that don't say are left out. */
export async function usage(age) {
	const { on, providers } = await everything();
	const found = await Promise.all(
		Object.entries(providers).filter(([id, { usage }]) => usage && on.includes(id)).map(async ([id, provider]) => {
			if (Date.now() - failed[id] < Math.min(age, WHILE)) return [id, []];
			return [id, await limitsOf(provider, age).catch((cause) => {
				console.error(`[${id}]`, cause.message);
				failed[id] = Date.now();
				return [];
			})];
		})
	);
	return Object.fromEntries(found.filter(([, all]) => all.length));
}

async function look(provider, on) {
	if (on) return statusOf(provider);
	const { found, install, reply } = provider;
	const here = await Promise.resolve(found()).catch(() => false);
	if (here && !reply) return { state: 'unsupported' };
	return here ? { state: 'found' } : { state: 'missing', command: install };
}

const SOON = 2500;
const GIVE_UP = 45_000;
const looking = new Map();

const after = (ms, then) => {
	let timer;
	const promise = new Promise((resolve, reject) => (timer = setTimeout(() => then(resolve, reject), ms)));
	return { promise, stop: () => clearTimeout(timer) };
};

function lookSoon(id, provider, active) {
	const key = `${id} ${active}`;
	if (!looking.has(key)) {
		const limit = after(GIVE_UP, (_, reject) => reject(new Error('It didn’t answer.')));
		const work = Promise.race([look(provider, active), limit.promise])
			.catch((cause) => {
				console.error(`[${id}]`, cause);
				return { state: 'broken' };
			})
			.finally(() => {
				limit.stop();
				looking.delete(key);
			});
		looking.set(key, work);
	}
	const soon = after(SOON, (resolve) => resolve({ state: 'slow' }));
	return Promise.race([looking.get(key), soon.promise]).finally(soon.stop);
}

export async function catalog() {
	const { on, providers } = await everything();
	return Promise.all(
		Object.entries(providers).map(async ([id, provider]) => {
			const { name, category = 'agents', where } = provider;
			const active = on.includes(id) && Boolean(provider.reply);
			const found = await lookSoon(id, provider, active);
			return { id, name, category, where, on: active, ...abilitiesOf(provider), models: [], ...found };
		})
	);
}
