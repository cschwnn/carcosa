import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { cp, lstat, mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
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

export async function snapshot(root, dir = null) {
	const index = join(tmpdir(), `carcosa-index-${randomUUID()}`);
	const where = dir ? { GIT_DIR: dir, GIT_WORK_TREE: root } : {};
	const env = { ...WHO, ...where, GIT_INDEX_FILE: index };
	try {
		const own = await git(root, ['rev-parse', '--path-format=absolute', '--git-path', 'index'], where);
		await cp(own, index).catch(() => {});
		await git(root, ['add', '-A', '--', '.', ':(exclude,glob)**/node_modules/**'], env);
		const tree = await git(root, ['write-tree'], env);
		const head = await git(root, ['rev-parse', '--verify', '-q', 'HEAD'], where).catch(() => null);
		return await git(root, ['commit-tree', tree, ...(head ? ['-p', head] : []), '-m', 'As it was'], env);
	} finally {
		await rm(index, { force: true });
	}
}

export const MOST = 30_000;
export const ROOM = 400 * 1024 * 1024;
export const OUT = ['node_modules/', '.venv/', '__pycache__/', '.DS_Store', '.env', '.env.*', '!.env.example'].join('\n');
export const AS_IS = '* -filter -text -ident -working-tree-encoding\n';
const SKIPPED = new Set(['node_modules', '.venv', '__pycache__']);

export async function init(dir) {
	await run('git', ['init', '-q', '--bare', '--template=', dir]);
	await git(dir, ['config', 'core.autocrlf', 'false']);
	await mkdir(join(dir, 'info'), { recursive: true });
	await writeFile(join(dir, 'info', 'attributes'), AS_IS);
	await writeFile(join(dir, 'info', 'exclude'), `${OUT}\n`);
}

export const emptyIn = async (dir) => git(dir, ['commit-tree', await git(dir, ['write-tree'], WHO), '-m', 'Nothing yet'], WHO);

export async function tooMuch(folder) {
	const left = [folder];
	let [files, size] = [0, 0];
	while (left.length) {
		const at = left.pop();
		const found = await readdir(at, { withFileTypes: true });
		if (found.some(({ name }) => name === '.git')) return 'repos';
		const those = [];
		for (const entry of found) {
			if (!entry.isDirectory()) those.push(join(at, entry.name));
			else if (!SKIPPED.has(entry.name)) left.push(join(at, entry.name));
		}
		files += those.length;
		if (files > MOST) return 'big';
		for (let i = 0; i < those.length; i += 500) {
			for (const one of await Promise.all(those.slice(i, i + 500).map((path) => lstat(path)))) size += one.size;
			if (size > ROOM) return 'big';
		}
	}
	return null;
}

const isThere = (path) => stat(path).then(() => true, () => false);

export async function copyTo({ root, prefix, git: dir }, commit, path) {
	await git(dir ?? root, ['worktree', 'add', '-q', '--detach', path, commit]);
	if (!root) return;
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
