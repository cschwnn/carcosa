// Remote access runs as a job of launchd, so it doesn't end with the chat's server or with a terminal.
// Whether it runs and whether it starts at login are two things: the first is the job, the second a file.

import { execFile } from 'node:child_process';
import { mkdir, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { DIR, LABEL, LOG, LOGIN_ITEMS } from './config.js';

const run = promisify(execFile);
const domain = `gui/${process.getuid()}`;
const AT_LOGIN = join(LOGIN_ITEMS, `${LABEL}.plist`);
const ONCE = join(DIR, `${LABEL}.plist`);

const escaped = (text) => text.replace(/[&<>]/g, (letter) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[letter]);
const string = (text) => `<string>${escaped(text)}</string>`;
const entry = ([name, text]) => `<key>${name}</key>${string(text)}`;

async function job() {
	const program = await realpath(process.execPath);
	// Without folders that are gone after a restart.
	const path = [dirname(program), ...(process.env.PATH ?? '').split(':'), join(homedir(), '.local/bin'), '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin', '/usr/sbin', '/sbin'].filter((dir) => dir.startsWith('/') && !/^(\/private)?\/(tmp|var\/folders)\//.test(dir));
	const own = Object.entries(process.env).filter(([name]) => /^(CODEX_DIR|CHAT_\w+)$/.test(name));
	return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
${entry(['Label', LABEL])}
<key>ProgramArguments</key><array>${[program, 'src/lib/server/remote/keeper.js'].map(string).join('')}</array>
${entry(['WorkingDirectory', process.cwd()])}
<key>EnvironmentVariables</key><dict>${[['PATH', [...new Set(path)].join(':')], ...own].map(entry).join('')}</dict>
<key>RunAtLoad</key><true/>
<key>KeepAlive</key><true/>
<key>ThrottleInterval</key><integer>10</integer>
<key>AbandonProcessGroup</key><true/>
<key>ProcessType</key><string>Interactive</string>
${entry(['StandardOutPath', LOG])}
${entry(['StandardErrorPath', LOG])}
</dict></plist>
`;
}

async function place(file) {
	await mkdir(dirname(file), { recursive: true });
	await writeFile(`${file}.part`, await job(), { mode: 0o600 });
	await rename(`${file}.part`, file);
}

export const isOn = () => run('/bin/launchctl', ['print', `${domain}/${LABEL}`]).then(() => true, () => false);
export const startsAtLogin = () => stat(AT_LOGIN).then(() => true, () => false);

export async function turn(on) {
	if (on === (await isOn())) return;
	if (!on) await run('/bin/launchctl', ['bootout', `${domain}/${LABEL}`]).catch(() => {});
	else {
		await place(ONCE);
		await run('/bin/launchctl', ['enable', `${domain}/${LABEL}`]);
	}
	// It answers before it's really gone, and then doesn't take it back for a moment.
	for (let n = 0; n < 20; n++) {
		if (on) await run('/bin/launchctl', ['bootstrap', domain, ONCE]).catch(() => {});
		if (on === (await isOn())) return;
		await new Promise((done) => setTimeout(done, 250));
	}
	throw new Error(`macOS didn’t ${on ? 'start' : 'stop'} it. ${LOG} may say why.`);
}

/** Only for the next logins. It doesn't start or stop anything now. */
export const atLogin = (on) => (on ? place(AT_LOGIN) : rm(AT_LOGIN, { force: true }));
