import { error, json } from '@sveltejs/kit';
import { askedFolder, onlyLocal } from '#lib/server/local.js';
import { commandsOf, providerOf } from '#lib/server/agents/index.js';

// The commands a program has in a folder. See server/agents/commands.js.
export async function GET({ url }) {
	onlyLocal(url);
	const program = await providerOf(url.searchParams.get('provider'));
	if (!program.name) error(400, 'Unknown program.');
	const folder = await askedFolder(url.searchParams.get('folder'));
	const commands = await commandsOf(program, folder);
	return json(commands.map(({ skill, ...shown }) => shown)); // where it's kept is nobody's business but the server's
}
