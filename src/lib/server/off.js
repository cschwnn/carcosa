// The MCP servers that are switched off for the chats here, by program. It's a small file next to the
// saved chats. Codex and Claude Code know nothing of it: outside of this chat they go on using them.

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

const FILE = process.env.CHAT_SERVERS_OFF ?? join(homedir(), '.local-chat', 'servers-off.json');
let last = Promise.resolve(); // the last write, so that two never cross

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

export function switchServer(provider, name, on) {
	const write = async () => {
		const off = await all();
		const others = (off[provider] ?? []).filter((other) => other !== name);
		off[provider] = on ? others : [...others, name].sort();
		await mkdir(dirname(FILE), { recursive: true, mode: 0o700 });
		await writeFile(`${FILE}.part`, JSON.stringify(off, null, '\t'), { mode: 0o600 });
		await rename(`${FILE}.part`, FILE); // so there's never half a file
	};
	const next = last.then(write);
	last = next.catch(() => {});
	return next;
}
