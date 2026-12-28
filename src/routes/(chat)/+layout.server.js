import { homedir } from 'node:os';
import { chats } from '#lib/server/settings/environment.js';

export function load() {
	return { folder: chats.folder(), home: homedir() };
}
