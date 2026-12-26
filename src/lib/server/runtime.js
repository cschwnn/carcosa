import { lstatSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DATA } from './disk.js';

export const runtime = join(DATA, 'run');
export const socketFor = (port) => join(runtime, `chat-${port}.sock`);

export function prepareRuntime() {
	mkdirSync(runtime, { recursive: true, mode: 0o700 });
	const parent = lstatSync(DATA);
	if (!parent.isDirectory() || parent.uid !== process.getuid() || (parent.mode & 0o022)) {
		throw new Error(`${DATA} must be owned by this account and writable only by it.`);
	}
	const info = lstatSync(runtime);
	if (!info.isDirectory() || info.uid !== process.getuid() || (info.mode & 0o077)) {
		throw new Error(`${runtime} must be a private directory owned by this account.`);
	}
}
