import { error } from '@sveltejs/kit';
import { MAX_FILES } from '#lib/settings/limits.js';
import { abilitiesOf, modeFor } from '#lib/settings/abilities.js';
import { isMode } from '#lib/settings/modes.js';
import { isId } from '#lib/server/files.js';
import { carryOn, work } from '#lib/server/launch.js';
import { onlyOwnPage } from '#lib/server/local.js';
import { providerOf } from '#lib/server/agents/index.js';
import { begin, find, follow, isPaused } from '#lib/server/runs.js';

const isTurn = (turn) =>
	typeof turn?.text === 'string' && typeof turn.reply === 'string' && Array.isArray(turn.files) && turn.files.every(isId);
const AIMS = ['review', 'fix', 'handover'];
const isName = (name) => name == null || (typeof name === 'string' && /^[\w-]{1,80}$/.test(name));

// Starts a reply and streams it as JSON lines. See `reply` in server/agents/codex.js for what goes in and comes out.
export async function POST({ request, url }) {
	onlyOwnPage(request, url); // this starts a program on this computer
	if (!request.headers.get('content-type')?.startsWith('application/json')) error(415, 'Expected JSON.');

	const { run, chat, provider, text, files = [], earlier = [], from, mode: allowed = 'read', switched, command, folder, model, effort, fast, aim } = await request.json();
	const program = await providerOf(provider);
	if (!program.reply) error(400, 'That model isn’t switched on. Pick another one, or switch it on under Agents and models.');
	if (!isId(run) || !(chat == null || isId(chat))) error(400, 'Unknown chat.');
	const there = find(run);
	if (there && chat && there.chat === chat) return follow(there);
	if (there) error(400, 'Unknown chat.');
	if (!Array.isArray(files) || files.length > MAX_FILES || !files.every(isId)) error(400, 'Those attachments aren’t valid.');
	if (typeof text !== 'string' || text.length > 50_000 || !(text.trim() || files.length)) error(400, 'That message is empty or too long.');
	if (!Array.isArray(earlier) || !earlier.every(isTurn)) error(400, 'The earlier part of this chat isn’t valid.');
	if (from != null && !(from.thread && isName(from.thread) && isName(from.at) && isName(from.knows))) error(400, 'Unknown conversation.');
	if (folder != null && (typeof folder !== 'string' || !folder.startsWith('/'))) error(400, 'Unknown folder.');
	if (!isMode(allowed)) error(400, 'Unknown mode.');
	if (aim != null && !(AIMS.includes(aim.kind) && isId(aim.of) && chat)) error(400, 'Unknown request.');
	if (command != null && !(typeof command.name === 'string' && typeof command.words === 'string')) error(400, 'Unknown command.');
	for (const name of [model, effort]) if (name != null && !/^[\w/][\w.:/@+[\] -]{0,199}$/.test(name)) error(400, 'Unknown model or effort.');

	if (isPaused()) error(503, 'Carcosa is just being updated. Try again in a moment.');
	const mode = modeFor(abilitiesOf(program), allowed, aim);
	const message = { run, chat, aim: aim && { kind: aim.kind, of: aim.of }, text, files, earlier, from, mode, switched: switched === true, command, folder, temporary: !chat, model, effort, fast: fast === true };
	return follow(carryOn(begin({ id: run, chat, mode, provider, by: program.name }, work(program, message))));
}
