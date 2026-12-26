import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { copyAt, git, MARK, newerThan, sealOf } from '../src/lib/server/update.js';

let root, source, copy;
const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null' };
const sh = (cwd, ...args) => {
	const { exitCode, stderr } = Bun.spawnSync(['git', '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd, env });
	if (exitCode) throw new Error(stderr.toString());
};
const commit = async (dir, text) => {
	await writeFile(join(dir, 'a.txt'), text);
	sh(dir, 'add', '.');
	sh(dir, 'commit', '-qm', text);
};
const check = async () => newerThan(copy, await copyAt(copy));

beforeAll(async () => {
	root = await realpath(await mkdtemp('/tmp/carcosa-'));
	[source, copy] = [join(root, 'source'), join(root, 'copy')];
	await mkdir(source);
	sh(source, 'init', '-qb', 'main');
	await commit(source, 'one');
	sh(root, 'clone', '-q', source, 'copy');
	sh(copy, 'remote', 'set-url', 'origin', 'https://github.com/aksiere/carcosa.git');
	sh(copy, 'config', `url.${source}.insteadOf`, 'https://github.com/aksiere/carcosa.git');
});
afterAll(() => rm(root, { recursive: true, force: true }));

test('a clean checkout sees what is new, and only that', async () => {
	expect(await check()).toBeNull();
	await commit(source, 'two');
	expect(await check()).toMatchObject({ changes: ['two'], count: 1, reason: '' });
});

test('looking and updating at the same moment do not get in each other’s way', async () => {
	const lock = join(copy, '.git', 'refs', 'remotes', 'origin', 'main.lock');
	await writeFile(lock, '');
	for (let round = 0; round < 5; round++) {
		await commit(source, `round ${round}`);
		const now = await copyAt(copy);
		const both = await Promise.all(['look', 'update'].map((by) => newerThan(copy, now, by)));
		for (const found of both) expect(found.changes[0]).toBe(`round ${round}`);
	}
	await rm(lock);
});

test('own edits, own commits, another branch and another repository keep a checkout from being updated', async () => {
	await writeFile(join(copy, 'a.txt'), 'mine');
	expect((await check()).reason).toContain('a.txt');
	expect(await git(copy, 'diff', '--name-only')).toBe('a.txt');
	sh(copy, 'checkout', '-q', 'a.txt');
	sh(copy, 'checkout', '-qb', 'other');
	expect((await check()).reason).toContain('other');
	sh(copy, 'checkout', '-q', 'main');
	sh(copy, 'commit', '-q', '--allow-empty', '-m', 'mine');
	expect((await check()).reason).toContain('commits of its own');
	sh(copy, 'remote', 'set-url', 'origin', 'https://github.com.example/aksiere/carcosa');
	expect((await copyAt(copy)).foreign).toBe(true);
	expect(await check()).toBeNull();
});

test('an installed copy notices files that were changed, added or removed', async () => {
	const dir = join(root, 'installed');
	await mkdir(join(dir, 'node_modules'), { recursive: true });
	await writeFile(join(dir, 'a.txt'), 'one');
	await writeFile(join(dir, MARK), JSON.stringify({ commit: 'a'.repeat(40), files: await sealOf(dir) }));
	await writeFile(join(dir, 'node_modules', 'x'), '');
	expect((await copyAt(dir)).reason).toBe('');
	await writeFile(join(dir, 'b.txt'), '');
	expect((await copyAt(dir)).reason).toContain('b.txt');
	await rm(join(dir, 'b.txt'));
	await rm(join(dir, 'a.txt'));
	expect((await copyAt(dir)).reason).toContain('a.txt');
	await writeFile(join(dir, MARK), '');
	expect((await copyAt(dir)).commit).toBeNull();
});
