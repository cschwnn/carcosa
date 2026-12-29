import { readFile, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { allSaid, shorten } from '../turn.js';
import { get } from './chats.js';
import { find, store } from './files.js';
import { isNowhere } from './local.js';
import { told } from './memory.js';
import { diff, filesOf } from './past.js';
import * as projects from './projects.js';
import { background } from './settings/environment.js';

const LINES = 30_000;

async function arenaOf(cwd) {
	const top = await realpath(background.arena).catch(() => null);
	if (!top || !cwd.startsWith(`${top}/`)) return null;
	const [id] = cwd.slice(top.length + 1).split('/');
	return readFile(join(top, id, 'arena.json'), 'utf8').then(JSON.parse, () => ({}));
}

const copied = ({ root, entries: [{ port }] }) => `<copy>
The folder you're in is a copy of the project in ${root}, made to try something another way. If the person likes it, your changes go into the project.
Only change files in this folder. Don't commit, push or publish anything.
If the result shows in a browser, start this folder's own dev server for it on port ${port}, and leave it running. Servers of this project on other ports belong to others, so don't stop or change those.
</copy>`;

const LOOSE = `<folder>
The person hasn't picked a folder, so this chat isn't about a project. The one you're in belongs to the chat program, is shared by all chats without a folder, and the person never looks into it. Don't search it for a project.
Most questions need no files. If this one does, use the full paths the person gives you. If you have to make files and they haven't said where, ask, or tell them they can start a new chat in a folder.
</folder>`;

const replyIn = (chat, run) => chat.turns.flatMap((turn) => [turn, ...(turn.versions ?? []).filter(Boolean)]).find((turn) => turn.run === run);

const start = (turn) => shorten(allSaid(turn).replace(/\s+/g, ' '), 200);
const whoWas = (turn) => turn.about?.by ?? 'another agent';

async function review(chat, { of }, folder, talks) {
	const turn = replyIn(chat, of);
	if (!turn) throw new Error('The reply this is about isn’t there any more.');
	const lines = await diff(folder, of).catch(() => null);
	const what =
		lines === null
			? `What it changed in the files, if anything, wasn’t kept. Go by the reply${talks ? '' : ', and look at the files as they are now'}.`
			: lines
				? `What it changed in the files:\n\n${shorten(lines, LINES)}`
				: 'It changed no files.';
	return `<review>
The person wants a second opinion on ${whoWas(turn)}'s reply to “${start(turn)}”. It isn't your work, so look at it with fresh eyes.
${talks ? 'Hold it against what the person asked for and against the changed lines below. You can’t open files or look anything up, so say what you couldn’t check.' : 'Hold it against what the person asked for and against the files as they are now, and look things up yourself rather than believing the reply.'} What's wrong or missing? What breaks, and when? Was there a much simpler way?
${talks ? 'You only say what should change.' : "You're read-only for this. Don't change anything, say what should change."}
Begin with your verdict in one sentence. Then the problems, the worst first: the file and line, what goes wrong and when, what to do instead. Leave out matters of taste. If it's good, say so and don't make up problems.

${what}
</review>`;
}

function fix(chat, { of }) {
	const turn = replyIn(chat, of);
	if (!turn) throw new Error('The second opinion this is about isn’t there any more.');
	return `<fix>
${whoWas(turn)} has looked at the work done in this chat and given a second opinion, which is the latest reply there. It can be wrong, so check every point against the code first.
Fix what's right, and nothing else. Then run the project's tests, or whatever else it has to check itself with, and repair what broke.
End with one line for each point, what you did about it or why not, and what the checks said.
</fix>`;
}

function handover(chat, { of }) {
	const turn = replyIn(chat, of);
	if (!turn) throw new Error('The reply to go on from isn’t there any more.');
	return `<handover>
${whoWas(turn)} was working on “${start(turn)}” and had to stop${turn.error ? `: ${shorten(turn.error, 300).replace(/[.\s]+$/, '')}` : ''}. You go on in its place.
It may have stopped in the middle of something. So first look at the files it changed and see what's done, what's half done and what's still to do. Go by the files, not by what the reply says.
Then finish what the person asked for. Don't start over, and don't redo what's fine.
</handover>`;
}

const AIMS = { review, fix, handover };

async function inFull(chat, before) {
	const parts = chat.turns.slice(0, before).map((turn) => `## The person\n\n${allSaid(turn) || '(only files)'}\n\n## ${whoWas(turn)}\n\n${turn.reply || '(no reply)'}`);
	const { id } = await store(new File([parts.join('\n\n')], 'earlier-in-this-chat.md'), true);
	return (await find(id)).path;
}

export async function brief({ run, chat: id, aim, note, command, cwd, earlier, from, talks }) {
	const chat = id && (await get(id));
	if (aim && !chat) throw new Error('That only works in a saved chat.');
	const arena = await arenaOf(cwd);
	const writes = Boolean(chat) && !talks && !arena;
	const knows = (!talks && from?.knows) || null;
	const [knowsMemory, knowsProject] = (knows ?? '').split('-');
	const project = await projects.told(cwd, { talks, knows: knowsProject }).catch((cause) => (console.error('[projects]', cause.message), { key: knowsProject, text: '', files: [] }));
	if (command) return { note: '', earlier, key: knows, isNew: false, writes, files: project.files };

	const memory = await told(cwd, { writes, knows: Boolean(knowsMemory) }).catch((cause) => console.error('[memory]', cause.message));
	const isNew = Boolean(memory) && memory.key !== knowsMemory;
	const unseen = from ? earlier.filter((turn) => !turn.seen) : earlier;
	const files = chat && !talks && unseen.length ? await filesOf(cwd, chat.turns.map((turn) => turn.run)).catch(() => []) : [];
	const parts = [
		project.text,
		isNew && memory.text,
		!from && !talks && (await isNowhere(cwd)) && LOOSE,
		!from && !note && arena?.alone && copied(arena),
		note,
		files.length && `<changed>\nThe files that replies in this chat have changed so far, with how many lines came and went:\n${files.slice(0, 60).map(({ path, added, removed }) => `- ${path} +${added} −${removed}`).join('\n')}${files.length > 60 ? `\n- and ${files.length - 60} more` : ''}\n</changed>`,
		aim && (await AIMS[aim.kind](chat, aim, cwd, talks))
	];
	const before = chat?.turns.findIndex((turn) => turn.run === run) ?? -1;
	const whole = before > 0 && !talks && unseen.some(({ cut }) => cut) && (await inFull(chat, before).catch((cause) => console.error('[briefing]', cause)));
	return {
		note: parts.filter(Boolean).join('\n\n'),
		earlier: whole ? earlier.map((turn) => ({ ...turn, whole })) : earlier,
		key: project.key ? `${memory?.key ?? ''}-${project.key}` : (memory?.key ?? null),
		isNew: (!memory || isNew) && (!project.key || Boolean(project.text)),
		files: project.files,
		writes: writes && Boolean(memory)
	};
}
