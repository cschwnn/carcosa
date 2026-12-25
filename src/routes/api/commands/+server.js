import { error, json } from '@sveltejs/kit';
import { askedFolder, onlyLocal } from '#lib/server/local.js';
import { providerOf } from '#lib/server/agents/index.js';

// The commands a program has in a folder. See server/agents/commands.js.
export async function GET({ url }) {
	onlyLocal(url);
	const { name, commands: offered } = await providerOf(url.searchParams.get('provider'));
	if (!name) error(400, 'Unknown program.');
	const folder = await askedFolder(url.searchParams.get('folder'));
	const commands = (await offered?.(folder)) ?? [];
	return json(commands.map(({ skill, ...shown }) => shown)); // where it's kept is nobody's business but the server's
}
