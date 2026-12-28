import { afterAll, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';

const root = await mkdtemp('/tmp/carcosa-');
afterAll(() => rm(root, { recursive: true, force: true }));

test('a message after a stopped reply gets its answer, and only a dead connection counts as lost', () => {
	const result = Bun.spawnSync([process.execPath, 'tests/replies.js'], {
		env: { HOME: root, TMPDIR: root, PATH: process.env.PATH, CHAT_SERVERS_OFF: join(root, 'servers-off.json') },
		timeout: 20_000
	});
	if (result.exitCode) throw new Error(result.stderr.toString());
	expect(result.exitCode).toBe(0);
}, 25_000);

test('a reply ends when Codex does', () => {
	const result = Bun.spawnSync([process.execPath, 'tests/codex.js'], {
		env: { HOME: root, TMPDIR: root, PATH: process.env.PATH, CHAT_SERVERS_OFF: join(root, 'servers-off.json') },
		timeout: 20_000
	});
	if (result.exitCode) throw new Error(result.stderr.toString());
	expect(result.exitCode).toBe(0);
}, 25_000);
