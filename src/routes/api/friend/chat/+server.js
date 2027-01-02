import { error } from '@sveltejs/kit';
import { MAX_FILES } from '#lib/settings/limits.js';
import { isId } from '#lib/server/files.js';
import { answer } from '#lib/server/friend-chat.js';
import { onlyOwnPage } from '#lib/server/local.js';
import { follow, isPaused } from '#lib/server/runs.js';

const MOST = 20_000;
const TURNS = 60;
const ROOM = 200_000;
const areFiles = (files) => Array.isArray(files) && files.length <= MAX_FILES && files.every(isId);
const isTurn = (turn) => typeof turn?.text === 'string' && typeof turn.reply === 'string' && areFiles(turn.files ?? []);

export async function POST({ request, url, locals }) {
	onlyOwnPage(request, url);
	if (!request.headers.get('content-type')?.startsWith('application/json')) error(415, 'Expected JSON.');
	const { run, provider, model, text, files = [], earlier = [] } = (await request.json().catch(() => null)) ?? {};
	if (!isId(run) || typeof provider !== 'string' || typeof model !== 'string') error(400, 'Unknown message.');
	if (!areFiles(files)) error(400, 'Those pictures aren’t valid.');
	if (typeof text !== 'string' || !(text.trim() || files.length) || text.length > MOST) error(400, 'That message is empty or too long.');
	if (!Array.isArray(earlier) || !earlier.every(isTurn)) error(400, 'The earlier part of this chat isn’t valid.');
	if (earlier.length > TURNS || earlier.reduce((sum, turn) => sum + turn.text.length + turn.reply.length, 0) > ROOM) error(400, 'This chat is too long. Start a new one.');
	if (isPaused()) error(503, 'Carcosa is just being updated. Try again in a moment.');
	const { started, status, why } = await answer(locals.share, { run, provider, model, text, files, earlier });
	return started ? follow(started) : error(status, why);
}
