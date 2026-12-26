import { join } from 'node:path';
import { userInfo } from 'node:os';
import { DATA } from '../disk.js';

const { env } = process;

export const chats = {
	folder: () => env.CODEX_DIR ?? process.cwd(),
	port: () => Number(env.CHAT_PORT) || 5173, // for the `carcosa` command
	person: () => env.CHAT_NAME ?? userInfo().username
};

export const storage = {
	chats: env.CHAT_HISTORY ?? join(DATA, 'chats'),
	files: env.CHAT_FILES ?? join(DATA, 'files')
};

export const agents = {
	file: env.CHAT_AGENTS ?? join(DATA, 'agents.json'),
	ollama: env.OLLAMA_HOST?.trim()
};

export const tools = {
	file: env.CHAT_SERVERS_OFF ?? join(DATA, 'servers-off.json')
};

export const remote = {
	other: env.CHAT_REMOTE,
	folder: env.CHAT_REMOTE ?? join(DATA, 'remote')
};

export const given = () => Object.entries(env).filter(([name]) => /^(CODEX_DIR|OLLAMA_HOST|CHAT_\w+)$/.test(name));
