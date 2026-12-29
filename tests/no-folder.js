import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { start } from '../src/lib/server/arena.js';
import { set } from '../src/lib/server/autopilot.js';
import { get } from '../src/lib/server/chats.js';
import { launch } from '../src/lib/server/launch.js';
import { instructions, nowhere, workingFolder } from '../src/lib/server/local.js';
import { add, overview } from '../src/lib/server/memory.js';
import { create, projectOf, sorter } from '../src/lib/server/projects.js';
import { choose } from '../src/lib/server/settings/agents.js';
import { standIn } from './standin.js';

assert.match(homedir(), /^\/(private\/)?tmp\/carcosa-[\w-]+$/);
await standIn();
await choose('claude', true);

execFileSync('git', ['-C', homedir(), 'init', '-qb', 'main']);
await writeFile(join(homedir(), 'CLAUDE.md'), 'Notes of the home folder');
const none = await nowhere();
const home = await create({ name: 'Home', folder: homedir() });
await add(homedir(), [{ text: 'About the home folder' }]);

assert.equal(await workingFolder(none), none);
assert.equal((await projectOf(homedir())).id, home.id);
assert.equal(await projectOf(none), null);
assert.equal(await (await sorter())(none), undefined);
assert.deepEqual((await overview(none)).notes, []);
assert.match(await instructions(homedir(), ['CLAUDE.md'], ''), /Notes of the home folder/);
assert.doesNotMatch(await instructions(none, ['CLAUDE.md'], ''), /Notes of the home folder|current folder/);

const choice = { provider: 'claude', model: 'opus' };
const run = await launch({ text: 'hello', folder: none, mode: 'ask', choice });
assert.equal((await run.over).type, 'done');
assert.equal((await get(run.chat)).folder, none);
const { text } = (await readFile(join(homedir(), 'heard.txt'), 'utf8')).trim().split('\n').map(JSON.parse).at(-1);
assert.match(text, /^<folder>[\s\S]*<\/folder>\n\n<memory>\nWhat’s remembered for chats without a folder[\s\S]*hello$/);
assert.doesNotMatch(text, /<project>|About the home folder/);

await assert.rejects(start({ text: 'x', folder: none, mode: 'ask', contenders: [] }), /needs a folder/);
await set({ text: 'x', when: { kind: 'cron', expression: '0 9 * * *' }, folder: none, mode: 'read', choice });

process.exit(0);
