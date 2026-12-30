import { join, resolve } from 'node:path';
import { homedir, userInfo } from 'node:os';
import { DATA } from '../disk.js';

const { env } = process;
const CARCOSA = join(homedir(), 'Carcosa');

export const chats = {
	folder: () => env.CODEX_DIR ?? process.cwd(),
	first: () => (env.CODEX_DIR && resolve(env.CODEX_DIR) !== CARCOSA ? env.CODEX_DIR : null),
	none: join(DATA, 'no-folder'),
	port: () => Number(env.CHAT_PORT) || 5173, // for the `carcosa` command
	person: () => env.CHAT_NAME ?? userInfo().username
};

export const storage = {
	chats: env.CHAT_HISTORY ?? join(DATA, 'chats'),
	files: env.CHAT_FILES ?? join(DATA, 'files')
};

export const projects = {
	file: env.CHAT_PROJECTS ?? join(DATA, 'projects.json'),
	folder: () => env.CODEX_DIR ?? CARCOSA
};

export const friends = {
	folder: () => join(CARCOSA, 'Friends')
};

export const agents = {
	file: env.CHAT_AGENTS ?? join(DATA, 'agents.json'),
	ollama: env.OLLAMA_HOST?.trim(),
	known: join(DATA, 'known.json')
};

export const performance = {
	file: join(DATA, 'performance.json')
};

export const tools = {
	file: env.CHAT_SERVERS_OFF ?? join(DATA, 'servers-off.json')
};

export const background = {
	arena: env.CHAT_ARENA ?? join(homedir(), 'Library', 'Carcosa', 'arena'),
	autopilot: env.CHAT_AUTOPILOT ?? join(DATA, 'autopilot.json'),
	past: env.CHAT_PAST === 'off' ? null : (env.CHAT_PAST ?? join(homedir(), 'Library', 'Carcosa', 'past')),
	memory: env.CHAT_MEMORY ?? join(DATA, 'memory'),
	push: env.CHAT_PUSH ?? join(DATA, 'push.json')
};

export const remote = {
	other: env.CHAT_REMOTE,
	folder: env.CHAT_REMOTE ?? join(DATA, 'remote')
};

export const given = () => Object.entries(env).filter(([name]) => /^(CODEX_DIR|OLLAMA_HOST|CHAT_\w+)$/.test(name));
