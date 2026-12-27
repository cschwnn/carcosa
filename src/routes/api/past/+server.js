import { error, json } from '@sveltejs/kit';
import { isId } from '#lib/server/files.js';
import { askedFolder, onlyOwnPage } from '#lib/server/local.js';
import { about, diff, jump, move, unjump } from '#lib/server/past.js';

const LONGEST = 300_000;
const DOES = {
	about: (folder, runs) => about(folder, runs),
	async diff(folder, [run]) {
		const text = await diff(folder, run);
		return { text: text.slice(0, LONGEST), cut: text.length > LONGEST };
	},
	undo: (folder, runs) => move(folder, runs),
	redo: (folder, runs, instead) => move(folder, runs, true, instead),
	restore: (folder, [run]) => jump(folder, run),
	unrestore: (folder) => unjump(folder)
};

export async function POST({ request, url }) {
	onlyOwnPage(request, url);
	const { folder, does, runs = [], instead = [] } = await request.json().catch(() => ({}));
	if (folder != null && (typeof folder !== 'string' || !folder.startsWith('/'))) error(400, 'Unknown folder.');
	if (!Object.hasOwn(DOES, does ?? '')) error(400, 'Unknown request.');
	if (![runs, instead].every((all) => Array.isArray(all) && all.length <= 2000 && all.every(isId)) || (does !== 'unrestore' && !runs.length)) error(400, 'Unknown replies.');
	const said = await DOES[does](await askedFolder(folder), runs, instead).catch(({ message, stderr, blocked }) => {
		if (stderr) console.error('[past]', stderr);
		error(409, stderr ? 'Git couldn’t do that. The server’s terminal has the details.' : { message, blocked });
	});
	return json(said ?? {});
}
