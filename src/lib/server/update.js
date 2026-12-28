import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readdir, readFile, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { runtime } from './runtime.js';
import { save } from './disk.js';

const run = promisify(execFile);

const REPO = 'cschwnn/carcosa';
const BRANCH = 'main';
const API = `https://api.github.com/repos/${REPO}`;
const REFS = `https://github.com/${REPO}.git/info/refs?service=git-upload-pack`;
const HEAD = new RegExp(`^[0-9a-f]{4}([0-9a-f]{40}) refs/heads/${BRANCH}$`, 'm');
const OFFICIAL = /^(https:\/\/([^@/]+@)?github\.com\/|(ssh:\/\/)?git@github\.com[:/])cschwnn\/carcosa(\.git)?\/?$/i;
const MADE = new Set(['node_modules', '.svelte-kit', '.installed', '.DS_Store']);
const SHOWN = 30;

export const MARK = '.installed';
export const STATE = join(runtime, 'update.json');

export const archiveOf = (commit) => `https://codeload.github.com/${REPO}/tar.gz/${commit}`;
export const isCommit = (text) => typeof text === 'string' && /^[0-9a-f]{40}$/.test(text);

export async function git(root, ...args) {
	const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
	const { stdout } = await run('git', ['-C', root, '-c', 'core.hooksPath=/dev/null', ...args], {
		env: { ...env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', GIT_SSH_COMMAND: 'ssh -oBatchMode=yes', LC_ALL: 'C' },
		timeout: 120_000,
		maxBuffer: 16_000_000
	});
	return stdout.trim();
}

export async function sealOf(root) {
	const files = {};
	for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
		const path = join(entry.parentPath, entry.name).slice(root.length + 1);
		if (entry.isDirectory() || path.split('/').some((part) => MADE.has(part))) continue;
		files[path] = entry.isFile() ? createHash('sha256').update(await readFile(join(root, path))).digest('hex') : 'link';
	}
	return files;
}

async function installed(root) {
	const mark = await readFile(join(root, MARK), 'utf8').then(JSON.parse).catch(() => null);
	if (!isCommit(mark?.commit) || !mark.files) {
		return { kind: 'installed', commit: null, reason: 'This copy doesn’t say which version it is. Move its folder away and install Carcosa again.' };
	}
	const now = await sealOf(root);
	const changed = [...new Set([...Object.keys(now), ...Object.keys(mark.files)])].filter((path) => now[path] !== mark.files[path]);
	return { kind: 'installed', commit: mark.commit, at: mark.at ?? null, reason: changed.length ? ownChanges(changed) : '' };
}

const ownChanges = ([first, ...others]) =>
	`This copy has changes of its own, in ${first}${others.length ? ` and ${others.length} more` : ''}. An update would get in their way, so it’s off.`;

async function checkout(root) {
	const top = await git(root, 'rev-parse', '--show-toplevel').catch(() => null);
	if (top !== root) return { kind: null, commit: null, reason: 'This copy came without a version, so it can’t be updated from here. Install Carcosa again to get updates.' };
	const [commit, branch, origin, changed, at] = await Promise.all([
		git(root, 'rev-parse', 'HEAD'),
		git(root, 'symbolic-ref', '--short', '-q', 'HEAD').catch(() => ''),
		git(root, 'config', '--get', 'remote.origin.url').catch(() => ''),
		git(root, 'diff', '--name-only', 'HEAD'),
		git(root, 'log', '-1', '--format=%cI')
	]);
	const copy = { kind: 'git', commit, at };
	if (!OFFICIAL.test(origin)) return { ...copy, foreign: true, reason: 'This copy comes from another repository. Update it with git.' };
	if (changed) return { ...copy, reason: ownChanges(changed.split('\n')) };
	if (branch !== BRANCH) return { ...copy, reason: `This copy is on ${branch ? `the branch ${branch}` : 'a commit of its own'}, not on ${BRANCH}. Switch it with git first.` };
	return { ...copy, reason: '' };
}

export async function copyAt(folder) {
	const root = await realpath(folder);
	return existsSync(join(root, MARK)) ? installed(root) : checkout(root);
}

