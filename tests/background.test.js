import { afterAll, expect, test } from 'bun:test';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { join } from 'node:path';

const roots = [];
afterAll(() => Promise.all(roots.map((root) => rm(root, { recursive: true, force: true }))));

async function run(file) {
	const root = await realpath(await mkdtemp('/tmp/carcosa-'));
	roots.push(root);
	const child = Bun.spawn([process.execPath, `tests/${file}`], {
		env: { HOME: root, TMPDIR: root, PATH: process.env.PATH, GIT_CONFIG_GLOBAL: '/dev/null' },
		stdout: 'inherit',
		stderr: 'pipe'
	});
	const [said, code] = await Promise.all([new Response(child.stderr).text(), child.exited]);
	if (code) throw new Error(said);
	expect(code).toBe(0);
}

test.concurrent('the arena makes copies, keeps one and takes it all away again', () => run('arena.js'), 50_000);
test.concurrent('autopilot runs what’s due, once, and the server sends what waits', () => run('autopilot.js'), 50_000);
test.concurrent('what a reply changed can be taken out, put back and tried another way', () => run('past.js'), 50_000);
test.concurrent('notes are kept and told, and a second opinion, a fix and a handover know what they’re for', () => run('memory.js'), 50_000);
test.concurrent('an agent’s page is shown at an address of its own, and what’s marked there reaches the model', () => run('view.js'), 50_000);
test.concurrent('a device gets a notification when nobody is at a page, and only it can read it', () => run('push.js'), 50_000);
test.concurrent('from outside, an agent’s page gets the script only in the chat’s frame, and only for its owner', () => run('connector.js'), 50_000);
test.concurrent('a project’s instructions and files reach every agent and local model, and its chats stay when it goes', () => run('projects.js'), 50_000);
test.concurrent('a chat without a folder has no project and no notes of others', () => run('no-folder.js'), 50_000);
test.concurrent('an idle agent ends and comes back to its chat, a busy one stays, and what it said about itself is kept', () => run('kept.js'), 50_000);
test.concurrent('a friend talks to local models and changes one folder, and nothing else', () => run('friend.js'), 50_000);

test.concurrent('friend server permission defaults off and enables agent commands only when granted', () => run('friend-servers.js'), 50_000);
test.concurrent('a friend’s pictures are theirs alone, and go when the link does', () => run('friend-pictures.js'), 50_000);
test.concurrent('a friend spends their part of the five hours, and no more', () => run('friend-limits.js'), 50_000);
