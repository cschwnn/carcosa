import { error } from '@sveltejs/kit';
import { called } from '#lib/commands.js';
import { MAX_FILES } from '#lib/settings/limits.js';
import { isMode } from '#lib/settings/modes.js';
import { isId } from '#lib/server/files.js';
import { onlyOwnPage, workingFolder } from '#lib/server/local.js';
import { providerOf } from '#lib/server/agents/index.js';
import { begin, find, follow, isPaused } from '#lib/server/runs.js';

const isTurn = (turn) =>
	typeof turn?.text === 'string' && typeof turn.reply === 'string' && Array.isArray(turn.files) && turn.files.every(isId);
const isName = (name) => name == null || (typeof name === 'string' && /^[\w-]{1,80}$/.test(name));

// Starts a reply and streams it as JSON lines. See `reply` in server/agents/codex.js for what goes in and comes out.
export async function POST({ request, url }) {
	onlyOwnPage(request, url); // this starts a program on this computer
	if (!request.headers.get('content-type')?.startsWith('application/json')) error(415, 'Expected JSON.');

	const { run, chat, provider, text, files = [], earlier = [], from, mode = 'read', switched, command, folder, model, effort, fast } = await request.json();
	const { reply, commands, name } = await providerOf(provider);
	if (!reply) error(400, 'That model isn’t switched on. Pick another one, or switch it on under Agents and models.');
	if (!isId(run) || find(run) || !(chat == null || isId(chat))) error(400, 'Unknown chat.');
	if (!Array.isArray(files) || files.length > MAX_FILES || !files.every(isId)) error(400, 'Those attachments aren’t valid.');
	if (typeof text !== 'string' || text.length > 50_000 || !(text.trim() || files.length)) error(400, 'That message is empty or too long.');
	if (!Array.isArray(earlier) || !earlier.every(isTurn)) error(400, 'The earlier part of this chat isn’t valid.');
	if (from != null && !(from.thread && isName(from.thread) && isName(from.at))) error(400, 'Unknown conversation.');
	if (folder != null && (typeof folder !== 'string' || !folder.startsWith('/'))) error(400, 'Unknown folder.');
	if (!isMode(mode)) error(400, 'Unknown mode.');
	if (command != null && !(typeof command.name === 'string' && typeof command.words === 'string')) error(400, 'Unknown command.');
	for (const name of [model, effort]) if (name != null && !/^[\w/][\w.:/@+[\] -]{0,199}$/.test(name)) error(400, 'Unknown model or effort.');

	if (isPaused()) error(503, 'Carcosa is just being updated. Try again in a moment.');
	const started = begin({ id: run, chat, mode, provider, by: name }, async (tools) => {
		const cwd = await workingFolder(folder);
		const known = command && called((await commands?.(cwd)) ?? [], command.name);
		if (command && !known) throw new Error(`${name} doesn’t have /${command.name} here.`);
		if (known?.acts && mode === 'read') throw new Error(`/${known.name} runs commands or changes files, and this chat is read only. Switch it with /asks-first.`);
		const asked = known && { ...known, words: command.words.trim() };
		await reply({ text, files, earlier, from, mode, switched: switched === true, command: asked, temporary: !chat, cwd, model, effort, fast: fast === true, ...tools });
	});
	return follow(started);
}