const failed = (why = 'GitHub can’t be reached, or this copy may not read the repository.') => {
	throw new Error(`Couldn’t look for a new version. ${why}`);
};

const wait = (seconds) => {
	const minutes = Math.ceil(seconds / 60);
	return minutes > 1 ? `in ${minutes} minutes` : 'in a minute';
};

function refusal({ status, headers }) {
	if (status === 403 || status === 429) return `GitHub gets too many requests from this network. Try again ${wait(Number(headers.get('retry-after')) || 60)}.`;
	if (status === 401 || status === 404) return 'GitHub doesn’t show the repository to this copy.';
	return `GitHub has trouble right now (${status}). Try again in a minute.`;
}

async function newest() {
	const response = await fetch(REFS, { redirect: 'error', signal: AbortSignal.timeout(20_000) }).catch((cause) => {
		console.error('[update]', cause.message);
		failed(cause.name === 'TimeoutError' ? 'GitHub took too long to answer. Try again.' : 'GitHub can’t be reached from this computer. Check the connection.');
	});
	if (!response.ok) failed(refusal(response));
	const refs = await response.text().catch(() => '');
	return refs.match(HEAD)?.[1] ?? failed('GitHub’s answer made no sense. Try again in a minute.');
}

async function between(old, commit) {
	const response = await fetch(`${API}/compare/${old}...${commit}`, { headers: { accept: 'application/vnd.github+json' }, redirect: 'error', signal: AbortSignal.timeout(20_000) });
	if (!response.ok) console.error('[update]', `What’s new couldn’t be read: ${response.status}`);
	return response.ok ? response.json() : null;
}

const news = (commit, at, changes, count, reason = '') => ({ commit, at, changes: changes.slice(0, SHOWN), count, reason });

async function fromHub(copy) {
	const commit = await newest();
	if (commit === copy.commit) return null;
	const said = copy.commit && (await between(copy.commit, commit).catch(() => null));
	if (['identical', 'behind'].includes(said?.status)) return null;
	const all = said?.commits ?? [];
	const own = all.filter(({ parents }) => parents.length < 2).reverse();
	return news(commit, all.find(({ sha }) => sha === commit)?.commit.committer.date ?? null, own.map(({ commit }) => commit.message.split('\n')[0]), own.length);
}

async function fromGit(root, copy, by) {
	const ref = `refs/carcosa/${by}`;
	await git(root, 'fetch', '-q', '--no-tags', '--no-write-fetch-head', '--no-auto-maintenance', '--refmap=', 'origin', `+refs/heads/${BRANCH}:${ref}`).catch((cause) => {
		console.error('[update]', cause.message);
		failed();
	});
	const commit = await git(root, 'rev-parse', ref);
	const holds = (one, other) => git(root, 'merge-base', '--is-ancestor', one, other).then(() => true, () => false);
	if (await holds(commit, copy.commit)) return null;
	const range = `${copy.commit}..${commit}`;
	const [at, changes, count, follows] = await Promise.all([
		git(root, 'log', '-1', '--format=%cI', commit),
		git(root, 'log', '--no-merges', '--format=%s', '-n', String(SHOWN), range),
		git(root, 'rev-list', '--no-merges', '--count', range),
		holds(copy.commit, commit)
	]);
	return news(commit, at, changes.split('\n').filter(Boolean), Number(count), follows ? '' : 'This copy has commits of its own. Bring them together with git first.');
}

export async function newerThan(folder, copy, by = 'look') {
	if (!copy.kind || copy.foreign) return null;
	const root = await realpath(folder);
	const found = await (copy.kind === 'git' ? fromGit(root, copy, by) : fromHub(copy));
	return found && { ...found, reason: copy.reason || found.reason };
}

const alive = (pid) => {
	try {
		process.kill(pid, 0);
		return true;
	} catch (cause) {
		return cause.code === 'EPERM';
	}
};

export const note = (state) => save(STATE, JSON.stringify(state));

export async function progress(root) {
	const state = await readFile(STATE, 'utf8').then(JSON.parse).catch(() => null);
	if (!state || state.root !== root) return null;
	return state.step && !alive(state.pid) ? { ...state, step: '', problem: 'The update was cut off. Try again.' } : state;
}
