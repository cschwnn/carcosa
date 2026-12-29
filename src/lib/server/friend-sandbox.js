import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, realpath } from 'node:fs/promises';
import { dirname, join } from 'node:path';

// Only the owner-created folder is a filesystem root. Never extend :workspace:
// that built-in also grants reads of the rest of the computer.
export async function folderSandbox(folder, binary, { writes, servers }) {
	const root = await realpath(folder);
	if (root !== folder) throw new Error('The sandbox folder has moved or is a link.');
	const temporary = join(root, '.tmp');
	await mkdir(temporary, { recursive: true, mode: 0o700 });
	if (await realpath(temporary) !== temporary) throw new Error('The sandbox temporary folder is a link.');
	const name = `carcosa-friend-${randomUUID()}`;
	const runtime = await realpath(process.execPath);
	const helper = await realpath(binary);
	return {
		name,
		root,
		config: {
			permissions: { [name]: { filesystem: { ':minimal': 'read', [runtime]: 'read', [helper]: 'read', [root]: writes ? 'write' : 'read' }, network: { enabled: false } } },
			default_permissions: name,
			features: { shell_tool: servers === true, unified_exec: servers === true },
			shell_environment_policy: { inherit: 'none', set: { PATH: `/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin:${dirname(runtime)}`, HOME: root, TMPDIR: temporary, LOCAL_CHAT_AGENT: '1' } },
			skills: { include_instructions: false, bundled: { enabled: false } },
			web_search: 'disabled'
		}
	};
}

export const serverTool = {
	type: 'function',
	name: 'start_guest_server',
	description: 'Launch a Bun JS or TS server script in the working folder. Listen on 127.0.0.1 only, for example with Bun.serve. No outgoing connections or subprocesses. Replaces the previous preview.',
	inputSchema: { type: 'object', properties: { script: { type: 'string' } }, required: ['script'], additionalProperties: false }
};

// Only the server can bind a socket. No shell, external network or owner environment.
const SERVER = `
(version 1)
(deny default)
(import "system.sb")
(allow process-exec (literal (param "BUN")))
(allow file-read* (literal (param "BUN")))
(allow file-read* file-write* (subpath (param "ROOT")))
(allow sysctl-read)
(allow network-bind network-inbound (local ip "localhost:*"))`;
const previews = new Map();

export function stopGuestServer(root) {
	previews.get(root)?.kill('SIGKILL');
}
process.once('exit', () => previews.forEach(child => child.kill('SIGKILL')));

export async function startGuestServer(root, script, until) {
	if (process.platform !== 'darwin' || !Number.isFinite(until) || until <= Date.now()) return false;
	if (typeof script !== 'string' || !/^[\w./-]+\.[cm]?[jt]s$/.test(script) || script.split('/').some(part => !part || part.startsWith('.'))) return false;
	const entry = join(root, script);
	if (await realpath(root) !== root || await realpath(entry) !== entry) return false;
	const bun = await realpath(process.execPath);
	stopGuestServer(root);
	const child = spawn('/usr/bin/sandbox-exec', ['-D', 'ROOT=' + root, '-D', 'BUN=' + bun, '-p', SERVER, bun, entry], {
		cwd: root, detached: true, stdio: 'ignore', env: { HOME: root, TMPDIR: join(root, '.tmp'), LOCAL_CHAT_AGENT: '1' }
	});
	previews.set(root, child);
	const end = setTimeout(() => child.kill('SIGKILL'), Math.max(1, until - Date.now()));
	return new Promise(resolve => {
		const ready = setTimeout(() => resolve(true), 500);
		const done = () => {
			clearTimeout(end);
			clearTimeout(ready);
			if (previews.get(root) === child) previews.delete(root);
			resolve(false);
		};
		child.once('error', done);
		child.once('exit', done);
	});
}
