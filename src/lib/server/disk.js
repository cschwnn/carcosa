import { chmod, mkdir, realpath, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export const DATA = join(homedir(), '.local-chat');

export async function save(path, text) {
	await mkdir(dirname(path), { recursive: true, mode: 0o700 });
	const part = `${path}.${process.pid}.part`;
	await writeFile(part, text, { mode: 0o600 });
	await chmod(part, 0o600);
	await rename(part, path); // so there's never half a file
}

export async function newFolder(parent, name) {
	await mkdir(parent, { recursive: true });
	for (let i = 1; ; i++) {
		const path = join(parent, i > 1 ? `${name} ${i}` : name);
		try {
			await mkdir(path);
			return await realpath(path);
		} catch (cause) {
			if (cause.code !== 'EEXIST') throw cause;
		}
	}
}
