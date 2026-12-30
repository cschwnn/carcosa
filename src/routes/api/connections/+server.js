import { error, json } from '@sveltejs/kit';
import { askedFolder, onlyOwnPage } from '#lib/server/local.js';
import { switchServer } from '#lib/server/settings/tools.js';
import { connectionsOf, providerOf, toolsChanged } from '#lib/server/agents/index.js';

let last = Promise.resolve(); // the last switch, so that two programs never write the same settings at once

async function known(provider) {
	const program = await providerOf(provider);
	return program.connections ? program : error(400, 'That program can’t be asked.');
}

// The MCP servers and plugins one program has. See `connections` in server/agents/index.js.
export async function POST({ request, url }) {
	onlyOwnPage(request, url); // this starts a program on this computer
	const { provider, folder } = await request.json();
	const program = await known(provider);
	const cwd = await askedFolder(folder);
	try {
		return json(await connectionsOf(program, cwd));
	} catch (cause) {
		console.error(`[${provider}]`, cause);
		error(502, 'It didn’t answer. The server’s terminal has the details.');
	}
}

// Switches a server on or off for the chats here, or a plugin in the program itself.
export async function PUT({ request, url }) {
	onlyOwnPage(request, url);
	const { provider, folder, kind, id, on } = await request.json();
	const program = await known(provider);
	if (!['servers', 'plugins'].includes(kind) || typeof id !== 'string' || !/^[^\p{C}]{1,200}$/u.test(id) || typeof on !== 'boolean') error(400, 'That can’t be switched.');
	const cwd = await askedFolder(folder);
	const work = last.then(() => (kind === 'servers' ? switchServer(provider, id, on) : program.switchPlugin(cwd, id, on))).finally(() => toolsChanged(program));
	last = work.catch(() => {});
	try {
		await work;
		return json({ on });
	} catch (cause) {
		console.error(`[${provider}]`, cause);
		error(502, 'That didn’t work. The server’s terminal has the details.');
	}
}
