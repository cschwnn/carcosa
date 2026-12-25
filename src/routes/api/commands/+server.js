import { error, json } from '@sveltejs/kit';
import { onlyLocal, workingFolder } from '#lib/server/local.js';
import { providers } from '#lib/server/providers.js';

// The commands a program has in a folder. See server/commands.js.
export async function GET({ url }) {
	onlyLocal(url);
	const provider = url.searchParams.get('provider');
	if (!Object.hasOwn(providers, provider)) error(400, 'Unknown program.');
	const folder = await workingFolder(url.searchParams.get('folder')).catch(({ message }) => error(404, message));
	const commands = (await providers[provider].commands?.(folder)) ?? [];
	return json(commands.map(({ skill, ...shown }) => shown)); // where it's kept is nobody's business but the server's
}
