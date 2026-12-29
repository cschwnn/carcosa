import { homedir } from 'node:os';
import { nowhere } from '#lib/server/local.js';
import { chats } from '#lib/server/settings/environment.js';

// Greets you by your account name on this computer, or by CHAT_NAME if it's set.
export async function load() {
	const name = chats.person();
	const none = await nowhere();
	return { name: name.charAt(0).toUpperCase() + name.slice(1), folder: chats.folder(), first: chats.first() ?? none, none, home: homedir(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone };
}
