// What remote access remembers, in the person's own folder. Read by the page's server and by keeper.js,
// which launchd runs outside of it.

import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { save } from '../disk.js';
import { remote } from './environment.js';

// Another folder is for trying things out: that copy has a job of its own, which never starts at login.
const OTHER = remote.other;
export const DIR = remote.folder;
export const LABEL = `local-chat.remote${OTHER ? `.${createHash('sha256').update(OTHER).digest('hex').slice(0, 8)}` : ''}`;
export const LOGIN_ITEMS = OTHER ? join(OTHER, 'login') : join(homedir(), 'Library', 'LaunchAgents');
export const LOG = join(DIR, 'log.txt');

// config: { issuer, email, site, relay: {host, key}, hosts: { [host]: { aud, kind: 'chat' or 'server' } }, made, friend }
// status: { at, connected, awake, problem, servers: [{ port, name, folder, host, carcosa }], slots: { [host]: key } }
export const CONFIG = 'config.json';
export const STATUS = 'status.json';
export const SHARED = 'shared.json';
export const spentOn = ({ id }) => `friend-spent-${id}.json`; // see friend-limits.js

export const load = (name) =>
	readFile(join(DIR, name), 'utf8').then(JSON.parse, (cause) => {
		if (cause.code === 'ENOENT') return null;
		throw cause;
	});

/** Only this account can read these: the config has the key to the connection. */
export const store = (name, value) => save(join(DIR, name), JSON.stringify(value, null, '\t'));
