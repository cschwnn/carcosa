import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DATA, save } from './disk.js';

const FILE = process.env.CHAT_AGENTS ?? join(DATA, 'agents.json');

export async function chosen() {
	try {
		return { on: [], servers: [], ...JSON.parse(await readFile(FILE, 'utf8')) };
	} catch (cause) {
		if (cause.code === 'ENOENT') return { on: [], servers: [] };
		console.error('[agents]', cause);
		throw new Error(`Couldn’t read which agents are switched on, in ${FILE}.`);
	}
}

let last = Promise.resolve();

function change(how) {
	const work = last.then(async () => save(FILE, JSON.stringify(how(await chosen()), null, '\t')));
	last = work.catch(() => {});
	return work;
}

export const choose = (id, on) =>
	change((now) => ({ ...now, on: on ? [...new Set([...now.on, id])] : now.on.filter((other) => other !== id) }));

export async function addServer(server) {
	const id = `server-${randomUUID()}`;
	await change((now) => ({ on: [...now.on, id], servers: [...now.servers, { ...server, id }] }));
	return id;
}

export const removeServer = (id) =>
	change((now) => ({ on: now.on.filter((other) => other !== id), servers: now.servers.filter((server) => server.id !== id) }));
