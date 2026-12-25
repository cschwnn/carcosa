import { error, json } from '@sveltejs/kit';
import { onlyOwnPage, workingFolder } from '#lib/server/local.js';
import { switchServer } from '#lib/server/off.js';
import { providers } from '#lib/server/providers.js';

let last = Promise.resolve(); // the last switch, so that two programs never write the same settings at once

function known(provider) {
	const { connections, switchPlugin } = (Object.hasOwn(providers, provider) && providers[provider]) || {};
	return connections ? { connections, switchPlugin } : error(400, 'That program can’t be asked.');
}

// The MCP servers and plugins one program has. See `connections` in providers.js.
export async function POST({ request, url }) {
	onlyOwnPage(request, url); // this starts a program on this computer
	const { provider, folder } = await request.json();
	const { connections } = known(provider);
	const cwd = await workingFolder(folder).catch(({ message }) => error(404, message));
	try {
		return json(await connections(cwd));
	} catch (cause) {
		console.error(`[${provider}]`, cause);
		error(502, 'It didn’t answer. The server’s terminal has the details.');
	}
}

// Switches a server on or off for the chats here, or a plugin in the program itself.
export async function PUT({ request, url }) {
	onlyOwnPage(request, url);
	const { provider, folder, kind, id, on } = await request.json();
	const { switchPlugin } = known(provider);
	if (!['servers', 'plugins'].includes(kind) || typeof id !== 'string' || !/^[^\p{C}]{1,200}$/u.test(id) || typeof on !== 'boolean') error(400, 'That can’t be switched.');
	const cwd = await workingFolder(folder).catch(({ message }) => error(404, message));
	const work = last.then(() => (kind === 'servers' ? switchServer(provider, id, on) : switchPlugin(cwd, id, on)));
	last = work.catch(() => {});
	try {
		await work;
		return json({ on });
	} catch (cause) {
		console.error(`[${provider}]`, cause);
		error(502, 'That didn’t work. The server’s terminal has the details.');
	}
}
