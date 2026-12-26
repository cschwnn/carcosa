import { api } from './browser.js';

// What can be typed after a / at the start of a message. The chat has commands of its own, see Chat.svelte,
// and each program has others: { name, about, also, acts, needs }, see server/agents/commands.js.

/** The letters after the /, while a command is being typed at the start, or null. */
export function commanding(text, caret) {
	const typed = text.slice(0, caret).match(/^\/([\w:-]*)$/);
	return typed && /^(\s|$)/.test(text.slice(caret)) ? typed[1].toLowerCase() : null;
}

/** A message that is a command: { name, words }, or null. A path like /usr/bin isn't one. */
export function asCommand(text) {
	const [, name, words = ''] = text.trim().match(/^\/([a-z][\w:-]*)(?:\s+([\s\S]*))?$/i) ?? [];
	return name ? { name: name.toLowerCase(), words } : null;
}

/** Commands about a program's own copy of the chat. They aren't part of the conversation, so no model is told about them. */
export const ASIDE = ['compact', 'context'];

/** `also` are other names that some know it by. */
export const called = (commands, name) => commands.find((command) => command.name === name || command.also?.includes(name));

/** The ones that fit what's typed, in their groups. The best one comes first, and its group with it. */
export function matching(groups, typed) {
	const rank = ({ name, also = [] }) => {
		if (name.startsWith(typed)) return 0;
		if (also.some((other) => other.startsWith(typed))) return 1;
		return [name, ...also].some((any) => any.includes(typed)) ? 2 : 3;
	};
	const ranked = groups.map((commands) => commands.map((command) => ({ command, at: rank(command) })).filter(({ at }) => at < 3));
	for (const found of ranked) found.sort((a, b) => a.at - b.at);
	return ranked
		.filter((found) => found.length)
		.sort(([a], [b]) => a.at - b.at)
		.flatMap((found) => found.map(({ command }) => command));
}

const known = new Map(); // program and folder → its commands

/** The commands of a program in a folder. None if the server doesn't say. */
export function commandsOf(provider, folder) {
	if (!provider) return Promise.resolve([]);
	const key = `${provider} ${folder ?? ''}`;
	if (!known.has(key)) {
		const asked = api(`/api/commands?provider=${provider}&folder=${encodeURIComponent(folder ?? '')}`)
			.then((response) => (response.ok ? response.json() : Promise.reject()))
			.catch(() => (known.delete(key), []));
		known.set(key, asked);
	}
	return known.get(key);
}
