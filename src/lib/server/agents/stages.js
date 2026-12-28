// Turns what the models report into steps for the chat's status row and its history.
// `text` is the short line, `detail` the rest: the full command, note or addresses.
// `kind` is note (the model talking), thought (its reasoning) or tool (something it did).

import { existsSync } from 'node:fs';

const clip = (text, max = 90) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);
const base = (path) => path?.split('/').filter(Boolean).pop();
const plain = (text) => text.replace(/[*_`]+/g, '').replace(/\s+/g, ' ').trim();
const paragraphs = (text) => text.split(/\n\s*\n/).map(plain).filter(Boolean).join('\n\n');
const list = (names) => (names.length > 2 ? `${names[0]} and ${names.length - 1} more files` : names.join(' and '));

function host(url) {
	try {
		return new URL(url).hostname.replace(/^www\./, '');
	} catch {
		return 'a page';
	}
}

function command(item) {
	const actions = item.commandActions ?? [];
	const reads = [...new Set(actions.filter((a) => a.type === 'read').map((a) => a.name))];
	if (reads.length) return ['file', `Reading ${list(reads)}`];

	const search = actions.find((a) => a.type === 'search');
	if (search) return ['search', search.query ? `Searching for “${clip(search.query, 40)}”` : 'Searching the files'];

	const listing = actions.find((a) => a.type === 'listFiles');
	if (listing) return ['search', listing.path ? `Looking through ${base(listing.path) ?? 'the folder'}` : 'Looking through the folder'];

	// Codex couldn't classify it (several commands chained, say), so go by the first program.
	return ['command', running((actions[0]?.command ?? item.command).trim())];
}

// The programs below only look, unless they're told otherwise.
function running(command) {
	const [program, first = ''] = command.split(/\s+/);
	const name = base(program);
	const changes = (name === 'git' && !/^(log|status|diff|show|blame)$/.test(first)) || (name === 'sed' && /\s-i/.test(command)) || (name === 'find' && /\s-(delete|exec)/.test(command));
	return (!changes && PROGRAMS[name]) || 'Running a command';
}

const PROGRAMS = {
	ls: 'Looking through the folder',
	find: 'Looking through the folder',
	tree: 'Looking through the folder',
	cat: 'Reading files',
	head: 'Reading files',
	sed: 'Reading files',
	rg: 'Searching the files',
	grep: 'Searching the files',
	git: 'Checking the project’s history',
	date: 'Checking the date'
};

function web(item) {
	const action = item.action;
	if (action?.type === 'openPage') return `Opening ${host(action.url)}`;
	if (action?.type === 'findInPage') return `Reading ${host(action.url)}`;
	const query = action?.query || action?.queries?.[0] || item.query;
	return query ? `Searching the web for “${clip(query, 50)}”` : 'Searching the web';
}

const webDetail = ({ action }) => action?.url ?? (action?.queries?.length > 1 ? action.queries.join('\n') : undefined);

/** For something Codex does. @returns {{ kind: string, icon?: string, text: string, detail?: string } | null} */
export function stageFor(item) {
	switch (item.type) {
		case 'commandExecution': {
			const [icon, text] = command(item);
			return { kind: 'tool', icon, text, detail: clip((item.commandActions ?? []).map((a) => a.command).join(' && ') || item.command, 1000) };
		}
		case 'webSearch':
			return { kind: 'tool', icon: 'web', text: web(item), detail: webDetail(item) };
		case 'mcpToolCall':
		case 'dynamicToolCall':
			return { kind: 'tool', icon: 'command', text: `Using ${plain(item.tool.replaceAll('_', ' '))}` };
		case 'plan':
			return { kind: 'note', text: 'Making a plan', detail: item.text ? clip(paragraphs(item.text), 2000) : undefined };
		case 'imageView':
			return { kind: 'tool', icon: 'file', text: `Looking at ${base(item.path) ?? 'an image'}` };
		case 'fileChange':
			return { kind: 'tool', icon: 'write', text: `Changing ${list(changesIn(item).map(({ path }) => base(path)))}` };
		case 'contextCompaction':
			return { kind: 'note', text: 'Condensing earlier messages' };
		case 'collabAgentToolCall':
			return { kind: 'note', text: 'Asking a helper', detail: item.prompt ? clip(paragraphs(item.prompt), 2000) : undefined };
		default:
			return null;
	}
}

/** For a tool Claude uses. */
export function stageForTool({ name, input }) {
	const tool = (icon, text, detail) => ({ kind: 'tool', icon, text, detail: detail && clip(detail, 1000) });
	const inside = input.path ? `\n${input.path}` : '';
	switch (name) {
		case 'Read':
			return tool('file', `Reading ${base(input.file_path) ?? 'a file'}`, input.file_path);
		case 'Glob':
			return tool('search', 'Looking through the folder', `${input.pattern}${inside}`);
		case 'Grep':
			return tool('search', `Searching for “${clip(String(input.pattern), 40)}”`, `${input.pattern}${inside}`);
		case 'Edit':
		case 'Write':
			return tool('write', `Changing ${base(input.file_path) ?? 'a file'}`, input.file_path);
		case 'Bash':
			return tool('command', running(String(input.command).trim()), input.command);
		case 'WebSearch':
			return tool('web', input.query ? `Searching the web for “${clip(input.query, 50)}”` : 'Searching the web');
		case 'Skill':
			return tool('file', `Using the skill ${clip(String(input.skill).split(':').pop(), 40)}`, input.skill);
		default:
			return tool('command', `Using ${toolName(name)}`);
	}
}

// "mcp__claude_ai_Notes__write_note" → "write note"
const toolName = (name) => name.replace(/^mcp__.+?__/, '').replaceAll('_', ' ');

const lines = (sign, text) => (text === '' ? '' : text.replace(/\n$/, '').replace(/^/gm, sign));

/** The files a patch of Codex's touches, and how. For a new or a deleted one it gives the bare text. */
export const changesIn = ({ changes = [] }) =>
	changes.map(({ path, kind, diff }) => {
		const what = kind?.type ?? 'update';
		const sign = { add: '+', delete: '-' }[what];
		return { path: kind?.move_path ? `${path} → ${kind.move_path}` : path, what, diff: sign ? lines(sign, diff) : diff };
	});

/** A command without the shell Codex wraps around it. If that can't be told for sure, it stays as it is. */
export function plainCommand(command) {
	const [, inner] = command.match(/^\/bin\/(?:zsh|bash|sh) -l?c ([\s\S]+)$/) ?? [];
	if (!inner) return command;
	if (/^[\w./:=@%+,-]+$/.test(inner)) return inner;
	const parts = inner.match(/'[^']*'|"(?:[^"$`\\]|\\[\s\S])*"/g) ?? [];
	if (parts.join('') !== inner) return command;
	return parts.map((part) => (part[0] === "'" ? part.slice(1, -1) : part.slice(1, -1).replace(/\\(["$`\\])/g, '$1'))).join('');
}

/** What Claude wants to do, as a question for the person. See `ask` in codex.js. */
export function questionFor({ tool_name: name, input, mcp_server: server, decision_reason: reason }, cwd) {
	if (name === 'Bash') return { kind: 'command', command: String(input.command), cwd, reason: input.description };
	if (name === 'Edit') {
		const diff = [lines('-', input.old_string), lines('+', input.new_string)].filter(Boolean).join('\n');
		return { kind: 'change', files: [{ path: input.file_path, what: 'update', diff, everywhere: input.replace_all === true }], reason };
	}
	if (name === 'Write') return { kind: 'change', files: [{ path: input.file_path, what: existsSync(input.file_path) ? 'replace' : 'add', diff: lines('+', input.content) }], reason };
	return { kind: 'tool', server: server?.name ?? undefined, tool: name.replace(/^mcp__.+?__/, ''), input, reason };
}

/** Models narrate as they go. The first sentence becomes the line, what follows its detail. */
export function stageFromNote(text) {
	const note = plain(text);
	if (!note) return null;
	const first = note.match(/^.+?[.!?](?=\s|$)/)?.[0] ?? note;
	const line = clip(first.replace(/[.]$/, ''));
	// A first sentence too long for the line is repeated in full, so nothing is lost.
	const rest = line.endsWith('…') ? note : note.slice(first.length).trim();
	return { kind: 'note', text: line, detail: rest ? clip(rest, 2000) : undefined };
}

/**
 * What Codex shares of its reasoning: "**Heading**", with some models followed by
 * a few paragraphs. The full reasoning never leaves OpenAI.
 */
export function stageFromReasoning(text) {
	const [, title, body = ''] = text.match(/^\s*\*\*(.+?)\*\*\s*([\s\S]*)$/) ?? [];
	return title ? { kind: 'thought', text: clip(plain(title)), detail: body.trim() ? clip(paragraphs(body), 2000) : undefined } : null;
}

const ICONS = { read: 'file', edit: 'write', delete: 'write', move: 'write', search: 'search', fetch: 'web' };
const commandOf = ({ rawInput: input }) => [input?.command, input?.CommandLine, input?.commandLine].find((text) => typeof text === 'string' && text.trim());

export function stageForCall(call) {
	const { kind, title, name, locations } = call;
	const command = kind === 'execute' && commandOf(call);
	if (command) return { kind: 'tool', icon: 'command', text: running(command.trim()), detail: clip(command, 1000) };
	const places = (locations ?? []).map(({ path }) => path);
	const does = { read: 'Reading', edit: 'Changing', delete: 'Deleting', move: 'Moving' }[kind];
	const text = does && places.length ? `${does} ${list(places.map(base))}` : clip(plain(title || name || '') || 'Using a tool');
	return { kind: 'tool', icon: ICONS[kind] ?? 'command', text, detail: places.length ? clip(places.join('\n'), 1000) : undefined };
}

export function questionForCall(call, cwd, by) {
	const { kind, title, name, content, rawInput } = call;
	const command = kind === 'execute' && commandOf(call);
	if (command) return { kind: 'command', command, cwd: rawInput.cwd ?? rawInput.Cwd ?? cwd };
	const diffs = (content ?? []).filter(({ type }) => type === 'diff');
	if (kind === 'edit' && diffs.length) {
		const files = diffs.map(({ path, oldText, newText }) => ({
			path,
			what: oldText == null ? (existsSync(path) ? 'replace' : 'add') : 'update',
			diff: [lines('-', oldText ?? ''), lines('+', newText)].filter(Boolean).join('\n')
		}));
		return { kind: 'change', files };
	}
	const words = (content ?? []).flatMap((part) => (part.type === 'content' && part.content.text) || []).join('\n');
	return { kind: 'tool', tool: name || title || 'a tool', server: by, input: { ...(title && { title }), ...(words && { details: words }), ...(typeof rawInput === 'object' ? rawInput : { input: rawInput }) } };
}
