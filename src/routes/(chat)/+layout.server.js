import { homedir } from 'node:os';
import { chats } from '#lib/server/settings/environment.js';

// Greets you by your account name on this computer, or by CHAT_NAME if it's set.
export function load() {
	const name = chats.person();
	return { name: name.charAt(0).toUpperCase() + name.slice(1), folder: chats.folder(), home: homedir(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone };
}
