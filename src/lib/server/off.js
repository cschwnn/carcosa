// The MCP servers that are switched off for the chats here, by program. It's a small file next to the
// saved chats. Codex and Claude Code know nothing of it: outside of this chat they go on using them.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DATA, save } from './disk.js';

const FILE = process.env.CHAT_SERVERS_OFF ?? join(DATA, 'servers-off.json');

async function all() {
	try {
		return JSON.parse(await readFile(FILE, 'utf8'));
	} catch (cause) {
		if (cause.code === 'ENOENT') return {};
		// Going on would switch them all on again.
		console.error('[servers]', cause);
		throw new Error(`Couldn’t read which MCP servers are switched off, in ${FILE}.`);
	}
}

/** The names of a program's servers that chats leave out. */
export const serversOff = async (provider) => (await all())[provider] ?? [];

export async function switchServer(provider, name, on) {
	const off = await all();
	const others = (off[provider] ?? []).filter((other) => other !== name);
	off[provider] = on ? others : [...others, name].sort();
	await save(FILE, JSON.stringify(off, null, '\t'));
}
