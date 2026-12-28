import assert from 'node:assert/strict';
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { connections, reply } from '../src/lib/server/agents/claude.js';
import { catalog } from '../src/lib/server/agents/index.js';
import { unusedIn } from '../src/lib/settings/abilities.js';

assert.match(homedir(), /^\/(private\/)?tmp\/carcosa-[\w-]+$/);

const bin = join(homedir(), 'bin');
const list = join(homedir(), 'plugins.json');
const heard = join(homedir(), 'heard.json');
await mkdir(bin);
await writeFile(
	join(bin, 'claude'),
	`#!${process.execPath}
import { readFileSync, writeFileSync } from 'node:fs';
const args = process.argv.slice(2);
if (args[0] === 'plugin') process.exit(console.log(readFileSync(${JSON.stringify(list)}, 'utf8')) ?? 0);
if (args[0] === 'mcp') process.exit(0);
const say = (message) => console.log(JSON.stringify(message));
say({ type: 'system', subtype: 'init', session_id: 'session' });
for await (const line of console) {
	const { type, request_id, message } = JSON.parse(line);
	if (type === 'control_request') say({ type: 'control_response', response: { request_id, response: { mcpServers: [] } } });
	if (type !== 'user') continue;
	writeFileSync(${JSON.stringify(heard)}, JSON.stringify({ args, text: message.content[0].text }));
	say({ type: 'result', subtype: 'success', is_error: false, num_turns: 1, result: 'ok' });
}
`
);
await chmod(join(bin, 'claude'), 0o755);
process.env.PATH = `${bin}:${process.env.PATH}`;

const docs = { id: 'docs@shop', version: '1', enabled: true, installPath: '/plugins/docs', mcpServers: { docs: { type: 'http', url: 'https://example.com' } } };
const design = { id: 'design@shop', version: '2', enabled: true, installPath: '/plugins/design' };
const off = { id: 'off@shop', version: '3', enabled: false, installPath: '/plugins/off' };
const builtin = { id: 'part@builtin', version: '4', enabled: true };
const have = (...all) => writeFile(list, JSON.stringify(all));

async function send(mode, from) {
	await reply({ text: '/docs hello', files: [], earlier: [], from, mode, temporary: false, cwd: homedir(), signal: new AbortController().signal, emit() {}, ask: async () => true, takes() {}, switches() {} });
	const { args, text } = JSON.parse(await readFile(heard, 'utf8'));
	const after = (name) => args[args.indexOf(name) + 1];
	return { args, text, tools: after('--tools').split(','), prompt: after('--append-system-prompt'), settings: JSON.parse(after('--settings')) };
}

await have(docs, design, off, builtin);
for (const mode of ['read', 'plan', 'ask', 'full']) {
	const { args, text, tools, prompt, settings } = await send(mode);
	const acts = ['ask', 'full'].includes(mode);
	assert.ok(tools.includes('Skill') && !args.includes('--disable-slash-commands'), mode);
	assert.deepEqual(settings.enabledPlugins, { 'docs@shop': true, 'design@shop': true }, mode);
	assert.ok(settings.disableAllHooks && settings.disableSkillShellExecution, mode);
	assert.deepEqual(settings.permissions, { ...(acts && { ask: ['Bash', 'Edit', 'Write', 'mcp__*'] }), allow: ['Skill'] }, mode);
	assert.equal(args.includes('--strict-mcp-config'), !acts, mode);
	assert.match(prompt, /on here: docs, design\./, mode);
	assert.equal(/what docs would do with them has to wait/.test(prompt), !acts, mode);
	assert.ok(args.includes('/plugins/docs') && args.includes('/plugins/design') && !args.includes('/plugins/off'), mode);
	assert.equal(text, ' /docs hello', mode);
}

const open = { thread: 'session', at: 'somewhere', branch: false };
assert.doesNotMatch((await send('full', open)).text, /<plugins>/);
await have(design);
assert.match((await send('full', open)).text, /<plugins>[\s\S]*on here: design\./);
await have({ ...design, enabled: false });
const none = await send('full', open);
assert.match(none.text, /No plugins are on here any more/);
assert.ok(none.args.includes('--disable-slash-commands') && !none.tools.includes('Skill') && !none.settings.enabledPlugins);
assert.doesNotMatch((await send('full', open)).text, /<plugins>/);

await have(docs, design, off, builtin);
assert.deepEqual((await connections(homedir())).plugins.map(({ name, on, serves }) => [name, on, serves]), [['docs', true, true], ['design', true, false], ['off', false, false]]);
const { claude, codex } = Object.fromEntries((await catalog()).map((program) => [program.id, program]));
assert.deepEqual(
	['read', 'plan', 'ask', 'full'].map((mode) => [unusedIn(claude, mode, 'plugins', { serves: true }), unusedIn(claude, mode, 'plugins', {}), unusedIn(codex, mode, 'plugins', {}), unusedIn(codex, mode, 'servers', {})]),
	[
		['No MCP in “Read only”', '', 'Not used in chats', 'Not in “Read only”'],
		['No MCP in “Plans first”', '', 'Not used in chats', 'Not in “Plans first”'],
		['', '', 'Not used in chats', ''],
		['', '', 'Not used in chats', '']
	]
);

process.exit(0);
