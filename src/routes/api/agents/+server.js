import { error, json } from '@sveltejs/kit';
import { addServer, choose, chosen, removeServer } from '#lib/server/settings/agents.js';
import { onlyOwnPage } from '#lib/server/local.js';
import { addressOf, KNOWN, modelsAt } from '#lib/server/agents/models.js';
import { changed, everything } from '#lib/server/agents/index.js';

const same = (one, other) => one.replace('//localhost', '//127.0.0.1') === other.replace('//localhost', '//127.0.0.1');

export async function PUT({ request, url }) {
	onlyOwnPage(request, url);
	const { id, on } = await request.json();
	const { providers } = await everything();
	if (!Object.hasOwn(providers, id) || !providers[id].reply || typeof on !== 'boolean') error(400, 'That can’t be switched.');
	await choose(id, on);
	await changed(providers[id]);
	if (!on) providers[id].close?.();
	return json({ on });
}

export async function POST({ request, url }) {
	onlyOwnPage(request, url);
	const { address, name = '', key = '' } = await request.json();
	if (![address, name, key].every((text) => typeof text === 'string' && text.length <= 500 && !/\p{Cc}/u.test(text)) || !address.trim()) error(400, 'That address isn’t valid.');
	let at;
	try {
		at = addressOf(address);
	} catch {
		error(400, 'Check the address. Servers outside this computer need HTTPS.');
	}
	const { servers } = await chosen();
	if ([...KNOWN, ...servers].some((server) => same(server.url, at))) error(409, 'That one is in the list already.');
	const found = await modelsAt({ url: at, key: key.trim() }).catch(() => null);
	if (!found) error(502, `Nothing with models answers at ${at}.`);
	if (found.refused) error(502, key.trim() ? 'It doesn’t accept that key.' : 'It asks for a key.');
	const id = await addServer({ name: name.trim().slice(0, 40) || new URL(at).host, url: at, ...(key.trim() && { key: key.trim() }) });
	return json({ id });
}

export async function DELETE({ request, url }) {
	onlyOwnPage(request, url);
	const { id } = await request.json();
	await removeServer(id);
	return new Response(null, { status: 204 });
}
