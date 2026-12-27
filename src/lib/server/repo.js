import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { cp, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const COPIED = /^(node_modules|\.env(\..+)?)$/;
const WHO = { GIT_AUTHOR_NAME: 'Carcosa', GIT_AUTHOR_EMAIL: 'carcosa@localhost', GIT_COMMITTER_NAME: 'Carcosa', GIT_COMMITTER_EMAIL: 'carcosa@localhost' };

const QUIET = ['-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', '-c', 'commit.gpgSign=false'];
async function calm(dir) {
	const { stdout } = await run('git', ['-C', dir, 'config', '--local', '--name-only', '--get-regexp', '^filter\\.']).catch(() => ({ stdout: '' }));
	const names = new Set(stdout.split('\n').filter(Boolean).map((name) => name.slice(0, name.lastIndexOf('.'))));
	return [...names].flatMap((name) => ['clean=', 'smudge=', 'process=', 'required=false'].flatMap((off) => ['-c', `${name}.${off}`]));
}

export async function git(dir, args, env = {}) {
	const own = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
	const { stdout } = await run('git', ['-C', dir, ...QUIET, ...(await calm(dir)), ...args], {
		env: { ...own, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C', ...env },
		timeout: 120_000,
		maxBuffer: 64_000_000
	});
	return stdout.trimEnd();
}

export async function repoOf(folder) {
	const said = await git(folder, ['rev-parse', '--show-toplevel', '--show-prefix']).catch(() => null);
	if (said === null) return null;
	const [root, prefix = ''] = said.split('\n');
	return { root, prefix: prefix.replace(/\/$/, '') };
}

export async function snapshot(root) {
	const index = join(tmpdir(), `carcosa-index-${randomUUID()}`);
	const env = { ...WHO, GIT_INDEX_FILE: index };
	try {
		const own = await git(root, ['rev-parse', '--path-format=absolute', '--git-path', 'index']);
		await cp(own, index).catch(() => {});
		await git(root, ['add', '-A', '--', '.', ':(exclude,glob)**/node_modules/**'], env);
		const tree = await git(root, ['write-tree'], env);
		const head = await git(root, ['rev-parse', '--verify', '-q', 'HEAD']).catch(() => null);
		return await git(root, ['commit-tree', tree, ...(head ? ['-p', head] : []), '-m', 'As it was'], env);
	} finally {
		await rm(index, { force: true });
	}
}

const isThere = (path) => stat(path).then(() => true, () => false);

export async function copyTo({ root, prefix }, commit, path) {
	await git(root, ['worktree', 'add', '-q', '--detach', path, commit]);
	for (const part of new Set(['', prefix])) {
		for (const name of (await readdir(join(root, part))).filter((name) => COPIED.test(name))) {
			const to = join(path, part, name);
			if (!(await isThere(to))) await run('/bin/cp', ['-cRp', join(root, part, name), to], { timeout: 300_000 });
		}
	}
}

export async function removeCopy(root, path) {
	await git(root, ['worktree', 'remove', '--force', path]).catch(() => {});
	await rm(path, { recursive: true, force: true });
	await git(root, ['worktree', 'prune']).catch(() => {});
}

const PLAIN = ['--no-ext-diff', '--no-textconv', '--no-color'];

export async function changesIn(root, from, to) {
	const said = await git(root, ['diff', ...PLAIN, '--no-renames', '--numstat', '-z', from, to]);
	const files = said.split('\0').filter(Boolean).map((line) => {
		const [added, removed, ...path] = line.split('\t');
		return { path: path.join('\t'), added: added === '-' ? null : Number(added), removed: removed === '-' ? null : Number(removed) };
	});
	const sum = (which) => files.reduce((all, file) => all + (file[which] ?? 0), 0);
	return { files, added: sum('added'), removed: sum('removed') };
}

export const diffOf = (root, from, to) => git(root, ['diff', ...PLAIN, from, to]);

export const patchTo = (file, root, from, to) => git(root, ['diff', ...PLAIN, '--binary', '--full-index', `--output=${file}`, from, to]);

export async function apply(root, file, back = false) {
	const args = ['apply', '--whitespace=nowarn', ...(back ? ['-R'] : [])];
	await git(root, [...args, '--check', file]).catch((cause) => {
		const said = String(cause.stderr ?? '');
		const names = new Set([...said.matchAll(/^error: (?:patch failed: )?(.+?)(?::\d+$|: (?:patch does not apply|already exists|No such file|does not exist|does not match).*$)/gm)].map(([, name]) => name));
		throw Object.assign(new Error('In the way'), { files: [...names] });
	});
	await git(root, [...args, file]);
}
