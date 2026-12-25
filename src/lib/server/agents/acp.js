import { spawn } from 'node:child_process';
import { MARK } from '../remote/agents.js';
import { talk } from './talk.js';

const VERSION = 1;
const STARTING = 20_000;

const flat = (options) => options.flatMap((entry) => entry.options ?? [entry]);
export const optionOf = (config, id) => config?.find((entry) => entry.type === 'select' && (entry.id === id || entry.category === id));
export const choicesOf = (config, id) => flat(optionOf(config, id)?.options ?? []);

export async function connect({ name, bin, args, cwd }) {
	const env = { ...process.env, ...MARK };
	delete env.NODE_ENV;
	const child = spawn(bin, args, { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] });
	const kill = () => child.kill();
	process.once('exit', kill);

	const waiting = new Map();
	const sessions = new Map();
	const handlers = new Map();
	let lastId = 0;
	let over;

	const { write, complaint } = talk(child, receive);
	const send = (message) => write({ jsonrpc: '2.0', ...message });

	async function decide({ id, method, params }) {
		const handler = method === 'session/request_permission' && handlers.get(params.sessionId)?.permission;
		if (method !== 'session/request_permission') return send({ id, error: { code: -32601, message: 'Not available in this chat' } });
		const yes = handler ? await handler(params).catch(() => false) : false;
		const option = params.options.find(({ kind }) => kind === (yes === true ? 'allow_once' : 'reject_once'));
		send({ id, result: { outcome: option ? { outcome: 'selected', optionId: option.optionId } : { outcome: 'cancelled' } } });
	}

	function receive(message) {
		if (message.method && message.id !== undefined) return decide(message);
		if (message.method === 'session/update') {
			const { sessionId, update } = message.params;
			if (update.sessionUpdate === 'config_option_update' && sessions.has(sessionId)) sessions.set(sessionId, update.configOptions);
			return handlers.get(sessionId)?.update(update);
		}
		const call = waiting.get(message.id);
		waiting.delete(message.id);
		if (message.error) call?.reject(Object.assign(new Error(message.error.data?.message ?? message.error.message), { code: message.error.code }));
		else call?.resolve(message.result);
	}

	const client = {
		sessions,
		handlers,
		kill,
		get over() {
			return over;
		},
		notify: (method, params) => send({ method, params }),
		request: (method, params) =>
			new Promise((resolve, reject) => {
				if (over) return reject(over);
				waiting.set(++lastId, { resolve, reject });
				send({ id: lastId, method, params });
			}),
		async start(cwd, extra) {
			const { sessionId, configOptions } = await client.request('session/new', { cwd, mcpServers: [], ...extra });
			sessions.set(sessionId, configOptions ?? []);
			return sessionId;
		},
		async resume(sessionId, cwd, extra) {
			const { configOptions } = await client.request('session/resume', { sessionId, cwd, mcpServers: [], ...extra });
			sessions.set(sessionId, configOptions ?? []);
			return sessionId;
		},
		async set(sessionId, id, value) {
			const option = optionOf(sessions.get(sessionId), id);
			if (!option) return false;
			if (option.currentValue !== value) {
				const { configOptions } = await client.request('session/set_config_option', { sessionId, configId: option.id, value });
				sessions.set(sessionId, configOptions);
			}
			return optionOf(sessions.get(sessionId), id)?.currentValue === value;
		}
	};

	const closed = () => {
		if (over) return;
		process.off('exit', kill);
		if (complaint()) console.error(`[${name}]`, complaint());
		over = new Error(`${name} stopped unexpectedly. The server’s terminal has the details.`);
		for (const call of waiting.values()) call.reject(over);
		waiting.clear();
	};
	child.on('exit', closed);
	child.on('error', closed);

	const timer = setTimeout(kill, STARTING);
	const { protocolVersion, agentCapabilities } = await client
		.request('initialize', {
			protocolVersion: VERSION,
			clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
			clientInfo: { name: 'carcosa', title: 'Carcosa', version: '1.0.0' }
		})
		.finally(() => clearTimeout(timer));
	if (protocolVersion !== VERSION) {
		kill();
		throw new Error(`This version of ${name} doesn’t fit this chat.`);
	}
	return Object.assign(client, { can: agentCapabilities ?? {} });
}
