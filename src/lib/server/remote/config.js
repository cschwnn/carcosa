// What remote access remembers, in the person's own folder. Read by the page's server and by keeper.js,
// which launchd runs outside of it.

import { createHash } from 'node:crypto';
import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

// Another folder is for trying things out: that copy has a job of its own, which never starts at login.
const OTHER = process.env.CHAT_REMOTE;
export const DIR = OTHER ?? join(homedir(), '.local-chat', 'remote');
export const LABEL = `local-chat.remote${OTHER ? `.${createHash('sha256').update(OTHER).digest('hex').slice(0, 8)}` : ''}`;
export const LOGIN_ITEMS = OTHER ? join(OTHER, 'login') : join(homedir(), 'Library', 'LaunchAgents');
export const CLOUDFLARED = join(DIR, 'cloudflared');
export const LOG = join(DIR, 'log.txt');

// config: { issuer, email, site, relay: {host, key}, hosts: { [host]: { aud, kind: 'chat' or 'server' } }, made }
// Until migration the previous config has port, tunnel and token instead of relay.
// status: { at, transport, connected, awake, problem, servers: [{ port, name, folder, host }], slots: { [host]: key } }
export const CONFIG = 'config.json';
export const STATUS = 'status.json';

export const load = (name) =>
	readFile(join(DIR, name), 'utf8').then(JSON.parse, (cause) => {
		if (cause.code === 'ENOENT') return null;
		throw cause;
	});

/** Only this account can read these: the config has the key to the tunnel. */
export async function store(name, value) {
	await mkdir(DIR, { recursive: true, mode: 0o700 });
	const part = join(DIR, `${name}.${process.pid}.part`);
	await writeFile(part, JSON.stringify(value, null, '\t'), { mode: 0o600 });
	await chmod(part, 0o600);
	await rename(part, join(DIR, name)); // so there's never half a file
}
