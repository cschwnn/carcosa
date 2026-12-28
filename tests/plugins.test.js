import { afterAll, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';

const root = await mkdtemp('/tmp/carcosa-');
afterAll(() => rm(root, { recursive: true, force: true }));

test('Claude’s plugins that are on work in every mode, and nothing in them runs without a question', () => {
	const result = Bun.spawnSync([process.execPath, 'tests/plugins.js'], {
		env: { HOME: root, TMPDIR: root, PATH: process.env.PATH, CHAT_SERVERS_OFF: join(root, 'servers-off.json') },
		timeout: 20_000
	});
	if (result.exitCode) throw new Error(result.stderr.toString());
	expect(result.exitCode).toBe(0);
}, 25_000);
