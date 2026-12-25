import { homedir, userInfo } from 'node:os';
import { folder } from '#lib/server/local.js';

// Greets you by your account name on this computer, or by CHAT_NAME if it's set.
export function load() {
	const name = process.env.CHAT_NAME ?? userInfo().username;
	return { name: name.charAt(0).toUpperCase() + name.slice(1), folder: folder(), home: homedir() };
}
